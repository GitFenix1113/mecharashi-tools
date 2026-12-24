import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useGameData } from '../../../contexts/GameDataContext'
import { damageByUnit, type ReplayStage } from '../../../lib/raidGuides'
import { LoadoutChip } from '../../loadout/SiteLoadouts'
import { ReplayFace } from './ReplayFace'

/** 出戰配裝（PLAN-069 B-3）：沿用站長配裝卡，另外標潛能、戰力與這一場打了多少，讓讀者衡量練度。 */
export function ReplaySquad({ stage }: { stage: ReplayStage }) {
  const { ensureLoaded } = useGameData()
  useEffect(() => { ensureLoaded(['mechs', 'weapons', 'modules', 'backpacks']) }, [ensureLoaded])

  const damage = damageByUnit(stage)
  const total = Object.values(damage).reduce((a, b) => a + b, 0)
  const members = [...stage.squad].sort((a, b) => (damage[b.unit] ?? 0) - (damage[a.unit] ?? 0))

  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-bg-card">
      {members.map((m) => {
        const u = stage.units[m.unit], dealt = damage[m.unit] ?? 0
        return (
          <li key={m.unit} className="grid gap-x-4 gap-y-2 p-3 sm:grid-cols-[260px_minmax(0,1fr)] sm:items-center">
            <div className="flex items-center gap-3">
              <ReplayFace unit={u} tag="" className="w-12 h-12" />
              <div className="min-w-0">
                <Link to={`/pilots/${encodeURIComponent(u.pilot ?? '')}`} className="text-[14.5px] font-bold text-text-primary hover:text-accent-orange">{u.name}</Link>
                <p className="text-[12.5px] text-text-secondary tabular-nums">潛能 {m.potential}・戰力 {m.power.toLocaleString('en-US')}</p>
                <p className="text-[12.5px] text-text-secondary tabular-nums">造成傷害 {dealt.toLocaleString('en-US')}（{total ? Math.round((dealt / total) * 100) : 0}%）</p>
              </div>
            </div>
            <div className="flex min-w-0 flex-col items-start gap-1">
              <LoadoutChip loadout={m.loadout} track="act_loadout_apply_raid" />
              {m.missing && <p className="text-[12px] text-text-secondary">實戰另有裝備 {m.missing.join('、')}，模擬器目前帶不進去</p>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
