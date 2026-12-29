// 爭鋒戰局規則的回歸測試（PLAN-071 A-3）：每條規則至少一個手排的小盤面。
// 規則的順序就是結果（見 engine.ts 檔頭），這裡任何一條變紅都代表選人行為變了。

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { BOND_ID, activeBonds, bondCount, bondLevel, notCounted, rallyBonus, type Tiers } from './bondEffects.ts'
import { BOND, FLOOR, cellOf, createEngine, distance, inZone, seeded, yOf, type Battle } from './engine.ts'
import { explain } from './explain.ts'
import { decodeFormation, encodeFormation, formationSeason } from './formationCode.ts'
import { FORECAST_TURNS, canStep, createForecast } from './predict.ts'
import { SEASONS, currentSeason, seasonStatus } from './seasons.ts'
import type { Placement, Side, Star, Unit } from './types.ts'
import { WIN_BANDS, createWinRate, shownRate, winBand } from './winRate.ts'

// 規則的案例都用第一屆的資料：之後各屆的成員與數值會不同，預期結果才不會跟著變
const first = SEASONS.find((s) => s.id === 1)!
const data = first.data, engine = createEngine(data, first.tiers)
const byName = (name: string) => {
  const u = data.units.find((x) => x.name === name)
  assert.ok(u, `資料裡沒有 ${name}`)
  return u
}
/** 盤面：'a 名字 x y'／'e 名字 x y [星級]'；key 就是「陣營+名字」 */
function board(...lines: string[]): Battle {
  return engine.start(lines.map<Placement>((line) => {
    const [s, name, x, y, star = '1'] = line.split(' '), side: Side = s === 'a' ? 'ally' : 'enemy'
    return { key: s + name, side, pilot: byName(name).id, star: Number(star) as Star, cell: cellOf(Number(x), Number(y)) }
  }))
}
const unit = (b: Battle, key: string): Unit => b.units.find((u) => u.key === key)!
const decide = (b: Battle, key: string) => engine.decide(b.units, unit(b, key))
const nameOf = (u: Unit) => engine.pilots.get(u.pilot)!.name

test('每一屆：引擎都會算、技能與羈絆成員都有資料、圖示與範例陣型都在', () => {
  assert.equal(new Set(SEASONS.map((s) => s.id)).size, SEASONS.length)
  assert.deepEqual(SEASONS, [...SEASONS].sort((a, b) => b.id - a.id), '新的一屆要放在前面')
  for (const { id: season, name, data, tiers, examples, from, to } of SEASONS) {
    const { pilots } = createEngine(data, tiers)
    assert.ok(Date.parse(from) < Date.parse(to), name)
    for (const u of data.units) {
      assert.equal(u.stars.length, 3, u.name)
      for (const s of u.stars) {
        assert.ok(s.hp.every((n) => n > 0) && s.atk > 0, u.name)
        for (const id of [...s.weapons.map((w) => w[1]), ...s.mains.map((m) => m[0])]) assert.ok(data.skills[id], `${name} ${u.name} 的技能 ${id} 沒有資料`)
      }
      // 升一星，耐久和攻擊力都固定 ×1.5；對不上就是把羈絆或關卡的加成也算進底值了
      u.stars.forEach((s, i) => {
        for (const [label, now, base] of [['耐久', s.hp[0], u.stars[0].hp[0]], ['攻擊力', s.atk, u.stars[0].atk]] as const) {
          assert.ok(Math.abs(now / (base * 1.5 ** i) - 1) < 0.01, `${name} ${u.name} ${i + 1} 星的${label} ${now} 不合升星倍率`)
        }
      })
    }
    for (const b of data.bonds) {
      for (const id of b.members) assert.ok(pilots.has(id), `${name} ${b.name} 的成員 ${id} 沒有資料`)
      assert.ok(existsSync(new URL(`../../../public/images/game/icons/autochess/Icon_AutoChess_${1000 + b.id}.webp`, import.meta.url)), `${name} ${b.name} 沒有圖示`)
    }
    // 各等級：人數遞增、說明都是完整句子；推演用的門檻要和畫面上寫的人數相同
    for (const b of data.bonds) {
      assert.ok(b.levels.length && b.levels.every((l, i) => l.text.length > 10 && l.need > (b.levels[i - 1]?.need ?? 0) && l.need <= b.members.length), `${name} ${b.name} 的等級`)
      assert.ok(!b.solo || b.solo.length === b.members.length && b.solo.every((s) => b.members.includes(s.pilot)), `${name} ${b.name} 的個別效果`)
    }
    for (const [key, steps] of Object.entries(tiers) as [keyof typeof BOND_ID, Tiers<unknown>][]) {
      const bond = data.bonds.find((b) => b.id === BOND_ID[key])!
      assert.deepEqual(steps.map(([need]) => need), bond.levels.map((l) => l.need), `${name} ${bond.name} 的門檻`)
    }
    // 各招的傷害刻意不進公開資料：分招式不會比較準（見 engine.ts 的 HITS）
    for (const [id, s] of Object.entries(data.skills)) assert.ok(!('dmg' in s) && !('heal' in s), `技能 ${id} 帶了傷害數字`)
    for (const e of examples) assert.ok(decodeFormation(e.code, season, pilots)?.length, `${name} 的「${e.label}」打不開`)
  }
})

