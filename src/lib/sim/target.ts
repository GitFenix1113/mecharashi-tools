import type { Boss, RaidSeason, Stage } from '../../types/boss.ts'
import type { RaidDifficulty } from '../../types/enums.ts'
import type { AimPart, SimRaidTargetV1, SimTrainingTargetV1 } from './contract.ts'
import { buildRaidTarget, highestRaidDifficulty } from './requestBuilder.ts'

// ─── 目標選擇：畫面上選的 → 請求目標（PLAN-065-C C-2；065-D B-2 起與驗證台共用）────────
//
// 畫面在 components/sim/SimTargetPicker.tsx；這裡是純函式（換算一律走 buildRaidTarget）。
// 直接填遊戲 ID 的「手動」模式只有驗證台有，在 components/admin/sim/verifyTarget.ts。

export interface RaidCatalogSeason {
  season: RaidSeason
  stages: Stage[]
  bosses: Boss[]
  source: 'published' | 'draft'
}

/** 前台的目錄：只列已發布的期，新的在前。 */
export function publishedCatalog(seasons: readonly RaidSeason[], stages: readonly Stage[], bosses: readonly Boss[]): RaidCatalogSeason[] {
  return seasons
    .filter((s) => s.published)
    .sort((a, b) => b.seq - a.seq)
    .map((season) => ({
      season,
      stages: stages.filter((x) => x.raid?.seasonId === season.id),
      bosses: bosses.filter((x) => x.seasonId === season.id),
      source: 'published',
    }))
}

/**
 * 訓練關卡「實彈訓練」（1-4）的木樁：不會行動、不佔武裝討伐每週名額，拿來做最乾淨的對帳。
 * 前排 9 具完全沒有額外機制；中央那具另帶固定比例傷害減免，一般單擊看不出差別，但基準一律用前排。
 */
export const TRAINING_DUMMIES = [
  { battleMapId: 4009, templateId: 400902, label: '實彈訓練木樁（前排 9 具）' },
  { battleMapId: 4009, templateId: 400901, label: '實彈訓練木樁（中央 1 具）' },
] as const

export interface TargetSelection {
  mode: 'raid' | 'training'
  seasonId?: string
  stageId?: string
  difficulty?: RaidDifficulty
  bossId?: string
  /** 木樁模式的目標（templateId）；沒選＝前排 */
  dummyId?: number
  part?: AimPart
}

/** 對不上時 target 為 null、附原因。 */
export interface ResolvedTarget {
  target: SimRaidTargetV1 | SimTrainingTargetV1 | null
  /** 顯示名稱 */
  label: string
  reason?: string
}

/** 選擇 → 請求目標與顯示名稱。 */
export function resolveTarget(catalog: readonly RaidCatalogSeason[], sel: TargetSelection): ResolvedTarget {
  if (sel.mode === 'training') {
    const d = TRAINING_DUMMIES.find((x) => x.templateId === sel.dummyId) ?? TRAINING_DUMMIES[0]
    const target: SimTrainingTargetV1 = { kind: 'training', battleMapId: d.battleMapId, templateId: d.templateId }
    if (sel.part && sel.part !== 'auto') target.part = sel.part
    return { target, label: d.label }
  }
  const s = catalog.find((x) => x.season.id === sel.seasonId)
  const stage = s?.stages.find((x) => x.id === sel.stageId)
  if (!s || !stage) return { target: null, label: '', reason: '請選擇期與關卡' }
  const built = buildRaidTarget({ season: s.season, stage, bosses: s.bosses, difficulty: sel.difficulty, bossId: sel.bossId, part: sel.part && sel.part !== 'auto' ? sel.part : undefined })
  const d = sel.difficulty ?? highestRaidDifficulty(s.season) ?? undefined
  const variant = d ? stage.raid?.variants[d] : undefined
  const bossId = sel.bossId ?? variant?.bossIds[0]
  const boss = s.bosses.find((b) => b.id === bossId)
  const label = `#${s.season.seq} ${s.season.name}・${stage.raid?.group ?? '?'} ${variant?.name ?? stage.name}・${(d && s.season.difficultyNames[d]) || d || ''}・${boss?.name ?? ''}`
  return built.target ? { target: built.target, label } : { target: null, label, reason: built.reason }
}
