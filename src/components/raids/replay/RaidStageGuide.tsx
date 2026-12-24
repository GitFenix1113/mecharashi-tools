import { useEffect, useState } from 'react'
import { loadRaidGuide } from '../../../lib/raidGuideData'
import type { RaidGuide, RaidGuideEntry, RaidGuideNotes, RaidStageView } from '../../../lib/raidGuides'
import { RaidReplay } from './RaidReplay'
import { ReplaySquad } from './ReplaySquad'

// ─── 關卡區塊的「出戰配置」與「戰鬥重播」兩頁（PLAN-069 E、F）──────────────────
//
// 分頁列在 RaidStageSection；點進其中一頁才下載那一期的紀錄。

/** 看重播時卡片會加寬，說明文字留在頁面內文的寬度、和標題對齊 */
const TEXT = 'mx-auto w-full max-w-[68rem]'

export function RaidStageGuide({ entry, group, tab }: { entry: RaidGuideEntry; group: number; tab: RaidStageView['tab'] }) {
  const [loaded, setLoaded] = useState<{ guide: RaidGuide; notes: RaidGuideNotes } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    loadRaidGuide(entry.season)
      .then((r) => { if (alive) setLoaded(r) })
      .catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : String(e)) })
    return () => { alive = false }
  }, [entry.season])

  const stage = loaded?.guide.stages.find((s) => s.group === group)
  if (error) return <p className="py-10 text-center text-[13.5px] text-text-secondary">通關紀錄載入失敗：{error}</p>
  if (!loaded || !stage) return <p className="py-10 text-center text-[13.5px] text-text-secondary">通關紀錄載入中…</p>

  const note = loaded.notes[group]
  const cleared = `${stage.clearedAt.replaceAll('-', '/')} 站長的${entry.difficultyName}通關，共 ${stage.turns} 回合 ${stage.steps.length} 步`
  return (
    <div className="space-y-3">
      <p className={`${TEXT} text-[13px] leading-relaxed text-text-secondary`}>
        {cleared}。{tab === 'squad'
          ? `${stage.maxed ? '全員的機師、機甲、武器與改裝都練滿，' : ''}配裝和練度不同，傷害也會不同。`
          : '配裝和練度不同，傷害也會不同，請當成思路參考。'}
      </p>
      {note?.summary && <div className={TEXT}><p className="max-w-3xl whitespace-pre-line text-[14px] leading-relaxed text-text-primary">{note.summary}</p></div>}
      {tab === 'squad'
        ? <ReplaySquad key={group} stage={stage} />
        : (
          <>
            {/* 手機上貼齊關卡卡片的邊，棋盤格子才夠大 */}
            <div className="@container -mx-4 sm:mx-0"><RaidReplay key={group} stage={stage} buffs={loaded.guide.buffs} notes={note?.steps} /></div>
            <p className={`${TEXT} text-[12.5px] text-text-secondary`}>效果的名稱與說明是遊戲原文，點一下就會展開。{stage.open
              ? '層數與剩餘回合是那一步做完之後的狀態。'
              : '開場那一刻沒有紀錄，所以第 1 步只列得出身上有什麼，列不出那一步獲得了什麼。'}</p>
          </>
        )}
    </div>
  )
}
