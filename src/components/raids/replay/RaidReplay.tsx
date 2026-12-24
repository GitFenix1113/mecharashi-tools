import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { trackAction } from '../../../lib/analytics/track'
import {
  aimRange, buildAims, buildBuffs, buildFrames, buildMaxHp, stepImpacts, stepMs, stepRange, unitLabels, usedBounds, walkMs,
  type ReplayBuff, type ReplayStage,
} from '../../../lib/raidGuides'
import { ReplayBoard, ReplayLegend } from './ReplayBoard'
import { ReplayDetail, ReplayUnitHp } from './ReplayDetail'
import { ReplaySteps } from './ReplaySteps'

// ─── 一關的重播（PLAN-069 Phase B）──────────────────────────────────────────
//
// index 0 ＝ 開場站位，n ＝ 第 n 步做完。盤面一次算好（buildFrames），拖曳時只是換一格，不必重放。
// 呼叫端用 key={group} 換關，狀態自然歸零。

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const BUTTON = 'min-h-11 rounded-lg border bg-bg-card px-3.5 text-[14px] transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-default'
const PLAIN = `${BUTTON} border-border text-text-primary hover:border-border-accent`
const PRIMARY = `${BUTTON} min-w-20 border-accent-orange/60 font-bold text-accent-orange hover:border-accent-orange`

/** 棋盤上要畫誰的攻擊範圍 */
type RangeMode = 'actor' | 'focus' | 'off'
const RANGE_MODES: [RangeMode, string][] = [['actor', '出手者'], ['focus', '選取的單位'], ['off', '不顯示']]

/** 棋盤旁邊那一欄：這一步發生什麼，或選到的單位現在是什麼狀態 */
type Side = 'step' | 'unit'

export function RaidReplay({ stage, buffs, notes }: {
  stage: ReplayStage
  buffs: Record<string, ReplayBuff>
  notes?: Record<string, string>
}) {
  const frames = useMemo(() => buildFrames(stage), [stage])
  const maxHp = useMemo(() => buildMaxHp(stage), [stage])
  const aims = useMemo(() => buildAims(stage), [stage])
  const active = useMemo(() => buildBuffs(stage), [stage])
  const labels = useMemo(() => unitLabels(stage.units), [stage])
  const bounds = useMemo(() => usedBounds(stage, frames), [stage, frames])
  const boss = Object.keys(stage.units).find((id) => stage.units[id].boss) ?? Object.keys(stage.units)[0]
  const [index, setIndex] = useState(0)
  // 換到下一步、或從清單點一步時演走路；往回看、拖曳跳步時直接到位
  const [walking, setWalking] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [focus, setFocus] = useState(boss)
  const [mode, setMode] = useState<RangeMode>('actor')
  const [side, setSide] = useState<Side>('step')
  const last = stage.steps.length

  // 「有人真的在看」只記一次：播放、換步、拖曳都算，單純打開頁面不算
  const counted = useRef(false)
  const touch = () => {
    if (counted.current) return
    counted.current = true
    trackAction('act_raid_replay')
  }
  const show = (n: number, walk: boolean) => { setWalking(walk && !reducedMotion()); setIndex(n) }
  const go = (n: number, walk = n === index + 1) => { touch(); setPlaying(false); show(Math.max(0, Math.min(last, n)), walk) }

  useEffect(() => {
    if (!playing || index >= last) return
    const t = setTimeout(() => {
      setWalking(!reducedMotion())
      setIndex(index + 1)
      if (index + 1 >= last) setPlaying(false)
    }, index === 0 ? 700 : stepMs(stage.steps[index - 1]))
    return () => clearTimeout(t)
  }, [playing, index, last, stage])

  const togglePlay = () => {
    touch()
    if (!playing && index >= last) show(0, false)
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
  const impacts = step ? stepImpacts(step, stage.units, before, frame, maxHp[index]) : []
  const delay = walking ? walkMs(step?.path) : 0
  // 選到的單位還沒登場（往回拖時會發生）就退回首領
  const picked = frame[focus] ? focus : boss
  const range = mode === 'off' ? null : mode === 'focus' ? aimRange(stage, picked, frame, aims[index]) : step ? stepRange(stage, step, before, frame, aims[index]) : null
  const caption = range ? `${labels[range.unit].name}：${range.caption}` : mode === 'actor' && !step ? '開始播放後，會標出每一步出手者的攻擊範圍' : ''

  return (
    <div onKeyDown={onKeyDown} className="grid gap-4 rounded-xl border border-border bg-bg-card p-3 sm:p-4 lg:grid-cols-[minmax(0,1fr)_390px]">
      <div className="min-w-0">
        <ReplayBoard
          stage={stage} bounds={bounds} frame={frame} maxHp={maxHp[index]} previous={step ? before : undefined} labels={labels}
          index={index} step={step} impacts={impacts} walking={walking} delay={delay} focus={picked} onFocus={(id) => { setFocus(id); setSide('unit') }} range={range}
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
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <div role="group" aria-label="攻擊範圍" className="flex items-center gap-1.5 text-[13px] text-text-secondary">
            <span className="shrink-0">攻擊範圍</span>
            <span className="inline-flex overflow-hidden rounded-lg border border-border">
              {RANGE_MODES.map(([k, label]) => (
                <button
                  key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)}
                  className={`min-h-9 border-l border-border px-2.5 transition-colors first:border-l-0 cursor-pointer ${mode === k ? 'bg-accent-orange/15 font-bold text-accent-orange' : 'text-text-secondary hover:text-text-primary'}`}
                >{label}</button>
              ))}
            </span>
          </div>
          {/* 固定高度：播放時每一步的字數不同，不能讓下面的內容跟著跳 */}
          <p className="min-h-[2.6em] min-w-[220px] flex-1 content-center text-[13px] leading-snug text-text-primary">{caption}</p>
        </div>
      </div>
      {/* 桌面版高度跟著棋盤走、內容自己捲：每一步的傷害多寡不同，撐開的話播放時整頁會一直跳 */}
      <div className="relative min-w-0">
        <div className="lg:absolute lg:inset-0 lg:overflow-y-auto lg:pr-1" aria-live={playing ? 'off' : 'polite'}>
          <div role="tablist" aria-label="說明" className="sticky top-0 z-10 mb-3 grid grid-cols-2 gap-1 bg-bg-card pb-1">
            {([['step', '這一步'], ['unit', `單位：${labels[picked].name}`]] as [Side, string][]).map(([k, label]) => (
              <button
                key={k} type="button" role="tab" aria-selected={side === k} onClick={() => setSide(k)}
                className={`min-h-10 truncate rounded-lg border px-2 text-[13.5px] transition-colors cursor-pointer ${side === k ? 'border-accent-orange bg-accent-orange/10 font-bold text-accent-orange' : 'border-border text-text-secondary hover:text-text-primary'}`}
              >{label}</button>
            ))}
          </div>
          {side === 'step'
            ? (
              <ReplayDetail
                stage={stage} step={step} index={index} before={before} frame={frame} labels={labels} impacts={impacts}
                buffs={buffs} note={index ? notes?.[index] : undefined}
              />
            )
            : <ReplayUnitHp stage={stage} frame={frame} maxHp={maxHp[index]} labels={labels} focus={picked} onFocus={setFocus} active={active[index][picked]} buffs={buffs} />}
        </div>
      </div>
      <ReplaySteps stage={stage} frames={frames} labels={labels} index={index} notes={notes} onSelect={(n) => go(n, true)} />
      <div className="self-start"><ReplayLegend stage={stage} bounds={bounds} /></div>
    </div>
  )
}
