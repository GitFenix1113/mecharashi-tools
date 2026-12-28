import { useCallback, useEffect, useState } from 'react'
import { WORKER_ENABLED, fetchWorkerRecentAdditions } from '../lib/api/workerData'
import { buildRecentIndex, type RecentCollection, type RecentIndex } from '../lib/recentAdditions'

// 圖鑑 NEW 標記的資料（規則見 lib/recentAdditions.ts）。
//
// 整個 session 只抓一次、全站共用：導覽列、分頁列、手機 Tab Bar 與六個圖鑑頁都會用到。
// 失敗就當作沒有新增 —— 標記是點綴，不值得為它顯示錯誤；下一次掛載會再試。
// 直連模式（沒有 Worker，例如本機模擬器）讀不到建立時間，一律沒有標記。

const EMPTY: RecentIndex = new Map()

let _cache: RecentIndex | null = null
let _promise: Promise<RecentIndex> | null = null

function load(): Promise<RecentIndex> {
  if (!WORKER_ENABLED) return Promise.resolve(EMPTY)
  _promise ??= fetchWorkerRecentAdditions()
    .then((payload) => (_cache = buildRecentIndex(payload, Date.now())))
    .catch(() => {
      _promise = null
      return EMPTY
    })
  return _promise
}

export function useRecentAdditions(): RecentIndex {
  const [index, setIndex] = useState<RecentIndex>(_cache ?? EMPTY)
  useEffect(() => {
    if (_cache !== null) return
    let cancelled = false
    void load().then((next) => { if (!cancelled) setIndex(next) })
    return () => { cancelled = true }
  }, [])
  return index
}

/** 某個圖鑑頁用：這筆是不是最近新增的。 */
export function useIsNew(collection: RecentCollection): (id: string) => boolean {
  const ids = useRecentAdditions().get(collection)
  return useCallback((id: string) => ids?.has(id) ?? false, [ids])
}
