// ─── 後台「用戶管理」的搜尋 ──────────────────────────────────────────────────
//
// 名單進頁面時就整份載入了，所以在記憶體裡篩選：打一小段就找得到、不多讀資料庫。
// ⚠ Firestore 做不到片段搜尋（只有整串相等或開頭相符），改成伺服器查詢反而比較難用。

import type { UserProfile } from '../types'

/** NFKC：中文輸入法打出來的全形「＠」「．」與全形英數也要對得上 */
const normalize = (s: string | null | undefined) => (s ?? '').normalize('NFKC').trim().toLowerCase()

/**
 * Email 或顯示名稱含有搜尋字串的用戶；順序不變。空白搜尋＝全部。
 * 只比這兩欄，因為列上只看得到這兩欄 —— 靠看不見的欄位命中，會像是搜錯了。
 */
export function filterUsers<T extends Pick<UserProfile, 'email' | 'displayName'>>(users: T[], query: string): T[] {
  const q = normalize(query)
  if (!q) return users
  return users.filter((u) => normalize(u.email).includes(q) || normalize(u.displayName).includes(q))
}
