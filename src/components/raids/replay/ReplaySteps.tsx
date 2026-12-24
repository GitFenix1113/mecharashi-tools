import { useEffect, useRef } from 'react'
import { stepAction, stepDamage, type Frame, type ReplayStage } from '../../../lib/raidGuides'

/** 步驟清單（PLAN-069 B-2）。目前那一步只在清單**自己的捲動框**裡跟著捲，不動整頁。 */
export function ReplaySteps({ stage, frames, labels, index, notes, onSelect }: {
  stage: ReplayStage
  frames: Frame[]
  labels: Record<string, { name: string }>
  index: number
  notes?: Record<string, string>
  onSelect: (index: number) => void
}) {
  const box = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const list = box.current
    const row = list?.querySelector<HTMLElement>('[aria-current="step"]')
    if (!list) return
    if (!row) { list.scrollTop = 0; return }
    const top = row.offsetTop - list.offsetTop
    if (top < list.scrollTop + 28) list.scrollTop = top - 60
    else if (top + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top - list.clientHeight + row.offsetHeight + 40
  }, [index])

  return (
    <ol ref={box} aria-label="步驟" className="max-h-[300px] overflow-y-auto rounded-lg border border-border bg-bg-dark/40 p-1.5 @min-[1340px]:absolute @min-[1340px]:inset-0 @min-[1340px]:max-h-none">
      {stage.steps.map((s, i) => {
        const n = i + 1, damage = stepDamage(s, stage.units), enemy = stage.units[s.unit].side === 'enemy'
        return (
          <li key={n}>
            {s.turn !== stage.steps[i - 1]?.turn && <p className="px-2 pt-2 pb-1 text-[12px] text-text-secondary">第 {s.turn} 回合</p>}
            <button
              type="button"
              onClick={() => onSelect(n)}
              aria-current={n === index ? 'step' : undefined}
              className={`grid w-full grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-1.5 rounded px-2 py-2 text-left text-[13px] transition-colors sm:py-1.5 ${n === index ? 'bg-accent-orange/15' : 'hover:bg-bg-card-hover'}`}
            >
              <span className="text-text-secondary tabular-nums">{n}</span>
              <span className="min-w-0 text-text-secondary">
                <b className={`mr-2 ${enemy ? 'text-accent-red' : 'text-text-primary'}`}>{labels[s.unit].name}</b>{stepAction(s, frames[i])}
                {notes?.[n] && <span className="ml-1.5 rounded bg-accent-orange/20 px-1 text-[11.5px] font-bold text-accent-orange">註</span>}
              </span>
              <span className="font-[JetBrains_Mono,monospace] tabular-nums text-text-secondary">{damage > 0 ? damage.toLocaleString('en-US') : ''}</span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}
