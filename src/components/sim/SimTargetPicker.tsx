import { useMemo, type ReactNode } from 'react'
import type { Boss } from '../../types/boss'
import { RAID_DIFFICULTY_ORDER, type RaidDifficulty } from '../../types/enums'
import type { AimPart } from '../../lib/sim/contract'
import { highestRaidDifficulty } from '../../lib/sim/requestBuilder'
import { TRAINING_DUMMIES, type RaidCatalogSeason, type TargetSelection } from '../../lib/sim/target'

// ─── 目標：武裝討伐首領／訓練木樁（PLAN-065-C C-2；065-D B-2 起共用）────────────────────
//
// 期 → 關卡組 → 難度 → 首領。目錄由頁面傳入：前台只給已發布的，驗證台另外加匯入草稿（標「草稿」）。
// 選擇換算成請求目標在 lib/sim/target.ts，由頁面算一次，結果的原因傳回來顯示。

const MODES: { mode: TargetSelection['mode']; label: string }[] = [
  { mode: 'raid', label: '武裝討伐' }, { mode: 'training', label: '訓練木樁' },
]

interface Props {
  catalog: readonly RaidCatalogSeason[]
  value: TargetSelection
  /** 只帶有變的欄位；值是 undefined 的代表清掉 */
  onChange: (next: Partial<TargetSelection>) => void
  /** 選不出目標的原因（ResolvedTarget.reason） */
  reason?: string
  /** 接在「瞄準」後面的補充 */
  detail?: ReactNode
  /** 多一種選目標的方式；選中時用 fields 取代選單 */
  extraMode?: { label: string; active: boolean; onSelect: () => void; fields: ReactNode }
}

const SELECT = 'px-1.5 py-1 rounded border border-border bg-bg-dark text-text-primary text-[12px] max-w-full'
const AIM: { v: AimPart; label: string }[] = [
  { v: 'auto', label: '自動' }, { v: 'body', label: '機體' }, { v: 'larm', label: '左臂' }, { v: 'rarm', label: '右臂' }, { v: 'leg', label: '腿部' },
]

export function SimTargetPicker({ catalog, value, onChange, reason, detail, extraMode }: Props) {
  const season = catalog.find((x) => x.season.id === value.seasonId)
  const stages = useMemo(
    () => [...(season?.stages ?? [])].filter((s) => s.raid).sort((a, b) => (a.raid!.group - b.raid!.group) || (a.raid!.order - b.raid!.order)),
    [season],
  )
  const stage = stages.find((s) => s.id === value.stageId)
  const difficulty = value.difficulty ?? (season ? highestRaidDifficulty(season.season) ?? undefined : undefined)
  const variant = difficulty ? stage?.raid?.variants[difficulty] : undefined
  const bosses = (variant?.bossIds ?? []).map((id) => season?.bosses.find((b) => b.id === id) ?? ({ id, name: '（查不到首領）' } as Boss))

  return (
    <div className="space-y-2">
      <div className="flex gap-3 text-[12px]">
        {MODES.map((m) => (
          <label key={m.mode} className="flex items-center gap-1 text-text-secondary">
            <input type="radio" checked={!extraMode?.active && value.mode === m.mode} onChange={() => onChange({ mode: m.mode })} />
            {m.label}
          </label>
        ))}
        {extraMode && (
          <label className="flex items-center gap-1 text-text-secondary">
            <input type="radio" checked={extraMode.active} onChange={extraMode.onSelect} />
            {extraMode.label}
          </label>
        )}
      </div>

      {extraMode?.active ? extraMode.fields : value.mode === 'raid' ? (
        <div className="flex flex-wrap gap-2 items-center">
          <select className={SELECT} value={value.seasonId ?? ''} onChange={(e) => onChange({ seasonId: e.target.value || undefined, stageId: undefined, difficulty: undefined, bossId: undefined })}>
            <option value="">— 期 —</option>
            {catalog.map((s) => (
              <option key={s.season.id} value={s.season.id}>#{s.season.seq} {s.season.name}{s.source === 'draft' ? '（草稿）' : ''}</option>
            ))}
          </select>
          <select className={SELECT} value={value.stageId ?? ''} disabled={!season} onChange={(e) => onChange({ stageId: e.target.value || undefined, bossId: undefined })}>
            <option value="">— 關卡 —</option>
            {stages.map((s) => {
              const v = difficulty ? s.raid!.variants[difficulty] : undefined
              return <option key={s.id} value={s.id}>{s.raid!.group}-{s.raid!.order} {v?.name ?? s.name}</option>
            })}
          </select>
          <select className={SELECT} value={difficulty ?? ''} disabled={!season} onChange={(e) => onChange({ difficulty: (e.target.value || undefined) as RaidDifficulty | undefined, bossId: undefined })}>
            {RAID_DIFFICULTY_ORDER.filter((d) => season?.season.difficulties.includes(d)).map((d) => (
              <option key={d} value={d}>{season?.season.difficultyNames[d] || d}</option>
            ))}
          </select>
          <select className={SELECT} value={value.bossId ?? ''} disabled={bosses.length === 0} onChange={(e) => onChange({ bossId: e.target.value || undefined })}>
            {bosses.map((b, i) => <option key={b.id} value={i === 0 && !value.bossId ? '' : b.id}>{b.name}</option>)}
          </select>
        </div>
      ) : (
        <select className={SELECT} value={value.dummyId ?? TRAINING_DUMMIES[0].templateId} onChange={(e) => onChange({ dummyId: Number(e.target.value) })}>
          {TRAINING_DUMMIES.map((d) => <option key={d.templateId} value={d.templateId}>{d.label}</option>)}
        </select>
      )}

      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <span className="text-text-secondary">瞄準</span>
        <select className={SELECT} value={value.part ?? 'auto'} onChange={(e) => onChange({ part: e.target.value as AimPart })}>
          {AIM.map((a) => <option key={a.v} value={a.v}>{a.label}</option>)}
        </select>
        {detail}
        {reason && <span className="text-accent-yellow text-[11px]">{reason}</span>}
      </div>
    </div>
  )
}
