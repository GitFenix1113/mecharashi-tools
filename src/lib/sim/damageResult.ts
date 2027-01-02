// ─── 結果列要顯示的數字與文字（PLAN-065-D C-3）──────────────────────────────────
//
// 把引擎的回應整理成玩家看得懂的幾格：一次行動、每一下、命中、暴擊、和上一次差多少、為什麼算不了。
// 只挑欄位與換說法，不做任何傷害計算。純函式，可單測（npm test）。

import type { ActionSpecV1, SimResultV1, SimScenarioV1, SimSegmentV1, SourceRef } from './contract.ts'
import { REFIT_MAX, type GrowthMemory } from './growthMemory.ts'
import type { WeaponDamage } from './weaponDamage.ts'

/** 攻擊段的名稱；認不得的照原樣寫 */
export const STAGE_TEXT: Readonly<Record<string, string>> = { first: '主攻擊', combo: '連續攻擊', pursuit: '追擊', cast: '接著放的招', link: '協力攻擊', counter: '反擊' }

/** 不是自己主動出手的兩種攻擊；每把武器都能問，沒有的武器後端會說。 */
export const REACTIONS = ['link', 'counter'] as const
export type Reaction = (typeof REACTIONS)[number]
export const reactionOf = (skill: ActionSpecV1['skill'] | undefined): Reaction | undefined => REACTIONS.find((r) => r === skill)
/** 網站和後端分開更新：後端是不是 0.x 以後的版本。還不知道版本時當作不是。 */
const since = (engine: string | undefined, x: number): boolean => {
  const [major, minor] = (engine ?? '').split('.').map(Number)
  return major > 0 || minor >= x
}
/** 後端會不會算協力與反擊：0.24 以前不收這兩種出手方式，整個請求會失敗，所以不列出來。 */
export const knowsReactions = (engine: string | undefined): boolean => since(engine, 25)
/** 後端會不會把打完接著放的招算進一次行動。 */
export const knowsCasts = (engine: string | undefined): boolean => since(engine, 26)

export interface DamageFigures {
  /** 一次行動的傷害：主攻擊加上平均起來的追擊、連續攻擊、接著放的招 */
  total: number
  /** 主攻擊打中時每一下的傷害；以下到暴擊率都只看主攻擊 */
  perHit: number
  /** 武器共打幾下；有靠運氣才多打的，平均下來會有小數（到 0.1） */
  hits: number
  /** 打中之後另外附帶固定傷害（濺射到旁邊的部位、武器或元件補的）：不算在 perHit 與 hits 裡，但在 total 裡 */
  splash: boolean
  /** 0–1 */
  hitRate: number
  /** 0–1 */
  critRate: number
  /** 打完接著打的，照機率平均後有多少（已經算在 total 裡）；沒有時是 null */
  follow: { name: string; mean: number } | null
  /** 可以再攻擊：機率（0＝條件還沒成立）與再打一次的傷害（不在 total 裡）；沒有時是 null */
  again: { prob: number; mean?: number } | null
  /** 另外還會扣固定傷害：不在 total、perHit 裡，內容見 fixedRows */
  fixed: boolean
}

const tenth = (n: number): number => Math.round(n * 10) / 10

/** 算不出來（沒有 L0）時是 null，原因見 whyNoDamage。 */
export function figuresOf(result: SimResultV1 | undefined): DamageFigures | null {
  const L0 = result?.L0
  const seg = L0?.segments[0]
  if (!L0 || !seg) return null
  const more = L0.segments.slice(1).filter((s) => s.occurProb > 0)
  return {
    total: Math.round(L0.perAction.mean), perHit: Math.round(seg.perHitMean), hits: tenth(seg.hits), splash: !!seg.volleys?.some((v) => v.kind === 'splash'), hitRate: seg.hitRate, critRate: seg.critRate,
    // 用總數去減，兩格加起來才會剛好；各段的機率是取整過的，自己乘會差一點
    follow: more.length ? { name: [...new Set(more.map((s) => STAGE_TEXT[s.stage] ?? s.stage))].join('、'), mean: Math.max(0, Math.round(L0.perAction.mean) - Math.round(seg.expected)) } : null,
    again: L0.again ? { prob: L0.again.occurProb, ...(L0.again.mean !== undefined && { mean: Math.round(L0.again.mean) }) } : null,
    fixed: fixedRows(result).length > 0,
  }
}

