import type { ReactNode } from 'react'
import { chipTotals } from '../../lib/sim/chips'
import { REFIT_MAX } from '../../lib/sim/growthMemory'
import { Panel } from './LoadoutWidgets'
import type { DamageMode } from './useDamageMode'

// 傷害模式左欄最上面、原本放機師卡的位置（PLAN-065-D C-1）：出手前的戰況與養成假設。
// 目前只有養成；戰況欄位、晶片與「進階」在 C-5 接上。

const SELECT = 'px-1.5 py-1 rounded border border-border bg-bg-dark text-text-primary text-[12px]'

/** 0…max 的階數選單，滿階在最前面 */
const steps = (max: number) => Array.from({ length: max + 1 }, (_, i) => max - i)

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex items-center justify-between gap-2 text-[13px] text-text-secondary">{label}{children}</label>
}

export function DamageSetupPanel({ damage: { growth, updateGrowth }, pilotId }: { damage: DamageMode; pilotId: string | undefined }) {
  const chipCount = Object.keys(chipTotals(pilotId ? growth.chips[pilotId] : undefined) ?? {}).length
  return (
    <Panel title="戰況與養成">
      <p className="text-[12px] text-text-dim leading-relaxed">「開場」是剛進場的狀態，「疊滿」是能疊的層數與狀態全部到上限。</p>
      <Row label="科研">
        <select className={SELECT} value={growth.research} onChange={(e) => updateGrowth({ research: e.target.value === 'none' ? 'none' : 'full' })}>
          <option value="full">全滿</option>
          <option value="none">無</option>
        </select>
      </Row>
      <Row label="一般改裝">
        <select className={SELECT} value={growth.refit.normal} onChange={(e) => updateGrowth({ refit: { ...growth.refit, normal: Number(e.target.value) } })}>
          {steps(REFIT_MAX.normal).map((n) => <option key={n} value={n}>{n} 階</option>)}
        </select>
      </Row>
      <Row label="進階改裝">
        <select className={SELECT} value={growth.refit.advanced} onChange={(e) => updateGrowth({ refit: { ...growth.refit, advanced: Number(e.target.value) } })}>
          {steps(REFIT_MAX.advanced).map((n) => <option key={n} value={n}>{n} 階</option>)}
        </select>
      </Row>
      <p className="flex justify-between gap-2 text-[13px] text-text-secondary">晶片<span>{chipCount > 0 ? `已填 ${chipCount} 項` : '未填'}</span></p>
      <p className="text-[11px] text-text-dim leading-relaxed">科研、改裝與晶片只記在這個瀏覽器，不會跟著分享連結。</p>
    </Panel>
  )
}
