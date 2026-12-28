import type { SourceRef } from '../../lib/sim/contract'
import { SimAllyEffects } from './SimAllyEffects'
import {
  defaultText, fillStacks, parsePct, parseSwitch, switchGroup, SWITCH_GROUPS, switchLabels,
  type AskedSwitch, type CodeOption, type SituationInput,
} from '../../lib/sim/situation'

// ─── 戰況輸入（PLAN-065-E E-1；065-D B-2 起共用）────────────────────────────────────
//
// 要填哪些由引擎決定：算過一次之後，回應會列出這套配裝要看的層數、距離、狀態，這裡照單顯示。
// 隊友給的效果引擎不知道，另外從常用清單選（SimAllyEffects）。所有動作共用同一份戰況。

interface Props extends CodeOption {
  value: SituationInput
  onChange: (next: Partial<SituationInput>) => void
  buffNames: ReadonlyMap<number, string>
  buffTexts: ReadonlyMap<number, string>
  sourceText: (src: SourceRef) => string
  /** 一次算好幾個動作時，標出這一格是哪幾個用得到；不給就不標 */
  jobText?: (job: number) => string
  /** 還沒算過、沒有東西可填時的說明 */
  emptyText?: string
}

const INPUT = 'px-1.5 py-0.5 rounded border bg-bg-dark text-text-primary text-[12px]'
const BTN = 'px-2.5 py-1 text-[12px] rounded border border-border text-text-secondary hover:text-text-primary disabled:opacity-40'
const border = (bad: boolean) => (bad ? 'border-accent-red' : 'border-border')

export function SimSituationEditor({
  value, onChange, buffNames, buffTexts, sourceText, showCodes, jobText,
  emptyText = '算過一次之後，這裡會列出這套配裝還要知道的戰況（層數、距離、狀態…）。',
}: Props) {
  const filled = value.allies.length + Object.values(value.values).filter((v) => v.trim() !== '').length + [value.targetHp, value.selfHp].filter((v) => v.trim() !== '').length
  const labels = switchLabels(value.asked, buffNames, sourceText, { showCodes })
  const set = (id: string, v: string) => {
    const values = { ...value.values }
    if (v === '') delete values[id]
    else values[id] = v
    onChange({ values })
  }

  const hp = (label: string, key: 'targetHp' | 'selfHp') => {
    const bad = parsePct(value[key]) === undefined
    return (
      <label className="flex items-center gap-1">{label}
        <input
          inputMode="decimal" value={value[key]} placeholder="100" aria-invalid={bad}
          title={bad ? '要填 0–100 的數字，這一項不會送出' : undefined}
          onChange={(e) => onChange({ [key]: e.target.value })}
          className={`${INPUT} w-16 ${border(bad)}`}
        />%
      </label>
    )
  }

  const row = (s: AskedSwitch) => {
    const from = s.sources.map(sourceText).join('、')
    const label = labels.get(s.id)!
    const text = value.values[s.id] ?? ''
    const bad = parseSwitch(s, text) === undefined
    const usedBy = s.jobs.length === 0 ? '這次沒用到' : jobText && s.jobs.map(jobText).join(' ')
    const [yes, no] = s.tier === 'T1b' ? ['發生', '不發生'] : ['有', '沒有']
    return (
      <div key={s.id} className="flex items-start gap-2">
        {s.kind === 'bool' || s.kind === 'enum' ? (
          <select value={text} aria-label={label} onChange={(e) => set(s.id, e.target.value)} className={`${INPUT} ${border(bad)} w-28 shrink-0`}>
            <option value="">沒填（{defaultText(s)}）</option>
            {s.kind === 'bool'
              ? <><option value="yes">{yes}</option><option value="no">{no}</option></>
              : s.options?.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        ) : (
          <input
            inputMode="numeric" value={text} placeholder={defaultText(s)} aria-label={label} aria-invalid={bad}
            title={bad ? `要填 ${s.min ?? 0}–${s.max ?? '…'} 的${s.kind === 'percent' ? '數字' : '整數'}，這一項不會送出` : undefined}
            onChange={(e) => set(s.id, e.target.value)}
            className={`${INPUT} ${border(bad)} w-28 shrink-0`}
          />
        )}
        <div className="min-w-0 pt-0.5 leading-snug">
          <span className="text-text-primary">{label}</span>
          {s.kind !== 'bool' && s.max !== undefined && <span className="text-text-dim ml-2">{s.min ?? 0}–{s.max}</span>}
          {usedBy && <span className="text-text-dim ml-2">{usedBy}</span>}
          {!label.startsWith(from) && <div className="text-[11px] text-text-dim">{from}</div>}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3 text-[12px] text-text-secondary">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {hp('目標剩餘耐久', 'targetHp')}
        {hp('自己剩餘耐久', 'selfHp')}
        <span className="ml-auto flex gap-2">
          <button type="button" className={BTN} disabled={!value.asked.some((s) => s.tier === 'T2b' || s.tier === 'T2c')} onClick={() => onChange({ values: fillStacks(value) })}>層數全部填滿</button>
          <button type="button" className={BTN} disabled={filled === 0} onClick={() => onChange({ values: {}, targetHp: '', selfHp: '', allies: [], asked: value.asked.filter((s) => s.jobs.length > 0) })}>清空</button>
        </span>
      </div>
      {value.asked.length === 0 && <div className="text-text-dim">{emptyText}</div>}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-3">
        {SWITCH_GROUPS.map((g) => {
          const list = value.asked.filter((s) => switchGroup(s) === g.key)
          return list.length > 0 && (
            <div key={g.key} className="space-y-1.5 min-w-0">
              <div className="text-text-dim">{g.title}</div>
              {list.map(row)}
            </div>
          )
        })}
      </div>
      <SimAllyEffects picks={value.allies} onChange={(allies) => onChange({ allies })} asked={value.asked} buffTexts={buffTexts} />
    </div>
  )
}
