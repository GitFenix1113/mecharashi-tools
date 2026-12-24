import type { ReactNode } from 'react'
import { RefChip } from '../../refs/RefChip'
import { REPLAY_PARTS, isDown, stepAction, type DamageLine, type Frame, type PartHp, type ReplayStage, type ReplayStep } from '../../../lib/raidGuides'
import { ReplayFace } from './ReplayFace'

// ─── 這一步的說明與單位耐久（PLAN-069 B-2）──────────────────────────────────

const fmt = (n: number) => n.toLocaleString('en-US')
type Labels = Record<string, { name: string; tag: string }>
const RELATION: Record<DamageLine['relation'], string> = { self: '', link: '聯動', counter: '回擊' }

export function ReplayDetail({ stage, step, index, before, frame, labels, lines, buffNames, note }: {
  stage: ReplayStage
  /** 沒有 ⇒ 開場站位 */
  step?: ReplayStep
  index: number
  before: Frame
  frame: Frame
  labels: Labels
  lines: DamageLine[]
  buffNames: Record<string, string>
  note?: string
}) {
  if (!step) {
    return (
      <div className="min-h-[190px]">
        <p className="text-[12.5px] text-text-secondary">開場</p>
        <p className="text-lg font-bold text-text-primary">部署站位</p>
        <p className="mt-1 text-[13.5px] text-text-secondary leading-relaxed">
          我方 {stage.squad.length} 位機師的出擊位置如棋盤所示。按「播放」或「下一步」開始，也可以直接點下面的步驟。
        </p>
      </div>
    )
  }
  const unit = stage.units[step.unit], ap = frame[step.unit]?.[6], action = stepAction(step, before)
  const gains = groupBuffs(step)
  return (
    <div className="min-h-[190px]">
      <p className="text-[12.5px] text-text-secondary tabular-nums">第 {step.turn} 回合・第 {index}／{stage.steps.length} 步</p>
      <div className="mt-1 flex items-center gap-2.5">
        <ReplayFace unit={unit} tag={labels[step.unit].tag} />
        <div className="min-w-0">
          <p className="text-[15.5px] font-bold text-text-primary leading-snug">
            <span className="mr-2.5">{labels[step.unit].name}</span>{step.ref
              ? <RefChip inner={action} entity={{ refType: 'skill', refId: step.ref, label: action }} />
              : action}
          </p>
          {ap != null && <p className="text-[12.5px] text-text-secondary tabular-nums">行動後剩 {ap} AP</p>}
        </div>
      </div>
      {note && (
        <p className="mt-2 rounded border border-accent-orange/40 bg-accent-orange/10 px-3 py-2 text-[13.5px] leading-relaxed text-text-primary whitespace-pre-line">
          <span className="mr-1.5 font-bold text-accent-orange">站長</span>{note}
        </p>
      )}
      {lines.length > 0 && (
        <ul className="mt-2 space-y-1 text-[13.5px]">
          {lines.map((l) => (
            <li key={`${l.from}>${l.to}`} className="flex flex-wrap items-baseline gap-x-2 text-text-secondary">
              <span>{labels[l.from].name} → {labels[l.to].name}{RELATION[l.relation] && `（${RELATION[l.relation]}）`}</span>
              <b className="font-[JetBrains_Mono,monospace] text-text-primary tabular-nums">{fmt(l.total)}</b>
              {!stage.units[l.to].whole && l.total > 0 && (
                <span className="text-[12px] tabular-nums">{l.parts.map((p) => `${REPLAY_PARTS[p.part]} ${fmt(p.damage)}`).join('・')}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {gains.length > 0 && (
        <ul className="mt-2 space-y-1 text-[13px] text-text-secondary">
          {gains.map(({ unit: id, items }) => (
            <li key={id}>
              {labels[id].name}：
              {items.map(([buff, n], i) => (
                <span key={buff}>
                  {i > 0 && '、'}{n > 0 ? '獲得 ' : '失去 '}
                  <RefChip inner={buffNames[buff] ?? buff} entity={{ refType: 'buff', refId: buff, label: buffNames[buff] }} />
                  {Math.abs(n) > 1 && ` ×${Math.abs(n)}`}
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function groupBuffs(step: ReplayStep): { unit: string; items: [string, number][] }[] {
  const out = new Map<string, [string, number][]>()
  for (const [u, b, n] of step.buffs ?? []) out.set(u, [...(out.get(u) ?? []), [b, n]])
  return [...out].map(([unit, items]) => ({ unit, items }))
}

export function ReplayUnitHp({ stage, frame, maxHp, labels, focus, onFocus }: {
  stage: ReplayStage
  frame: Frame
  maxHp: Record<string, PartHp>
  labels: Labels
  focus: string
  onFocus: (unit: string) => void
}) {
  // 選到的單位還沒登場（往回拖時會發生）就退回首領
  const boss = Object.keys(stage.units).find((id) => stage.units[id].boss)
  const id = frame[focus] ? focus : boss
  if (!id || !frame[id]) return null
  const u = stage.units[id], s = frame[id]
  const rows = u.whole ? [{ label: '耐久', cur: s[2], max: maxHp[id][0] }] : REPLAY_PARTS.map((label, i) => ({ label, cur: s[2 + i] ?? 0, max: maxHp[id][i] }))
  const group = (side: 'ally' | 'enemy') => Object.keys(stage.units).filter((k) => stage.units[k].side === side && frame[k])
  return (
    <div className="rounded-lg border border-border bg-bg-dark/40 p-3">
      <label className="flex items-center gap-2 text-[12.5px] text-text-secondary">
        <span className="shrink-0">耐久</span>
        <select
          value={id}
          onChange={(e) => onFocus(e.target.value)}
          className="min-w-0 flex-1 rounded border border-border bg-bg-dark px-2 py-1.5 text-[13.5px] font-bold text-text-primary"
        >
          <optgroup label="敵方">{group('enemy').map((k) => <Opt key={k} name={labels[k].name} down={isDown(frame[k])} id={k} />)}</optgroup>
          <optgroup label="我方">{group('ally').map((k) => <Opt key={k} name={labels[k].name} down={isDown(frame[k])} id={k} />)}</optgroup>
        </select>
      </label>
      <dl className="mt-2 space-y-1.5">
        {rows.map((r) => (
          <Row key={r.label} label={r.label} cur={r.cur} max={r.max} enemy={u.side === 'enemy'} />
        ))}
      </dl>
    </div>
  )
}

const Opt = ({ id, name, down }: { id: string; name: string; down: boolean }) => <option value={id}>{name}{down ? '（擊破）' : ''}</option>

function Row({ label, cur, max, enemy }: { label: ReactNode; cur: number; max: number; enemy: boolean }) {
  return (
    <div className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-2 text-[12.5px]">
      <dt className="text-text-secondary">{label}</dt>
      <dd className="h-2 overflow-hidden rounded-full bg-bg-card" aria-hidden>
        <span
          className={`block h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${enemy ? 'bg-accent-red/80' : 'bg-accent-cyan/80'}`}
          style={{ width: `${max ? Math.min(100, (cur / max) * 100) : 0}%` }}
        />
      </dd>
      <dd className="font-[JetBrains_Mono,monospace] tabular-nums text-text-primary">{fmt(cur)}<span className="text-text-dim">／{fmt(max)}</span></dd>
    </div>
  )
}
