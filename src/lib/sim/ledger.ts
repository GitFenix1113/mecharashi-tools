// ─── 效果去處：每個來源算了哪些、哪些看戰況、哪些沒算（PLAN-065-E E-2）──────────────
//
// 回應把「已計入」「開關」「未計入」分成三份清單，同一顆模組會散在三處。這裡依來源併成一列，
// 看一列就知道那件裝備算了多少。只做歸類，不解讀效果內容。
//
// 純函式，可單測（npm test）。

import { allyLabel } from './allyEffects.ts'
import { openSwitches, PART_TAIL, type CodeOption } from './situation.ts'
import type { GameId, NotCounted, ReasonCode, ScenarioSwitch, SimResultV1, SourceRef } from './contract.ts'

export interface LedgerRow {
  src: SourceRef
  /** 已計入：來源本身（面板、部件…）沒有另外的效果編號，bufIds 是空的 */
  counted: boolean
  bufIds: GameId[]
  /** 由戰況決定的（引擎列出的開關） */
  switches: ScenarioSwitch[]
  notCounted: NotCounted[]
}

export interface LedgerGroup { title: string; rows: LedgerRow[] }

const GROUPS: ReadonlyArray<{ title: string; kinds: ReadonlyArray<SourceRef['kind']> }> = [
  { title: '機師與技能', kinds: ['pilotTpl', 'form', 'talent', 'computerUnit', 'mainSkill', 'activeSkill'] },
  { title: '神經驅動', kinds: ['ndEffect'] },
  { title: '機甲、模組與背包', kinds: ['part', 'wapEntryLevel', 'backpack'] },
  { title: '武器與元件', kinds: ['weapon', 'refit', 'weaponPassive', 'weaponRandomPassive', 'componentPair'] },
  { title: '科研、特訓與晶片', kinds: ['research', 'training', 'chip'] },
  { title: '隊友效果', kinds: ['override'] },
  { title: '目標與關卡', kinds: ['bossTpl', 'bossTrigger', 'raidEnhance', 'raidWeek', 'mapGlobal'] },
]

const keyOf = (s: SourceRef) => `${s.owner}|${s.kind}|${s.id}|${s.level ?? ''}|${s.slot ?? ''}`

/** 一個動作的結果 → 依種類分組、每個來源一列。沒有 L1 時只列得出開關。 */
export function buildLedger(result: SimResultV1): LedgerGroup[] {
  const rows = new Map<string, LedgerRow>()
  const at = (src: SourceRef) => {
    const key = keyOf(src)
    let row = rows.get(key)
    if (!row) rows.set(key, (row = { src, counted: false, bufIds: [], switches: [], notCounted: [] }))
    return row
  }
  for (const c of result.L1?.counted ?? []) {
    const row = at(c.src)
    row.counted = true
    row.bufIds.push(...c.bufIds)
  }
  for (const s of openSwitches(result)) for (const src of s.sources) at(src).switches.push(s)
  for (const n of result.L1?.notCounted ?? []) at(n.src).notCounted.push(n)

  const all = [...rows.values()]
  const order = (kinds: ReadonlyArray<string>, r: LedgerRow) => kinds.indexOf(r.src.kind)
  const out = GROUPS.map(({ title, kinds }) => ({
    title,
    rows: all.filter((r) => order(kinds, r) >= 0).sort((a, b) => order(kinds, a) - order(kinds, b) || (a.src.level ?? 0) - (b.src.level ?? 0)),
  }))
  const known = new Set(GROUPS.flatMap((g) => g.kinds))
  out.push({ title: '其他', rows: all.filter((r) => !known.has(r.src.kind)) })
  return out.filter((g) => g.rows.length > 0)
}

/** 一串效果編號 → 「形態增益·先鋒、其他 2 個效果」。站上沒建檔的只寫個數；showCodes 時照順序逐個寫編號。 */
export function effectNames(ids: readonly GameId[], buffNames: ReadonlyMap<GameId, string>, { showCodes = false }: CodeOption = {}): string {
  const names = ids.map((id) => (showCodes ? buffNames.get(id) : buffNames.get(id)?.replace(PART_TAIL, '')) ?? allyLabel(id) ?? (showCodes ? `#${id}` : undefined))
  // 不同編號可能是同一個名稱（好幾級、四個部位各一個）；要看編號時才逐個列
  const known = names.filter((x, i) => x !== undefined && (showCodes || names.indexOf(x) === i))
  const rest = names.filter((x) => x === undefined).length
  if (rest > 0) known.push(`${known.length > 0 ? '其他 ' : ''}${rest} 個效果`)
  return known.join('、')
}

/** 同一個來源的未計入依原因合併（一顆模組常有好幾個效果卡在同一個原因）。 */
export function byReason(list: readonly NotCounted[]): { reason: ReasonCode; bufIds: GameId[]; count: number }[] {
  const out = new Map<ReasonCode, { reason: ReasonCode; bufIds: GameId[]; count: number }>()
  for (const n of list) {
    let x = out.get(n.reason)
    if (!x) out.set(n.reason, (x = { reason: n.reason, bufIds: [], count: 0 }))
    x.count += 1
    if (n.bufId !== undefined) x.bufIds.push(n.bufId)
  }
  return [...out.values()]
}
