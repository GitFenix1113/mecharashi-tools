// 爭鋒戰局的 AI 規則（PLAN-071）：可到達範圍、選人、鎖定、出手順序。純函式，不碰畫面。
//
// ⚠ 順序就是規則：範圍一律「x 小到大、再 y 小到大」列舉，同分時留先列到的那一個，
//   所以同距離會選左邊的。改寫迴圈順序會改變結果，改完要跑 autochess.test.ts。
// 傷害只用簡化代表值推估「誰可能先倒下」，不是遊戲公式，也不拿來顯示。

import { bondEffects, type BondTiers } from './bondEffects.ts'
import type { ChessData, ChessSkill, Decision, Hp, Placement, Side, Unit } from './types'

export const BOARD_W = 8
export const BOARD_H = 10
/**
 * 站得到的最下面一列。遊戲的場地是 8×8，但座標從 2 開始：0、1 是場邊與備戰席，機體走不進去
 * （170 場紀錄沒有任何一台進去過）。範圍攻擊的落點可以落在那裡，所以 area() 不擋、只擋移動。
 */
export const FLOOR = 2
/** 可以佈陣的列（含頭尾） */
export const ZONE: Record<Side, [number, number]> = { ally: [2, 4], enemy: [7, 9] }

export const cellOf = (x: number, y: number) => x + y * BOARD_W
export const xOf = (cell: number) => cell % BOARD_W
export const yOf = (cell: number) => Math.floor(cell / BOARD_W)
export const distance = (a: number, b: number) => Math.abs(xOf(a) - xOf(b)) + Math.abs(yOf(a) - yOf(b))
export const inZone = (side: Side, cell: number) => yOf(cell) >= ZONE[side][0] && yOf(cell) <= ZONE[side][1]

/** 走路展開的順序：上、右、下、左 */
const STEPS = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const
/** 武器種類 → 反擊射程（亞瑟選人用） */
const COUNTER: Record<number, number> = { 1: 1, 2: 1, 4: 1, 16: 3, 32: 3, 64: 2, 128: 4, 256: 4, 524288: 1, 1048576: 1 }
/** 連射：放完之後追加的技能與次數 */
const FOLLOW: Record<number, [skill: number, times: number]> = { 76211: [76212, 1], 76311: [76312, 1], 76411: [76412, 2] }
const ATTACK = new Set([1, 4, 5, 8, 9, 13])
const REPAIR = new Set([2, 3])
/**
 * 一次攻擊打掉多少耐久（攻擊力的倍數，軀幹、左臂、右臂、腿部），每次隨機抽一組。
 * 刻意不分招式：拿實戰核對過，分招式不會比較準，準不準看的是耐久與羈絆。
 */
const HITS = [[0.6, 0.2, 0.2, 0.2], [0.9, 0.2, 0.2, 0.2], [1.3, 0.3, 0.3, 0.3]]
/** 一次修理補回多少（攻擊力的倍數） */
const REPAIRS = [0.5, 0.8, 1]
/** 洛莎·審判的多向殲擊 */
const SCATTER = 7031
/** 衝撞：兩隻手都斷了才用 */
const RAM = 7111
/** 有特殊規則的機師（官方編號，各屆相同） */
const NAOMI = 11103106, ARTHUR = 11103127, BELLA = 11102110, HONG = 11103110
/** area() 與 line() 會算的範圍形狀 */
const KNOWN_FORM = /^(SingleGridOrSelf|Dir|All|(Rhombus|Square|Cross|Line)\d+|RingRhombus\d+to\d+)$/

type Loadout = [skill: number, slot: number, cost: number]
interface Candidate { cell: number; steps: number; skill: number; slot: number; cost: number; grid: number; on?: Unit; affected: Unit[] }

export interface Battle { turn: number; units: Unit[] }
export interface Action { actor: Unit; from: number; to: number; decision: Decision; downed: Unit[]; follow: boolean }

const alive = (u: Unit) => u.hp[0] > 0
const total = (hp: Hp) => hp[0] + hp[1] + hp[2] + hp[3]
/** 耐久比例（萬分比） */
const ratio = (u: Unit) => Math.floor((total(u.hp) * 10000) / Math.max(1, total(u.maxHp)))
const inside = (x: number, y: number) => x >= 0 && x < BOARD_W && y >= 0 && y < BOARD_H

function maxBy<T>(list: T[], score: (x: T) => number): T[] {
  let best = -Infinity
  for (const x of list) best = Math.max(best, score(x))
  return list.filter((x) => score(x) === best)
}
const minBy = <T>(list: T[], score: (x: T) => number) => maxBy(list, (x) => -score(x))

