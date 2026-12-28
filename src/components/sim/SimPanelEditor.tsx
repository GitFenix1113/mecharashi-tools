import { useState, type ReactNode } from 'react'
import { PILOT_PANEL, panelValue, WEAPON_PANEL, type PanelInput } from '../../lib/sim/panelInput'
import { FIELD, FIELD_BTN, fieldBorder } from './fieldTone'

// ─── 面板覆寫的輸入（PLAN-065-C C-3；065-D C-5 起共用）──────────────────────────────

interface Props {
  value: PanelInput
  onChange: (next: Record<string, string>) => void
  weapons: ReadonlyArray<{ key: string; name: string }>
  /** 引擎算出來的面板，當作沒填時的提示 */
  engine: Readonly<Record<string, number>>
  /** 要特別說明的狀態，寫在最上面 */
  note?: ReactNode
}

export function SimPanelEditor({ value, onChange, weapons, engine, note }: Props) {
  /** 一開始就有填的才先展開；之後開關由使用者決定，清掉最後一格時不會突然收起來 */
  const [open] = useState(() => Object.keys(value).length > 0)
  const filled = Object.values(value).filter((v) => typeof panelValue(v) === 'number').length
  const field = (key: string, label: string) => {
    const bad = panelValue(value[key]) === undefined
    return (
      <label key={key} className="flex items-center justify-between gap-1 min-w-0">
        <span className="shrink-0">{label}</span>
        <input
          inputMode="numeric" value={value[key] ?? ''} placeholder={engine[key] === undefined ? '' : String(engine[key])} aria-invalid={bad} maxLength={7}
          title={bad ? '要填 0 以上的數字，這一項沒有算進去' : undefined}
          onChange={(e) => onChange({ ...value, [key]: e.target.value })}
          className={`${FIELD} ${fieldBorder(bad)} w-full min-w-0 max-w-20`}
        />
      </label>
    )
  }
  return (
    <details className="@container" open={open}>
      <summary className="cursor-pointer text-[12px] text-text-secondary">
        面板覆寫（照遊戲畫面填，留空＝用算出來的）{filled > 0 && <span className="text-accent-cyan ml-2">已填 {filled} 項</span>}
      </summary>
      <div className="mt-2 space-y-2 text-[12px] text-text-secondary">
        {note}
        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 @min-[520px]:flex @min-[520px]:flex-wrap">
          {PILOT_PANEL.map((p) => field(p.key, p.label))}
        </div>
        {weapons.map((w) => (
          <div key={w.key} className="gap-2 space-y-1 @min-[520px]:flex @min-[520px]:items-center @min-[520px]:space-y-0">
            <div className="text-text-dim @min-[520px]:w-48">{w.name}</div>
            <div className="grid grid-cols-3 gap-2 @min-[520px]:flex">
              {WEAPON_PANEL.map((p) => field(`${p.prefix}:${w.key}`, p.label))}
            </div>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={FIELD_BTN} disabled={Object.keys(engine).length === 0} onClick={() => onChange(Object.fromEntries(Object.entries(engine).map(([k, v]) => [k, String(v)])))}>帶入算出來的數字</button>
          <button type="button" className={FIELD_BTN} disabled={Object.keys(value).length === 0} onClick={() => onChange({})}>清空</button>
        </div>
      </div>
    </details>
  )
}
