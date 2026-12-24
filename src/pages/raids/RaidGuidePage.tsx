import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { RaidReplay } from '../../components/raids/replay/RaidReplay'
import { ReplaySquad } from '../../components/raids/replay/ReplaySquad'
import { usePageTitle } from '../../contexts/PageTitleContext'
import { loadRaidGuide, raidGuideEntry } from '../../lib/raidGuideData'
import type { RaidGuide, RaidGuideNotes } from '../../lib/raidGuides'

// ─── /raids/:seasonId/guide 武裝討伐通關重播（PLAN-069 B-3）─────────────────
//
// 關卡記在 ?g=2（省略＝第一個有收錄的關卡），方便直接分享某一關。
// 資料全部來自靜態檔，不依賴該期是否已在後台發布（計畫決策三）。

interface Loaded { season: string; guide?: RaidGuide; notes?: RaidGuideNotes; error?: string }

export default function RaidGuidePage() {
  const { seasonId } = useParams<{ seasonId: string }>()
  const [params, setParams] = useSearchParams()
  const entry = raidGuideEntry(seasonId)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  usePageTitle(entry ? `${entry.name} ${entry.difficultyName}通關重播` : null)

  useEffect(() => {
    if (!entry) return
    let alive = true
    loadRaidGuide(entry.season)
      .then((r) => { if (alive) setLoaded({ season: entry.season, ...r }) })
      .catch((e: unknown) => { if (alive) setLoaded({ season: entry.season, error: e instanceof Error ? e.message : String(e) }) })
    return () => { alive = false }
  }, [entry])

  if (!entry) return <Notice text="這一期還沒有通關重播" />
  // 換期時舊資料還在 state 裡，要比對期別
  const current = loaded?.season === entry.season ? loaded : null
  if (current?.error) return <Notice text={`載入失敗：${current.error}`} />

  const guide = current?.guide
  const stage = guide?.stages.find((s) => s.group === Number(params.get('g'))) ?? guide?.stages[0]
  const note = stage && current?.notes?.[stage.group]

  return (
    <div className="max-w-6xl mx-auto px-4 py-10 bg-bg-dark/10 backdrop-blur-sm rounded-2xl">
      <Link to="/raids" className="text-accent-cyan hover:underline text-sm">← 武裝討伐</Link>
      <h1 className="mt-4 text-3xl font-bold">{entry.name} {entry.difficultyName}通關重播</h1>
      <p className="mt-2 max-w-3xl text-[14.5px] leading-relaxed text-text-secondary">
        武裝討伐第 {entry.seq} 期。站長實際通關的過程，每一步的站位、技能與傷害都照原樣重現。
        你的配裝和練度不同，傷害也會不同，照著做不一定會過，請把它當成思路參考。
      </p>

      <nav aria-label="關卡" className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {entry.stages.map((s) => {
          const active = s.group === (stage?.group ?? entry.stages[0].group)
          return (
            <button
              key={s.group}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => setParams(s.group === entry.stages[0].group ? {} : { g: String(s.group) }, { replace: true })}
              className={`rounded-lg border px-4 py-2.5 text-left transition-colors cursor-pointer ${active ? 'border-accent-orange bg-accent-orange/10' : 'border-border bg-bg-card hover:border-border-accent'}`}
            >
              <span className="block text-[15px] font-bold text-text-primary">{s.name}</span>
              <span className="block text-[12.5px] text-text-secondary">{s.win}・{s.turns} 回合</span>
            </button>
          )
        })}
      </nav>

      {!stage || !guide ? (
        <div className="py-16 text-center text-text-secondary">載入中…</div>
      ) : (
        <>
          {note?.summary && (
            <section className="mt-5 max-w-3xl">
              <h2 className="text-[17px] font-bold text-text-primary">打法</h2>
              <p className="mt-1 whitespace-pre-line text-[14.5px] leading-relaxed text-text-secondary">{note.summary}</p>
            </section>
          )}
          <div className="mt-4"><RaidReplay key={stage.group} stage={stage} buffNames={guide.buffs} notes={note?.steps} /></div>
          <section className="mt-8">
            <h2 className="mb-2 text-[17px] font-bold text-text-primary">出戰配裝</h2>
            <ReplaySquad stage={stage} />
          </section>
          <p className="mt-4 text-[12.5px] leading-relaxed text-text-secondary">
            {stage.clearedAt.replaceAll('-', '/')} 通關。效果變化只列站上有收錄的；第 1 步的效果變化沒有紀錄。
            {entry.stages.length < 4 && '其他通道還沒有完整的紀錄，補齊後會加上。'}
          </p>
        </>
      )}
    </div>
  )
}

function Notice({ text }: { text: string }) {
  return (
    <div className="max-w-4xl mx-auto px-4 py-12 bg-bg-dark/10 backdrop-blur-sm rounded-2xl">
      <Link to="/raids" className="text-accent-cyan hover:underline text-sm">← 返回武裝討伐</Link>
      <div className="mt-8 rounded-xl border border-border bg-bg-card p-12 text-center text-text-secondary">{text}</div>
    </div>
  )
}