/** 另外扣的固定傷害什麼時候扣 */
export const FIXED_WHEN: Readonly<Record<string, string>> = { before: '打之前先扣', after: '整招結束後才扣' }

export interface FixedRow {
  /** 什麼時候扣、會不會發生、扣目標幾個部位 */
  text: string
  /** 有發生時，目標合計扣多少 */
  target: number
  /** 自己也會扣時，自己合計扣多少 */
  self?: number
  src: SourceRef
}

/** 另外扣的固定傷害，一筆一列；後端還不會算、或這招沒有時是空的。只列出來，不加進任何一個數字。 */
export function fixedRows(result: SimResultV1 | undefined): FixedRow[] {
  return (result?.L0?.fixed ?? []).map(({ when, occurProb, parts, expected, self, src }) => ({
    text: [FIXED_WHEN[when] ?? '另外扣', occurProb < 1 ? `${Math.round(occurProb * 100)}% 會發生` : '每次都會', `目標 ${parts} 個部位合計`].join('・'),
    target: Math.round(expected),
    ...(self !== undefined && { self: Math.round(self) }),
    src,
  }))
}

/** 主攻擊拆開來的每一份是哪一種；認不得的照原樣寫 */
export const VOLLEY_TEXT: Readonly<Record<string, string>> = { strike: '武器', echo: '追加', splash: '附帶傷害' }

export interface VolleyRow {
  label: string
  /** 共幾下、每下多少 */
  text: string
  expected: number
}

