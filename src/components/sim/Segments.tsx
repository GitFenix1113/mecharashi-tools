import type { ReactNode } from 'react'
import { SEG_OFF, SEG_ON } from './segmentTone'

// 傷害模擬共用的一排單選按鈕：目標種類、難度、瞄準部位、出手方式。

export interface SegmentChoice {
  key: string
  label: ReactNode
  on: boolean
  onSelect: () => void
  disabled?: boolean
  title?: string
}

export function Segments({ label, choices }: { label: string; choices: readonly SegmentChoice[] }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap">
      {choices.map((c) => (
        <button
          key={c.key} type="button" aria-pressed={c.on} disabled={c.disabled} title={c.title} onClick={c.onSelect}
          className={`-ml-px first:ml-0 border px-2.5 py-1 text-[12.5px] transition-colors focus-visible:relative ${c.disabled
            ? 'border-border bg-bg-dark text-text-dim opacity-50 cursor-not-allowed'
            : c.on ? `relative ${SEG_ON} font-bold text-accent-orange cursor-pointer` : `${SEG_OFF} hover:relative text-text-secondary hover:text-text-primary cursor-pointer`}`}
        >
          {c.label}
        </button>
      ))}
    </div>
  )
}
