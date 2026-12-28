// ─── 武器隨機詞條：進階改裝時抽到的兩條（PLAN-065-E）─────────────────────────────────
//
// 站上的配裝與分享碼都不含詞條，每個人抽到的也不一樣，所以由玩家自己填；沒填就不計。
// 這裡只有遊戲畫面上看得到的東西：名稱、作用說明、抽值範圍，加上送出時要用的編號。
// 名稱與說明用台版官方文字。盾牌抽到的都是防禦詞條，不影響自己的傷害，不列。
//
// ⚠ 抽值範圍依進階改裝階數與武器種類而定；遊戲改版新增武器種類時，KIND_GROUP 要補一行，否則那種武器不會出現輸入欄。
//
// 純資料與純函式，可單測（npm test）。

import type { GameId } from './contract.ts'

/** 一把武器最多幾條。 */
export const AFFIX_SLOTS = 2

type Range = readonly [min: number, max: number]
/** 進階改裝 1～4 階各抽到的等級 */
const TIERS = [{ no: 4, text: 'Ⅳ' }, { no: 6, text: 'Ⅵ' }, { no: 8, text: 'Ⅷ' }, { no: 10, text: 'Ⅹ' }] as const
type Ranges = readonly [Range, Range, Range, Range]

export type AffixKey = 'crit' | 'hit' | 'light' | 'medium' | 'heavy' | 'above' | 'below'

const KILLER: Ranges = [[115, 170], [170, 255], [275, 420], [500, 760]]
/** `family`＝編號前三碼；攻堅強襲與精准打擊依武器種類不同，見 GROUPS */
const KINDS: ReadonlyArray<{ key: AffixKey; name: string; effect: string; family?: number; ranges?: Ranges }> = [
  { key: 'above', name: '攻堅強襲', effect: '目標耐久 50% 以上時，攻擊提升' },
  { key: 'below', name: '精准打擊', effect: '目標耐久低於 50% 時，攻擊提升' },
  { key: 'crit', name: '會心一擊', effect: '武器暴擊值增加', family: 751, ranges: [[60, 95], [85, 125], [120, 185], [190, 285]] },
  { key: 'hit', name: '均衡打擊', effect: '武器命中值增加', family: 752, ranges: [[65, 100], [90, 135], [130, 195], [205, 305]] },
  { key: 'light', name: '輕甲殺手', effect: '攻擊輕型機甲時，火力提升', family: 753, ranges: KILLER },
  { key: 'medium', name: '中甲殺手', effect: '攻擊中型機甲時，火力提升', family: 754, ranges: KILLER },
  { key: 'heavy', name: '重甲殺手', effect: '攻擊重型機甲時，火力提升', family: 755, ranges: KILLER },
]
export const AFFIX_KEYS: readonly AffixKey[] = KINDS.map((k) => k.key)

interface Group { above: number; below: number; ranges: Ranges }
const GROUPS = {
  melee: { above: 756, below: 762, ranges: [[14, 21], [21, 32], [35, 53], [63, 95]] },
  sniper: { above: 757, below: 763, ranges: [[12, 19], [19, 28], [30, 46], [55, 83]] },
  assault: { above: 758, below: 764, ranges: [[33, 50], [49, 74], [80, 122], [145, 220]] },
  missile: { above: 759, below: 765, ranges: [[10, 16], [16, 24], [25, 39], [46, 70]] },
  rocket: { above: 760, below: 766, ranges: [[20, 30], [29, 45], [48, 73], [87, 132]] },
  railgun: { above: 761, below: 767, ranges: [[16, 25], [24, 37], [40, 60], [72, 109]] },
  funnel: { above: 788, below: 789, ranges: [[18, 28], [27, 41], [45, 68], [81, 122]] },
} satisfies Record<string, Group>

