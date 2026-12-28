import type { SimulatorMode } from '../../lib/sim/damageParams'
import { HUD } from '../../components/loadout/loadoutTheme'
import type { DamageMode } from './useDamageMode'

const MODES: { mode: SimulatorMode; label: string }[] = [{ mode: 'loadout', label: '配裝' }, { mode: 'damage', label: '傷害' }]

/** 頁首的「配裝｜傷害」切換（PLAN-065-D C-1）。只在開放給這個人時掛上，判斷在 `useDamageMode()` 的 `allowed` */
export function DamageModeSwitch({ damage: { mode, setMode } }: { damage: DamageMode }) {
  return (
    <div className="flex flex-col items-end gap-1 shrink-0 whitespace-nowrap">
      <div className="flex" role="group" aria-label="模擬器模式">
        {MODES.map((m) => (
          <button
            key={m.mode}
            type="button"
            aria-pressed={mode === m.mode}
            onClick={() => setMode(m.mode)}
            className={`px-5 py-1.5 border ${HUD.bodyStrong} transition-colors cursor-pointer ${mode === m.mode
              ? 'border-accent-orange bg-accent-orange/15 text-accent-orange'
              : 'border-border bg-bg-card text-text-secondary hover:text-text-primary'}`}
          >
            {m.label}
          </button>
        ))}
      </div>
      <span className="text-[11px] text-text-dim">開發中，只有管理者看得到</span>
    </div>
  )
}
