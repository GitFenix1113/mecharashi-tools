import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { trackAction } from '../../../lib/analytics/track'
import { buildFrames, buildMaxHp, damageLines, unitLabels, usedBounds, type ReplayStage } from '../../../lib/raidGuides'
import { ReplayBoard } from './ReplayBoard'
import { ReplayDetail, ReplayUnitHp } from './ReplayDetail'
import { ReplaySteps } from './ReplaySteps'

// ─── 一關的重播（PLAN-069 Phase B）──────────────────────────────────────────
//
// index 0 ＝ 開場站位，n ＝ 第 n 步做完。盤面一次算好（buildFrames），拖曳時只是換一格，不必重放。
// 呼叫端用 key={group} 換關，狀態自然歸零。

const STEP_MS = 1400
const BUTTON = 'min-h-11 rounded-lg border bg-bg-card px-3.5 text-[14px] transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-default'
const PLAIN = `${BUTTON} border-border text-text-primary hover:border-border-accent`
const PRIMARY = `${BUTTON} min-w-20 border-accent-orange/60 font-bold text-accent-orange hover:border-accent-orange`

export function RaidReplay({ stage, buffNames, notes }: {
  stage: ReplayStage
  buffNames: Record<string, string>
  notes?: Record<string, string>
}) {
  const frames = useMemo(() => buildFrames(stage), [stage])
  const maxHp = useMemo(() => buildMaxHp(stage), [stage])
  const labels = useMemo(() => unitLabels(stage.units), [stage])
  const bounds = useMemo(() => usedBounds(stage, frames), [stage, frames])
  const boss = Object.keys(stage.units).find((id) => stage.units[id].boss) ?? Object.keys(stage.units)[0]
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [focus, setFocus] = useState(boss)
  const last = stage.steps.length

  // 「有人真的在看」只記一次：播放、換步、拖曳都算，單純打開頁面不算
  const counted = useRef(false)
  const touch = () => {
    if (counted.current) return
    counted.current = true
    trackAction('act_raid_replay')
  }
  const go = (n: number) => { touch(); setPlaying(false); setIndex(Math.max(0, Math.min(last, n))) }

  useEffect(() => {
    if (!playing) return
    const t = setTimeout(() => {
      setIndex(index + 1)
      if (index + 1 >= last) setPlaying(false)
    }, STEP_MS)
    return () => clearTimeout(t)
  }, [playing, index, last])

  const togglePlay = () => {
    touch()
    if (!playing && index >= last) setIndex(0)
    setPlaying(!playing)
  }

  // 方向鍵換步。滑桿與下拉選單自己會用到方向鍵，讓給它們
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1) }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1) }
  }

  const step = index > 0 ? stage.steps[index - 1] : undefined
  const before = frames[Math.max(0, index - 1)], frame = frames[index]
  const lines = step ? damageLines(step, stage.units) : []

  return (
    <div onKeyDown={onKeyDown} className="grid gap-4 rounded-xl border border-border bg-bg-card p-3 sm:p-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0">
        <ReplayBoard
          stage={stage} bounds={bounds} frame={frame} maxHp={maxHp[index]} previous={step ? before : undefined} labels={labels}
          actor={step?.unit} at={step?.at} lines={lines} focus={focus} onFocus={setFocus}
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" className={PRIMARY} onClick={togglePlay}>
            {playing ? '暫停' : '播放'}
          </button>
          <button type="button" className={PLAIN} onClick={() => go(index - 1)} disabled={index === 0}>上一步</button>
          <button type="button" className={PLAIN} onClick={() => go(index + 1)} disabled={index === last}>下一步</button>
          <input
            type="range" min={0} max={last} value={index} aria-label="步驟" aria-valuetext={index ? `第 ${index} 步，共 ${last} 步` : '開場站位'}
            onChange={(e) => go(Number(e.target.value))}
            className="h-11 min-w-[140px] flex-1 accent-accent-orange"
          />
        </div>
      </div>
      <div className="min-w-0 space-y-3">
        {/* 自動播放時不逐步念出來，會蓋掉使用者正在聽的內容 */}
        <div aria-live={playing ? 'off' : 'polite'}>
          <ReplayDetail stage={stage} step={step} index={index} before={before} frame={frame} labels={labels} lines={lines} buffNames={buffNames} note={index ? notes?.[index] : undefined} />
        </div>
        <ReplayUnitHp stage={stage} frame={frame} maxHp={maxHp[index]} labels={labels} focus={focus} onFocus={setFocus} />
        <ReplaySteps stage={stage} frames={frames} labels={labels} index={index} notes={notes} onSelect={go} />
      </div>
    </div>
  )
}
