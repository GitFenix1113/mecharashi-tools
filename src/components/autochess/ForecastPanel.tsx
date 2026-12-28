import type { ForecastRow, ForecastTarget } from '../../lib/autochess/predict'
import type { SeasonCheck } from '../../lib/autochess/seasons'
import type { Placement } from '../../lib/autochess/types'
import { ChessFace } from './ChessArt'

const percent = (rate: number) => (rate >= 0.995 ? '100%' : rate < 0.01 ? '<1%' : `${Math.round(rate * 100)}%`)
const VERB: Record<ForecastTarget['kind'], string> = { attack: '打', area: '範圍打', heal: '修', none: '打不到人，只移動' }

/** 前兩回合每台機體會打誰（PLAN-071 B-4）。點一列就在棋盤上只看它的箭頭。 */
export function ForecastPanel({ turns, turn, onTurn, units, nameOf, selected, onSelect, checked }: {
  turns: ForecastRow[][] | null
  turn: number
  onTurn: (turn: number) => void
  units: Placement[]
  nameOf: (key: string) => string
  selected: string | null
  onSelect: (key: string) => void
  checked: SeasonCheck | null
}) {
  const byKey = new Map(units.map((u) => [u.key, u]))
  return (
    <div>
      <div className="mb-2 flex items-center gap-1.5">
        {[0, 1].map((t) => (
          <button key={t} type="button" aria-pressed={turn === t} onClick={() => onTurn(t)} className={`cursor-pointer rounded border px-3 py-1.5 text-[13px] ${turn === t ? 'border-accent-orange bg-accent-orange/15 text-accent-orange' : 'border-border text-text-secondary hover:border-border-accent'}`}>第 {t + 1} 回合</button>
        ))}
        <span className="ml-1 text-[12px] text-text-secondary">{turns ? '由上到下就是出手順序' : '計算中…'}</span>
      </div>
      {turns && (
        <ol className="flex flex-col gap-1.5">
          {turns[turn].map((row) => {
            const me = byKey.get(row.key)
            if (!me) return null
            return (
              <li key={row.key}>
                <button type="button" aria-pressed={selected === row.key} onClick={() => onSelect(row.key)} className={`flex w-full cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-left ${selected === row.key ? 'border-accent-orange bg-accent-orange/10' : 'border-border bg-bg-card hover:border-border-accent'}`}>
                  <ChessFace pilot={me.pilot} name={nameOf(row.key)} side={me.side} className="size-9" />
                  <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                    <span className="shrink-0 text-[13px] leading-tight font-bold sm:w-28">
                      {nameOf(row.key)}
                      {row.alive < 0.98 && <span className="ml-2 text-[12px] font-normal whitespace-nowrap text-text-secondary sm:ml-0 sm:block">{percent(1 - row.alive)} 來不及出手</span>}
                    </span>
                    <span className="flex min-w-0 flex-col gap-1">
                      {row.targets.slice(0, 3).map((t) => (
                        <span key={t.kind + t.keys.join()} className={`flex items-center gap-1.5 text-[12px] ${t.rate < 0.3 ? 'text-text-secondary' : ''}`}>
                          <span className="w-10 shrink-0 text-right font-mono font-bold">{percent(t.rate)}</span>
                          <span className="shrink-0">{VERB[t.kind]}</span>
                          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                            {t.keys.map((k) => {
                              const u = byKey.get(k)
                              return u && <span key={k} className="inline-flex items-center gap-1"><ChessFace pilot={u.pilot} name={nameOf(k)} side={u.side} className="size-6" />{t.keys.length < 4 && nameOf(k)}</span>
                            })}
                          </span>
                        </span>
                      ))}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      )}
      <p className="mt-2 text-[12px] leading-relaxed text-text-secondary">
        上面打誰的百分比，是同一個佈陣推演 120 次的結果，只是粗略估計{checked ? `：拿 ${checked.battles} 場實戰核對，最可能的目標在第 1 回合約 ${checked.turns[0]}% 正確，第 2 回合約 ${checked.turns[1]}%。` : '，這一屆還沒有和實戰核對過。'}
        {turn === 1 && '箭頭從開場位置畫起，第 2 回合時機體多半已經移動。'}
      </p>
    </div>
  )
}
