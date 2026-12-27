import { useState } from 'react'
import type { ChipStatKey } from '../../../lib/sim/contract'
import { CHIP_GROUPS, chipTotals, chipValue, parseChipText } from '../../../lib/sim/chips'

// ─── 晶片屬性合計的輸入（PLAN-065-E E-1）────────────────────────────────────────
//
// 站上的配裝與分享碼都不含晶片，所以在這裡填。換配裝不會清掉：同一位機師試不同配裝時晶片通常不變。

type ChipInput = Partial<Record<ChipStatKey, string>>

const INPUT = 'px-1.5 py-0.5 rounded border bg-bg-dark text-text-primary text-[12px]'
const BTN = 'px-2.5 py-1 text-[12px] rounded border border-border text-text-secondary hover:text-text-primary disabled:opacity-40'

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
    <details className="mt-3">
      <summary className="cursor-pointer text-[12px] text-text-secondary">
        晶片屬性合計（留空＝不計晶片）
        {count > 0 ? <span className="text-accent-cyan ml-2">已填 {count} 項</span> : <span className="text-accent-yellow ml-2">未填</span>}
      </summary>
      <div className="mt-2 space-y-2 text-[12px] text-text-secondary">
        <div className="text-text-dim">填含培養的合計。遊戲畫面上的合計每顆都先捨去小數，會比實際少一點，所以填畫面數字算出來也會略低。</div>
        {CHIP_GROUPS.map((g) => (
          <div key={g.title} className="flex gap-3">
            <span className="text-text-dim w-20 shrink-0 pt-1">{g.title}</span>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {g.stats.map(({ key, label }) => {
                const bad = chipValue(value[key] ?? '') === undefined
                return (
                  <label key={key} className="flex items-center gap-1">{label}
                    <input
                      inputMode="decimal"
                      value={value[key] ?? ''}
                      aria-invalid={bad}
                      title={bad ? '要填 0–10000 的數字，這一項不會送出' : undefined}
                      onChange={(e) => onChange({ ...value, [key]: e.target.value })}
                      className={`${INPUT} w-20 ${bad ? 'border-accent-red' : 'border-border'}`}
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
            placeholder="或整段貼上：射擊 1469、射擊命中 120、…"
            className={`${INPUT} border-border flex-1 min-w-[16rem]`}
          />
          <button type="button" className={BTN} disabled={!text.trim()} onClick={paste}>以貼上的取代</button>
          <button type="button" className={BTN} disabled={Object.keys(value).length === 0} onClick={() => { onChange({}); setErrors([]) }}>清空</button>
        </div>
        {errors.length > 0 && <div className="text-accent-yellow">認不得、沒有填入：{errors.join('、')}</div>}
      </div>
    </details>
  )
}
