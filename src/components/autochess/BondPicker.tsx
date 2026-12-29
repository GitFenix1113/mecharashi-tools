import { useMemo, useState } from 'react'
import type { ChessData, Placement, Side, Star } from '../../lib/autochess/types'
import { bondCount, bondLevel } from '../../lib/autochess/bondEffects'
import { ActiveBonds, BondLevels } from './BondLevels'
import { BondIcon, ChessFace } from './ChessArt'

// 用羈絆找機師（PLAN-071 B-3）：順序、成員、底色都照遊戲的「單位圖鑑 › 羈絆」，玩家照著遊戲畫面找最快。
// 點一下放上場，再點同一位就加一星。選到的羈絆會列出各等級效果，最下面是這一方已經啟動的。

const ALL = 0

export function BondPicker({ data, side, team, star, onStar, onPick }: {
  data: ChessData
  side: Side
  /** 目前這一方已經放上場的 */
  team: Placement[]
  /** 新放上場的星級 */
  star: Star
  onStar: (star: Star) => void
  onPick: (pilot: number) => void
}) {
  const [bondId, setBondId] = useState(data.bonds[0].id)
  const bond = data.bonds.find((b) => b.id === bondId)
  const pilots = useMemo(() => new Map(data.units.map((u) => [u.id, u])), [data])
  const members = bond ? bond.members.map((id) => pilots.get(id)!) : [...data.units].sort((a, b) => b.cost - a.cost || a.id - b.id)

  return (
    <div>
      <div className="grid grid-cols-7 gap-1" role="group" aria-label="用羈絆找機師">
        {[...data.bonds, null].map((b) => {
          const id = b?.id ?? ALL, n = b ? bondCount(b, team) : 0, active = !!b && !!bondLevel(b, team)
          return (
            <button
              key={id}
              type="button"
              aria-pressed={bondId === id}
              onClick={() => setBondId(id)}
              className={`relative flex min-w-0 cursor-pointer flex-col items-center gap-0.5 rounded-md border px-0.5 py-1 ${bondId === id ? 'border-accent-orange bg-accent-orange/15' : 'border-border bg-bg-card hover:border-border-accent'}`}
            >
              {b ? <BondIcon bond={b} className="size-7" /> : <span aria-hidden className="flex size-7 items-center justify-center text-[13px] font-bold text-text-secondary">{data.units.length}</span>}
              <span className="text-[11px] leading-tight whitespace-nowrap text-text-primary">{b ? b.name.replace('模組', '') : '全部'}</span>
              {n > 0 && <span className={`absolute top-0.5 right-0.5 rounded px-1 text-[10px] leading-[1.4] font-bold ${active ? 'bg-accent-yellow text-bg-dark' : 'bg-border-accent text-text-primary'}`}>{n}</span>}
            </button>
          )
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-[13px] font-bold">
          {bond ? <>{bond.name}<span className="ml-2 font-normal text-text-secondary">場上 {bondCount(bond, team)} 人</span></> : '全部機師（依花費）'}
        </p>
        <div className="flex items-center gap-1.5 text-[12px] text-text-secondary">
          放上時
          {([1, 2, 3] as const).map((s) => (
            <button key={s} type="button" aria-pressed={star === s} onClick={() => onStar(s)} className={`cursor-pointer rounded border px-2 py-1 leading-none ${star === s ? 'border-accent-yellow bg-accent-yellow/15 text-accent-yellow' : 'border-border text-text-secondary hover:border-border-accent'}`}>{s} 星</button>
          ))}
        </div>
      </div>
      {bond && <div className="mt-2"><BondLevels bond={bond} data={data} team={team} /></div>}

      <div className={`mt-2 grid grid-cols-5 gap-1.5 sm:grid-cols-7 ${bond ? '' : 'max-h-80 overflow-y-auto pr-1'}`}>
        {members.map((p) => {
          const placed = team.filter((t) => t.pilot === p.id).at(-1)
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onPick(p.id)}
              aria-label={placed ? `${p.name}，目前 ${placed.star} 星，點一下加星` : `放上${side === 'ally' ? '我方' : '敵方'}${p.name}，花費 ${p.cost}`}
              className={`relative flex min-w-0 cursor-pointer flex-col items-center gap-0.5 rounded-md border p-1 ${placed ? 'border-accent-yellow bg-accent-yellow/10' : 'border-border bg-bg-card hover:border-border-accent'}`}
            >
              <ChessFace pilot={p.id} name={p.name} cost={p.cost} className="size-11" />
              <span className="w-full truncate text-center text-[11px] leading-tight">{p.name}</span>
              <span className={`text-[11px] leading-none ${placed ? 'text-accent-yellow' : 'text-text-dim'}`}>{placed ? '★'.repeat(placed.star) : p.cost}</span>
            </button>
          )
        })}
      </div>

      <ActiveBonds data={data} team={team} side={side} />
    </div>
  )
}
