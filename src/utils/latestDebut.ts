// 首頁「最新登場」：從版本情報找出台服／陸服目前最新登場的那一段（2026-12-28）。
//
// 判準是**遊戲上線日期已到**，不是「誰最後被建檔」—— 後者是圖鑑的 NEW 標記
// （lib/recentAdditions.ts）。兩者差很多：陸服還沒登場的角色常常先建檔。

import type { PatchVersion } from '../data/patchVersions/types.ts'
import { HALF_SHORT, halvesOf, type HalfKey } from '../data/patchVersions/halves.ts'

export type DebutServer = 'tw' | 'cn'

export interface DebutEntity {
  name: string
  /** 文件 ID；版本資料還沒按「自動同步」時沒有，前台就不給連結 */
  id?: string
  /** 圖片路徑；素材未到時沒有 */
  image?: string
}

export interface LatestDebut {
  version: string
  half: HalfKey
  /** 顯示用：「v3.5 上半」 */
  label: string
  /** 顯示用：「12/24」 */
  dateLabel: string
  pilots: DebutEntity[]
  mechs: DebutEntity[]
}

/** 'YYYY/MM/DD'（容許前綴與 `-`）→ 當地日期的毫秒；看不懂回 null。 */
function dateOf(str: string | undefined): number | null {
  const m = str?.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/)
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : null
}

/**
 * 該伺服器「已經登場」的分段裡日期最晚的一段；都還沒開始回 null。
 *
 * · 台服標成預測的日期不算（延期時後台會手動勾起，見 usePatchVersions 的 applyPredictedByDate）
 * · 沒有填機師也沒有機甲的分段略過 —— 名單還沒整理好時，繼續顯示上一段比顯示空框好
 */
export function latestDebut(versions: readonly PatchVersion[], server: DebutServer, now: Date): LatestDebut | null {
  let best: { at: number; v: PatchVersion; key: HalfKey } | null = null
  for (const v of versions) {
    for (const { key, half } of halvesOf(v)) {
      if (!half.pilots?.length && !half.mechs?.length) continue
      if (server === 'tw' && half.twIsPredicted) continue
      const at = dateOf(server === 'tw' ? half.twDate : half.cnDate)
      if (at === null || at > now.getTime()) continue
      if (!best || at > best.at) best = { at, v, key }
    }
  }
  if (!best) return null

  const { v, key, at } = best
  const half = v[key]!
  const entities = (names: string[] | undefined, kind: 'pilots' | 'mechs'): DebutEntity[] =>
    (names ?? []).map((name) => ({
      name,
      id: v.entityIds?.[kind]?.[name] || undefined,
      image: v.iconUrls?.[kind]?.[name] || undefined,
    }))
  const d = new Date(at)
  return {
    version: v.version,
    half: key,
    label: `v${v.version} ${HALF_SHORT[key]}半`,
    dateLabel: `${d.getMonth() + 1}/${d.getDate()}`,
    pilots: entities(half.pilots, 'pilots'),
    mechs: entities(half.mechs, 'mechs'),
  }
}
