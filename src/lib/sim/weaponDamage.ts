// ─── 一把武器的「開場」與「疊滿」（PLAN-065-D B-4）──────────────────────────────
//
// 傷害模式一次只算一把武器，兩種戰況：照目前填的（沒填就是剛開場），以及能疊的層數與狀態全部到上限。
// 能疊哪些要引擎算過開場才知道（回應的 switches），所以第一次分兩個請求；
// 之後拿上次疊的內容先猜，猜中就一個請求算完兩種，沒猜中再補算。
// 算起來比較重的（isHeavy）一律分兩個請求，單一請求才不會太大。
//
// 什麼時候送、先送哪把在 damageScheduler.ts。純函式，送出由參數傳入，可單測（npm test）。

import type { ActionSpecV1, SimLoadoutV1, SimRequestV1, SimResponseV1, SimResultV1, SimScenarioV1, SimTargetV1 } from './contract.ts'
import { openSwitches } from './situation.ts'

/** 除了出手的武器以外，會影響結果的所有條件。 */
export interface DamageConditions {
  loadout: SimLoadoutV1
  target: SimTargetV1
  scenario: SimScenarioV1
}

/** 用哪把武器、哪個技能出手。 */
export type WeaponAction = Pick<ActionSpecV1, 'weaponKey' | 'skill'>

export interface WeaponDamage {
  /** 照目前的戰況 */
  opening: SimResultV1
  /** 能疊的都疊滿；沒有東西可以疊，或還沒算完時沒有 */
  stacked?: SimResultV1
  /** false＝疊滿還在算 */
  complete: boolean
  /** 算這兩個結果時送的戰況；明細要寫「照幾層算的」，不能拿玩家後來改的值來寫 */
  given: { opening: Stacks; stacked?: Stacks }
}

export type Stacks = SimScenarioV1['switches']

/** 疊滿之後有時會多出原本沒有的層數要疊，要再疊一次；最多疊幾輪。沒疊到穩定的話，下次永遠猜不中。 */
const MAX_ROUNDS = 3

/** 這個結果列出的層數與狀態全部到上限；距離、耐久、靠運氣的不動（和戰況欄的「疊滿」同一套，見 fillStacks）。 */
export function fullStacks(result: SimResultV1): Stacks {
  const out: Stacks = {}
  for (const s of openSwitches(result)) {
    if (s.tier === 'T2b') out[s.id] = true
    else if (s.tier === 'T2c' && s.max !== undefined) out[s.id] = s.max
  }
  return out
}

/** 工作量到多少就把開場與疊滿分開送。只打一段、沒有靠運氣的才合成一個；再低（一律分開）幾乎沒有更輕，請求卻多很多。 */
const SPLIT_WORK = 2

/** 從回應粗估這一筆有多少要算；只用來決定分不分開送。 */
function workOf({ L0, switches }: SimResultV1): number {
  const luck = switches.filter((s) => s.tier === 'T1b').length
  const segments = L0?.segments ?? []
  const also = segments.reduce((n, s) => n + Math.max(0, (s.volleys?.filter((v) => v.kind !== 'splash').length ?? 1) - 1), 0) // 主攻擊的另一把、追加的幾輪也要各算一份
  return (1 + luck) * (segments.length + also + (L0?.again?.mean === undefined ? 0 : 1))
}

/** 這把武器下次要不要分兩個請求。 */
export const isHeavy = (results: ReadonlyArray<SimResultV1 | undefined>): boolean => results.some((r) => r && workOf(r) >= SPLIT_WORK)

const sameStacks = (a: Stacks, b: Stacks): boolean => {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k])
}

/**
 * 一把武器的請求，每種戰況一筆；null＝照目前的戰況。
 * 只要出手那把武器的面板：其他武器的面板畫面用不到，不要它後端省很多工。
 */
export function weaponRequest({ loadout, target, scenario }: DamageConditions, action: WeaponAction, cases: ReadonlyArray<Stacks | null>): SimRequestV1 {
  return {
    v: 1,
    locale: 'zh-TW',
    mode: 'single',
    loadouts: [loadout],
    targets: [target],
    scenarios: cases.map((stacks) => (stacks ? { ...scenario, switches: { ...scenario.switches, ...stacks } } : scenario)),
    jobs: cases.map((_, s) => ({ l: 0, t: 0, s, action: { weaponKey: action.weaponKey, skill: action.skill } })),
    output: { level: 'L1', panels: 'action' },
  }
}

export interface EvaluateOptions {
  send: (req: SimRequestV1) => Promise<SimResponseV1>
  /** 上次疊滿時送的內容；拿來先猜，沒有就分兩次算 */
  guess?: Stacks
  /** 上次算起來很重（isHeavy）：猜得到也分兩個請求 */
  heavy?: boolean
  /** 開場先算完、疊滿還要再送時呼叫，畫面可以先顯示開場 */
  onOpening?: (partial: WeaponDamage) => void
}

/** 算一把武器。回傳的 stacks 是這次疊了什麼，留給下一次猜；沒有東西可以疊時是空的。 */
export async function evaluateWeapon(cond: DamageConditions, action: WeaponAction, { send, guess, heavy, onOpening }: EvaluateOptions): Promise<{ damage: WeaponDamage; stacks: Stacks }> {
  const first = await send(weaponRequest(cond, action, guess && !heavy ? [null, guess] : [null]))
  const opening = first.results[0]
  const base = fullStacks(opening)
  const { switches } = cond.scenario
  const partial: WeaponDamage = { opening, complete: false, given: { opening: switches } }
  if (!opening.L0 || Object.keys(base).length === 0) return { damage: { ...partial, complete: true }, stacks: {} }

  const done = (stacked: SimResultV1, stacks: Stacks) => ({
    damage: { opening, stacked, complete: true, given: { opening: switches, stacked: { ...switches, ...stacks } } }, stacks,
  })
  const guessed = first.results[1]
  // 要和「這次列出來的」完全一樣才算猜中：多一項少一項都從頭疊，同樣的條件才會永遠是同樣的結果
  if (guess && guessed && sameStacks(guess, { ...base, ...fullStacks(guessed) })) return done(guessed, guess)

  onOpening?.(partial)
  // 分開送的：猜的內容蓋得住這次列出來的，就直接拿它當第一輪；沒猜中照樣從頭疊
  if (guess && heavy && Object.keys(base).every((k) => guess[k] === base[k])) {
    const tried = (await send(weaponRequest(cond, action, [guess]))).results[0]
    if (sameStacks(guess, { ...base, ...fullStacks(tried) })) return done(tried, guess)
  }
  let used = base
  for (let round = 1; ; round++) {
    const stacked = (await send(weaponRequest(cond, action, [used]))).results[0]
    const need = { ...base, ...fullStacks(stacked) }
    if (round >= MAX_ROUNDS || sameStacks(used, need)) return done(stacked, used)
    used = need
  }
}
