// 武裝討伐通關重播的守門測試（PLAN-069 A-4）
//
// 資料是腳本產生、直接公開的，所以在 build 之前擋下：
//   ① 盤面不連貫（站到不能站的格子、耐久變多到超過上限、首領最後沒倒）
//   ② 混進不該公開的欄位
//   ③ 配裝分享碼解不開、頭像不存在、目錄與內容對不上
//   ④ 站長手寫的註解指到不存在的步驟

import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { decodeLoadout, type ShareIndexes } from '../utils/loadoutCode/codec.ts'
import { buildShareIndex, type ShareIdKind } from '../utils/loadoutCode/shareId.ts'
import {
  buildFrames, buildMaxHp, cellKind, damageByUnit, isDown, pathLength, raidGuidePath, raidStageView, shortNumber, stepAction, stepDamage, stepImpacts,
  stepMs, unitLabels, usedBounds, walkMs,
  type RaidGuide, type RaidGuideEntry, type RaidGuideNotes, type ReplayStage, type UnitState,
} from './raidGuides.ts'

const at = (rel: string) => new URL(rel, import.meta.url)
const read = <T,>(rel: string): T => JSON.parse(readFileSync(at(rel), 'utf8')) as T
const DIR = '../data/raidGuides/'
const index = read<RaidGuideEntry[]>(`${DIR}index.json`)
const files = readdirSync(at(DIR))
const guides = files.filter((f) => /^raid-\d+\.json$/.test(f)).map((f) => read<RaidGuide>(DIR + f))

const lock = read<{ kinds: Record<string, { derived: Record<string, string> }> }>('../../share-id.lock.json')
const registry = read<{ kinds: Record<string, { aliases: Record<string, number> }> }>('../utils/loadoutCode/shareIdRegistry.json')
const KINDS: ShareIdKind[] = ['pilot', 'mech', 'weapon', 'component', 'backpack', 'module', 'pilotSkill']
const indexes = Object.fromEntries(KINDS.map((k) => {
  const aliases = registry.kinds[k]?.aliases ?? {}
  return [k, buildShareIndex(k, [...Object.values(lock.kinds[k]?.derived ?? {}), ...Object.keys(aliases)], aliases)]
})) as unknown as ShareIndexes

const each = (f: (stage: ReplayStage, label: string, guide: RaidGuide) => void) => {
  for (const g of guides) for (const s of g.stages) f(s, `${g.season} ${s.name}`, g)
}

test('目錄與各期內容一致', () => {
  assert.ok(guides.length > 0)
  assert.deepEqual(index.map((e) => e.season).sort(), guides.map((g) => g.season).sort())
  for (const g of guides) {
    const e = index.find((x) => x.season === g.season)!
    assert.deepEqual([e.seq, e.name, e.difficulty, e.difficultyName], [g.seq, g.name, g.difficulty, g.difficultyName])
    assert.deepEqual(e.stages, g.stages.map(({ group, name, win, turns, units, squad }) => ({
      group, name, win, turns,
      bosses: Object.values(units).filter((u) => u.boss).map((u) => ({ name: u.name, ...(u.face ? { face: u.face } : {}) })),
      squad: squad.map((m) => ({ unit: m.unit, name: units[m.unit].name, face: units[m.unit].face, potential: m.potential })),
    })))
  }
})

test('只有白名單欄位，沒有面板攻擊值、裝甲或帳號資訊', () => {
  const only = (o: object, keys: string, where: string) => {
    for (const k of Object.keys(o)) assert.ok(keys.split(' ').includes(k), `${where} 多了不該公開的欄位：${k}`)
  }
  for (const g of guides) only(g, 'season seq name difficulty difficultyName updatedAt buffs stages', g.season)
  each((s, label) => {
    only(s, 'group name win clearedAt turns maxed board units start squad steps', label)
    for (const u of Object.values(s.units)) only(u, 'name side hp ap pilot face boss whole', label)
    for (const m of s.squad) {
      only(m, 'unit potential power code build', label)
      only(m.build, 'mech parts sets modules skills ex nd ndBonus chips trainings', label)
      for (const x of m.build.sets) only(x, 'form used weapons backpack', label)
    }
    for (const q of s.steps) only(q, 'turn unit skill ref at path hits heals state max buffs', label)
  })
})