test('引擎不會算的招式直接報錯，不會默默變成打不到人', () => {
  const [id, skill] = Object.entries(data.skills)[0]
  for (const patch of [{ eff: 'Sector3by5' }, { sel: 'Line2by3' }, { cat: 99 }]) {
    assert.throws(() => createEngine({ ...data, skills: { ...data.skills, [id]: { ...skill, ...patch } } }, first.tiers), /還不會算/)
  }
})

test('屆別：開放前、開放中、結束後；預設停在開放過的最新一屆', () => {
  const at = (s: string) => Date.parse(`${s}+08:00`)
  assert.deepEqual(['2026-12-24T04:59', '2026-12-24T05:00', '2027-01-14T05:00'].map((t) => seasonStatus(first, at(t))), ['upcoming', 'open', 'ended'])
  const next = { from: '2027-05-01T05:00:00+08:00', to: '2027-06-01T05:00:00+08:00' }
  assert.equal(currentSeason([next, first], at('2027-04-30T00:00')), first)
  assert.equal(currentSeason([next, first], at('2027-05-01T05:00')), next)
})

test('第一屆的名單：49 位機師都找得到羈絆', () => {
  assert.equal(data.units.length, 49)
  assert.equal(data.bonds.length, 20)
  for (const u of data.units) assert.ok(data.bonds.some((b) => b.members.includes(u.id)), `${u.name} 沒有羈絆，選角時會找不到`)
  assert.deepEqual(Object.values(BOND).map((id) => data.bonds.find((b) => b.id === id)?.name), ['遠火', '先機模組', '集結者'])
})

test('選人方式：打最遠的有 8 位，不鎖定的只有亞瑟', () => {
  assert.deepEqual(data.units.filter((u) => u.ai === 0).map((u) => u.name), ['亞瑟'])
  assert.equal(data.units.filter((u) => u.ai === 2).length, 8)
})

test('打最近：打得到兩台時選近的', () => {
  const d = decide(board('a 奈奧米 4 4', 'e 泰歐 4 8', 'e 格蘭特 4 7'), 'a奈奧米')
  assert.equal(d.kind, 'near')
  assert.equal(d.target?.key, 'e格蘭特')
  assert.match(explain(d, nameOf), /選最近的/)
})

test('打最遠：狙擊手跳過前排', () => {
  const d = decide(board('a 西爾維婭 4 4', 'e 泰歐 4 8', 'e 格蘭特 4 7'), 'a西爾維婭')
  assert.equal(d.kind, 'far')
  assert.equal(d.target?.key, 'e泰歐')
})

test('一樣遠時選左邊的，和放上場的順序無關', () => {
  for (const order of [['e 格蘭特 5 7', 'e 泰歐 3 7'], ['e 泰歐 3 7', 'e 格蘭特 5 7']]) {
    const d = decide(board('a 奈奧米 4 4', ...order), 'a奈奧米')
    assert.equal(d.target?.key, 'e泰歐')
    assert.equal(d.tie, 2)
    assert.match(explain(d, nameOf), /一樣遠時選左邊/)
  }
})

