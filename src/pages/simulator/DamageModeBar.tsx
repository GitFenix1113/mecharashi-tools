import type { SimulatorMode } from '../../lib/sim/damageParams'
import { chipTotals } from '../../lib/sim/chips'
import { REFIT_MAX } from '../../lib/sim/growthMemory'
import { SimTargetPicker } from '../../components/sim/SimTargetPicker'
import { HUD } from '../../components/loadout/loadoutTheme'
import { DamagePreview } from './DamagePreview'
import type { DamageCalc } from './useDamageCalc'
import type { DamageMode } from './useDamageMode'

// 「配裝｜傷害」切換與目前的目標、養成假設（PLAN-065-D B-3），加上各武器的結果（B-4）。
// 只有開放對象看得到。這是先接上狀態用的簡單版，正式的版面在 C 階段：切換鈕 C-1、目標 C-2、養成欄 C-5。

const MODES: { mode: SimulatorMode; label: string }[] = [{ mode: 'loadout', label: '配裝' }, { mode: 'damage', label: '傷害' }]
const SELECT = 'px-1.5 py-1 rounded border border-border bg-bg-dark text-text-primary text-[12px]'

/** 0…max 的階數選單，滿階在最前面 */
const steps = (max: number) => Array.from({ length: max + 1 }, (_, i) => max - i)

export function DamageModeBar({ damage, calc, pilotId }: { damage: DamageMode; calc: DamageCalc; pilotId: string | undefined }) {
  const { mode, active, setMode, selection, setSelection, catalog, catalogLoading, catalogError, target, growth, updateGrowth } = damage
  const chipCount = Object.keys(chipTotals(pilotId ? growth.chips[pilotId] : undefined) ?? {}).length
  return (
    <section className="mb-3 border border-border bg-bg-card px-3.5 py-2.5 space-y-2.5">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="模擬器模式">
        {MODES.map((m) => (
          <button
            key={m.mode}
            type="button"
            aria-pressed={mode === m.mode}
            onClick={() => setMode(m.mode)}
            className={`hud-cut-sm px-4 py-1.5 border ${HUD.body} transition-colors cursor-pointer ${mode === m.mode
              ? 'border-accent-orange bg-accent-orange/15 text-accent-orange font-bold'
              : 'border-border text-text-secondary hover:text-text-primary'}`}
          >
            {m.label}
          </button>
        ))}
        <span className="text-[11px] text-text-dim">傷害模式開發中，目前只有管理者看得到。</span>
      </div>

      {active && (
        <>
          {catalogLoading && <p className="text-[12px] text-text-dim">載入首領資料中…</p>}
          {catalogError && <p className="text-[12px] text-accent-red">首領資料載入失敗：{catalogError.message}</p>}
          <SimTargetPicker
            catalog={catalog}
            value={selection}
            onChange={setSelection}
            reason={catalogLoading || catalogError ? undefined : target.reason}
          />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-text-secondary">
            <label className="flex items-center gap-1.5">科研
              <select className={SELECT} value={growth.research} onChange={(e) => updateGrowth({ research: e.target.value === 'none' ? 'none' : 'full' })}>
                <option value="full">全滿</option>
                <option value="none">無</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5">一般改裝
              <select className={SELECT} value={growth.refit.normal} onChange={(e) => updateGrowth({ refit: { ...growth.refit, normal: Number(e.target.value) } })}>
                {steps(REFIT_MAX.normal).map((n) => <option key={n} value={n}>{n} 階</option>)}
              </select>
            </label>
            <label className="flex items-center gap-1.5">進階改裝
              <select className={SELECT} value={growth.refit.advanced} onChange={(e) => updateGrowth({ refit: { ...growth.refit, advanced: Number(e.target.value) } })}>
                {steps(REFIT_MAX.advanced).map((n) => <option key={n} value={n}>{n} 階</option>)}
              </select>
            </label>
            <span>晶片{chipCount > 0 ? `已填 ${chipCount} 項` : '未填'}</span>
            <span className="text-[11px] text-text-dim">科研、改裝與晶片只記在這個瀏覽器，不會跟著分享連結。</span>
          </div>
          <DamagePreview calc={calc} />
        </>
      )}
    </section>
  )
}
