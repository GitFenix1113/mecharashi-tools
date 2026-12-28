import type { SimRaidTargetV1, SimTrainingTargetV1 } from '../../../lib/sim/contract.ts'
import { resolveTarget, type RaidCatalogSeason, type ResolvedTarget, type TargetSelection } from '../../../lib/sim/target.ts'

// ─── 驗證台的目標選擇：共用的討伐／木樁，再加「手動填遊戲 ID」（PLAN-065-C C-2）─────────

export interface VerifyTargetSelection extends Omit<TargetSelection, 'mode'> {
  mode: TargetSelection['mode'] | 'manual'
  /** 手動模式的目標 */
  manual?: Partial<Omit<SimRaidTargetV1, 'kind' | 'part'>>
}

export function resolveVerifyTarget(catalog: readonly RaidCatalogSeason[], sel: VerifyTargetSelection): ResolvedTarget {
  if (sel.mode !== 'manual') return resolveTarget(catalog, { ...sel, mode: sel.mode })
  const m = sel.manual ?? {}
  const need = ['seasonNo', 'stageNo', 'difficulty', 'battleMapId', 'templateId'] as const
  if (need.some((k) => m[k] === undefined)) return { target: null, label: '手動目標', reason: '手動目標的欄位還沒填完' }
  const target: SimRaidTargetV1 = {
    kind: 'raid', seasonNo: m.seasonNo!, stageNo: m.stageNo!, difficulty: m.difficulty!, battleMapId: m.battleMapId!, templateId: m.templateId!,
  }
  if (m.bossIndex !== undefined) target.bossIndex = m.bossIndex
  if (sel.part && sel.part !== 'auto') target.part = sel.part
  return { target, label: `手動 ${target.seasonNo}-${target.stageNo}（${target.battleMapId}:${target.templateId}）` }
}

/** 送出去的目標編號：「18-1・難度 4・8468:846899・#0」；木樁只有後面那組。 */
export function targetIdText(t: SimRaidTargetV1 | SimTrainingTargetV1): string {
  const ids = `${t.battleMapId}:${t.templateId}`
  if (t.kind === 'training') return ids
  return `${t.seasonNo}-${t.stageNo}・難度 ${t.difficulty}・${ids}${t.bossIndex !== undefined ? `・#${t.bossIndex}` : ''}`
}