test('鎖定：有更近的敵人也繼續打原本的目標；目標倒下才重選', () => {
  const b = board('a 奈奧米 4 4', 'e 泰歐 4 8', 'e 格蘭特 4 7')
  unit(b, 'a奈奧米').lock = 'e泰歐'
  assert.deepEqual([decide(b, 'a奈奧米').kind, decide(b, 'a奈奧米').target?.key], ['lock', 'e泰歐'])
  unit(b, 'e泰歐').hp = [0, 0, 0, 0]
  assert.equal(decide(b, 'a奈奧米').target?.key, 'e格蘭特')
})

test('亞瑟：先挑反擊射程最長的', () => {
  const d = decide(board('a 亞瑟 4 3', 'e 格蘭特 4 7', 'e 西爾維婭 0 9'), 'a亞瑟')
  assert.equal(d.kind, 'weak')
  assert.equal(d.target?.key, 'e西爾維婭')
})

test('範圍攻擊：挑能打到最多台的位置，不管距離', () => {
  const user = data.units.find((u) => u.stars[0].weapons.some((w) => data.skills[w[1]].cat === 4 && data.skills[w[1]].eff !== 'All'))!
  const d = decide(board(`a ${user.name} 4 4`, 'e 泰歐 1 7', 'e 格蘭特 5 8', 'e 虹 6 8'), `a${user.name}`)
  assert.equal(d.kind, 'aoe')
  assert.ok(d.affected.length >= 2)
})

test('西塞羅的火箭：沒鎖定挑最多台，同樣多時選最左再最下；落在空格就不鎖定', () => {
  const b = board('a 西塞羅 3 3', 'e 泰歐 2 7', 'e 格蘭特 4 7', 'e 虹 3 9'), d = decide(b, 'a西塞羅')
  assert.deepEqual([d.kind, d.affected.length, d.grid, d.target], ['aoe', 3, cellOf(3, 8), undefined])
  assert.equal(engine.impactCells(d).length, 9)
  assert.match(explain(d, nameOf), /沒有鎖定任何人/)
  // 單獨一台：周圍 3×3 都打得到它，選最左、最下面那一格
  assert.equal(decide(board('a 西塞羅 3 3', 'e 泰歐 3 7'), 'a西塞羅').grid, cellOf(2, 6))
})

test('西塞羅的火箭：有鎖定就以鎖定的那台為中心，旁邊人比較多也不換', () => {
  const b = board('a 西塞羅 3 3', 'e 泰歐 2 7', 'e 格蘭特 4 7', 'e 虹 3 9')
  unit(b, 'a西塞羅').lock = 'e泰歐'
  const d = decide(b, 'a西塞羅')
  assert.deepEqual([d.kind, d.grid, d.affected.length], ['lock', cellOf(2, 7), 1])
})

test('修理：隊友部位損毀時，修理優先於攻擊', () => {
  const b = board('a 克洛伊 4 4', 'a 泰歐 4 3', 'e 格蘭特 4 7'), me = unit(b, 'a克洛伊')
  me.ap = engine.pilots.get(me.pilot)!.ap
  assert.notEqual(decide(b, 'a克洛伊').kind, 'heal')
  unit(b, 'a泰歐').hp[3] = 0
  assert.equal(decide(b, 'a克洛伊').kind, 'heal')
})

test('隱形的機體不能被選為目標', () => {
  const b = board('a 奈奧米 4 4', 'e 貝拉 4 7', 'e 泰歐 4 8')
  unit(b, 'e貝拉').hidden = true
  assert.equal(decide(b, 'a奈奧米').target?.key, 'e泰歐')
})

test('誰都打不到時往前靠近', () => {
  const d = decide(board('a 泰歐 0 2', 'e 格蘭特 7 9'), 'a泰歐')
  assert.equal(d.kind, 'walk')
  assert.ok(distance(d.move, cellOf(7, 9)) < distance(cellOf(0, 2), cellOf(7, 9)))
})

