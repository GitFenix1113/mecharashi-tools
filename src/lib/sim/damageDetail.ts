// ─── 傷害明細：小計，以及每件裝備有沒有算進去（PLAN-065-D C-6）──────────────────────
//
// 把一把武器的結果整理成右欄看得懂的三份清單：已計入、看戰況、未計入。
// 只列名稱與沒算進去的原因，不列各效果的數值，也不說明怎麼算。
//
// 純函式，可單測（npm test）。

import { allyLabel } from './allyEffects.ts'
import type { ReasonCode, ScenarioSwitch, SimResultV1, SourceRef } from './contract.ts'
import { buildLedger, byReason, effectNames, type LedgerRow } from './ledger.ts'
import { givenText, switchLabels } from './situation.ts'
import { REASON_LABEL, reasonText, type SourceEffect } from './sourceNames.ts'
import type { Stacks } from './weaponDamage.ts'

// ── 小計 ──

const whole = (n: number): string => Math.round(n).toLocaleString('zh-TW')
/** 最多一位小數，不留尾巴的 0 */
const percent = (n: number): string => `${Math.round(Math.abs(n) * 1000) / 10}%`
const NONE = '沒有'
const change = (v: number): string => (percent(v - 1) === '0%' ? NONE : `${v > 1 ? '+' : '−'}${percent(v - 1)}`)

/** 由上到下的順序；沒列在這裡的不顯示（每下的浮動平均起來沒有影響，後端以後多的也要先有名稱才列）。 */
const SUBTOTALS: ReadonlyArray<{ key: string; label: string; text: (v: number) => string }> = [
  { key: 'atkPanel', label: '武器攻擊力', text: whole },
  { key: 'ownHpFlat', label: '固定傷害（看自己的耐久）', text: whole }, // 這種招式只有這一項
  { key: 'skillMulti', label: '技能倍率', text: percent },
  { key: 'dmgMerged', label: '傷害加成', text: change },
  { key: 'dmgIndependent', label: '獨立傷害加成', text: change },
  { key: 'crit', label: '暴擊（平均）', text: change },
  { key: 'ratioR', label: '機師與目標的屬性差距', text: change },
  { key: 'armor', label: '目標裝甲抵銷', text: (v) => (v === 0 ? NONE : `−${whole(v)}`) },
  { key: 'npcShield', label: '首領減傷', text: change },
  { key: 'fixedAdd', label: '固定追加', text: (v) => (v === 0 ? NONE : `+${whole(v)}`) },
]

export interface Subtotal {
  key: string
  label: string
  /** 和傳進來的結果一一對應；那個結果還沒有就是 undefined */
  cells: Array<string | undefined>
}

/** 各組小計。每個結果都沒有影響的那一組不列。 */
export function subtotals(results: ReadonlyArray<SimResultV1 | undefined>): Subtotal[] {
  return SUBTOTALS.flatMap(({ key, label, text }) => {
    const cells = results.map((r) => {
      const zone = r?.L1?.zones.find((z) => z.key === key)
      return zone && text(zone.value)
    })
    return cells.some((c) => c !== undefined && c !== NONE) ? [{ key, label, cells }] : []
  })
}

// ── 清單 ──

export type DetailTab = 'counted' | 'asked' | 'missing'

export interface DetailRow {
  /** 哪件裝備或哪個技能 */
  name: string
  /** 已計入：算進去的效果；看戰況：填了什麼；未計入：原因，後面接是哪些效果 */
  lines: Array<{ text: string; effects?: string }>
}

export interface DetailGroup { title: string; rows: DetailRow[] }

export type DamageDetail = Record<DetailTab, DetailGroup[]>

/** 不屬於哪一件裝備、但有東西沒算進去的附註。其他附註是計算時的假設，不影響「有沒有算」，不列。 */
const NOT_COUNTED_NOTES: Readonly<Record<string, string>> = {
  skillEffectNotCounted: '這個技能的特殊效果沒有算，只算它的攻擊。',
  assistWeaponNotCounted: '這個技能不只用一把武器打，只算了這一把打的部分。',
  multiTargetFirstPick: '這個技能可以重複打同一個目標，只算了第一次。',
  researchPassivesNotCounted: '科研的特質與專精效果沒有算。',
  trainingNotApplicable: '有特訓不適用這位機師或這台機甲，沒有算。',
}