test('盤面連貫：都站在能站的格子、不重疊、耐久在上限內，最後首領倒下', () => {
  each((s, label) => {
    assert.equal(s.board.cells.length, s.board.cols * s.board.rows, label)
    const frames = buildFrames(s), caps = buildMaxHp(s)
    assert.equal(frames.length, s.steps.length + 1)
    assert.equal(caps.length, frames.length)
    frames.forEach((f, i) => {
      const taken = new Map<string, string>()
      for (const [id, u] of Object.entries(f)) {
        const [x, y] = u, where = `${label} 第 ${i} 步 ${s.units[id].name}`
        assert.ok(x >= 0 && y >= 0 && x < s.board.cols && y < s.board.rows, `${where} 在棋盤外`)
        if (isDown(u)) continue
        assert.notEqual(cellKind(s.board.cells[y * s.board.cols + x]), 'pit', `${where} 站在坑上`)
        assert.ok(!taken.has(`${x},${y}`), `${where} 與 ${taken.get(`${x},${y}`)} 重疊`)
        taken.set(`${x},${y}`, s.units[id].name)
        caps[i][id].forEach((max, p) => assert.ok(u[2 + p]! <= max, `${where} 耐久超過上限`))
      }
    })
    const boss = Object.keys(s.units).filter((id) => s.units[id].boss)
    assert.equal(boss.length, 1, `${label} 應該只有一個首領`)
    assert.ok(isDown(frames.at(-1)![boss[0]]), `${label} 最後首領沒有倒下`)
    assert.equal(s.turns, s.steps.at(-1)!.turn)
  })
})

test('敵方少掉的耐久，等於傷害減回復（打爆部位時實扣可以較少，不會被擊破的留 1 點）', () => {
  each((s, label) => {
    const frames = buildFrames(s)
    s.steps.forEach((q, i) => {
      for (const [id, u] of Object.entries(q.state)) {
        const prev = frames[i][id]
        if (!prev || s.units[id].side !== 'enemy') continue
        for (let p = 0; p < 4; p++) {
          const lost = (prev[2 + p] as number) - (u[2 + p] as number)
          const sum = (list: [string, string, number, ...number[]][] | undefined) => (list ?? []).reduce((n, h) => n + (h[1] === id && h[2] === p ? h.at(-1) as number : 0), 0)
          const dealt = sum(q.hits) - sum(q.heals)
          assert.ok(lost === dealt || (dealt > lost && (u[2 + p] as number) <= 1), `${label} 第 ${i + 1} 步 ${s.units[id].name} 部位 ${p}：少 ${lost}、傷害減回復 ${dealt}`)
        }
      }
    })
  })
})

test('路線從原地出發、走在棋盤上，終點就是出手的位置', () => {
  each((s, label) => {
    const frames = buildFrames(s)
    s.steps.forEach((q, i) => {
      if (!q.path) return
      const where = `${label} 第 ${i + 1} 步`, from = frames[i][q.unit]
      assert.deepEqual(q.path[0], [from[0], from[1]], `${where} 起點不對`)
      q.path.slice(1).forEach(([x, y], k) => {
        const [px, py] = q.path![k]
        assert.ok((x === px) !== (y === py), `${where} 有一段不是直線`)
        assert.ok(x >= 0 && y >= 0 && x < s.board.cols && y < s.board.rows, `${where} 走出棋盤`)
      })
      const [x, y] = q.path.at(-1)!
      assert.ok(['floor', 'water'].includes(cellKind(s.board.cells[y * s.board.cols + x])), `${where} 停在不能站的格子`)
    })
  })
})

