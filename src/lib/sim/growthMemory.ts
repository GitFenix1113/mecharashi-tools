// ─── 養成假設記在本機（PLAN-065-D B-3）─────────────────────────────────────────
//
// 科研（無／全滿）、武器改裝階數、武器隨機詞條、晶片合計。**只存在這個瀏覽器**，分享碼與網址都不帶：
// 別人打開連結看到的是預設（科研全滿、滿改）。
// 晶片裝在機師身上，所以依機師各記一份；隨機詞條跟著武器，依武器各記一份；科研與改裝全部共用。
//
// 讀進來逐欄檢查：壞掉或認不得的那一欄退回預設，其餘照用，不會整份丟掉。
//
// 純函式，storage 由參數傳入，可單測（npm test）。

import { CHIP_STATS, chipTotals, chipValue } from './chips.ts'
import type { ChipStatKey } from './contract.ts'
import type { GrowthAssumptions } from './requestBuilder.ts'
import { cleanAffixBook, type AffixInput } from './weaponAffixes.ts'

export const GROWTH_KEY = 'mecharashi_sim_growth_v1'

/** 改裝階數的上限，也就是「滿改」。 */
export const REFIT_MAX = { normal: 8, advanced: 4 } as const

/** 輸入框的內容，保留字串（打到一半的「12.」也要留著）；換算成數字在 chipTotals。 */
export type ChipInput = Partial<Record<ChipStatKey, string>>

export interface GrowthMemory {
  research: GrowthAssumptions['research']
  refit: { normal: number; advanced: number }
  /** 機師文件 id → 晶片合計 */
  chips: Record<string, ChipInput>
  /** 武器（WeaponKeyEntry.affixKey）→ 抽到的隨機詞條 */
  affixes: Record<string, AffixInput>
}

export const DEFAULT_GROWTH: GrowthMemory = { research: 'full', refit: { ...REFIT_MAX }, chips: {}, affixes: {} }

type Store = Pick<Storage, 'getItem' | 'setItem'>

/** 停用網站儲存空間時，連取用 localStorage 都會丟例外 */
function defaultStore(): Store | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

const step = (x: unknown, max: number): number =>
  typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max ? x : max

function cleanChips(x: unknown): ChipInput {
  const out: ChipInput = {}
  if (!isRecord(x)) return out
  for (const { key } of CHIP_STATS) {
    const v = x[key]
    if (typeof v === 'string' && typeof chipValue(v) === 'number') out[key] = v
  }
  return out
}

/** 任何東西 → 可用的養成假設。 */
export function parseGrowth(raw: unknown): GrowthMemory {
  const v = isRecord(raw) ? raw : {}
  const refit = isRecord(v.refit) ? v.refit : {}
  const chips = Object.entries(isRecord(v.chips) ? v.chips : {})
    .map(([pilotId, x]) => [pilotId, cleanChips(x)] as const)
    .filter(([, x]) => Object.keys(x).length > 0)
  return {
    research: v.research === 'none' ? 'none' : 'full',
    refit: { normal: step(refit.normal, REFIT_MAX.normal), advanced: step(refit.advanced, REFIT_MAX.advanced) },
    chips: Object.fromEntries(chips),
    affixes: cleanAffixBook(v.affixes),
  }
}

export function readGrowth(store: Store | undefined = defaultStore()): GrowthMemory {
  try {
    return parseGrowth(JSON.parse(store?.getItem(GROWTH_KEY) ?? 'null'))
  } catch {
    return parseGrowth(null)
  }
}

/** 寫不進去（隱私模式、空間用完）就只在這次有效，不打斷操作。 */
export function writeGrowth(growth: GrowthMemory, store: Store | undefined = defaultStore()): void {
  try { store?.setItem(GROWTH_KEY, JSON.stringify(growth)) } catch { /* 只是不保留 */ }
}

/** 換成組請求用的養成假設。改裝一律明寫，不靠後端的預設。 */
export function growthAssumptions(growth: GrowthMemory, pilotId: string | undefined): GrowthAssumptions {
  const chips = chipTotals(pilotId ? growth.chips[pilotId] : undefined)
  return { research: growth.research, refit: { default: { ...growth.refit } }, ...(chips && { chips }), ...(Object.keys(growth.affixes).length > 0 && { affixes: growth.affixes }) }
}