interface Names {
  buffNames: ReadonlyMap<number, string>
  sourceText: (src: SourceRef) => string
  sourceEffect?: SourceEffect
}

/** 同名的來源（首領的好幾個觸發效果、同一顆模組的好幾級）併成一列，玩家分不出差別。 */
function merged(rows: readonly LedgerRow[], sourceText: Names['sourceText']): Array<LedgerRow & { name: string }> {
  const out = new Map<string, LedgerRow & { name: string }>()
  for (const r of rows) {
    const name = sourceText(r.src)
    const had = out.get(name)
    if (!had) { out.set(name, { name, ...r }); continue }
    had.counted ||= r.counted
    had.bufIds = [...had.bufIds, ...r.bufIds]
    had.switches = [...had.switches, ...r.switches]
    had.notCounted = [...had.notCounted, ...r.notCounted]
  }
  return [...out.values()]
}

/**
 * 開關沒有自己的名稱時會用來源當名稱（「模組〈甲〉 的效果」），同名時也會附上來源（「虎威（天賦〈乙〉）」）；
 * 這裡來源就寫在上一行，不用再寫一次。
 * @param rows 上一行的寫法；裝在好幾把武器上的效果，名稱裡不寫武器，所以有兩種
 */
const ownLabel = (label: string, rows: readonly string[]): string => {
  for (const row of rows) {
    if (label.endsWith(`（${row}）`)) return label.slice(0, -row.length - 2)
    if (!label.startsWith(row)) continue
    const rest = label.slice(row.length).trim()
    if (rest.startsWith('（靠運氣）')) return `靠運氣的效果${rest.slice(5)}`
    if (/^的(效果|層數)/.test(rest)) return rest.slice(1)
  }
  return label
}

/** 原因的先後固定：後端列的順序每把武器不同，換武器時同一列的字才不會對調 */
const REASONS = Object.keys(REASON_LABEL)
const place = (reason: ReasonCode): number => (REASONS.includes(reason) ? REASONS.indexOf(reason) : REASONS.length)

/** given＝算這個結果時實際送出的戰況 */
export function damageDetail(result: SimResultV1, given: Stacks, { buffNames, sourceText, sourceEffect }: Names): DamageDetail {
  const labels = switchLabels(result.switches, buffNames, sourceText, { sourceEffect })
  /** 只有一個、站上又沒有名稱時不寫：「1 個效果」沒有多說什麼 */
  const names = (all: readonly number[]) => {
    const ids = [...new Set(all)]
    return ids.length === 1 && !buffNames.has(ids[0]) && !allyLabel(ids[0]) ? '' : effectNames(ids, buffNames)
  }
  const asked = (row: LedgerRow & { name: string }, s: ScenarioSwitch) =>
    ({ text: `${ownLabel(labels.get(s.id) ?? '', [row.name, sourceText({ ...row.src, slot: undefined })])}：${givenText(s, given[s.id])}` })
  const missing = (x: { reason: ReasonCode; bufIds: number[] }) => ({ text: reasonText(x.reason), ...(names(x.bufIds) && { effects: names(x.bufIds) }) })

  const out: DamageDetail = { counted: [], asked: [], missing: [] }
  const push = (tab: DetailTab, title: string, rows: DetailRow[]) => { if (rows.length > 0) out[tab].push({ title, rows }) }
  for (const g of buildLedger(result)) {
    const rows = merged(g.rows, sourceText)
    push('counted', g.title, rows.filter((r) => r.counted).map((r) => ({ name: r.name, lines: names(r.bufIds) ? [{ text: names(r.bufIds) }] : [] })))
    push('asked', g.title, rows.filter((r) => r.switches.length > 0).map((r) => ({ name: r.name, lines: r.switches.map((s) => asked(r, s)) })))
    push('missing', g.title, rows.filter((r) => r.notCounted.length > 0).map((r) => ({ name: r.name, lines: byReason(r.notCounted).sort((a, b) => place(a.reason) - place(b.reason)).map(missing) })))
  }
  const codes = new Set(result.warnings.map((w) => w.code))
  push('missing', '整體', Object.entries(NOT_COUNTED_NOTES).filter(([code]) => codes.has(code)).map(([, name]) => ({ name, lines: [] })))
  return out
}

export const rowCount = (groups: readonly DetailGroup[]): number => groups.reduce((n, g) => n + g.rows.length, 0)