test('出手順序：速度高的先，同速我方先，再來是先放的先', () => {
  const b = board('e 泰歐 0 9', 'a 泰歐 0 2', 'e 虹 7 9')
  assert.ok(byName('虹').speed > byName('泰歐').speed)
  const order: string[] = []
  for (let i = 0; i < 3; i++) order.push(engine.step(b, seeded(1))[0].actor.key)
  assert.deepEqual(order, ['e虹', 'a泰歐', 'e泰歐'])
})

test('羈絆：遠火 2 人射程 +1；同一位放兩台只算一位', () => {
  const [p, q] = data.bonds.find((b) => b.id === BOND.far)!.members.map((id) => engine.pilots.get(id)!.name)
  assert.ok(board(`a ${p} 1 2`, `a ${q} 2 2`).units.every((u) => u.far))
  assert.ok(board(`a ${p} 1 2`, `a ${p} 2 2`).units.every((u) => !u.far))
  assert.ok(board(`a ${p} 1 2`, `e ${q} 2 8`).units.every((u) => !u.far))
})

test('羈絆：耐久與減傷依人數生效', () => {
  const members = (id: number) => data.bonds.find((b) => b.id === id)!.members.map((p) => engine.pilots.get(p)!.name)
  const hpUp = (b: Battle, i: number) => b.units[i].maxHp[0] / engine.pilots.get(b.units[i].pilot)!.stars[b.units[i].star - 1].hp[0]
  // 集結者 6 人：每位 +6%，3 星再各 +15%
  const rally = members(15).slice(0, 6)
  const all1 = board(...rally.map((n, i) => `a ${n} ${i} 2`)), all3 = board(...rally.map((n, i) => `a ${n} ${i} 2 3`))
  assert.ok(Math.abs(hpUp(all1, 0) - (1 + 0.36 / 1.08)) < 0.01, `${hpUp(all1, 0)}`)
  assert.ok(Math.abs(hpUp(all3, 0) - (1 + 1.26 / 1.08)) < 0.01, `${hpUp(all3, 0)}`)
  assert.equal(hpUp(board(...rally.slice(0, 3).map((n, i) => `a ${n} ${i} 2`)), 0), 1)
  // 鋼陣 2 人：全隊 +6%，成員雙倍
  const steel = members(1).slice(0, 2), outsider = data.units.find((u) => !members(1).includes(u.name) && !members(15).includes(u.name))!.name
  const b = board(`a ${steel[0]} 0 2`, `a ${steel[1]} 1 2`, `a ${outsider} 2 2`)
  assert.ok(hpUp(b, 0) > hpUp(b, 2) && hpUp(b, 2) > 1)
  // 韌甲 2 人：全隊少受 8%；覆盾 2 人：開場有護盾
  assert.ok(board(...members(8).slice(0, 2).map((n, i) => `a ${n} ${i} 2`)).units.every((u) => u.bond!.take <= 0.92))
  assert.ok(board(...members(6).slice(0, 2).map((n, i) => `a ${n} ${i} 2`)).units.every((u) => u.shield![0] > 0))
})

