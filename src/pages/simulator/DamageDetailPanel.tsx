import { openSwitches } from '../../lib/sim/situation'
import { Panel } from './LoadoutWidgets'
import type { DamageCalc } from './useDamageCalc'

// 傷害模式右欄沒開挑選器或裝備面板時的內容（PLAN-065-D C-1），取代配裝模式的武器清單與部位表。
// 各武器的數字在槽位圖的武器下方（C-4），逐項的效果去處在 C-6 接上。

export function DamageDetailPanel({ calc: { weapons, entries, focus } }: { calc: DamageCalc }) {
  const weapon = weapons.find((w) => w.key === focus?.weaponKey)
  const result = weapon && entries.get(weapon.key)?.damage?.opening
  return (
    <Panel title="傷害明細">
      {!weapon && <p className="text-[12px] text-text-dim">還沒有可以算的武器。</p>}
      {weapon && result?.L1 && (
        <p className="text-[12px] text-text-secondary">
          {weapon.name}（{weapon.where}）：已計入 {result.L1.counted.length} 個來源、看戰況 {openSwitches(result).length} 項、未計入 {result.L1.notCounted.length} 項
        </p>
      )}
      {weapons.length > 1 && <p className="text-[12px] text-text-dim">點武器下方的傷害數字，就會改看那一把。</p>}
    </Panel>
  )
}
