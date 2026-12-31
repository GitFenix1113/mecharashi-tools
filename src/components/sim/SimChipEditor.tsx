import { useState } from 'react'
import { CHIP_GROUPS, chipTotals, chipValue, parseChipText } from '../../lib/sim/chips'
import type { ChipInput } from '../../lib/sim/growthMemory'
import { FIELD, FIELD_BTN, fieldBorder } from './fieldTone'

// ─── 晶片屬性合計的輸入（PLAN-065-E E-1；065-D C-5 起共用）────────────────────────────────────────
//
// 站上的配裝與分享碼都不含晶片，所以在這裡填。換配裝不會清掉：同一位機師試不同配裝時晶片通常不變。

export function SimChipEditor({ value, onChange }: { value: ChipInput; onChange: (next: ChipInput) => void }) {
  const [text, setText] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const count = Object.keys(chipTotals(value) ?? {}).length

  const paste = () => {
    const r = parseChipText(text)
    setErrors(r.errors)
    if (Object.keys(r.values).length === 0) return
    onChange(r.values) // 整段取代：留著上一位機師的項目會混在一起
    setText('')
  }

  return (
    <details className="@container">
      <summary className="cursor-pointer text-[12px] text-text-secondary">
        晶片屬性合計（留空＝不計晶片）
        {count > 0 ? <span className="text-accent-cyan ml-2">已填 {count} 項</span> : <span className="text-accent-yellow ml-2">未填</span>}
      </summary>
      <div className="mt-2 space-y-2 text-[12px] text-text-secondary">
        <div className="text-text-dim">填含培養的合計。遊戲畫面上的合計每顆都先捨去小數，會比實際少一點，所以填畫面數字算出來也會略低。</div>
        {CHIP_GROUPS.map((g) => (
          <div key={g.title} className="gap-3 @min-[520px]:flex">
            <span className="block text-text-dim w-20 shrink-0 pt-1">{g.title}</span>
            {/* 窄欄：名稱短的排兩欄，長的一列一個 */}
            <div className={`grid gap-x-3 gap-y-1.5 ${g.stats.every((s) => s.label.length <= 4) ? 'grid-cols-2' : ''} @min-[520px]:flex @min-[520px]:flex-wrap @min-[520px]:items-center`}>
              {g.stats.map(({ key, label }) => {
                const bad = chipValue(value[key] ?? '') === undefined
                return (
                  <label key={key} className="flex items-center justify-between gap-1 min-w-0"><span className="shrink-0">{label}</span>
                    <input
                      inputMode="decimal"
                      value={value[key] ?? ''}
                      aria-invalid={bad}
                      title={bad ? '要填 0–10000 的數字，這一項沒有算進去' : undefined}
                      onChange={(e) => onChange({ ...value, [key]: e.target.value })}
                      className={`${FIELD} w-20 min-w-0 ${fieldBorder(bad)}`}
                    />
                  </label>
                )
              })}
            </div>
          </div>
        ))}
        <div className="flex flex-wrap items-start gap-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={2}
            aria-label="整段貼上晶片屬性"
            placeholder="或整段貼上：射擊 1469、射擊命中 120、…"
            className={`${FIELD} ${fieldBorder(false)} w-full @min-[520px]:w-auto @min-[520px]:flex-1`}
          />
          <button type="button" className={FIELD_BTN} disabled={!text.trim()} onClick={paste}>以貼上的取代</button>
          <button type="button" className={FIELD_BTN} disabled={Object.keys(value).length === 0} onClick={() => { onChange({}); setErrors([]) }}>清空</button>
        </div>
        {errors.length > 0 && <div className="text-accent-yellow">認不得、沒有填入：{errors.join('、')}</div>}
      </div>
    </details>
  )
}