test('羈絆等級：依不同成員的人數；同一位放兩台只算一位，三星加成也一樣', () => {
  const bond = (id: number) => data.bonds.find((b) => b.id === id)!
  const team = (id: number, n: number, star: 1 | 2 | 3 = 1) => bond(id).members.slice(0, n).map((pilot) => ({ pilot, star }))
  // 獵金者 2／4／6 人
  assert.deepEqual([1, 2, 3, 5, 6, 7].map((n) => bondLevel(bond(14), team(14, n))?.need), [undefined, 2, 2, 4, 6, 6])
  assert.equal(bondLevel(bond(14), [...team(14, 1), ...team(14, 1)]), undefined)
  const active = activeBonds(data.bonds, team(14, 6))
  assert.equal(active[0].bond.name, '獵金者')
  assert.ok(active.every(({ bond: b, level }) => bondCount(b, team(14, 6)) >= level.need))
  assert.deepEqual(activeBonds(data.bonds, []), [])
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`)
  near(rallyBonus(bond(15), team(15, 3, 3)), 0)
  near(rallyBonus(bond(15), team(15, 4, 3)), 0.24)
  near(rallyBonus(bond(15), team(15, 6, 3)), 1.26)
  near(rallyBonus(bond(15), [...team(15, 6, 3), ...team(15, 1, 3)]), 1.26)
  assert.deepEqual([1, 14, 17, 18].map(notCounted), [null, '推演沒有計入', '推演只算艾米莉的加成', '推演沒有計入'])
})

test('場地只有 8×8：不會退到佈陣區下面的場邊', () => {
  // 莉莉想拉開距離，下面若還有格子就會往下退；第二組把整場打完，全程都不能有人掉到場外
  assert.ok(yOf(decide(board('a 莉莉 3 2', 'e 泰歐 4 3'), 'a莉莉').move) >= FLOOR)
  const b = board('a 莉莉 3 2 3', 'a 維娜 2 2 3', 'a 奈奧米 5 2 3', 'e 泰歐 4 7 3', 'e 維娜 3 7 3', 'e 莉莉 5 8 3'), random = seeded(3)
  for (let i = 0; i < 60; i++) {
    engine.step(b, random)
    assert.ok(b.units.every((u) => yOf(u.cell) >= FLOOR), `第 ${b.turn} 回合有人站到場外`)
  }
})

test('多向殲擊：挑一台當目標，射程內的其他敵人也會挨打，最多 4 台', () => {
  const foes = ['泰歐 3 7', '格蘭特 4 7', '虹 2 7', '黛娜 3 8', '雷文 5 7', '馬庫斯 7 9'].map((s) => `e ${s}`)
  const d = decide(board('a 洛莎·審判 3 4', ...foes), 'a洛莎·審判')
  assert.equal(d.affected.length, 4)
  assert.equal(d.affected[0], d.target)
  assert.ok(d.affected.every((u) => distance(u.cell, d.move) <= 4))
})

test('預測：只到第二回合、比例加總是 1、同一個佈陣每次結果都一樣', () => {
  const list: Placement[] = [
    { key: 'x', side: 'ally', pilot: byName('奈奧米').id, star: 2, cell: cellOf(4, 4) },
    { key: 'y', side: 'ally', pilot: byName('貝拉').id, star: 1, cell: cellOf(3, 2) },
    { key: 'z', side: 'enemy', pilot: byName('格蘭特').id, star: 3, cell: cellOf(4, 7) },
  ]
  const make = () => {
    const f = createForecast(engine, list)
    for (let i = 0; i < 20; i++) f.run()
    return f.result()
  }
  const turns = make()
  assert.equal(turns.length, FORECAST_TURNS)
  for (const row of turns.flat()) assert.ok(Math.abs(row.targets.reduce((n, t) => n + t.rate, 0) - 1) < 1e-9)
  assert.deepEqual(make(), turns)
  const battle = engine.start(list), random = seeded(5)
  while (canStep(engine, battle)) engine.step(battle, random)
  assert.ok(battle.turn <= FORECAST_TURNS)
})

test('預測：有打到人就不會寫成「打不到人」（維娜的拉拽落點是空格）', () => {
  const b = board('a 維娜 4 4', 'e 泰歐 3 7', 'e 格蘭特 5 7', 'e 虹 4 9')
  const list = b.units.map<Placement>(({ key, side, pilot, star, cell }) => ({ key, side, pilot, star, cell }))
  const f = createForecast(engine, list)
  for (let i = 0; i < 20; i++) f.run()
  for (const row of f.result().flat()) for (const t of row.targets) assert.equal(t.kind === 'none', t.keys.length === 0)
  const vina = f.result()[0].find((r) => r.key === 'a維娜')!
  assert.ok(vina.targets.every((t) => t.kind !== 'none'), JSON.stringify(vina.targets))
})

test('勝率評估：強的一方高、弱的一方低，重算結果相同，不改到佈陣', () => {
  const team = (side: Side, star: Star): Placement[] => ['葛里高利', '芬里爾', '貝拉'].map((name, i) => ({ key: `${side}${i}`, side, pilot: byName(name).id, star, cell: cellOf(2 + i, side === 'ally' ? 4 : 7) }))
  const rate = (placements: Placement[]) => {
    const job = createWinRate(engine, placements)
    while (job.runs < 40) job.run()
    return job.result()
  }
  const strong = [...team('ally', 3), ...team('enemy', 1)], before = structuredClone(strong)
  assert.ok(rate(strong) > 0.9)
  assert.ok(rate([...team('ally', 1), ...team('enemy', 3)]) < 0.1)
  assert.equal(rate(strong), rate(strong))
  assert.deepEqual(strong, before)
})

test('勝率評估：5% 一格，不寫 0% 或 100%；每一屆核對過的段數要對得上', () => {
  assert.deepEqual([0, 0.024, 0.5, 0.68, 0.99, 1].map(shownRate), [5, 5, 50, 70, 95, 95])
  assert.deepEqual([95, 80, 75, 60, 55, 40, 35, 5].map(winBand), [0, 0, 1, 1, 2, 2, 3, 3])
  for (const { name, checked } of SEASONS) if (checked) assert.equal(checked.winRate.length, WIN_BANDS.length, name)
})

test('實戰對照：一場 2 對 2 的前兩回合，移動、招式、目標都和遊戲相同', () => {
  const b = board('a 芬里爾 1 4', 'a 皮普 0 4', 'e 葛里高利 1 7', 'e 凱倫 5 8')
  const real: [who: string, x: number, y: number, skill: number, target: string][] = [
    ['芬里爾', 1, 6, 7051, '葛里高利'], ['皮普', 0, 7, 7051, '葛里高利'], ['葛里高利', 1, 7, 7141, '皮普'], ['凱倫', 5, 6, 7171, '芬里爾'],
    ['芬里爾', 1, 6, 7051, '葛里高利'], ['皮普', 0, 7, 7051, '葛里高利'], ['葛里高利', 1, 7, 73611, '皮普'], ['凱倫', 5, 6, 7171, '芬里爾'],
  ]
  for (const [who, x, y, skill, target] of real) {
    const [{ actor, to, decision }] = engine.step(b, seeded(1))
    assert.deepEqual([nameOf(actor), to, decision.skill, nameOf(decision.target!)], [who, cellOf(x, y), skill, target])
  }
})

test('陣型碼：來回不變；壞掉的碼回 null', () => {
  const list: Placement[] = data.units.slice(0, 10).map((u, i) => ({ key: `u${i}`, side: i < 5 ? 'ally' : 'enemy', pilot: u.id, star: ((i % 3) + 1) as Star, cell: cellOf(i % 5, i < 5 ? 3 : 8) }))
  const code = encodeFormation(list, 1)
  assert.match(code, /^[0-9a-z.]+$/)
  assert.deepEqual(decodeFormation(code, 1, engine.pilots), list)
  // 開頭是第幾屆：別屆的碼不會拿這一屆的資料硬開
  assert.deepEqual([code, encodeFormation(list, 2), '12.a1', 'hello', '', '0.a1'].map(formationSeason), [1, 2, 12, 0, 0, 0])
  assert.equal(decodeFormation(encodeFormation(list, 2), 1, engine.pilots), null)
  const cell = (x: number, y: number) => cellOf(x, y).toString(36).padStart(2, '0'), who = (list[0].pilot - 11100000).toString(36)
  for (const bad of ['', '1', `2.a1${cell(0, 3)}${who}`, `1.a4${cell(0, 3)}${who}`, `1.a1${cell(0, 8)}${who}`, `1.a1${cell(0, 3)}zzzzz`, `1.a1${cell(0, 3)}${who}.a1${cell(0, 3)}${who}`, 'hello']) {
    assert.equal(decodeFormation(bad, 1, engine.pilots), null, bad)
  }
  assert.ok(inZone('ally', cellOf(0, 2)) && !inZone('ally', cellOf(0, 5)) && inZone('enemy', cellOf(7, 9)))
})
