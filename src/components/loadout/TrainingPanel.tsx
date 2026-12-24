import { useMemo } from 'react'
import type { Training } from '../../types'
import type { LoadoutTrainings } from '../../types/loadout'
import { equippedOf, rejectTraining, TRAINING_KIND_LABEL, trainingSections, trainingShortName, type TrainingContext, type TrainingMap } from '../../utils/trainingRules'
import { HUD, HUD_BTN, HUD_PANEL } from './loadoutTheme'
import { EquippedSkill, SkillOption } from './SkillOption'
import type { TrainingSlot } from './TrainingGrid'

// ─── 科研特訓的挑選面板（PLAN-066 Phase C）───────────────────────────────────
//
// 與技能面板同一個位置、同一套外觀。只列放得進這一埠的；和別埠互斥的照列，
// 但先寫明點了會換掉哪一個（實際換掉在 `placeTraining`）。

interface Props {
  slot: TrainingSlot
  all: readonly Training[]
  map: TrainingMap
  trainings: LoadoutTrainings | undefined
  ctx: TrainingContext
  /** 這一套帶著的武器大類（`Training.scope` 的寫法，如「格鬥武器」） */
  weaponScopes: ReadonlySet<string>
  onBack: () => void
  onPick: (id: number) => void
  onClear: () => void
}

export function TrainingPanel({ slot, all, map, trainings, ctx, weaponScopes, onBack, onPick, onClear }: Props) {
  const sections = useMemo(() => trainingSections(slot, all, ctx, weaponScopes), [slot, all, ctx, weaponScopes])
  const equipped = useMemo(() => equippedOf(trainings, slot.kind, map), [trainings, slot.kind, map])
  const currentId = trainings?.[slot.kind]?.[slot.port]
  const current = currentId ? map.get(currentId) : undefined

  const badgeOf = (t: Training) => {
    if (t.id === currentId) return <span className="text-text-dim">就在這一格</span>
    const r = rejectTraining(t, slot, equipped, ctx)
    if (r?.reason !== 'exclusive') return undefined
    return (
      <span className="text-accent-orange">
        {r.with.id === t.id ? `從第 ${r.port} 埠移過來` : `換掉第 ${r.port} 埠的${trainingShortName(r.with)}`}
      </span>
    )
  }

  return (
    <section className={`${HUD_PANEL} p-3.5`}>
      <div className="flex items-center" style={{ gap: 8 }}>
        <button type="button" onClick={onBack} className={`${HUD_BTN} shrink-0 px-2 py-1 text-[13px]`}>
          ← 返回
        </button>
        <h2 className={`${HUD.cardTitle} text-text-primary min-w-0 truncate`}>{TRAINING_KIND_LABEL[slot.kind]}特訓 · 第 {slot.port} 埠</h2>
      </div>

      {currentId && (
        <EquippedSkill skill={current ?? { name: `#${currentId}（這個版本沒有的特訓）`, icon: '' }} onClear={onClear} />
      )}

      {sections.map(({ title, items }) => (
        <div key={title} className="flex flex-col mt-3" style={{ gap: 6 }}>
          {title && <h3 className={`${HUD.body} text-text-dim`}>{title}</h3>}
          {items.map((t) => (
            <SkillOption
              key={t.id}
              skill={t}
              meta={t.cn ? '台版未推出' : ''}
              here={t.id === currentId}
              badge={badgeOf(t)}
              onPick={() => onPick(t.id)}
            />
          ))}
        </div>
      ))}
    </section>
  )
}