test('配裝解得開、頭像檔存在、效果都有名稱', () => {
  each((s, label, g) => {
    for (const m of s.squad) {
      const r = decodeLoadout(m.code, indexes), u = s.units[m.unit]
      assert.ok(r.ok, `${label} ${u.name} 的分享碼解不開`)
      assert.deepEqual(r.unresolved, [], `${label} ${u.name} 有站上查不到的裝備`)
      assert.equal(r.draft.pilotId, u.pilot)
      // 頁面列的配置與「套用到模擬器」的分享碼要是同一套
      assert.equal(r.draft.mechId, m.build.mech)
      assert.deepEqual(r.draft.skills?.carried ?? [], m.build.skills)
      assert.equal(r.draft.skills?.mod, m.build.ex)
      assert.deepEqual(r.draft.trainings, m.build.trainings)
      const ids = (list: (string | undefined)[]) => list.filter((x) => !!x).sort()
      assert.deepEqual(ids(Object.values(r.draft.modules ?? {})), ids(m.build.modules.flatMap((x) => x.parts.map(() => x.id))))
      for (const [key, set] of Object.entries(r.draft.sets)) {
        const b = m.build.sets.find((x) => (x.form ?? 'default') === key)!
        assert.deepEqual(ids(set.mounts.map((x) => x.weaponId)), ids(b.weapons.filter((w) => !w.fixed).map((w) => w.id)), `${label} ${u.name} 的武器`)
        assert.deepEqual(
          ids(set.mounts.flatMap((x) => [...(x.setup?.triggerComponentIds ?? []), ...(x.setup?.effectComponentIds ?? [])])),
          ids(b.weapons.flatMap((w) => w.components ?? [])), `${label} ${u.name} 的元件`)
        assert.equal(set.backpackId, b.backpack)
      }
      assert.equal(m.build.sets.filter((x) => x.used).length, 1, `${label} ${u.name} 要有一套出戰中的武裝`)
      assert.ok(!r.draft.name && !r.draft.note, `${label} ${u.name} 的分享碼帶著名稱或備註`)
      assert.ok(existsSync(at(`../../public/images/game/${u.face}_head.webp`)), `${label} ${u.name} 沒有頭像`)
    }
    for (const u of Object.values(s.units)) if (u.boss && u.face) for (const k of ['head', 'half']) assert.ok(existsSync(at(`../../public/images/game/${u.face}_${k}.webp`)), `${label} ${u.name} 沒有 ${k} 圖`)
    for (const q of s.steps) for (const [, b] of q.buffs ?? []) assert.ok(g.buffs[b], `${label} 效果 ${b} 沒有名稱`)
  })
})

test('站長註解指到的關卡與步驟都存在', () => {
  for (const f of files.filter((x) => x.endsWith('.notes.json'))) {
    const g = guides.find((x) => `${x.season}.notes.json` === f)
    assert.ok(g, `${f} 沒有對應的重播`)
    for (const [group, n] of Object.entries(read<RaidGuideNotes>(DIR + f))) {
      const s = g.stages.find((x) => String(x.group) === group)
      assert.ok(s, `${f} 的關卡 ${group} 不存在`)
      for (const k of Object.keys(n.steps ?? {})) assert.ok(s.steps[Number(k) - 1], `${f} 關卡 ${group} 沒有第 ${k} 步`)
    }
  }
})

// ── 純函式 ──────────────────────────────────────────────────────────────────
const demo: ReplayStage = {
  group: 1, name: '測試', win: '擊敗甲', clearedAt: '2026-01-01', turns: 1,
  board: { cols: 6, rows: 5, cells: '0'.repeat(30) },
  units: {
    1001: { name: '我', side: 'ally', hp: [10, 5, 5, 8], ap: 6 },
    1002: { name: '友', side: 'ally', hp: [10, 5, 5, 8], ap: 6 },
    4001: { name: '甲', side: 'enemy', hp: [20, 5, 5, 8], ap: 6, boss: true },
    4002: { name: '兵', side: 'enemy', hp: [9, 1, 1, 1], ap: 3 },
    4003: { name: '兵', side: 'enemy', hp: [9, 1, 1, 1], ap: 3 },
  },
  start: { 1001: [1, 1], 1002: [2, 1], 4001: [3, 3] },
  squad: [],
  steps: [
    { turn: 1, unit: '1001', skill: '射', hits: [['1001', '4001', 0, 2, 6], ['1002', '4001', 0, 1, 3], ['1001', '4001', 1, 1, 2], ['4001', '1001', 0, 1, 4]], state: { 1001: [1, 2, 6, 5, 5, 8, 3], 4001: [3, 3, 11, 3, 5, 8, 6] } },
    { turn: 1, unit: '1001', state: { 1001: [2, 2, 6, 5, 5, 8, 3] } },
    { turn: 1, unit: '4001', state: { 4002: [4, 3, 9, 1, 1, 1, 3] } },
  ],
}

test('buildFrames：差分疊加，還沒登場的單位不在盤面上', () => {
  const f = buildFrames(demo)
  assert.deepEqual(f[0][1001], [1, 1, 10, 5, 5, 8, null] satisfies UnitState)
  assert.deepEqual(f[1][1002], [2, 1, 10, 5, 5, 8, null], '沒變動的單位沿用上一步')
  assert.equal(f[2][4002], undefined)
  assert.ok(f[3][4002])
})

