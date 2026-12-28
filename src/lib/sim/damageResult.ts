// ─── 結果列要顯示的數字與文字（PLAN-065-D C-3）──────────────────────────────────
//
// 把引擎的回應整理成玩家看得懂的幾格：一次行動、每一下、命中、暴擊、和上一次差多少、為什麼算不了。
// 只挑欄位與換說法，不做任何傷害計算。純函式，可單測（npm test）。

import type { SimResultV1, SimScenarioV1 } from './contract.ts'
import { REFIT_MAX, type GrowthMemory } from './growthMemory.ts'
import type { WeaponDamage } from './weaponDamage.ts'

export interface DamageFigures {
  /** 一次行動的傷害 */
  total: number
  /** 打中時每一下的傷害 */
  perHit: number
  /** 打幾下；有靠運氣才多打的，平均下來會有小數（到 0.1） */
  hits: number
  /** 0–1 */
  hitRate: number
  /** 0–1 */
  critRate: number
}

/** 算不出來（沒有 L0）時是 null，原因見 whyNoDamage。 */
export function figuresOf(result: SimResultV1 | undefined): DamageFigures | null {
  const L0 = result?.L0
  const seg = L0?.segments[0]
  if (!L0 || !seg) return null
  return { total: Math.round(L0.perAction.mean), perHit: Math.round(seg.perHitMean), hits: Math.round(seg.hits * 10) / 10, hitRate: seg.hitRate, critRate: seg.critRate }
}

/** 疊滿那一欄用哪個結果：沒有東西可以疊時，疊滿就是開場。還在算就是 undefined。 */
export const fullResult = (d: WeaponDamage): SimResultV1 | undefined => d.stacked ?? (d.complete ? d.opening : undefined)

export interface DamageChange {
  diff: number
  /** 變化幅度，0.129＝多 12.9%；上一次是 0 時沒有 */
  ratio?: number
}

/** 和上一次差多少；其中一邊算不出來就不比。 */
export function changeOf(now: SimResultV1 | undefined, before: SimResultV1 | undefined): DamageChange | null {
  const a = figuresOf(now)
  const b = figuresOf(before)
  if (!a || !b) return null
  const diff = a.total - b.total
  return { diff, ...(b.total > 0 && { ratio: diff / b.total }) }
}

const UNAVAILABLE: Readonly<Record<string, string>> = {
  transformSourceMissing: '這是形態自帶的武器，數值要從其他幾套裝備的武器換算；其他套還沒有裝上對得上的武器。',
  // 有幾個會攻擊的技能（彈藥全部射出、固定傷害等）引擎也回這個代碼，別寫成「不會攻擊」
  skillHasNoAttack: '這個技能不是攻擊，或還不支援計算它的傷害。',
  skillWeaponMismatch: '這個技能不能用這把武器施放。',
  skillNotOwned: '這位機師沒有帶這個技能。',
  fixedArmamentUnsupported: '還不支援計算這種武器。',
  weaponTypeUnsupported: '還不支援計算這種武器。',
  unknownWeapon: '計算用的資料還沒有收錄這把武器。',
  unknownWeaponType: '計算用的資料還沒有收錄這種武器。',
  unknownSkill: '計算用的資料還沒有收錄這個技能。',
  unknownPilot: '計算用的資料還沒有收錄這位機師。',
  unknownSuit: '計算用的資料還沒有收錄這台機甲。',
  unknownPart: '計算用的資料還沒有收錄這台機甲。',
  unknownTarget: '計算用的資料還沒有收錄這個目標。',
}

/** 為什麼沒有數字。認不得的代碼不直接寫給玩家看。 */
export function whyNoDamage(result: SimResultV1): string {
  for (const w of result.warnings) if (Object.hasOwn(UNAVAILABLE, w.code)) return UNAVAILABLE[w.code]
  return '這個組合目前還算不出來。'
}

/** 武器旁邊那一小格放得下的說法；完整原因在結果列 */
export const whyNoDamageShort = (result: SimResultV1): string =>
  result.warnings.some((w) => w.code === 'skillWeaponMismatch') ? '這招不能用' : '算不了'

/** 整個技能都不能用時，寫在技能按鈕上的提示 */
export const skillBlockText = (code: string): string => UNAVAILABLE[code] ?? '這個技能目前還算不出來。'

export interface Assumptions {
  growth: Pick<GrowthMemory, 'research' | 'refit'>
  /** 武器隨機詞條算進去幾條 */
  affixes: number
  /** 晶片、面板各填了幾項 */
  chips: number
  panel: number
  luck: Luck
}

/** 靠運氣才發生的效果，沒有逐項指定時怎麼算：照機率平均、都當作不發生、都當作發生。 */
export type Luck = SimScenarioV1['probability']
export const DEFAULT_LUCK: Luck = 'expected'
export const LUCK_TEXT: Readonly<Record<Luck, string>> = { expected: '照機率平均', never: '當作不發生', always: '當作發生' }

/**
 * 後端實際上怎麼算的：0.14 以前還不會取平均，收到 'expected' 是當作不發生，並附上 probabilityAssumed。
 * 網站和後端分開更新，畫面照這個寫才不會說錯。
 */
export const luckUsed = (asked: Luck, results: readonly SimResultV1[]): Luck =>
  asked === 'expected' && results.some((r) => r.warnings.some((w) => w.code === 'probabilityAssumed')) ? 'never' : asked

/** 這些數字是在什麼假設下算的；固定寫在結果旁邊。 */
export function assumptionText({ growth: { research, refit }, affixes, chips, panel, luck }: Assumptions): string {
  const { normal, advanced } = refit
  const maxed = normal === REFIT_MAX.normal && advanced === REFIT_MAX.advanced
  const text = [
    research === 'full' ? '科研全滿' : '沒有科研',
    (maxed ? '改裝全滿' : normal === 0 && advanced === 0 ? '沒有改裝' : `一般改裝 ${normal} 階、進階改裝 ${advanced} 階`)
      + (advanced === 0 ? '' : affixes > 0 ? `（隨機詞條已填 ${affixes} 條）` : '（不含隨機詞條）'),
    chips > 0 ? `晶片已填 ${chips} 項` : '沒有晶片',
    ...(panel > 0 ? [`面板改用你填的 ${panel} 項`] : []),
  ].join('、')
  return `只算主攻擊，追擊、再攻擊、協力攻擊等另外打的不在內。以${text}計算；靠運氣的效果沒有指定的${LUCK_TEXT[luck]}。`
}
