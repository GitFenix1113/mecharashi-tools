import { SimAllyEffects } from './SimAllyEffects'
import { SimSwitchList, type SwitchNames } from './SimSwitchList'
import { FIELD, FIELD_BTN, fieldBorder } from './fieldTone'
import { fillStacks, parsePct, type SituationInput, type SwitchGroup } from '../../lib/sim/situation'

// ─── 戰況輸入（PLAN-065-E E-1；065-D B-2 起共用）────────────────────────────────────
//
// 要填哪些由引擎決定：算過一次之後，回應會列出這套配裝要看的層數、距離、狀態，這裡照單顯示。
// 隊友給的效果引擎不知道，另外從常用清單選（SimAllyEffects）。所有動作共用同一份戰況。

interface Props extends SwitchNames {
  value: SituationInput
  onChange: (next: Partial<SituationInput>) => void
  buffTexts: ReadonlyMap<number, string>
  /** 要不要問耐久；省略＝都問 */
  hp?: { target: boolean; self: boolean }
  /** 「層數全部填滿」要做的事；省略＝把列出來的填到上限 */
  onFill?: () => void
  /** 只列這幾組；省略＝全部 */
  groups?: readonly SwitchGroup[]
  /** 還沒算過、沒有東西可填時的說明 */
  emptyText?: string
  /** 隊友效果旁的說明 */
  allyHint?: string
}

export function SimSituationEditor({
  value, onChange, buffTexts, hp = { target: true, self: true }, groups, allyHint, onFill,
  emptyText = '算過一次之後，這裡會列出這套配裝還要知道的戰況（層數、距離、狀態…）。', ...names
}: Props) {
  const filled = value.allies.length + Object.values(value.values).filter((v) => v.trim() !== '').length + [value.targetHp, value.selfHp].filter((v) => v.trim() !== '').length

  const hpField = (label: string, key: 'targetHp' | 'selfHp') => {
    const bad = parsePct(value[key]) === undefined
    return (
      <label className="flex flex-wrap items-center justify-between gap-1">{label}
        <span className="flex items-center gap-1">
          <input
            inputMode="decimal" value={value[key]} placeholder="100" aria-invalid={bad} maxLength={6}
            onChange={(e) => onChange({ [key]: e.target.value })}
            className={`${FIELD} w-16 ${fieldBorder(bad)}`}
          />%
        </span>
        {bad && <span className="w-full text-[11px] text-accent-red">要填 0–100 的數字，這一項沒有算進去</span>}
      </label>
    )
  }

  return (
    <div className="@container text-[12px] text-text-secondary">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {hp.target && hpField('目標剩餘耐久', 'targetHp')}
          {hp.self && hpField('自己剩餘耐久', 'selfHp')}
          <span className="ml-auto flex gap-2">
            <button type="button" className={FIELD_BTN} disabled={!value.asked.some((s) => s.tier === 'T2b' || s.tier === 'T2c')} onClick={onFill ?? (() => onChange({ values: fillStacks(value) }))}>層數全部填滿</button>
            <button type="button" className={FIELD_BTN} disabled={filled === 0} onClick={() => onChange({ values: {}, targetHp: '', selfHp: '', allies: [], asked: value.asked.filter((s) => s.jobs.length > 0) })}>清空</button>
          </span>
        </div>
        {value.asked.length === 0 && emptyText && <div className="text-text-dim">{emptyText}</div>}
        <SimSwitchList value={value} onChange={onChange} groups={groups} {...names} />
        <SimAllyEffects picks={value.allies} onChange={(allies) => onChange({ allies })} asked={value.asked} buffTexts={buffTexts} hint={allyHint} />
      </div>
    </div>
  )
}
