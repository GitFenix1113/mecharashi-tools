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
 * 傷害模式算得出來的難度：計算服務目前只有煉獄的首領資料，其他難度送了也只會回「算不了」。
 * 服務補上其他難度時改這裡就好；驗證台不受這個限制。
 */
export const DAMAGE_DIFFICULTIES: readonly RaidDifficulty[] = ['d4']

/** 傷害模式的目錄：已發布、而且有算得出來的難度。 */
export function damageCatalog(seasons: readonly RaidSeason[], stages: readonly Stage[], bosses: readonly Boss[]): RaidCatalogSeason[] {
  return publishedCatalog(seasons.filter((s) => DAMAGE_DIFFICULTIES.some((d) => s.difficulties.includes(d))), stages, bosses)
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
  /** label 拆成首領與「哪一期哪一關」；木樁沒有 */
  boss?: { id: string; name: string }
  where?: string
  reason?: string
}

/** 瞄準部位的名稱 */
export const AIM_PARTS: readonly { value: AimPart; label: string }[] = [
  { value: 'auto', label: '不指定' }, { value: 'body', label: '軀幹' }, { value: 'larm', label: '左臂' }, { value: 'rarm', label: '右臂' }, { value: 'leg', label: '腿部' },
]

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
  const where = `#${s.season.seq} ${s.season.name}・${stage.raid?.group ?? '?'} ${variant?.name ?? stage.name}・${(d && s.season.difficultyNames[d]) || d || ''}`
  const named = { label: `${where}・${boss?.name ?? ''}`, where, ...(boss && { boss: { id: boss.id, name: boss.name } }) }
  return built.target ? { target: built.target, ...named } : { target: null, ...named, reason: built.reason }
}

/** 傷害模式用：網址是別人給的，算不出來的期與難度先擋下、寫明原因，不送出去白算。 */
export function resolveDamageTarget(catalog: readonly RaidCatalogSeason[], sel: TargetSelection): ResolvedTarget {
  const stop = (reason: string): ResolvedTarget => ({ target: null, label: '', reason })
  if (sel.mode === 'raid') {
    if (sel.seasonId && !catalog.some((x) => x.season.id === sel.seasonId)) return stop('這一期還算不了，請換一期。')
    if (sel.difficulty && !DAMAGE_DIFFICULTIES.includes(sel.difficulty)) return stop('這個難度還算不了，請換一個難度。')
    if (!sel.seasonId || !sel.stageId) return stop('點一位首領就會開始算傷害。')
  }
  return resolveTarget(catalog, sel)
}
