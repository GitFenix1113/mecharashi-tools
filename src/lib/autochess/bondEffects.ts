// 羈絆對耐久、傷害與 AP 的影響（PLAN-071）。數字取自遊戲內的羈絆說明；各屆的門檻不同，放在 seasons.ts。
// 只用來估「誰會先倒下」；影響選人的三個羈絆（射程、速度、少耗 AP）在 engine.ts 的 start()。

import type { BondLevel, ChessBond, Placement } from './types'

/** 推演有算進去的羈絆（官方編號）；前面幾個鍵和 BondTiers 對應 */
export const BOND_ID = { steel: 1, finish: 2, far: 3, dodge: 4, assault: 5, shield: 6, crit: 7, tough: 8, ramp: 9, charge: 10, haste: 11, breaker: 13, rally: 15, echo: 16, guard: 20 } as const
/** 艾米莉在場：全隊增傷，自己加倍 */
const EMILY = 11102103
const EMILY_BOND = 17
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

type Team = Pick<Placement, 'pilot' | 'star'>[]

/** 場上有幾位不同的成員；同一位放兩台只算一位 */
export const bondCount = (bond: ChessBond, team: Team) => bond.members.filter((id) => team.some((u) => u.pilot === id)).length

/** 目前湊到的等級；沒到門檻是 undefined */
export const bondLevel = (bond: ChessBond, team: Team): BondLevel | undefined => {
  const count = bondCount(bond, team)
  return bond.levels.findLast((l) => count >= l.need)
}

/** 已經啟動的羈絆，人數多的在前 */
export const activeBonds = (bonds: ChessBond[], team: Team) =>
  bonds.flatMap((bond) => { const level = bondLevel(bond, team); return level ? [{ bond, level }] : [] })
    .sort((a, b) => bondCount(b.bond, team) - bondCount(a.bond, team))

/** 集結者：耐久與傷害加多少。每位不同的成員 6%，湊滿 6 人時三星的每位再 15% */
export function rallyBonus(bond: ChessBond, team: Team): number {
  const n = bondCount(bond, team)
  if (bond.id !== BOND_ID.rally || n < 4) return 0
  return 0.06 * n + (n >= 6 ? 0.15 * bondCount(bond, team.filter((u) => u.star === 3)) : 0)
}

/** 推演與勝率沒算進去的羈絆，畫面上要寫明 */
export const notCounted = (bondId: number): string | null =>
  bondId === EMILY_BOND ? '推演只算艾米莉的加成' : (Object.values(BOND_ID) as number[]).includes(bondId) ? null : '推演沒有計入'

/** 整隊的羈絆效果，依隊員順序回傳 */
export function bondEffects(bonds: ChessBond[], tiers: BondTiers, team: Team): BondEffect[] {
  const pilots = new Set(team.map((u) => u.pilot))
  const members = new Map(bonds.map((b) => [b.id, b.members]))
  const count = (id: number) => (members.get(id) ?? []).filter((p) => pilots.has(p)).length
  const has = (id: number, pilot: number) => !!members.get(id)?.includes(pilot)
  const n = Object.fromEntries(Object.entries(BOND_ID).map(([k, id]) => [k, count(id)])) as Record<keyof typeof BOND_ID, number>
  const rallyBond = bonds.find((b) => b.id === BOND_ID.rally), rallied = rallyBond ? rallyBonus(rallyBond, team) : 0
  const emily = team.some((u) => u.pilot === EMILY)

  return team.map(({ pilot }) => {
    const mine = (k: keyof typeof BOND_ID) => (has(BOND_ID[k], pilot) ? n[k] : 0)
    const rally = has(BOND_ID.rally, pilot) ? rallied : 0
    const steel = tier(n.steel, 0, tiers.steel) * (has(BOND_ID.steel, pilot) ? 2 : 1)
    const dodge = tier(n.dodge, 0, tiers.dodge) * (has(BOND_ID.dodge, pilot) ? 2 : 1)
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
