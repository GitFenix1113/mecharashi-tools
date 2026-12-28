import { useMemo, type ReactNode } from 'react'
import type { Boss } from '../../types/boss'
import { RAID_DIFFICULTY_ORDER, type RaidDifficulty } from '../../types/enums'
import type { AimPart } from '../../lib/sim/contract'
import { highestRaidDifficulty } from '../../lib/sim/requestBuilder'
import { TRAINING_DUMMIES, type RaidCatalogSeason, type TargetSelection } from '../../lib/sim/target'
import { DIFFICULTY_TONE } from '../../utils/raidView'
import { BossPortrait } from '../raids/RaidBossCard'

// ─── 目標：武裝討伐首領／訓練木樁（PLAN-065-C C-2；065-D C-2 換成現在的樣式）────────────────
//
// 期用選單，首領直接排成卡片：點一下就同時選好關卡與首領，雙首領的關卡就是兩張卡。
// 還沒選期時先攤開最新一期，但不替人選首領。
// 目錄由頁面傳入：前台只給算得出來的期，驗證台另外加匯入草稿（標「草稿」）。
// 選擇換算成請求目標在 lib/sim/target.ts，由頁面算一次，結果的原因傳回來顯示。

interface Props {
  catalog: readonly RaidCatalogSeason[]
  value: TargetSelection
  /** 只帶有變的欄位；值是 undefined 的代表清掉 */
  onChange: (next: Partial<TargetSelection>) => void
  /** 算得出來的難度：其他的照樣列出來，但不能選。不傳＝全部都能選（驗證台） */
  difficulties?: readonly RaidDifficulty[]
  /** 選不出目標的原因（ResolvedTarget.reason） */
  reason?: string
  /** 接在「瞄準」後面的補充 */
  detail?: ReactNode
  /** 多一種選目標的方式；選中時用 fields 取代選單 */
  extraMode?: { label: string; active: boolean; onSelect: () => void; fields: ReactNode }
}

const AIM: { value: AimPart; label: string }[] = [
  { value: 'auto', label: '不指定' }, { value: 'body', label: '軀幹' }, { value: 'larm', label: '左臂' }, { value: 'rarm', label: '右臂' }, { value: 'leg', label: '腿部' },
]
/** 首領卡一排放得下幾張就幾張，不足一排時撐滿 */
const CARDS = 'grid gap-1.5 grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]'
const ON = 'border-accent-orange bg-accent-orange/15'
const OFF = 'border-border bg-bg-dark hover:border-accent-orange/60'

interface Choice {
  key: string
  label: ReactNode
  on: boolean
  onSelect: () => void
  disabled?: boolean
  title?: string
}

function Segments({ label, choices }: { label: string; choices: Choice[] }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap">
      {choices.map((c) => (
        <button
          key={c.key} type="button" aria-pressed={c.on} disabled={c.disabled} title={c.title} onClick={c.onSelect}
          className={`-ml-px first:ml-0 border px-2.5 py-1 text-[12.5px] transition-colors focus-visible:relative ${c.disabled
            ? 'border-border bg-bg-dark text-text-dim opacity-50 cursor-not-allowed'
            : c.on ? `relative ${ON} font-bold text-accent-orange cursor-pointer` : `${OFF} hover:relative text-text-secondary hover:text-text-primary cursor-pointer`}`}
        >
          {c.label}
        </button>
      ))}
    </div>
  )
}

