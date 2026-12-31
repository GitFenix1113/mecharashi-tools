import type { SourceRef } from '../../lib/sim/contract'
import {
  defaultText, overMax, parseSwitch, switchGroup, SWITCH_GROUPS, switchLabels, yesNo,
  type AskedSwitch, type LabelOption, type SituationInput, type SwitchGroup,
} from '../../lib/sim/situation'
import { FIELD, fieldBorder } from './fieldTone'

// ─── 引擎問的戰況，一項一列（PLAN-065-D C-5，從 SimSituationEditor 拆出）───────────────
//
// 要在哪裡列哪幾組由外面決定（傷害模式把「靠運氣」收進進階）。
// 同名的分辨（附上來源或「（1）（2）」）依整份清單編，分開列也不會重複。
// ⚠ 欄位寬窄看**外層容器**不看視窗：同一份清單會放在 300px 的左欄，也會放在整頁寬的驗證台。
//   外層要有 `@container`。

export interface SwitchNames extends LabelOption {
  buffNames: ReadonlyMap<number, string>
  sourceText: (src: SourceRef) => string
  /** 這一項什麼時候用得到的補充說明；回 undefined 就不寫 */
  note?: (s: AskedSwitch) => string | undefined
}

interface Props extends SwitchNames {
  value: SituationInput
  onChange: (next: Partial<SituationInput>) => void
  groups?: readonly SwitchGroup[]
}

export function SimSwitchList({ value, onChange, groups, buffNames, sourceText, sourceEffect, showCodes, note }: Props) {
  const labels = switchLabels(value.asked, buffNames, sourceText, { showCodes, sourceEffect })
  const set = (id: string, v: string) => {
    const values = { ...value.values }
    if (v === '') delete values[id]
    else values[id] = v
    onChange({ values })
  }

  const row = (s: AskedSwitch) => {
    const from = s.sources.map(sourceText).join('、')
    const label = labels.get(s.id)!
    const text = value.values[s.id] ?? ''
    const bad = parseSwitch(s, text) === undefined
    const over = overMax(s, text)
    const usedBy = s.jobs.length === 0 ? '這次沒用到' : note?.(s)
    const [yes, no] = yesNo(s)
    return (
      <div key={s.id} className="flex items-start justify-between gap-2 @min-[520px]:flex-row-reverse @min-[520px]:justify-end">
        <div className="min-w-0 pt-1 leading-snug">
          <span className="text-text-primary">{label}</span>
          {s.kind !== 'bool' && s.max !== undefined && <span className="text-text-dim ml-2 whitespace-nowrap">{s.min ?? 0}–{s.max}</span>}
          {usedBy && <span className="text-text-dim ml-2">{usedBy}</span>}
          {!label.includes(from) && <div className="text-[11px] text-text-dim">{from}</div>}
          {over && <div className="text-[11px] text-accent-yellow">超過上限，以 {s.max} 計</div>}
          {bad && <div className="text-[11px] text-accent-red">要填 {s.min ?? 0}–{s.max ?? '…'} 的{s.kind === 'percent' ? '數字' : '整數'}，這一項沒有算進去</div>}
        </div>
        {s.kind === 'bool' || s.kind === 'enum' ? (
          <select value={text} aria-label={label} onChange={(e) => set(s.id, e.target.value)} className={`${FIELD} ${fieldBorder(bad)} w-28 shrink-0`}>
            <option value="">沒填（{defaultText(s)}）</option>
            {s.kind === 'bool'
              ? <><option value="yes">{yes}</option><option value="no">{no}</option></>
              : s.options?.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        ) : (
          <input
            inputMode="numeric" value={text} placeholder={defaultText(s)} aria-label={label} aria-invalid={bad} maxLength={7}
            onChange={(e) => set(s.id, e.target.value)}
            className={`${FIELD} ${fieldBorder(bad)} w-28 shrink-0`}
          />
        )}
      </div>
    )
  }

  const shown = SWITCH_GROUPS.filter((g) => !groups || groups.includes(g.key))
    .map((g) => ({ ...g, list: value.asked.filter((s) => switchGroup(s) === g.key) }))
    .filter((g) => g.list.length > 0)
  if (shown.length === 0) return null
  return (
    <div className="grid gap-x-6 gap-y-3 @min-[760px]:grid-cols-2">
      {shown.map((g) => (
        <div key={g.key} className="space-y-1.5 min-w-0">
          <div className="text-text-dim">{g.title}</div>
          {g.list.map(row)}
        </div>
      ))}
    </div>
  )
}
