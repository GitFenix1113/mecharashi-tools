import type { Action } from '../../lib/autochess/engine'
import { explain } from '../../lib/autochess/explain'
import type { ChessData, Unit } from '../../lib/autochess/types'
import { ChessFace } from './ChessArt'

export interface StepLog { turn: number; actions: Action[] }

const BTN = 'cursor-pointer rounded border px-3 py-1.5 text-[13px] disabled:cursor-default disabled:opacity-40'

/** 逐步看 AI 的理由（PLAN-071 B-5）：每一步寫出它打誰、為什麼。不寫傷害數字，也不判勝負。 */
export function StepPanel({ data, log, canNext, over, onNext, onBack, onRestart }: {
  data: ChessData
  log: StepLog[]
  canNext: boolean
  over: boolean
  onNext: () => void
  onBack: () => void
  onRestart: () => void
}) {
  const names = new Map(data.units.map((u) => [u.id, u.name]))
  const nameOf = (u: Unit) => names.get(u.pilot)!
  const headline = ({ decision: d, from, to }: Action) => {
    if (!d.skill) return from === to ? '原地待機' : '移動'
    return `${from === to ? '' : '移動後'}「${data.skills[d.skill].name}」${d.kind === 'heal' ? '修' : '打'}${d.affected.map(nameOf).join('、')}`
  }
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <button type="button" disabled={!canNext} onClick={onNext} className={`${BTN} border-accent-orange bg-accent-orange px-5 font-bold text-bg-dark`}>下一步</button>
        <button type="button" disabled={!log.length} onClick={onBack} className={`${BTN} border-border text-text-primary hover:border-border-accent`}>上一步</button>
        <button type="button" disabled={!log.length} onClick={onRestart} className={`${BTN} border-border text-text-primary hover:border-border-accent`}>從頭換一種結果</button>
      </div>
      <p aria-live="polite" className="mb-2 text-[12px] text-text-secondary">
        {canNext ? (log.length ? `第 ${log.at(-1)!.turn} 回合，已行動 ${log.length} 次` : '按「下一步」，一次看一台機體怎麼決定。') : over ? '有一方已經全數倒下，推演到這裡。' : '推演只到第 2 回合：再往後每次的局面差太多，猜不準。'}
      </p>
      <ol className="flex flex-col gap-1.5">
        {[...log.entries()].reverse().map(([i, { turn, actions }]) => (
          <li key={i} className={`flex items-start gap-2 rounded-lg border p-2 ${i === log.length - 1 ? 'border-accent-orange bg-accent-orange/10' : 'border-border bg-bg-card'}`}>
            <ChessFace pilot={actions[0].actor.pilot} name={nameOf(actions[0].actor)} side={actions[0].actor.side} className="size-9" />
            <div className="min-w-0 flex-1 text-[13px] leading-snug">
              <p className="font-bold">{nameOf(actions[0].actor)}<span className="ml-2 text-[12px] font-normal text-text-secondary">第 {turn} 回合</span></p>
              {actions.map((a, n) => (
                <div key={n}>
                  <p>{a.follow && '追加：'}{headline(a)}{a.downed.length > 0 && <span className="ml-1.5 text-accent-red">{a.downed.map(nameOf).join('、')}可能倒下</span>}</p>
                  {!a.follow && <p className="text-[12px] text-text-secondary">{explain(a.decision, nameOf)}</p>}
                </div>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}
