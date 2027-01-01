// 圖鑑「NEW」標記：最近新增到**網站**的資料（2026-12-28 站長要求）。
//
// ── 「新增時間」從哪來 ──────────────────────────────────────────────────────────
// 資料本身沒有這個欄位，也刻意不加：Firestore 每份文件自帶系統記錄的 createTime，
// 後台與腳本的 setDoc 覆寫都改不到它，不會被舊分頁整份覆寫洗掉，建檔的人也不必多填一格。
// 但瀏覽器端 SDK 讀不到 createTime（只有 REST 有），所以由 Worker 的 /api/recent 代讀。
//
// ⚠ 語意是「這份文件什麼時候建立」，不是「遊戲什麼時候登場」：
//   · 陸服還沒登場、但管理員先建檔的角色，建檔當天就亮 NEW（這正是要的效果）
//   · 刪掉重建、還原已刪除的資料、整批匯入，也會被當成新增
//   首頁的「最新登場」看的是遊戲上線日期，與這裡無關（utils/latestDebut.ts）。
//
// 本檔零依賴瀏覽器與 Worker：兩邊共用同一份天數與規則，node --test 也讀得到。

import { ModuleSlot } from '../types/enums.ts'

/** 亮 NEW 的天數 */
export const NEW_BADGE_DAYS = 14

/** 有圖鑑頁、會亮 NEW 的集合。值同時是圖鑑的路徑段（`/pilots`），導覽列靠它對應。 */
export const RECENT_COLLECTIONS = ['pilots', 'mechs', 'weapons', 'backpacks', 'modules', 'components'] as const
export type RecentCollection = typeof RECENT_COLLECTIONS[number]

export interface RecentAddition {
  id: string
  /** 文件建立時間（ISO 字串） */
  createdAt: string
}

/** /api/recent 的回應；沒有新增的集合不出現 */
export type RecentAdditions = Partial<Record<RecentCollection, RecentAddition[]>>

/** 判斷 isListedInCatalog 需要的欄位（Worker 用它當讀取遮罩，不把整份文件拉回來） */
export const RECENT_FIELDS = ['slot', 'isFixedArmament'] as const

/**
 * 這筆在圖鑑頁預設看得到嗎？看不到的不算新增 ——
 * 否則導覽列亮著 NEW，點進去卻找不到是哪一筆。
 *   · 模組：專屬模組不進圖鑑、副模組要另外勾選才顯示（ModulesPage）
 *   · 武器、背包：焊死在機甲或形態上的預設不顯示（WeaponsPage，PLAN-040 決策八；BackpacksPage）
 */
export function isListedInCatalog(collection: RecentCollection, fields: Record<string, unknown>): boolean {
  if (collection === 'modules') return fields.slot !== ModuleSlot.EXCLUSIVE && fields.slot !== ModuleSlot.BUILT_IN
  if (collection === 'weapons' || collection === 'backpacks') return fields.isFixedArmament !== true
  return true
}

const DAY_MS = 86_400_000

/** 建立時間在 NEW 期限內。時間壞掉一律不算；比現在晚的（時鐘誤差）算新增。 */
export function isWithinNewWindow(createdAt: string, now: number): boolean {
  const at = Date.parse(createdAt)
  return !Number.isNaN(at) && now - at < NEW_BADGE_DAYS * DAY_MS
}

/** 一個集合的文件 → 期限內、圖鑑看得到的那幾筆，新的在前（Worker 用）。 */
export function pickRecent(
  collection: RecentCollection,
  docs: ReadonlyArray<{ id: string; createTime: string; fields: Record<string, unknown> }>,
  now: number,
): RecentAddition[] {
  return docs
    .filter((d) => isWithinNewWindow(d.createTime, now) && isListedInCatalog(collection, d.fields))
    .map((d) => ({ id: d.id, createdAt: d.createTime }))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
}

export type RecentIndex = ReadonlyMap<RecentCollection, ReadonlySet<string>>

/**
 * 回應 → 查詢表（前台用）。**期限在這裡再判一次**：Worker 的結果會被快取好幾天，
 * 快取當下還算新的，拿到時可能已經過期。形狀不對的內容直接略過，標記壞掉不該影響頁面。
 */
export function buildRecentIndex(payload: unknown, now: number): RecentIndex {
  const out = new Map<RecentCollection, Set<string>>()
  if (!payload || typeof payload !== 'object') return out
  for (const key of RECENT_COLLECTIONS) {
    const list = (payload as Record<string, unknown>)[key]
    if (!Array.isArray(list)) continue
    const ids = (list as Partial<RecentAddition>[])
      .filter((x) => typeof x?.id === 'string' && typeof x.createdAt === 'string' && isWithinNewWindow(x.createdAt, now))
      .map((x) => x.id as string)
    if (ids.length > 0) out.set(key, new Set(ids))
  }
  return out
}

/** 導覽路徑（`/pilots`）→ 集合；不是圖鑑頁回 undefined。 */
export function recentCollectionOfPath(to: string): RecentCollection | undefined {
  return RECENT_COLLECTIONS.find((c) => to === `/${c}`)
}