const areaCache = new Map<string, number[]>()
/** 範圍形狀包含哪些格子。bonus＝射程加成。 */
function area(form: string, cell: number, bonus = 0): number[] {
  if (form === 'SingleGridOrSelf') return [cell]
  const key = `${form}|${cell}|${bonus}`
  const hit = areaCache.get(key)
  if (hit) return hit
  const X = xOf(cell), Y = yOf(cell), out: number[] = []
  if (form === 'Dir') {
    for (const [a, b] of STEPS) if (inside(X + a, Y + b)) out.push(cellOf(X + a, Y + b))
  } else {
    const m = /^(Rhombus|RingRhombus|Square|Cross)(\d+)(?:to(\d+))?$/.exec(form)
    const ring = m?.[1] === 'RingRhombus'
    const lo = ring ? Number(m[2]) : 0, hi = m ? Number(ring ? m[3] : m[2]) + bonus : 0
    for (let x = 0; x < BOARD_W; x++) for (let y = 0; y < BOARD_H; y++) {
      const dx = Math.abs(x - X), dy = Math.abs(y - Y), d = dx + dy
      const ok = form === 'All' || (!!m && (m[1] === 'Square' ? Math.max(dx, dy) <= hi : m[1] === 'Cross' ? (dx === 0 || dy === 0) && d <= hi : d >= lo && d <= hi))
      if (ok) out.push(cellOf(x, y))
    }
  }
  areaCache.set(key, out)
  return out
}
/** 直線範圍：從 from 往 to 的方向延伸 */
function line(form: string, from: number, to: number): number[] {
  const dx = xOf(to) - xOf(from), dy = yOf(to) - yOf(from), out: number[] = []
  for (let k = 1; k <= Number(form.slice(4)); k++) {
    const x = xOf(from) + dx * k, y = yOf(from) + dy * k
    if (inside(x, y)) out.push(cellOf(x, y))
  }
  return out
}

/** 走得到的格子與步數；敵人擋路，隊友可以穿過但不能停 */
function reach(start: number, move: number, block: Set<number>, occupied: Set<number>): [cell: number, steps: number][] {
  const steps = new Map([[start, 0]])
  for (const [c, n] of steps) {
    if (n + 1 > move) continue
    for (const [a, b] of STEPS) {
      const x = xOf(c) + a, y = yOf(c) + b, next = cellOf(x, y)
      if (inside(x, y) && y >= FLOOR && !steps.has(next) && !block.has(next)) steps.set(next, n + 1)
    }
  }
  return [...steps].filter(([c]) => c === start || !occupied.has(c))
}

/** 可重現的亂數：同一個種子每次結果都一樣 */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type ChessEngine = ReturnType<typeof createEngine>

