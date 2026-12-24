import type { ReactNode } from 'react'
import { RefChip } from '../../refs/RefChip'
import {
  EFFECT_SOURCE, EXTRA_DAMAGE, REPLAY_PARTS, isDown, stepAction, stepDamage,
  type DamageRelation, type DamageSource, type Frame, type Impact, type PartHp, type ReplayBuff, type ReplayStage, type ReplayStep,
} from '../../../lib/raidGuides'
import { BuffChips, UnitBuffs, type BuffItem, type HeldBuffs } from './ReplayBuffs'
import { ReplayFace } from './ReplayFace'

// ─── 這一步的說明與單位耐久（PLAN-069 B-2、F）───────────────────────────────
//
// 傷害以「目標」為單位：誰少了多少、哪個部位被打爆、是誰打的。前兩個目標直接攤開，其餘點開看。

const fmt = (n: number) => n.toLocaleString('en-US')
type Labels = Record<string, { name: string; tag: string }>
const RELATION: Record<DamageRelation, string> = { self: '', link: '協力攻擊', counter: '回擊', effect: '' }

export function ReplayDetail({ stage, step, index, before, frame, labels, impacts, buffs, held, note }: {
  stage: ReplayStage
  /** 沒有 ⇒ 開場站位 */
  step?: ReplayStep
  index: number
  before: Frame
  frame: Frame
  labels: Labels
  impacts: Impact[]
  buffs: Record<string, ReplayBuff>
  /** 單位在這一步之後的效果狀態 */
  held: (unit: string) => HeldBuffs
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
  const changes = groupBuffs(step, buffs), total = stepDamage(step, stage.units)
  const hurt = impacts.filter((t) => t.damage || t.heal), unhurt = impacts.filter((t) => !t.damage && !t.heal)
  // 出手者的變化緊接在名字下面、目標的放在各自的傷害卡裡：多數變化是這兩種，排在最後會被捲到看不見
  const mine = changes.get(step.unit), others = [...changes].filter(([id]) => id !== step.unit && !hurt.some((t) => t.to === id))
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
        {total > 0 && (
          <p className="ml-auto shrink-0 text-right">
            <span className="block text-[12px] text-text-secondary">合計傷害</span>
            <b className="font-[JetBrains_Mono,monospace] text-[20px] leading-tight text-accent-yellow tabular-nums">{fmt(total)}</b>
          </p>
        )}
      </div>
      {note && (
        <p className="mt-2 rounded border border-accent-orange/40 bg-accent-orange/10 px-3 py-2 text-[13.5px] leading-relaxed text-text-primary whitespace-pre-line">
          <span className="mr-1.5 font-bold text-accent-orange">站長</span>{note}
        </p>
      )}
      {mine && <div key={index} className="mt-2.5"><BuffChips items={mine} dict={buffs} held={held(step.unit)} /></div>}
      {impacts.length > 0 && (
        <div className="mt-3 space-y-2">
          {hurt.map((t, i) => <ImpactCard key={`${index}-${t.to}`} impact={t} stage={stage} labels={labels} open={i < 2} changes={t.to === step.unit ? undefined : changes.get(t.to)} buffs={buffs} held={held(t.to)} />)}
          {unhurt.length > 0 && <p className="text-[13px] text-text-secondary">沒有造成傷害：{unhurt.map((t) => labels[t.to].name).join('、')}</p>}
        </div>
      )}
      {others.length > 0 && (
        <ul className="mt-3 space-y-2 text-[13px]">
          {others.map(([id, items]) => (
            <li key={`${index}-${id}`}>
              <span className="mb-1 block text-text-secondary">{labels[id].name}</span>
              <BuffChips items={items} dict={buffs} held={held(id)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** 一個目標這一步受到的傷害或回復 */
function ImpactCard({ impact: t, stage, labels, open, changes, buffs, held }: {
  impact: Impact
  stage: ReplayStage
  labels: Labels
  open: boolean
  /** 這一步獲得或失去的效果 */
  changes?: BuffItem[]
  buffs: Record<string, ReplayBuff>
  held: HeldBuffs
}) {
  const u = stage.units[t.to], enemy = u.side === 'enemy'
  const broken = t.down || u.whole ? [] : t.parts.filter((p) => p.broken).map((p) => REPLAY_PARTS[p.part])
  return (
    <details open={open} className={`rounded-lg border bg-bg-dark/40 ${enemy ? 'border-accent-red/40' : 'border-accent-cyan/40'}`}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-2.5 py-2 [&::-webkit-details-marker]:hidden">
        <ReplayFace unit={u} tag={labels[t.to].tag} className="w-8 h-8 text-[13px]" />
        <span className="min-w-0 flex-1 text-[14px] font-bold leading-snug text-text-primary">
          {labels[t.to].name}
          {t.down && <Badge>擊破</Badge>}
          {broken.length > 0 && <Badge>{broken.join('、')}破壞</Badge>}
        </span>
        <span className="shrink-0 text-right font-[JetBrains_Mono,monospace] text-[17px] font-bold leading-tight tabular-nums">
          {t.damage > 0 && <span className={`block ${enemy ? 'text-accent-yellow' : 'text-accent-red'}`}>−{fmt(t.damage)}</span>}
          {t.heal > 0 && <span className="block text-accent-green">+{fmt(t.heal)}</span>}
        </span>
      </summary>
      <div className="space-y-1.5 px-2.5 pb-2.5">
        {t.parts.map((p) => {
          const w = (n: number) => `${p.max ? Math.max(0, Math.min(100, (n / p.max) * 100)) : 0}%`
          return (
            <div key={p.part} className="grid grid-cols-[32px_minmax(0,1fr)_60px_62px] items-center gap-2 text-[12.5px]">
              <span className="text-text-secondary">{u.whole ? '耐久' : REPLAY_PARTS[p.part]}</span>
              {/* 亮色那段是這一步少掉（或補回）的耐久 */}
              <span className="relative h-2.5 overflow-hidden rounded-full bg-bg-card" aria-hidden>
                <span className={`absolute inset-y-0 left-0 ${p.after > p.before ? 'bg-accent-green' : 'bg-accent-yellow'}`} style={{ width: w(Math.max(p.before, p.after)) }} />
                <span className={`absolute inset-y-0 left-0 ${enemy ? 'bg-[#b03a3a]' : 'bg-[#0a7f95]'}`} style={{ width: w(Math.min(p.before, p.after)) }} />
              </span>
              <b className={`text-right font-[JetBrains_Mono,monospace] tabular-nums ${p.heal && !p.damage ? 'text-accent-green' : 'text-text-primary'}`}>{p.damage ? `−${fmt(p.damage)}` : p.heal ? `+${fmt(p.heal)}` : '0'}</b>
              <span className="text-right font-[JetBrains_Mono,monospace] text-text-secondary tabular-nums">{p.broken ? '破壞' : fmt(p.after)}</span>
            </div>
          )
        })}
        {t.sources.length > 0 && (
          <ul className="space-y-1 border-t border-border pt-1.5 text-[12.5px] text-text-secondary">
            {t.sources.map((s) => <Source key={s.from} source={s} stage={stage} name={s.from === EFFECT_SOURCE ? '效果傷害' : labels[s.from].name} />)}
          </ul>
        )}
        {changes && <div className="border-t border-border pt-2"><BuffChips items={changes} dict={buffs} held={held} /></div>}
      </div>
    </details>
  )
}

/** 一個出手者打的，依武器分列。同一次出手常常左右手各打各的，附加傷害另計 */
function Source({ source: s, stage, name }: { source: DamageSource; stage: ReplayStage; name: string }) {
  const number = (n: number) => <b className="font-[JetBrains_Mono,monospace] text-text-primary tabular-nums">{fmt(n)}</b>
  const arms = s.relation === 'effect' ? [] : s.arms.filter((x) => x.damage > 0 || s.arms.length === 1).sort((a, b) => Number(a.arm === EXTRA_DAMAGE) - Number(b.arm === EXTRA_DAMAGE) || b.damage - a.damage)
  return (
    <li>
      <span className="flex items-baseline justify-between gap-2">
        <span><b className="text-text-primary">{name}</b>{RELATION[s.relation] && `（${RELATION[s.relation]}）`}</span>
        {(arms.length !== 1) && number(s.damage)}
      </span>
      {arms.map((x) => {
        const arm = x.arm === undefined || x.arm === EXTRA_DAMAGE ? undefined : stage.arms[x.arm]
        return (
          <span key={x.arm ?? 'unknown'} className="flex items-baseline justify-between gap-2 pl-2.5">
            <span className="min-w-0">
              {arm?.hand && <span className="mr-1.5 inline-block rounded bg-bg-card px-1 text-[12px] font-bold text-accent-cyan">{arm.hand}</span>}
              {arm ? arm.names.join('＋') : x.arm === EXTRA_DAMAGE ? '附加傷害' : '武器不明'}・{x.hits} 擊
            </span>
            {number(x.damage)}
          </span>
        )
      })}
    </li>
  )
}

const Badge = ({ children }: { children: ReactNode }) => <span className="ml-2 inline-block rounded bg-accent-red/25 px-1.5 text-[12px] font-bold text-text-primary">{children}</span>

/** 這一步誰獲得、失去了什麼。同一個單位先列獲得；看不到的常駐加成不列 */
function groupBuffs(step: ReplayStep, dict: Record<string, ReplayBuff>): Map<string, BuffItem[]> {
  const out = new Map<string, BuffItem[]>()
  for (const [u, b, n] of step.buffs ?? []) if (!dict[b]?.hidden) out.set(u, [...(out.get(u) ?? []), { id: String(b), count: n, delta: true }])
  for (const items of out.values()) items.sort((a, b) => Math.sign(b.count) - Math.sign(a.count))
  return out
}

export function ReplayUnitHp({ stage, frame, maxHp, labels, focus, onFocus, held, buffs }: {
  stage: ReplayStage
  frame: Frame
  maxHp: Record<string, PartHp>
  labels: Labels
  focus: string
  onFocus: (unit: string) => void
  held: HeldBuffs
  buffs: Record<string, ReplayBuff>
}) {
  const id = focus
  if (!frame[id]) return null
  const u = stage.units[id], s = frame[id]
  const rows = u.whole ? [{ label: '耐久', cur: s[2], max: maxHp[id][0] }] : REPLAY_PARTS.map((label, i) => ({ label, cur: s[2 + i] ?? 0, max: maxHp[id][i] }))
  const group = (side: 'ally' | 'enemy') => Object.keys(stage.units).filter((k) => stage.units[k].side === side && frame[k])
  return (
    <div>
      <label className="flex items-center gap-2 text-[12.5px] text-text-secondary">
        <span className="shrink-0">單位</span>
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
      <UnitBuffs key={id} held={held} dict={buffs} />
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
