import type { SimResultV1 } from '../../lib/sim/contract'
import { simErrorText } from '../../lib/sim/simClient'
import type { DamageCalc } from './useDamageCalc'

// 各武器的開場與疊滿（PLAN-065-D B-4）。
// 這是確認排程用的簡單版，只有開放對象看得到；正式的結果列在 C-3、武器旁邊的數字在 C-4。

const damageText = (r: SimResultV1 | undefined): string => (r?.L0 ? `約 ${Math.round(r.L0.perAction.mean).toLocaleString('zh-TW')}` : '算不了')

export function DamagePreview({ calc }: { calc: DamageCalc }) {
  const { weapons, entries, focus, setFocus, busy, error, retry, problem } = calc
  if (problem) return <p className="text-[12px] text-text-dim">{problem}</p>
  if (weapons.length === 0) return null
  return (
    <div className="space-y-1.5 text-[12px]">
      <ul className="space-y-1" aria-label="各武器的傷害" aria-busy={busy}>
        {weapons.map((w) => {
          const e = entries.get(w.key)
          const d = e?.damage
          const on = focus?.weaponKey === w.key
          return (
            <li key={w.key} className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => setFocus(w.key)}
                className={`cursor-pointer hover:text-text-primary ${on ? 'text-accent-orange font-bold' : 'text-text-secondary'}`}
              >
                {w.name}<span className="text-text-dim font-normal">（{w.where}）</span>
              </button>
              {!d && <span className="text-text-dim">{busy ? '計算中…' : '—'}</span>}
              {d && (
                <span className={e.old ? 'text-text-dim' : 'text-text-primary'}>
                  {!d.opening.L0 ? '算不了' : <>
                    開場 {damageText(d.opening)}
                    {d.stacked && `・疊滿 ${damageText(d.stacked)}`}
                    {!d.complete && busy && '・疊滿計算中…'}
                  </>}
                  {e.old && <span className="ml-1.5 px-1 rounded border border-border text-[11px]">舊</span>}
                </span>
              )}
            </li>
          )
        })}
      </ul>
      {error != null && (
        <p className="text-accent-red">
          {simErrorText(error)}
          <button type="button" onClick={retry} disabled={busy} className="ml-2 underline cursor-pointer disabled:opacity-40">再試一次</button>
        </p>
      )}
      <p className="text-[11px] text-text-dim">一次行動的推算值。疊滿＝能疊的層數與狀態全部到上限；標「舊」的是換條件之前的數字。</p>
    </div>
  )
}