test('stepImpacts：依目標合計，分得出聯動、回擊與效果，並附各部位前後耐久', () => {
  const f = buildFrames(demo), step = demo.steps[0]
  const [boss, me] = stepImpacts(step, demo.units, f[0], f[1], buildMaxHp(demo)[1])
  assert.deepEqual([boss.to, boss.damage, boss.down], ['4001', 11, false])
  assert.deepEqual(boss.sources.map((x) => [x.from, x.relation, x.damage, x.hits]), [['1001', 'self', 8, 3], ['1002', 'link', 3, 1]])
  assert.deepEqual(boss.parts.map((p) => [p.part, p.damage, p.before, p.after, p.max]), [[0, 9, 20, 11, 20], [1, 2, 5, 3, 5]])
  assert.deepEqual([me.to, me.sources[0].relation], ['1001', 'counter'])
  assert.equal(stepDamage(step, demo.units), 11)
  assert.deepEqual(damageByUnit(demo), { 1001: 8, 1002: 3 })

  const last: typeof step = { turn: 1, unit: '1001', hits: [['fx', '4001', 0, 1, 11]], heals: [['1002', '1001', 0, 4]], state: { 1001: [1, 2, 10, 5, 5, 8, 3], 4001: [3, 3, 0, 3, 5, 8, 6] } }
  const [k, h] = stepImpacts(last, demo.units, f[1], { ...f[1], ...last.state }, buildMaxHp(demo)[1])
  assert.deepEqual([k.sources[0].relation, k.down, k.parts[0].broken], ['effect', true, true])
  assert.deepEqual([h.to, h.damage, h.heal, h.parts[0].after], ['1001', 0, 4, 10])
})

test('路線長度、播放時間與棋盤上的數字', () => {
  const path: [number, number][] = [[1, 1], [1, 4], [3, 4]]
  assert.equal(pathLength(path), 5)
  assert.equal(walkMs(undefined), 0)
  assert.ok(walkMs(path) > walkMs([[1, 1], [1, 2]]))
  assert.ok(stepMs({ turn: 1, unit: '1', path, state: {} }) > stepMs({ turn: 1, unit: '1', state: {} }))
  assert.deepEqual([980, 10000, 26913, 105432].map(shortNumber), ['980', '1萬', '2.7萬', '11萬'])
})

test('棋子短標：同一關的敵方不重複', () => {
  each((s, label) => {
    const l = unitLabels(s.units)
    const tags = Object.keys(s.units).filter((id) => s.units[id].side === 'enemy').map((id) => l[id].tag)
    assert.equal(new Set(tags).size, tags.length, `${label}：${tags.join(' ')}`)
  })
})

test('unitLabels：同名才加編號', () => {
  const l = unitLabels(demo.units)
  assert.deepEqual([l[4001], l[4002], l[4003]], [{ name: '甲', tag: '甲' }, { name: '兵 1', tag: '兵1' }, { name: '兵 2', tag: '兵2' }])
})

test('stepAction 與 usedBounds', () => {
  const f = buildFrames(demo)
  assert.deepEqual(demo.steps.map((s, i) => stepAction(s, f[i])), ['射', '移動後待機', '待機'])
  assert.deepEqual(usedBounds(demo, f), { x0: 0, y0: 0, x1: 5, y1: 4 })
})

test('連結帶難度、關卡與分頁，沒收錄的關卡退回第一個有收錄的', () => {
  const e = index.find((x) => x.season === 'raid-19')!
  assert.equal(raidGuidePath(e, 2), '/raids/raid-19?d=d4&replay=2')
  assert.equal(raidGuidePath(e), '/raids/raid-19?d=d4&replay=1')
  assert.equal(raidGuidePath(e, 9), '/raids/raid-19?d=d4&replay=1')
  assert.equal(raidGuidePath(e, 4, 'squad'), '/raids/raid-19?d=d4&squad=4')
  assert.deepEqual(raidStageView(new URLSearchParams('d=d4&replay=2')), { group: 2, tab: 'replay' })
  assert.deepEqual(raidStageView(new URLSearchParams('squad=3')), { group: 3, tab: 'squad' })
  assert.equal(raidStageView(new URLSearchParams('d=d4&replay=x')), undefined)
})