/** 主攻擊不只打一輪時，拆開來的每一份：兩把武器各打一份、多打幾輪、看標記追加的、打中之後附帶的。只有一份時就是整段的數字，不必再列。 */
export function volleyRows({ volleys = [] }: SimSegmentV1, weaponName: (key: string) => string | undefined): VolleyRow[] {
  if (volleys.length < 2) return []
  const each = (n: number) => `約 ${Math.round(n).toLocaleString('zh-TW')}`
  // 同一把武器分好幾輪、每輪不一樣多的，標第幾輪才分得出來
  const rounds = volleys.filter((v) => v.kind === 'strike')
  return volleys.map((v) => {
    const { kind, weaponKey, times, hits, perHitMean, expected } = v
    const count = tenth(times * hits)
    const mine = kind === 'strike' ? rounds.filter((x) => x.weaponKey === weaponKey) : []
    const name = `${weaponName(weaponKey) ?? '另一把武器'}${mine.length > 1 ? `第 ${mine.indexOf(v) + 1} 輪` : ''}`
    if (kind === 'splash') return { label: `${name}附帶`, text: `固定傷害共 ${count} 次，每次${each(perHitMean)}`, expected }
    return { label: kind === 'echo' ? `${name}追加 ${tenth(times)} 輪` : name, text: `共 ${count} 下，每下${each(perHitMean)}`, expected }
  })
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
  // 0.20 以前的後端，少數會攻擊的技能（彈藥全部射出、固定傷害等）也回這個代碼；以後新增的技能也可能，別寫成「不會攻擊」
  skillHasNoAttack: '這個技能不是攻擊，或還不支援計算它的傷害。',
  skillWeaponMismatch: '這個技能不能用這把武器施放。',
  skillNotOwned: '這位機師沒有帶這個技能。',
  skillUnsupported: '還不支援計算這個技能的傷害。',
  shouldersRequired: '要左右肩都裝同一類武器。',
  weaponRequired: '這個技能要在指定的位置裝著指定的武器才放得出來。',
  shoulderBroken: '有一側手臂壞了，那一側的武器不能用。',
  ammoShort: '肩武器彈藥不夠，或還在裝填。',
  weaponCannotLink: '這種武器不會協力攻擊。',
  weaponCannotCounter: '這種武器不會反擊。',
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

/** 武器旁邊那一小格放得下的說法；沒列的寫「算不了」，完整原因在結果列 */
const SHORT: Readonly<Record<string, string>> = {
  skillWeaponMismatch: '這招不能用', weaponCannotLink: '不會協力', weaponCannotCounter: '不會反擊',
  shouldersRequired: '兩肩要同類', weaponRequired: '缺少武器', shoulderBroken: '手臂壞了', ammoShort: '彈藥不夠',
}
export const whyNoDamageShort = (result: SimResultV1): string => SHORT[result.warnings.find((w) => Object.hasOwn(SHORT, w.code))?.code ?? ''] ?? '算不了'

/** 這把武器能用這招，只是其他位置的武器、手臂或彈藥現在不行。 */
export const shoulderReason = (result: SimResultV1 | undefined): boolean =>
  !!result && !result.L0 && result.warnings.some((w) => ['shouldersRequired', 'weaponRequired', 'shoulderBroken', 'ammoShort'].includes(w.code))

/** 協力攻擊、反擊的數字要在什麼情況下才成立；一般出手沒有。 */
export function reactionNote(skill: ActionSpecV1['skill'] | undefined, result: SimResultV1 | undefined): string | undefined {
  const kind = reactionOf(skill)
  if (!kind) return undefined
  if (kind === 'counter') return '被打之後打回去的這一下。被打時才疊的層數要在戰況欄填，沒填的當作還沒疊。'
  const own = '隊友攻擊時跟著打的這一下，算的是這回合第一次協力。'
  return result?.warnings.some((w) => w.code === 'linkNotOwned') ? `${own}這套配裝自己沒有協力的效果，要靠隊友給才會發生；隊友的效果另外加的倍率沒有算進去。` : own
}

/** 整個技能都不能用時，寫在技能按鈕上的提示 */
export const skillBlockText = (code: string): string => UNAVAILABLE[code] ?? '這個技能目前還算不出來。'

/**
 * 後端會不會算追擊那些：0.15 以前只算主攻擊，問它「主攻擊加追擊」時會附上 timingAssumedFirst。
 * 網站和後端分開更新，畫面照這個寫才不會說錯。
 */
export const FOLLOW_UP_TIMING: SimScenarioV1['attack']['timing'] = 'firstPlusFollowUps'
export const mainOnly = (results: readonly SimResultV1[]): boolean => results.some((r) => r.warnings.some((w) => w.code === 'timingAssumedFirst'))

export interface Assumptions {
  growth: Pick<GrowthMemory, 'research' | 'refit'>
  /** 武器隨機詞條算進去幾條 */
  affixes: number
  /** 晶片、面板各填了幾項 */
  chips: number
  panel: number
  luck: Luck
  /** 後端只算主攻擊 */
  mainOnly?: boolean
  /** 看的是協力攻擊或反擊：算到哪裡由 reactionNote 說明 */
  reaction?: Reaction
  /** 後端會算協力與反擊，可以另外選來看 */
  reactions?: boolean
  /** 後端會把打完接著放的招算進來 */
  casts?: boolean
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
export function assumptionText({ growth: { research, refit }, affixes, chips, panel, luck, mainOnly: main = false, reaction, reactions = false, casts = false }: Assumptions): string {
  const { normal, advanced } = refit
  const maxed = normal === REFIT_MAX.normal && advanced === REFIT_MAX.advanced
  const text = [
    research === 'full' ? '科研全滿' : '沒有科研',
    (maxed ? '改裝全滿' : normal === 0 && advanced === 0 ? '沒有改裝' : `一般改裝 ${normal} 階、進階改裝 ${advanced} 階`)
      + (advanced === 0 ? '' : affixes > 0 ? `（隨機詞條已填 ${affixes} 條）` : '（不含隨機詞條）'),
    chips > 0 ? `晶片已填 ${chips} 項` : '沒有晶片',
    ...(panel > 0 ? [`面板改用你填的 ${panel} 項`] : []),
  ].join('、')
  const out = [...(reactions ? [] : ['協力攻擊', '反擊']), ...(casts ? [] : ['打完接著放的招'])]
  const scope = reaction ? ''
    : main ? '只算主攻擊，追擊、再攻擊、協力攻擊等另外打的不在內。'
    : `一次行動含${casts ? '追擊、連續攻擊和打完接著放的招' : '追擊與連續攻擊'}；再攻擊另外列${reactions ? '，協力攻擊、反擊要另外選出手方式' : ''}${out.length ? `，${out.length > 1 ? `${out.slice(0, -1).join('、')}和${out.at(-1)}` : out[0]}不在內` : ''}。`
  return `${scope}以${text}計算；靠運氣的效果沒有指定的${LUCK_TEXT[luck]}。`
}
