import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ReportBox } from '../../components/autochess/ReportBox'
import { BondPicker } from '../../components/autochess/BondPicker'
import { ChessBoard, type BoardArrow } from '../../components/autochess/ChessBoard'
import { ChessFace } from '../../components/autochess/ChessArt'
import { ForecastPanel } from '../../components/autochess/ForecastPanel'
import { RulesTab } from '../../components/autochess/RulesTab'
import { StepPanel } from '../../components/autochess/StepPanel'
import { WinRateCard } from '../../components/autochess/WinRateCard'
import { BOARD_W, ZONE, cellOf, createEngine, type Action, type Battle, type ChessEngine } from '../../lib/autochess/engine'
import { MAX_TEAM, decodeFormation, encodeFormation, formationSeason } from '../../lib/autochess/formationCode'
import { FORECAST_RUNS, canStep, createForecast, type ForecastRow } from '../../lib/autochess/predict'
import { SEASONS, currentSeason, seasonStatus, type ChessSeason } from '../../lib/autochess/seasons'
import type { Placement, Side, Star } from '../../lib/autochess/types'
import { WIN_RUNS, createWinRate } from '../../lib/autochess/winRate'

// ─── 爭鋒戰局推演台（PLAN-071）────────────────────────────────────────────────
//
// 目的是讓玩家理解 AI 怎麼選人、粗略看前兩回合，再粗估勝率。勝率一定要和「有隨機、只是評估」一起出現；不放傷害數字。
// 全部在瀏覽器裡算，不讀資料庫。
// 每一屆的資料與規則放在 lib/autochess/seasons.ts；換屆就是整個 Simulator 重新開始。

const NOW = Date.now()
const CURRENT = currentSeason(SEASONS, NOW)
const STATUS = { upcoming: '尚未開放', open: '', ended: '活動已結束，內容保留參考' } as const
/** 每一屆各記一份佈陣；第一屆沿用原本的名稱 */
const saveKey = (season: number) => `mecharashi_autochess_formation${season > 1 ? `_${season}` : ''}`
const SIDES = [['ally', '我方'], ['enemy', '敵方']] as const
const PANELS = [['setup', '排陣'], ['forecast', '預測'], ['steps', '逐步看']] as const
const AI_LABEL = ['不鎖定', '打最近', '打最遠'] as const
const nextStar = (star: Star) => ((star % 3) + 1) as Star
const SMALL_BTN = 'cursor-pointer rounded border border-border px-2 py-1 text-[12px] text-text-primary hover:border-border-accent disabled:cursor-default disabled:opacity-40'

/** 新機體放哪一格：靠近對手的那一排先放，從中間往兩邊 */
function freeCell(units: Placement[], side: Side): number | null {
  const taken = new Set(units.map((u) => u.cell)), [lo, hi] = ZONE[side]
  const rows = side === 'ally' ? [hi, hi - 1, lo] : [lo, lo + 1, hi]
  for (const y of rows) for (let i = 0; i < BOARD_W; i++) {
    const cell = cellOf(BOARD_W / 2 + (i % 2 ? -(i + 1) / 2 : i / 2), y)
    if (!taken.has(cell)) return cell
  }
  return null
}

function savedFormation(season: number, engine: ChessEngine): Placement[] {
  try { return decodeFormation(localStorage.getItem(saveKey(season)) ?? '', season, engine.pilots) ?? [] } catch { return [] }
}

interface Frame { battle: Battle; actions: Action[] }

/** 雙方都有機體才能預測 */
const hasBoth = (units: Placement[]) => SIDES.every(([s]) => units.some((u) => u.side === s))

export default function AutoChessPage() {
  const [params] = useSearchParams(), code = params.get('f')
  const id = code ? formationSeason(code) : Number(params.get('s'))
  const season = SEASONS.find((s) => s.id === id) ?? CURRENT
  return <Simulator key={season.id} season={season} />
}

