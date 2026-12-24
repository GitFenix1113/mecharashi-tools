// 遊戲資料載入失敗後的重試規則（GameDataContext 專用；零依賴，讓 node --test 讀得到）
//
// 為什麼需要：許多元件寫成 `useEffect(() => { gd.ensureLoaded([...]) }, [gd])`，而 Provider 的 value
// 每次 render 都是新物件。抓取失敗 → setErrorMap → 重新渲染 → effect 再跑 → 再抓 → 再失敗，
// 中間沒有任何間隔（2026-12-24 實測：一個集合 8 秒送出 1700 次），被 /api 限流時會把自己鎖死在限流裡。
//
// 規則：
//   · 失敗後由計時器負責下一次，間隔逐次拉長；等待期間 effect 再怎麼呼叫都不會送出請求。
//   · 次數用完就停手（保留錯誤狀態）。換頁（newVisit）或 reload()（reset）之後才會再給一輪。
//     刻意不用「過了幾秒就能再試」：effect 分不出是重新渲染還是真的重新進頁，
//     兩個集合輪流失敗時，單靠時間會互相觸發、永遠停不下來。

/** 第 1／2／3 次失敗後等的毫秒數（再乘上抖動）；長度＝自動重試次數，含首次共 4 次 */
export const LOAD_RETRY_DELAYS_MS: readonly number[] = [2_000, 8_000, 30_000]
/**
 * 下層已經退避重試過的失敗（429／502／503／504，見 workerData.fetchWithRetry）只再試一次、等久一點：
 * 那種失敗每一次都已經是 4 個請求，照上面的次數會變成 16 個。
 */
export const LOAD_RETRY_DELAYS_AFTER_BACKOFF_MS: readonly number[] = [30_000]
/** 抖動比例（±）：同一刻失敗的集合、同一刻被擋的訪客不要又同一刻回來 */
export const LOAD_RETRY_JITTER = 0.2

export interface LoadFailure {
  /** 下層（fetchWithRetry）是否已經退避重試過 */
  backedOff?: boolean
}

/** 第 `failures` 次失敗（從 1 起算）後要等幾毫秒再試；null＝次數用完，不再自動重試。 */
export function loadRetryDelay(
  failures: number,
  { backedOff = false }: LoadFailure = {},
  random: () => number = Math.random,
): number | null {
  const delays = backedOff ? LOAD_RETRY_DELAYS_AFTER_BACKOFF_MS : LOAD_RETRY_DELAYS_MS
  const base = delays[failures - 1]
  if (base === undefined) return null
  return Math.round(base * (1 + LOAD_RETRY_JITTER * (2 * random() - 1)))
}

interface KeyState {
  failures: number
  /** waiting＝等計時器；exhausted＝次數用完；retrying＝計時器已到、正在重試 */
  phase: 'waiting' | 'exhausted' | 'retrying'
}

/** 記住每個集合失敗幾次、現在能不能抓。沒失敗過的集合不會出現在這裡，正常路徑等於沒有這一層。 */
export class LoadRetryTracker<K extends string> {
  private readonly states = new Map<K, KeyState>()

  /** 現在不該送出請求（正在等計時器，或次數已用完） */
  isHeld(key: K): boolean {
    const phase = this.states.get(key)?.phase
    return phase === 'waiting' || phase === 'exhausted'
  }

  /** 記一次失敗。回傳要等的毫秒數（呼叫端負責設計時器），null＝次數用完。 */
  fail(key: K, failure?: LoadFailure, random?: () => number): number | null {
    const failures = (this.states.get(key)?.failures ?? 0) + 1
    const delay = loadRetryDelay(failures, failure, random)
    this.states.set(key, { failures, phase: delay === null ? 'exhausted' : 'waiting' })
    return delay
  }

  /** 計時器到了：放行這一次，但失敗次數留著 */
  release(key: K): void {
    const s = this.states.get(key)
    if (s) this.states.set(key, { ...s, phase: 'retrying' })
  }

  succeed(key: K): void {
    this.states.delete(key)
  }

  /** 換頁：次數用完的重新給一輪；還在等計時器的照原定時間走，連續換頁才不會變成狂打 */
  newVisit(): void {
    for (const [key, s] of this.states) if (s.phase === 'exhausted') this.states.delete(key)
  }

  reset(): void {
    this.states.clear()
  }
}
