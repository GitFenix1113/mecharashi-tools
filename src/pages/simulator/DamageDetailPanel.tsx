import { openSwitches } from '../../lib/sim/situation'
import { DamageNumbers } from './DamageNumbers'
import { Panel } from './LoadoutWidgets'
import type { DamageCalc } from './useDamageCalc'

// 傷害模式右欄沒開挑選器或裝備面板時的內容（PLAN-065-D C-1），取代配裝模式的武器清單與部位表。
// 各武器的數字在 C-4 移到槽位圖上的武器旁邊，逐項的效果去處在 C-6 接上。

export function DamageDetailPanel({ calc: { weapons, entries, focus, setFocus, busy } }: { calc: DamageCalc }) {
  const result = focus ? entries.get(focus.weaponKey)?.damage?.opening : undefined
  return (
    <Panel title="傷害明細">
      {weapons.length === 0 && <p className="text-[12px] text-text-dim">還沒有可以算的武器。</p>}
      {weapons.length > 0 && (
        <ul className="space-y-1" aria-label="各武器的傷害">
          {weapons.map((w) => {
            const on = focus?.weaponKey === w.key
            return (
              <li key={w.key}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFocus(w.key)}
                  className={`w-full text-left hud-cut-sm border px-2.5 py-1.5 space-y-0.5 transition-colors cursor-pointer ${on
                    ? 'border-accent-orange/60 bg-accent-orange/10'
                    : 'border-border hover:border-border-accent'}`}
                >
                  <span className="block text-[13px] text-text-primary">{w.name}<span className="text-[12px] text-text-dim">（{w.where}）</span></span>
                  <DamageNumbers entry={entries.get(w.key)} busy={busy} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {result?.L1 && (
        <p className="text-[12px] text-text-secondary">
          目前選的武器：已計入 {result.L1.counted.length} 個來源、看戰況 {openSwitches(result).length} 項、未計入 {result.L1.notCounted.length} 項
        </p>
      )}
    </Panel>
  )
}
