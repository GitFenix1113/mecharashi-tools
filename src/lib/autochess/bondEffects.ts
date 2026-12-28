// 羈絆對耐久、傷害與 AP 的影響（PLAN-071）。數字取自遊戲內的羈絆說明；各屆的門檻不同，放在 seasons.ts。
// 只用來估「誰會先倒下」；影響選人的三個羈絆（射程、速度、少耗 AP）在 engine.ts 的 start()。

import type { ChessBond, Placement } from './types'

const ID = { steel: 1, finish: 2, far: 3, dodge: 4, assault: 5, shield: 6, crit: 7, tough: 8, ramp: 9, charge: 10, haste: 11, breaker: 13, rally: 15, echo: 16, guard: 20 } as const
/** 艾米莉在場：全隊增傷，自己加倍 */
const EMILY = 11102103
/** 單位本身約有 8% 的耐久加成，羈絆的百分比和它相加而不是相乘 */
const INNATE_HP = 1.08

export interface BondEffect {
  /** 耐久倍率 */
  hp: number
  /** 開場護盾：各部位耐久的比例 */
  shield: number
  /** 固定的傷害提升（互相加總） */
  deal: number
  /** 蓄勢：每過一回合再加 */
  ramp: number
  /** 攻堅：目標耐久比例比自己高時加 */
  assault: number
  /** 先機：目標速度比自己低時加 */
  hunt: number
  /** 遠火：每一格加 */
  perCell: number
  /** 終結：目標軀幹每少兩成，平均多出的傷害 */
  finish: number
  /** 強擊：暴擊平均多出的傷害 */
  crit: number
  /** 破構：普通攻擊的倍率 */
  basic: number
  /** 迴響：技能的倍率 */
  skill: number
  /** 受到傷害的倍率（韌甲、疾影的平均閃避） */
  take: number
  /** 堅守：軀幹低於 below 時，受到傷害乘 take */
  guard: { below: number; take: number } | null
  /** 續能：額外回 AP 的回合間隔，0 ⇒ 沒有 */
  charge: number
}

/** 湊滿幾人、加多少（由少到多） */
export type Tiers<T = number> = readonly (readonly [need: number, value: T])[]
/** 一屆的羈絆數值。集結者與艾米莉的算法特別，寫在下面的函式裡。 */
export interface BondTiers extends Record<'steel' | 'finish' | 'far' | 'dodge' | 'assault' | 'shield' | 'crit' | 'tough' | 'ramp' | 'charge' | 'haste' | 'breaker' | 'echo', Tiers> {
  guard: Tiers<NonNullable<BondEffect['guard']>>
}

/** 依人數取階，沒到門檻是 none */
const tier = <T>(count: number, none: T, steps: Tiers<T>) => steps.reduce((value, [need, v]) => (count >= need ? v : value), none)

/** 整隊的羈絆效果，依隊員順序回傳 */
export function bondEffects(bonds: ChessBond[], tiers: BondTiers, team: Pick<Placement, 'pilot' | 'star'>[]): BondEffect[] {
  const pilots = new Set(team.map((u) => u.pilot))
  const members = new Map(bonds.map((b) => [b.id, b.members]))
  const count = (id: number) => (members.get(id) ?? []).filter((p) => pilots.has(p)).length
  const has = (id: number, pilot: number) => !!members.get(id)?.includes(pilot)
  const n = Object.fromEntries(Object.entries(ID).map(([k, id]) => [k, count(id)])) as Record<keyof typeof ID, number>
  const rallied = team.filter((u) => u.star === 3 && has(ID.rally, u.pilot)).length
  const emily = team.some((u) => u.pilot === EMILY)

  return team.map(({ pilot }) => {
    const mine = (k: keyof typeof ID) => (has(ID[k], pilot) ? n[k] : 0)
    const rally = mine('rally') >= 4 ? 0.06 * n.rally + (n.rally >= 6 ? 0.15 * rallied : 0) : 0
    const steel = tier(n.steel, 0, tiers.steel) * (has(ID.steel, pilot) ? 2 : 1)
    const dodge = tier(n.dodge, 0, tiers.dodge) * (has(ID.dodge, pilot) ? 2 : 1)
    return {
      hp: 1 + (rally + steel) / INNATE_HP,
      shield: tier(n.shield, 0, tiers.shield),
      deal: rally + (emily ? (pilot === EMILY ? 0.12 : 0.06) : 0),
      ramp: tier(mine('ramp'), 0, tiers.ramp),
      assault: tier(mine('assault'), 0, tiers.assault),
      hunt: tier(n.haste, 0, tiers.haste),
      perCell: tier(mine('far'), 0, tiers.far),
      finish: tier(mine('finish'), 0, tiers.finish),
      crit: tier(mine('crit'), 0, tiers.crit),
      basic: 1 + tier(mine('breaker'), 0, tiers.breaker),
      skill: 1 + tier(mine('echo'), 0, tiers.echo),
      take: tier(n.tough, 1, tiers.tough) * (1 - dodge),
      guard: tier<BondEffect['guard']>(mine('guard'), null, tiers.guard),
      charge: tier(n.charge, 0, tiers.charge),
    }
  })
}