export function SimTargetPicker({ catalog, value, onChange, difficulties, reason, detail, extraMode }: Props) {
  const season = value.seasonId ? catalog.find((x) => x.season.id === value.seasonId) : catalog[0]
  const difficulty = value.difficulty ?? (season ? highestRaidDifficulty(season.season) ?? undefined : undefined)
  const can = (d: RaidDifficulty) => !difficulties || difficulties.includes(d)

  /** 這一期這個難度的每位首領；第一位不寫進選擇（沒寫就是第一位） */
  const cards = useMemo(() => (season && difficulty ? season.stages : [])
    .filter((s) => s.raid?.variants[difficulty!])
    .sort((a, b) => a.raid!.group - b.raid!.group)
    .flatMap((stage) => stage.raid!.variants[difficulty!]!.bossIds.map((id, i) => ({
      stage, first: i === 0,
      where: `${stage.raid!.isFinal ? '最終關' : `第 ${stage.raid!.group} 關`}・${stage.raid!.variants[difficulty!]!.name || stage.name}`,
      boss: season!.bosses.find((b) => b.id === id) ?? ({ id, name: '（查不到首領）' } as Boss),
    }))), [season, difficulty])

  const names = season?.season.difficultyNames ?? {}
  const levels = RAID_DIFFICULTY_ORDER.filter((d) => season?.season.difficulties.includes(d))
  const limited = levels.some((d) => !can(d))
  const raid = !extraMode?.active && value.mode === 'raid'

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Segments
          label="目標種類"
          choices={[
            { key: 'raid', label: '武裝討伐', on: raid, onSelect: () => onChange({ mode: 'raid' }) },
            { key: 'training', label: '訓練木樁', on: !extraMode?.active && value.mode === 'training', onSelect: () => onChange({ mode: 'training' }) },
            ...(extraMode ? [{ key: 'extra', label: extraMode.label, on: extraMode.active, onSelect: extraMode.onSelect }] : []),
          ]}
        />
        {raid && catalog.length > 0 && (
          <>
            <select
              aria-label="期數"
              className="max-w-full border border-border bg-bg-dark px-2 py-1 text-[12.5px] text-text-primary"
              value={season?.season.id ?? ''}
              onChange={(e) => onChange({ seasonId: e.target.value || undefined, stageId: undefined, difficulty: undefined, bossId: undefined })}
            >
              {!season && <option value="">選擇期數</option>}
              {catalog.map((s) => (
                <option key={s.season.id} value={s.season.id}>#{s.season.seq} {s.season.name}{s.source === 'draft' ? '（草稿）' : ''}</option>
              ))}
            </select>
            {season && (
              <Segments
                label="難度"
                choices={levels.map((d) => ({
                  key: d,
                  label: <><span className={`mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle ${DIFFICULTY_TONE[d].dot}`} />{names[d] || d}</>,
                  on: d === difficulty,
                  disabled: !can(d),
                  title: can(d) ? undefined : '這個難度還算不了',
                  onSelect: () => onChange({ seasonId: season.season.id, difficulty: d, bossId: undefined }),
                }))}
              />
            )}
          </>
        )}
      </div>

      {extraMode?.active && extraMode.fields}

      {raid && cards.length > 0 && (
        <div role="group" aria-label="首領" className={CARDS}>
          {cards.map(({ stage, boss, first, where }) => {
            const on = value.stageId === stage.id && (value.bossId ? value.bossId === boss.id : first)
            return (
              <button
                key={boss.id} type="button" aria-pressed={on} title={`${boss.name}（${where}）`}
                onClick={() => onChange({ seasonId: season!.season.id, stageId: stage.id, bossId: first ? undefined : boss.id })}
                className={`hud-cut-sm flex min-w-0 items-center gap-2 border p-1.5 text-left transition-colors cursor-pointer focus-visible:border-accent-orange ${on ? ON : OFF}`}
              >
                <BossPortrait bossId={boss.id} name={boss.name} variant="head" />
                <span className="min-w-0">
                  <span className={`block truncate text-[13.5px] font-bold ${on ? 'text-accent-orange' : 'text-text-primary'}`}>{boss.name}</span>
                  <span className="line-clamp-2 text-[11.5px] leading-tight text-text-dim">{where}</span>
                </span>
              </button>
            )
          })}
        </div>
      )}

      {!extraMode?.active && value.mode === 'training' && (
        <Segments
          label="木樁"
          choices={TRAINING_DUMMIES.map((d, i) => ({
            key: String(d.templateId), label: d.label, on: (value.dummyId ?? TRAINING_DUMMIES[0].templateId) === d.templateId,
            onSelect: () => onChange({ dummyId: TRAINING_DUMMIES[i].templateId }),
          }))}
        />
      )}

      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <span className="text-text-secondary">瞄準部位</span>
        <Segments label="瞄準部位" choices={AIM.map((a) => ({ key: a.value, label: a.label, on: (value.part ?? 'auto') === a.value, onSelect: () => onChange({ part: a.value }) }))} />
        {detail}
      </div>
      {reason && <p className="text-[12px] text-accent-yellow">{reason}</p>}
      {raid && limited && (
        <p className="text-[11.5px] text-text-dim">目前只算得出{levels.filter(can).map((d) => names[d] || d).join('、')}難度，沒有這個難度的期數不會列出來。</p>
      )}
    </div>
  )
}
