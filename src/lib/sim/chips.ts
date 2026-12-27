// ─── 晶片屬性合計（PLAN-065-E E-1）─────────────────────────────────────────────
//
// 站上的配裝不含晶片（分享碼也沒有這一段），傷害模擬要用時由人填合計。
// 這裡只有 24 種屬性的名稱與輸入解析；數值原樣送出，不換算。
// 名稱用台版遊戲內的寫法，和通關重播的「晶片屬性」同一套。
//
// 純函式，可單測（npm test）。

import type { ChipStatKey, ChipTotalsV1 } from './contract.ts'

export interface ChipStat { key: ChipStatKey; label: string }

/** 顯示分組，也是送出時的固定順序。 */
export const CHIP_GROUPS: readonly { title: string; stats: readonly ChipStat[] }[] = [
  {
    title: '機師屬性',
    stats: [
      { key: 'melee', label: '格鬥' }, { key: 'assault', label: '突擊' }, { key: 'shooting', label: '射擊' },
      { key: 'tactics', label: '戰術' }, { key: 'engineering', label: '工程' },
    ],
  },
  {
    title: '命中與暴擊',
    stats: [
      { key: 'hitMelee', label: '格鬥命中' }, { key: 'hitAssault', label: '突擊命中' }, { key: 'hitShooting', label: '射擊命中' }, { key: 'hitTactics', label: '戰術命中' },
      { key: 'critMelee', label: '格鬥暴擊' }, { key: 'critAssault', label: '突擊暴擊' }, { key: 'critShooting', label: '射擊暴擊' }, { key: 'critTactics', label: '戰術暴擊' },
    ],
  },
  {
    title: '機甲防護',
    stats: [
      { key: 'defenseLight', label: '輕型機甲防禦' }, { key: 'defenseMedium', label: '中型機甲防禦' }, { key: 'defenseHeavy', label: '重型機甲防禦' },
      { key: 'dodgeLight', label: '輕型機甲閃避' }, { key: 'dodgeMedium', label: '中型機甲閃避' },
      { key: 'critResistLight', label: '輕型機甲抗暴' }, { key: 'critResistMedium', label: '中型機甲抗暴' }, { key: 'critResistHeavy', label: '重型機甲抗暴' },
      { key: 'critDamageResistLight', label: '輕型機甲暴傷抵抗' }, { key: 'critDamageResistMedium', label: '中型機甲暴傷抵抗' }, { key: 'critDamageResistHeavy', label: '重型機甲暴傷抵抗' },
    ],
  },
]

export const CHIP_STATS: readonly ChipStat[] = CHIP_GROUPS.flatMap((g) => g.stats)

/** 一項最多收到多少（契約的上限）。 */
export const CHIP_MAX = 10000

const BY_LABEL = new Map(CHIP_STATS.map((s) => [s.label, s.key]))

/** 輸入框的字串 → 數值；空白回 null，不是 0–CHIP_MAX 的數字回 undefined。 */
export function chipValue(text: string): number | null | undefined {
  const t = text.trim()
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 && n <= CHIP_MAX ? n : undefined
}

/** 只留有值的項目，依固定順序排（同一份輸入永遠產生同一份請求）；一項都沒有回 undefined。 */
export function chipTotals(input: Partial<Record<ChipStatKey, number | string>> | undefined): ChipTotalsV1 | undefined {
  const out: ChipTotalsV1 = {}
  for (const { key } of CHIP_STATS) {
    const v = chipValue(String(input?.[key] ?? ''))
    if (v) out[key] = v
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/**
 * 整段貼上：`射擊 1469`、`射擊 +1469.3`、`射擊：1,469`，以換行、頓號、逗號或分號分隔。
 * 名稱要完全相同；認不得的原樣列進 errors，不會被默默丟掉。
 */
export function parseChipText(text: string): { values: Partial<Record<ChipStatKey, string>>; errors: string[] } {
  const values: Partial<Record<ChipStatKey, string>> = {}
  const errors: string[] = []
  // 先拿掉千分位的逗號，不然「1,469」會被拆成 1 和 469
  for (const raw of text.replace(/(\d),(?=\d{3}(?!\d))/g, '$1').split(/[\r\n、,，;；]+/)) {
    const item = raw.trim()
    if (!item) continue
    const m = /^(\D+?)\s*[:：]?\s*\+?\s*(\d+(?:\.\d+)?)$/.exec(item)
    const key = m && BY_LABEL.get(m[1].trim())
    if (!key || chipValue(m[2]) === undefined) errors.push(item)
    else values[key] = m[2]
  }
  return { values, errors }
}
