import { useEffect, useRef, useState } from 'react'
import { loadRaidGuide } from '../../../lib/raidGuideData'
import type { RaidGuide, RaidGuideEntry, RaidGuideNotes } from '../../../lib/raidGuides'
import { RaidReplay } from './RaidReplay'
import { ReplaySquad } from './ReplaySquad'

// ─── 關卡區塊裡的通關重播（PLAN-069 Phase E）─────────────────────────────────
//
// 重播要和首領面板、增援、勝利條件放在一起看才有意義，所以住在該關該難度的區塊裡，
// 由 RaidStageSection 決定放不放。預設收合，按下去才下載那一期的重播資料。

export function RaidStageReplay({ entry, group, autoOpen = false }: {
  entry: RaidGuideEntry
  group: number
  /** 網址指名要看這一關的重播：直接展開並捲到這裡 */
  autoOpen?: boolean
}) {
  const [open, setOpen] = useState(autoOpen)
  const [loaded, setLoaded] = useState<{ guide: RaidGuide; notes: RaidGuideNotes } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const summary = entry.stages.find((s) => s.group === group)

  useEffect(() => {
    if (!open) return
    let alive = true
    loadRaidGuide(entry.season)
      .then((r) => { if (alive) setLoaded(r) })
      .catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : String(e)) })
    return () => { alive = false }
  }, [open, entry.season])

  useEffect(() => {
    if (!autoOpen) return
    const frame = requestAnimationFrame(() => root.current?.scrollIntoView({ block: 'start' }))
    return () => cancelAnimationFrame(frame)
  }, [autoOpen])

  const stage = loaded?.guide.stages.find((s) => s.group === group)
  const note = loaded?.notes[group]

  return (
    <div ref={root} className="scroll-mt-28">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded border border-accent-cyan/40 bg-bg-dark/30 px-3 py-2.5">
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-[14px] font-bold text-text-primary">站長的{entry.difficultyName}通關重播{summary && `・${summary.turns} 回合`}</p>
          <p className="text-[12.5px] leading-relaxed text-text-secondary">逐步看站位、技能與傷害。配裝和練度不同，傷害也會不同，請當成思路參考。</p>
        </div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="min-h-11 rounded-lg border border-accent-cyan/60 px-4 text-[14px] font-bold text-accent-cyan transition-colors hover:border-accent-cyan hover:bg-accent-cyan/10 cursor-pointer"
        >
          {open ? '收起重播' : '看通關重播'}
        </button>
      </div>

      {open && error && <p className="py-6 text-center text-[13.5px] text-text-secondary">重播載入失敗：{error}</p>}
      {open && !error && !stage && <p className="py-6 text-center text-[13.5px] text-text-secondary">重播載入中…</p>}
      {open && stage && loaded && (
        <div className="mt-3 space-y-4">
          {note?.summary && <p className="max-w-3xl whitespace-pre-line text-[14px] leading-relaxed text-text-secondary">{note.summary}</p>}
          {/* 手機上貼齊關卡卡片的邊，棋盤格子才夠大 */}
          <div className="-mx-4 sm:mx-0"><RaidReplay stage={stage} buffNames={loaded.guide.buffs} notes={note?.steps} /></div>
          <div>
            <h4 className="mb-2 text-[14.5px] font-bold text-text-primary">出戰配裝</h4>
            <ReplaySquad stage={stage} />
          </div>
          <p className="text-[12.5px] leading-relaxed text-text-secondary">
            {stage.clearedAt.replaceAll('-', '/')} 通關。效果變化只列站上有收錄的；第 1 步的效果變化沒有紀錄。
          </p>
        </div>
      )}
    </div>
  )
}
