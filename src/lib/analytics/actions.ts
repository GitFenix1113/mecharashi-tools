// ── 動作統計（PLAN-052-H A-6）────────────────────────────────────────────────
//
// 頁面瀏覽回答「有沒有人走到這裡」，動作回答「走到之後有沒有按下去」。
// 動作借用 analyticsDaily 的 byRoute 存放（鍵名以 `act_` 開頭）：Worker 只驗格式不驗名單，
// 所以新增一種動作不必重新部署 Worker，也不必改 Firestore 規則。
//
// ⚠ Worker 會把 byRoute 的每一個鍵都加進當日 pv／upv。**扣回來的地方只有 `splitActions()` 一處**，
//   由 `getDailyRange()` 套用；漏掉的話總瀏覽數會虛增，而且看不出來。

import type { AnalyticsDaily } from '../../types/analytics'

/** 動作鍵 → 後台顯示名稱。鍵名要符合 Worker 的 `^[a-z][a-z0-9_]{0,39}$`（測試會擋）。 */
export const ACTION_LABELS = {
  act_loadout_apply_pilot: '套用配裝（機師頁）',
  act_loadout_apply_sim: '套用配裝（模擬器）',
  act_loadout_apply_raid: '套用配裝（通關重播）',
  act_raid_replay: '看武裝討伐通關重播',
} as const

export type ActionKey = keyof typeof ACTION_LABELS

export const ACTION_PREFIX = 'act_'

/** 把動作從頁面瀏覽裡拆出來，並從當日 pv／upv 扣掉。沒有動作的日子原樣回傳。 */
export function splitActions(day: AnalyticsDaily): AnalyticsDaily {
  const entries = Object.entries(day.byRoute ?? {})
  const actions = entries.filter(([k]) => k.startsWith(ACTION_PREFIX))
  if (actions.length === 0) return day
  const sum = (f: 'pv' | 'upv') => actions.reduce((n, [, v]) => n + (v?.[f] ?? 0), 0)
  return {
    ...day,
    byRoute: Object.fromEntries(entries.filter(([k]) => !k.startsWith(ACTION_PREFIX))),
    actions: Object.fromEntries(actions),
    // 夾在 0：瀏覽數寧可少算也不要出現負數
    pv: Math.max(0, (day.pv ?? 0) - sum('pv')),
    upv: Math.max(0, (day.upv ?? 0) - sum('upv')),
  }
}