export function createEngine(data: ChessData, tiers: BondTiers) {
  // 新一屆常有新的範圍形狀。算不出來的招式會變成「打不到人」、畫面上看不出錯，所以在這裡直接擋下
  const odd = Object.values(data.skills).filter((s) => !KNOWN_FORM.test(s.sel) || !KNOWN_FORM.test(s.eff) || !(ATTACK.has(s.cat) || REPAIR.has(s.cat)))
  if (odd.length) throw new Error(`引擎還不會算這些招式：${odd.map((s) => `${s.name}（類別 ${s.cat}、${s.sel} → ${s.eff}）`).join('、')}`)
  const pilots = new Map(data.units.map((u) => [u.id, u]))
  const skills = new Map<number, ChessSkill>(Object.entries(data.skills).map(([id, s]) => [Number(id), s]))
  const membersOf = (bondId: number) => data.bonds.find((b) => b.id === bondId)?.members ?? []

  const pilotOf = (u: Unit) => pilots.get(u.pilot)!
  const statOf = (u: Unit) => pilotOf(u).stars[u.star - 1]
  const speedOf = (u: Unit) => pilotOf(u).speed + u.haste
  const moveOf = (u: Unit) => (u.rooted ? 0 : u.moveLeft ?? (u.hp[3] <= 0 ? 1 : pilotOf(u).move))
  const counterOf = (u: Unit) => {
    if (u.vehicle) return 0
    const r = Math.max(0, ...statOf(u).weapons.map(([, , , type]) => COUNTER[type] ?? 0))
    return r > 1 && u.far ? r + 1 : r
  }

  /** 現在放得出來的招式（含普攻） */
  function usable(u: Unit): Loadout[] {
    const stat = statOf(u), L = u.hp[1] > 0, R = u.hp[2] > 0
    const blocked = (u.weaponBlocked ? 38 : 0) | (u.commandBlocked ? 572 : 0)
    const armless = L && R ? 0 : 73730
    const works = (slot: number, two: number) => (two ? L || R : slot === 0 || slot === 2 ? L : slot === 1 || slot === 3 ? R : true)
    const out: Loadout[] = []
    for (const [slot, basic, two] of stat.weapons) {
      if (!works(slot, two)) continue
      const id = basic !== 7011 ? basic : u.pilot === NAOMI && L && R ? 450321 : u.pilot === ARTHUR ? 450351 : basic
      const s = skills.get(id)
      if (s && !(s.grp & blocked)) out.push([id, two && !R ? 0 : slot, 0])
    }
    if (!L && !R && !stat.weapons.some(([slot]) => slot === 4)) out.push([RAM, 9, 0])
    for (const [id, type, ap, needsWeapon] of stat.mains) {
      const s = skills.get(id)!, cost = Math.max(1, ap - (u.cheap ? 1 : 0))
      if (u.ap < cost || s.grp & (armless | blocked)) continue
      const slots = s.cat === 2 || s.cat === 3 ? [6] : stat.weapons.filter(([slot, , two, t]) => works(slot, two) && t & (type || -1)).map(([slot]) => slot)
      if (type && !slots.length && needsWeapon) continue
      for (const slot of slots.length ? slots : [11]) out.push([id, slot, cost])
    }
    return out
  }

  /** 這台現在輪到的話會怎麼做。again＝連射追加的技能。 */
  function decide(units: Unit[], me: Unit, again?: number): Decision {
    const live = units.filter(alive), foes = live.filter((u) => u.side !== me.side), here = me.cell
    const at = new Map(live.map((u) => [u.cell, u]))
    const isFoe = (u?: Unit): u is Unit => !!u && u.side !== me.side
    const block = new Set(me.pilot === HONG ? [] : foes.map((u) => u.cell))
    const cells = reach(here, moveOf(me), block, new Set(live.filter((u) => u !== me).map((u) => u.cell)))
    const kit: Loadout[] = again ? [[again, 1, 0]] : usable(me)
    const mode = me.vehicle ? 1 : pilotOf(me).ai
    const S = (id: number) => skills.get(id)!
    let lock = me.lock ? live.find((u) => u.key === me.lock && isFoe(u)) : undefined
    const hadLock = !!lock

    const candidates = (from: Loadout[]): Candidate[] => {
      const out: Candidate[] = []
      for (const [cell, steps] of cells) for (const [skill, slot, cost] of from) {
        const s = S(skill)
        const bonus = me.far && (s.cat === 1 || s.cat === 4) && s.sel !== 'Dir' && !s.sel.startsWith('Single') ? 1 : 0
        // 移動之後的盤面：自己在新格子上，原本那格空出來
        const after = (c: number) => (c === cell ? me : c === here ? undefined : at.get(c))
        for (const grid of area(s.sel, cell, bonus)) {
          if (s.cat === 9 && grid === cell) continue
          let on = at.get(grid)
          if (s.selFor === 1 && (!isFoe(on) || on.hidden)) continue
          if (s.selFor === 2) {
            on = after(grid)
            if (!on || on.side !== me.side) continue
          }
          const affected = s.eff.startsWith('Line') ? line(s.eff, cell, grid).map(after).filter(isFoe)
            : s.eff === 'All' ? foes.filter((u) => !u.hidden)
            : area(s.eff, grid).map(after).filter((u): u is Unit => !!u && (s.effFor === 2) === (u.side === me.side))
          if (affected.length) out.push({ cell, steps, skill, slot, cost, grid, on, affected })
        }
      }
      return out
    }
    const hurt = (u: Unit) => ratio(u) < 6500 || u.hp[1] <= 0 || u.hp[2] <= 0 || u.hp[3] <= 0
    const repair = (from: Loadout[]): Candidate | undefined => {
      let list = candidates(from).filter((c) => c.affected.some(hurt))
      if (S(from[0][0]).cat === 2) list = minBy(list, (c) => Math.floor(ratio(c.affected[0]) / 100))
      else list = maxBy(list, (c) => c.affected.filter((u) => total(u.hp) < total(u.maxHp)).length)
      return minBy(list, (c) => c.steps)[0]
    }
    const pick = (kind: Decision['kind'], c: Candidate, extra?: Partial<Decision>): Decision => ({
      kind, move: c.cell, skill: c.skill, slot: c.slot, cost: c.cost, grid: c.grid, target: isFoe(c.on) ? c.on : undefined,
      affected: c.skill === SCATTER ? [...c.affected, ...scattered(c)] : c.affected, ...extra,
    })
    /** 多向殲擊只挑一台當目標，但射程內的其他敵人也會挨打，最多一共 4 台 */
    const scattered = (c: Candidate) => {
      const range = 4 + (me.far ? 1 : 0), away = (u: Unit) => distance(u.cell, c.cell)
      return foes.filter((u) => !u.hidden && !c.affected.includes(u) && away(u) <= range).sort((a, b) => away(a) - away(b)).slice(0, 3)
    }

    // 一、鎖定中的目標還打得到就繼續打它（修理的優先度更高時先修）
    if (mode && lock) {
      const list = candidates(kit.filter(([id]) => ATTACK.has(S(id).cat))).filter((c) => c.on === lock && c.affected.includes(lock!))
      if (list.length) {
        const top = Math.max(...list.map((c) => S(c.skill).pri))
        const repairs = kit.filter(([id]) => (S(id).cat === 2 || S(id).cat === 3) && S(id).pri > top)
        if (!repairs.length || !repair(repairs)) {
          list.sort((a, b) => Number(a.cell !== here) - Number(b.cell !== here) || S(b.skill).pri - S(a.skill).pri || a.steps - b.steps || a.skill * 16 + a.slot - (b.skill * 16 + b.slot))
          return pick('lock', list[0])
        }
      } else lock = undefined
    }
    const lost = hadLock && !lock

    // 二、依優先度一組一組看招式，有得放就決定
    for (const pri of [...new Set(kit.map(([id]) => S(id).pri))].sort((a, b) => b - a)) {
      const group = kit.filter(([id]) => S(id).pri === pri), cat = S(group[0][0]).cat
      if (cat === 2 || cat === 3) {
        const c = repair(group)
        if (c) return pick('heal', c, { lost })
        continue
      }
      let list = candidates(group)
      if (!list.length) continue
      let kind: Decision['kind'] = 'single', extra: Partial<Decision> = { lost }
      if (cat === 4) {
        kind = 'aoe'
        list = maxBy(list, (c) => c.affected.length)
      } else if (mode) {
        const same = lock ? list.filter((c) => c.on === lock) : []
        if (same.length) {
          kind = 'lock'
          list = same
        } else {
          // 距離從「移動前」的位置算；同距離留先列到的（x 小、再 y 小）
          const seen = new Map<Unit, number>()
          for (const c of list) if (c.on && !seen.has(c.on)) seen.set(c.on, distance(here, c.on.cell))
          if (seen.size) {
            const best = mode === 1 ? Math.min(...seen.values()) : Math.max(...seen.values())
            const tied = [...seen].filter(([, d]) => d === best)
            kind = mode === 1 ? 'near' : 'far'
            extra = { lost, tie: tied.length, pool: [...seen].filter(([u]) => isFoe(u)).map(([unit, d]) => ({ unit, distance: d })) }
            list = list.filter((c) => c.on === tied[0][0])
          }
          const still = list.filter((c) => c.cell === here)
          if (still.length) list = still
        }
      } else {
        // 亞瑟：每次重選。先看快倒的、沒手的，再挑反擊射程最長、耐久比例最低
        kind = 'weak'
        for (const test of [(u: Unit) => (u.hp[0] * 10000) / u.maxHp[0] < 3000, (u: Unit) => u.hp[1] <= 0 && u.hp[2] <= 0]) {
          const some = list.filter((c) => test(c.on!))
          if (some.length) list = some
        }
        list = maxBy(list, (c) => counterOf(c.on!))
        list = minBy(list, (c) => Math.floor(ratio(c.on!) / 100))
      }
      list = minBy(maxBy(list, (c) => S(c.skill).ap), (c) => c.steps)
      return pick(kind, list[0], extra)
    }

    // 三、打不到人：走到離最近的敵人剩餘路程最短的格子
    const left = new Map<number, number>()
    for (const foe of foes) for (const [a, b] of STEPS) {
      const x = xOf(foe.cell) + a, y = yOf(foe.cell) + b, c = cellOf(x, y)
      if (inside(x, y) && (!at.has(c) || at.get(c) === me)) left.set(c, 0)
    }
    for (const [c, n] of left) for (const [a, b] of STEPS) {
      const x = xOf(c) + a, y = yOf(c) + b, next = cellOf(x, y)
      if (inside(x, y) && !left.has(next) && !block.has(next)) left.set(next, n + 1)
    }
    const path = minBy(minBy(cells.filter(([c]) => left.has(c)), ([c]) => left.get(c)!), ([, steps]) => steps)
    return path.length ? { kind: 'walk', move: path[0][0], affected: [], lost } : { kind: 'wait', move: here, affected: [], lost }
  }

  /** 這一招的作用範圍（只有一格以上才回傳，給棋盤塗色） */
  function impactCells(d: Decision, from = d.move): number[] {
    if (!d.skill || d.grid === undefined) return []
    const { eff } = skills.get(d.skill)!
    if (eff === 'All' || eff === 'SingleGridOrSelf') return []
    return eff.startsWith('Line') ? line(eff, from, d.grid) : area(eff, d.grid)
  }

  // ─── 推演 ────────────────────────────────────────────────────────────────

  const lostParts = (u: Unit) => Number(u.hp[1] <= 0) + Number(u.hp[2] <= 0) + Number(u.hp[3] <= 0)
  /** 斷掉的部位再挨打，傷害算進軀幹 */
  function damage(u: Unit, rate: number[], atk: number) {
    const hurt = (i: number, amount: number) => {
      const blocked = Math.min(u.shield?.[i] ?? 0, amount)
      if (blocked) u.shield![i] -= blocked
      u.hp[i] = Math.round(Math.max(0, u.hp[i] - amount + blocked))
    }
    let body = rate[0] * atk
    for (let i = 1; i < 4; i++) {
      if (u.hp[i] <= 0) body += rate[i] * atk
      else hurt(i, rate[i] * atk)
    }
    hurt(0, body)
  }
  /** 羈絆讓這一下多痛或少痛幾倍 */
  function bondRate(me: Unit, from: number, foe: Unit, at: number, turn: number, basic: boolean): number {
    const a = me.bond, d = foe.bond, left = (u: Unit) => u.hp[0] / u.maxHp[0]
    let rate = 1
    if (a) {
      rate += a.deal + a.ramp * (turn - 1) + a.perCell * distance(from, at)
      if (left(foe) > left(me)) rate += a.assault
      if (speedOf(foe) < speedOf(me)) rate += a.hunt
      rate *= (1 + a.finish * Math.floor((1 - left(foe)) * 5)) * (1 + a.crit) * (basic ? a.basic : a.skill)
    }
    if (d) rate *= d.take * (d.guard && left(foe) < d.guard.below ? d.guard.take : 1)
    return rate
  }
  function mend(u: Unit, amount: number) {
    for (const i of [1, 2, 3, 0]) {
      const add = Math.min(u.maxHp[i] - u.hp[i], amount)
      if (add > 0) {
        u.hp[i] = Math.round(u.hp[i] + add)
        amount -= add
      }
    }
  }
  /** 維娜的拉拽：近似成「往施放的格子收攏」 */
  function pull(units: Unit[], grid: number, targets: Unit[]) {
    for (const u of targets) {
      const taken = new Set(units.filter((v) => alive(v) && v !== u).map((v) => v.cell))
      for (let c = FLOOR * BOARD_W, best = distance(u.cell, grid); c < BOARD_W * BOARD_H; c++) {
        if (!taken.has(c) && distance(c, grid) < best) {
          best = distance(c, grid)
          u.cell = c
        }
      }
    }
  }

  function apply(battle: Battle, me: Unit, decision: Decision, random: () => number, follow: boolean): Action {
    const from = me.cell, wasHit = new Set<Unit>(), downed: Unit[] = []
    me.cell = decision.move
    if (decision.skill) {
      const s = skills.get(decision.skill)!, atk = statOf(me).atk
      const roll = <T>(list: T[]) => list[Math.floor(random() * list.length)]
      if (REPAIR.has(s.cat)) for (const u of decision.affected) mend(u, roll(REPAIRS) * atk)
      else {
        if (s.cat === 9) pull(battle.units, decision.grid!, decision.affected)
        const weak = 1 - 0.15 * lostParts(me)
        for (const u of decision.affected) {
          damage(u, roll(HITS), atk * weak * (1 + 0.15 * lostParts(u)) * bondRate(me, decision.move, u, u.cell, battle.turn, !decision.cost))
          wasHit.add(u)
          if (!alive(u)) downed.push(u)
          u.ap = Math.min(pilotOf(u).ap, u.ap + 1)
        }
        if (decision.target) me.lock = decision.target.key
      }
      if (decision.cost) me.ap = Math.max(0, me.ap - decision.cost)
      else if (!follow && [1, 4, 5, 8].includes(s.cat)) me.ap = Math.min(pilotOf(me).ap, me.ap + 1)
    } else if (decision.lost) me.lock = null
    if (!follow && me.bond?.charge && (battle.turn - 1) % me.bond.charge === 0) me.ap = Math.min(pilotOf(me).ap, me.ap + 1)
    // 貝拉：行動完周圍 2 格沒有敵人就隱形，被打到或有人靠近就現形
    for (const u of battle.units) {
      if (u.pilot !== BELLA || !alive(u)) continue
      const close = battle.units.some((v) => alive(v) && v.side !== u.side && distance(v.cell, u.cell) <= 2)
      if (wasHit.has(u) || close) u.hidden = false
      else if (u === me) u.hidden = true
    }
    return { actor: me, from, to: decision.move, decision, downed, follow }
  }

  const isOver = (battle: Battle) => !(['ally', 'enemy'] as const).every((side) => battle.units.some((u) => u.side === side && alive(u)))

  /** 下一個行動的：速度高的先，同速我方先，再來是先放的先 */
  function nextActor(battle: Battle): Unit {
    if (!battle.units.some((u) => alive(u) && !u.done)) {
      battle.turn++
      for (const u of battle.units) u.done = false
    }
    return battle.units.filter((u) => alive(u) && !u.done)
      .sort((a, b) => speedOf(b) - speedOf(a) || Number(a.side === 'enemy') - Number(b.side === 'enemy') || a.order - b.order)[0]
  }

  /** 讓下一台行動一次（連射會有好幾筆）。直接改 battle。 */
  function step(battle: Battle, random: () => number): Action[] {
    const me = nextActor(battle), decision = decide(battle.units, me)
    const actions = [apply(battle, me, decision, random, false)]
    me.done = true
    const [skill, times] = FOLLOW[decision.skill ?? 0] ?? [0, 0]
    for (let i = 0; i < times && !isOver(battle); i++) {
      const more = decide(battle.units, me, skill)
      if (!more.skill) break
      actions.push(apply(battle, me, more, random, true))
    }
    return actions
  }

  /** 陣中有幾位不同的成員（同一位放兩台只算一位） */
  const bondCount = (bondId: number, team: { pilot: number }[]) => {
    const has = new Set(team.map((u) => u.pilot))
    return membersOf(bondId).filter((p) => has.has(p)).length
  }

  /** 從佈陣開局：滿耐久、AP 0、套用會影響選人的羈絆 */
  function start(placements: Placement[]): Battle {
    const units = placements.map<Unit>((p, order) => {
      const hp = pilots.get(p.pilot)!.stars[p.star - 1].hp
      return { ...p, order, hp: [...hp], maxHp: hp, ap: 0, lock: null, done: false, hidden: false, far: false, cheap: false, haste: 0 }
    })
    for (const side of ['ally', 'enemy'] as const) {
      const team = units.filter((u) => u.side === side), haste = bondCount(BOND.haste, team)
      const in_ = (bondId: number, u: Unit) => membersOf(bondId).includes(u.pilot)
      const far = bondCount(BOND.far, team) >= 2, cheap = bondCount(BOND.cheap, team) >= 6
      const effects = bondEffects(data.bonds, tiers, team)
      for (const [i, u] of team.entries()) {
        const bond = u.bond = effects[i]
        u.maxHp = u.maxHp.map((v) => Math.round(v * bond.hp)) as Hp
        u.hp = [...u.maxHp]
        if (bond.shield) u.shield = u.maxHp.map((v) => v * bond.shield) as Hp
        u.far = far && in_(BOND.far, u)
        u.cheap = cheap && in_(BOND.cheap, u)
        u.haste = haste >= 5 ? 2 : haste >= 3 ? 1 : 0
      }
    }
    return { turn: 1, units }
  }

  const clone = (b: Battle): Battle => ({ turn: b.turn, units: b.units.map((u) => ({ ...u, hp: [...u.hp], shield: u.shield && [...u.shield] })) })

  return { data, pilots, skills, decide, impactCells, step, start, clone, isOver, nextActor, bondCount, speedOf, moveOf }
}

/** 會影響「打誰、誰先動」的羈絆（官方編號）：遠火射程 +1、先機模組加速、集結者 6 人省 AP */
export const BOND = { far: 3, haste: 11, cheap: 15 } as const
