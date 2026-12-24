import type { LoadoutTrainings, TrainingPortNo } from '../../types/loadout'
import type { TrainingKind } from '../../types'
import { TRAINING_KIND_LABEL, TRAINING_KINDS, TRAINING_PORTS, trainingShortName, type TrainingMap } from '../../utils/trainingRules'
import { SkillIcon } from '../icons/SkillIcon'
import { HUD, HUD_ACTIONABLE } from './loadoutTheme'

// ─── 科研特訓九格（PLAN-066 Phase C）─────────────────────────────────────────
//
// 一種一列、每列三個埠，整格可點開右欄的 `TrainingPanel`。
// 九格都要一眼看完，所以每格只放小圖示＋短名；完整名稱與效果在 title 與面板裡。

export interface TrainingSlot { kind: TrainingKind; port: TrainingPortNo }

interface Props {
  trainings: LoadoutTrainings | undefined
  map: TrainingMap
  /** 目前正在挑哪一格 */
  active: TrainingSlot | null
  onOpen: (slot: TrainingSlot) => void
}

export function TrainingGrid({ trainings, map, active, onOpen }: Props) {
  return (
    <div className="grid items-stretch" style={{ gridTemplateColumns: 'auto repeat(3, minmax(0, 1fr))', gap: 6 }}>
      {TRAINING_KINDS.flatMap((kind) => [
        <span key={kind} className={`${HUD.body} text-text-dim self-center pr-1`}>{TRAINING_KIND_LABEL[kind]}</span>,
        ...TRAINING_PORTS.map((port) => {
          const id = trainings?.[kind]?.[port]
          const t = id ? map.get(id) : undefined
          const label = `${TRAINING_KIND_LABEL[kind]}特訓第 ${port} 埠`
          // 有編號卻查不到 ＝ 分享碼來自比較新的版本：照樣顯示編號，不假裝是空的
          const text = t ? trainingShortName(t) : id ? `#${id}` : '未選擇'
          const on = active?.kind === kind && active.port === port
          return (
            <button
              key={`${kind}${port}`}
              type="button"
              onClick={() => onOpen({ kind, port })}
              aria-label={t ? `${label}：${t.name}，點擊更換` : `${label}：${id ? `編號 ${id}` : '空的'}，點擊選擇`}
              title={t ? `${t.name}\n${t.description}` : undefined}
              // 選中態用底色，不覆寫框線（理由見 `CarriedSkillRow`）
              className={`${HUD_ACTIONABLE} hud-cut-sm border px-1.5 py-1 text-left flex items-center min-w-0 min-h-9 ${on ? 'bg-accent-orange/10' : ''}`}
              style={{ gap: 6 }}
            >
              {t && <SkillIcon icon={t.icon} name="" size="sm" className="hidden sm:block" />}
              <span className={`text-[12px] leading-tight min-w-0 wrap-anywhere ${t ? 'text-text-primary' : 'text-text-dim'}`}>{text}</span>
            </button>
          )
        }),
      ])}
    </div>
  )
}