function Simulator({ season }: { season: ChessSeason }) {
  const [params, setParams] = useSearchParams()
  const engine = useMemo(() => createEngine(season.data, season.tiers), [season])
  const [opened] = useState(() => {
    const code = params.get('f'), shared = code ? decodeFormation(code, season.id, engine.pilots) : null
    return { units: shared ?? savedFormation(season.id, engine), broken: !!code && !shared, shared: !!shared }
  })
  const [units, setUnits] = useState(opened.units)
  // 只擺了敵方就先排我方；其餘從敵方開始
  const [side, setSide] = useState<Side>(opened.units.length && opened.units.every((u) => u.side === 'enemy') ? 'ally' : 'enemy')
  const [star, setStar] = useState<Star>(1)
  const [selected, setSelected] = useState<string | null>(null)
  const [panel, setPanel] = useState<(typeof PANELS)[number][0]>(opened.shared && hasBoth(opened.units) ? 'forecast' : 'setup')
  const [turn, setTurn] = useState(0)
  const [forecast, setForecast] = useState<{ units: Placement[]; turns: ForecastRow[][] } | null>(null)
  const [odds, setOdds] = useState<{ units: Placement[]; progress: number; rate: number | null } | null>(null)
  const [frames, setFrames] = useState<Frame[]>([])
  const [message, setMessage] = useState(opened.broken ? '這個陣型連結打不開，可能沒有複製完整。' : '')

  const rules = params.get('tab') === 'rules', status = STATUS[seasonStatus(season, NOW)]
  const ready = hasBoth(units)
  const byKey = useMemo(() => new Map(units.map((u) => [u.key, u])), [units])
  const nameOf = (key: string) => {
    const me = byKey.get(key)
    if (!me) return ''
    const twins = units.filter((u) => u.pilot === me.pilot && u.side === me.side)
    return engine.pilots.get(me.pilot)!.name + (twins.length > 1 ? ` ${twins.indexOf(me) + 1}` : '')
  }

  /** 陣型有變：預測與逐步都要重算 */
  const change = (next: Placement[]) => {
    setUnits(next)
    setFrames([])
    setMessage('')
    try { localStorage.setItem(saveKey(season.id), next.length ? encodeFormation(next, season.id) : '') } catch { /* 無痕模式：不記也沒關係 */ }
  }
  const update = (key: string, patch: Partial<Placement>) => change(units.map((u) => (u.key === key ? { ...u, ...patch } : u)))
  const add = (pilot: number) => {
    const cell = freeCell(units, side)
    if (cell === null || units.filter((u) => u.side === side).length >= MAX_TEAM[side]) {
      setMessage(`${side === 'ally' ? '我方' : '敵方'}最多 ${MAX_TEAM[side]} 台，先移除一台再放。`)
      return
    }
    const key = `u${Math.max(-1, ...units.map((u) => Number(u.key.slice(1)))) + 1}`
    change([...units, { key, side, pilot, star, cell }])
    setSelected(key)
  }
  const pick = (pilot: number) => {
    const mine = units.filter((u) => u.side === side && u.pilot === pilot).at(-1)
    if (!mine) return add(pilot)
    update(mine.key, { star: nextStar(mine.star) })
    setSelected(mine.key)
  }
  const load = (code: string) => {
    change(decodeFormation(code, season.id, engine.pilots) ?? [])
    setSelected(null)
    setPanel('forecast')
  }
  const tapToken = (key: string) => {
    if (panel !== 'setup') return setSelected(selected === key ? null : key)
    const u = byKey.get(key)!
    if (selected === key) return update(key, { star: nextStar(u.star) })
    setSelected(key)
    setSide(u.side)
  }

  /** 網址記分頁與屆別；目前這一屆不寫，連結才會短 */
  const go = (tab: 'rules' | null, id = season.id) =>
    setParams({ ...(tab && { tab }), ...(id !== CURRENT.id && { s: String(id) }) }, { replace: true })

  // 分享連結只在打開時讀一次；讀完就從網址拿掉（留下屆別），之後改了陣型才不會和網址對不上
  useEffect(() => {
    if (!params.has('f')) return
    setParams((p) => {
      p.delete('f')
      if (season !== CURRENT) p.set('s', String(season.id))
      return p
    }, { replace: true })
  }, [params, setParams, season])

  // 預測一次跑一小段，邊排邊算也不會卡
  useEffect(() => {
    if (!ready) return
    const job = createForecast(engine, units)
    let timer = 0
    const work = () => {
      const start = performance.now()
      while (job.runs < FORECAST_RUNS && performance.now() - start < 20) job.run()
      if (job.runs < FORECAST_RUNS) timer = window.setTimeout(work)
      else setForecast({ units, turns: job.result() })
    }
    timer = window.setTimeout(work, 100)
    return () => window.clearTimeout(timer)
  }, [engine, units, ready])
  const turns = forecast?.units === units ? forecast.turns : null

  // 勝率要從頭打到尾，比前兩回合的預測慢很多：打開「預測」、而且目標預測算完才開始
  const wantOdds = panel === 'forecast' && !rules && !!turns && !(odds?.units === units && odds.rate !== null)
  useEffect(() => {
    if (!wantOdds) return
    const job = createWinRate(engine, units)
    let timer = 0
    const work = () => {
      const start = performance.now()
      while (job.runs < WIN_RUNS && performance.now() - start < 20) job.run()
      const done = job.runs >= WIN_RUNS
      setOdds({ units, progress: job.runs / WIN_RUNS, rate: done ? job.result() : null })
      if (!done) timer = window.setTimeout(work)
    }
    timer = window.setTimeout(work)
    return () => window.clearTimeout(timer)
  }, [engine, units, wantOdds])
  const rated = odds?.units === units ? odds : null

  // ─── 逐步 ───
  const battle = frames.at(-1)?.battle ?? (ready ? engine.start(units) : null)
  const next = () => {
    if (!battle) return
    const after = engine.clone(battle)
    const actions = engine.step(after, Math.random)
    setFrames([...frames, { battle: after, actions }])
  }

  const stepping = panel === 'steps' && !!battle
  const tokens = stepping ? battle.units.filter((u) => u.hp[0] > 0) : units
  const last = stepping ? frames.at(-1)?.actions ?? [] : []
  const arrows: BoardArrow[] = stepping
    ? last.flatMap((a) => [
        ...(a.from === a.to ? [] : [{ from: a.from, to: a.to, tone: 'move' as const }]),
        ...a.decision.affected.filter((u) => u !== a.actor).map((u) => ({ from: a.to, to: u.cell, tone: a.decision.kind === 'heal' ? 'heal' as const : a.actor.side })),
      ])
    : panel === 'forecast' && turns
      ? turns[turn].filter((r) => !selected || r.key === selected).flatMap((r) => r.targets.filter((t) => t.rate >= 0.15).flatMap((t) => t.keys.filter((k) => k !== r.key).map((k) => {
          const me = byKey.get(r.key)!
          return { from: me.cell, to: byKey.get(k)!.cell, tone: t.kind === 'heal' ? 'heal' as const : me.side, weight: selected ? t.rate : t.rate * 0.25 }
        })))
      : []
  const impact = last.flatMap((a) => engine.impactCells(a.decision))

  const current = selected ? byKey.get(selected) : undefined
  const pilot = current && engine.pilots.get(current.pilot)!
  const link = `${window.location.origin}${import.meta.env.BASE_URL}tools/autochess?f=${encodeFormation(units, season.id)}`
  const share = () => navigator.clipboard.writeText(link).then(() => setMessage('已複製陣型連結。'), () => setMessage(link))

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <Link to="/tools" className="text-[12px] text-text-secondary no-underline hover:text-text-primary">← 工具</Link>
      <h1 className="mt-1 text-2xl font-bold sm:text-3xl">爭鋒戰局推演台</h1>
      <p className="mt-1 text-[14px] text-text-secondary">排好雙方站位，看 AI 前兩回合大概會先打誰、為什麼這樣選，再粗估我方勝率。戰鬥有隨機成分，結果都只是評估。</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-text-secondary">
        {SEASONS.length > 1 ? (
          <span className="flex gap-1" role="group" aria-label="第幾屆">
            {SEASONS.map((s) => (
              <button key={s.id} type="button" aria-pressed={s === season} onClick={() => go(rules ? 'rules' : null, s.id)} className={`cursor-pointer rounded border px-2.5 py-1 ${s === season ? 'border-accent-orange bg-accent-orange/15 text-accent-orange' : 'border-border hover:border-border-accent'}`}>{s.name}</button>
            ))}
          </span>
        ) : <b className="text-text-primary">{season.name}</b>}
        <span>{season.from.slice(0, 10)}～{season.to.slice(0, 10)}</span>
        {status && <span className="rounded border border-accent-yellow/50 px-2 py-0.5 text-accent-yellow">{status}</span>}
      </div>

      <div role="tablist" aria-label="爭鋒戰局" className="mt-4 mb-4 flex gap-1 border-b border-border">
        {([[false, '推演'], [true, 'AI 怎麼選人']] as const).map(([isRules, label]) => (
          <button key={label} type="button" role="tab" aria-selected={rules === isRules} onClick={() => go(isRules ? 'rules' : null)} className={`-mb-px cursor-pointer border-b-2 px-4 py-2 text-[14px] ${rules === isRules ? 'border-accent-orange font-bold text-accent-orange' : 'border-transparent text-text-secondary hover:text-text-primary'}`}>{label}</button>
        ))}
      </div>

      {rules ? <RulesTab engine={engine} season={season} /> : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <div className="lg:sticky lg:top-16">
            <ChessBoard
              tokens={tokens} pilots={engine.pilots} nameOf={nameOf} selected={selected} arrows={arrows} impact={impact}
              placing={panel === 'setup' ? side : undefined}
              onToken={stepping ? undefined : tapToken}
              onCell={panel === 'setup' && current ? (cell) => update(current.key, { cell }) : undefined}
              label="爭鋒戰局棋盤，上方是敵方、下方是我方"
              className="mx-auto max-w-[26rem]"
            />
            <div className="mx-auto mt-2 min-h-11 max-w-[26rem] text-[13px]">
              {panel === 'setup' && current && pilot ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <ChessFace pilot={current.pilot} name={pilot.name} side={current.side} className="size-8" />
                  <span className="mr-auto leading-tight"><b>{nameOf(current.key)}</b><span className="block text-[12px] text-text-secondary">{AI_LABEL[pilot.ai]}・速度 {pilot.speed}</span></span>
                  <button type="button" onClick={() => update(current.key, { star: nextStar(current.star) })} aria-label={`目前 ${current.star} 星，點一下加一星`} className="cursor-pointer rounded border border-accent-yellow bg-accent-yellow/15 px-2.5 py-1 text-accent-yellow">{'★'.repeat(current.star)}<span className="opacity-35">{'★'.repeat(3 - current.star)}</span> ＋</button>
                  <button type="button" onClick={() => add(current.pilot)} className={SMALL_BTN}>再放一台</button>
                  <button type="button" onClick={() => { change(units.filter((u) => u !== current)); setSelected(null) }} className={SMALL_BTN}>移除</button>
                </div>
              ) : (
                <p className="leading-relaxed text-text-secondary">
                  {panel === 'setup' ? '照遊戲佈陣畫面的位置擺，左右相同。點機體選取，再點一次加一星；選取後點空格可以搬過去。' : stepping ? '橘色虛線是移動，橘色格子是範圍攻擊的作用範圍。' : '點棋盤上或清單裡的機體，只看它的箭頭；越粗越可能打那台。'}
                </p>
              )}
            </div>
          </div>

          <div className="min-w-0 rounded-xl border border-border bg-bg-dark/85 p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              {PANELS.map(([key, label]) => (
                <button key={key} type="button" aria-pressed={panel === key} disabled={key !== 'setup' && !ready} onClick={() => { setPanel(key); setSelected(null) }} className={`cursor-pointer rounded-lg border px-4 py-2 text-[14px] disabled:cursor-default disabled:opacity-40 ${panel === key ? 'border-accent-orange bg-accent-orange font-bold text-bg-dark' : 'border-border bg-bg-card text-text-primary hover:border-border-accent'}`}>{label}</button>
              ))}
              <span className="ml-auto flex gap-1.5">
                <button type="button" disabled={!units.length} onClick={share} className={SMALL_BTN}>複製連結</button>
                <button type="button" disabled={!units.length} onClick={() => { change([]); setSelected(null); setPanel('setup') }} className={SMALL_BTN}>清空</button>
              </span>
            </div>
            <p role="status" className={`text-[13px] break-all text-accent-yellow ${message ? 'mb-2' : ''}`}>{message}</p>

            {panel === 'setup' && (
              <>
                <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[13px]">
                  {SIDES.map(([s, label]) => (
                    <button key={s} type="button" aria-pressed={side === s} onClick={() => { setSide(s); setSelected(null) }} className={`cursor-pointer rounded border px-3 py-1.5 ${side === s ? (s === 'ally' ? 'border-accent-cyan bg-accent-cyan/15 text-accent-cyan' : 'border-accent-red bg-accent-red/15 text-accent-red') : 'border-border text-text-secondary hover:border-border-accent'}`}>
                      排{label} {units.filter((u) => u.side === s).length}／{MAX_TEAM[s]}
                    </button>
                  ))}
                  {season.examples.map((e) => <button key={e.code} type="button" onClick={() => load(e.code)} className={SMALL_BTN}>{e.label}</button>)}
                </div>
                <BondPicker data={engine.data} side={side} team={units.filter((u) => u.side === side)} star={star} onStar={setStar} onPick={pick} />
              </>
            )}
            {panel === 'forecast' && <WinRateCard rate={rated?.rate ?? null} progress={rated?.progress ?? 0} checked={season.checked} />}
            {panel === 'forecast' && <ForecastPanel turns={turns} turn={turn} onTurn={setTurn} units={units} nameOf={nameOf} selected={selected} onSelect={(key) => setSelected(selected === key ? null : key)} checked={season.checked} />}
            {panel === 'steps' && battle && (
              <StepPanel
                data={engine.data}
                log={frames.map((f) => ({ turn: f.battle.turn, actions: f.actions }))}
                canNext={canStep(engine, battle)} over={engine.isOver(battle)}
                onNext={next} onBack={() => setFrames(frames.slice(0, -1))} onRestart={() => setFrames([])}
              />
            )}
            {panel !== 'setup' && <ReportBox link={link} />}
          </div>
        </div>
      )}
    </div>
  )
}
