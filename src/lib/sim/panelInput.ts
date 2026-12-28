// ─── 面板覆寫：照遊戲畫面填的面板數字（PLAN-065-C C-3；065-D C-5 起共用）──────────────
//
// 站上算出來的面板和遊戲畫面不同時（例如晶片沒填齊），可以直接填遊戲裡看到的數字來算。
// 只蓋掉有填的那幾項，其餘照引擎算的。
//
// 純函式，可單測（npm test）。

import type { PanelKey, PanelSnapshotV1 } from './contract.ts'

/** 面板代號 → 輸入框的內容 */
export type PanelInput = Readonly<Record<string, string>>

export const PILOT_PANEL: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'melee', label: '格鬥' }, { key: 'assault', label: '突擊' }, { key: 'shooting', label: '射擊' },
  { key: 'tactics', label: '戰術' }, { key: 'engineering', label: '工程' }, { key: 'defense', label: '防禦' }, { key: 'fire', label: '火力' },
]
export const WEAPON_PANEL: ReadonlyArray<{ prefix: string; label: string }> = [
  { prefix: 'weaponAttack', label: '攻擊' }, { prefix: 'weaponHit', label: '命中' }, { prefix: 'weaponCrit', label: '暴擊' },
]

/** 輸入框的字串 → 數值；空白回 null，不是 0 以上的數字回 undefined。 */
export function panelValue(text: string | undefined): number | null | undefined {
  if (!text?.trim()) return null
  const n = Number(text)
  return Number.isFinite(n) && n >= 0 ? n : undefined
}

/**
 * 要送的覆寫；一項都沒有回 undefined。填錯的、武器已經不在這套配裝裡的不送。
 * @param weaponKeys 這套配裝有的武器（請求裡的 key）
 */
export function panelOverridesOf(input: PanelInput, weaponKeys: readonly string[]): PanelSnapshotV1 | undefined {
  const keys = [...PILOT_PANEL.map((p) => p.key), ...weaponKeys.flatMap((w) => WEAPON_PANEL.map((p) => `${p.prefix}:${w}`))]
  const out = keys.flatMap((key) => {
    const v = panelValue(input[key])
    return typeof v === 'number' ? [[key, v] as const] : []
  })
  return out.length > 0 ? (Object.fromEntries(out) as Partial<Record<PanelKey, number>>) : undefined
}