/** 站上的武器種類 → 抽哪一組。沒列的（盾牌、固定武裝、形態自帶的武裝）沒有要填的。 */
const KIND_GROUP: Readonly<Record<string, keyof typeof GROUPS>> = {
  刀劍: 'melee', 拳套: 'melee', 打樁機: 'melee', 電鋸: 'melee', 長柄: 'melee', 浮游刃: 'melee',
  輕型狙擊步槍: 'sniper', 狙擊步槍: 'sniper',
  霰彈槍: 'assault', 機槍: 'assault', 重機槍: 'assault', 噴火器: 'assault',
  導彈: 'missile', 火箭: 'rocket', 電磁炮: 'railgun', 浮游炮: 'funnel',
}
export const hasAffixes = (weaponKind: string): boolean => weaponKind in KIND_GROUP

export interface AffixOption {
  key: AffixKey
  /** 「攻堅強襲Ⅹ」 */
  name: string
  effect: string
  bufId: GameId
  min: number
  max: number
}

/** 這種武器在這個進階改裝階數抽得到的；沒改裝或沒有要填的回空陣列。 */
export function affixOptions(weaponKind: string, advanced: number): AffixOption[] {
  const group = hasAffixes(weaponKind) ? GROUPS[KIND_GROUP[weaponKind]] : undefined
  const tier = TIERS[advanced - 1]
  if (!group || !tier) return []
  return KINDS.map(({ key, name, effect, family, ranges = group.ranges }) => {
    const [min, max] = ranges[advanced - 1]
    return { key, name: name + tier.text, effect, bufId: affixId(family ?? group[key as 'above' | 'below'], tier.no), min, max }
  })
}

const affixId = (family: number, tier: number): GameId => (family * 100 + tier) * 10 + 1

const LABELS: ReadonlyMap<GameId, string> = new Map(TIERS.flatMap(({ no, text }) => [
  ...KINDS.flatMap((k) => (k.family ? [[affixId(k.family, no), k.name + text] as const] : [])),
  ...Object.values(GROUPS).flatMap((g) => [[affixId(g.above, no), `攻堅強襲${text}`] as const, [affixId(g.below, no), `精准打擊${text}`] as const]),
]))
/** 編號 → 「攻堅強襲Ⅹ」；不是隨機詞條的回 undefined。 */
export const affixLabel = (id: GameId): string | undefined => LABELS.get(id)

/** 輸入框的內容：選了哪一條、抽到多少（字串，打到一半也要留著）。 */
export interface AffixPick { key: AffixKey; value: string }
export type AffixInput = readonly AffixPick[]

/** 輸入框的字串 → 抽到的值；空白回 null，不是範圍內的整數回 undefined。 */
export function affixValue(text: string, { min, max }: Pick<AffixOption, 'min' | 'max'>): number | null | undefined {
  const t = text.trim()
  if (t === '') return null
  const n = Number(t)
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined
}

/** 換成請求裡的樣子。沒填數值、超出範圍、重複的都不送。 */
export function affixEntries(weaponKind: string, advanced: number, input: AffixInput | undefined): Array<{ bufId: GameId; value: number }> {
  const options = affixOptions(weaponKind, advanced)
  const out = new Map<GameId, number>()
  for (const { key, value } of (input ?? []).slice(0, AFFIX_SLOTS)) {
    const option = options.find((o) => o.key === key)
    const v = option && affixValue(value, option)
    if (option && v && !out.has(option.bufId)) out.set(option.bufId, v)
  }
  return [...out].map(([bufId, value]) => ({ bufId, value }))
}

/** 任何東西 → 可用的輸入：認不得的、重複的、多出來的丟掉。 */
export function cleanAffixes(raw: unknown): AffixPick[] {
  const out: AffixPick[] = []
  for (const x of Array.isArray(raw) ? raw as unknown[] : []) {
    if (typeof x !== 'object' || x === null) continue
    const { key, value } = x as Partial<Record<keyof AffixPick, unknown>>
    const known = AFFIX_KEYS.find((k) => k === key)
    if (known && typeof value === 'string' && value.length <= 6 && !out.some((o) => o.key === known) && out.length < AFFIX_SLOTS) out.push({ key: known, value })
  }
  return out
}
export function cleanAffixBook(raw: unknown): Record<string, AffixPick[]> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, cleanAffixes(v)] as const).filter(([, v]) => v.length > 0))
}
