import { useState } from 'react'
import { activeBonds, bondCount, bondLevel, notCounted, rallyBonus } from '../../lib/autochess/bondEffects'
import type { ChessBond, ChessData, Placement, Side } from '../../lib/autochess/types'
import { BondIcon } from './ChessArt'

// 羈絆的各等級效果與「已啟動」清單（PLAN-071 B-3）。文字是遊戲內的說明；高等級原文多半縮寫，資料檔裡已補成完整句子。

type Team = Pick<Placement, 'pilot' | 'star'>[]

/** 數字用亮色，各等級才好比較 */
const Text = ({ children }: { children: string }) =>
  children.split(/([+-]?\d+(?:\.\d+)?%?)/).map((part, i) => (i % 2 ? <b key={i} className="text-accent-yellow">{part}</b> : part))

/** 異能者：每位成員帶來的效果不同。onlyActive ⇒ 只列場上的 */
function Solo({ bond, data, team, onlyActive }: { bond: ChessBond; data: ChessData; team: Team; onlyActive?: boolean }) {
  const on = new Set(team.map((u) => u.pilot))
  return (
    <ul className="mt-1 space-y-0.5">
      {bond.solo?.filter((s) => !onlyActive || on.has(s.pilot)).map((s) => (
        <li key={s.pilot} className={on.has(s.pilot) ? 'text-text-primary' : 'text-text-secondary'}>
          <b>{data.units.find((u) => u.id === s.pilot)?.name}</b>：<Text>{s.text}</Text>
        </li>
      ))}
    </ul>
  )
}

/** 一個羈絆的所有等級，標出場上湊到哪一級 */
export function BondLevels({ bond, data, team }: { bond: ChessBond; data: ChessData; team: Team }) {
  const now = bondLevel(bond, team)
  return (
    <ul className="space-y-1 text-[12px] leading-relaxed">
      {bond.levels.map((level) => (
        <li key={level.need} className={`flex gap-2 rounded border-l-2 px-2 py-1 ${level === now ? 'border-accent-yellow bg-accent-yellow/10 text-text-primary' : 'border-border text-text-secondary'}`}>
          <span className="w-10 shrink-0 font-bold">
            {level.need} 人
            {level === now && <span className="block text-[11px] leading-tight text-accent-yellow">生效中</span>}
          </span>
          <div className="min-w-0"><Text>{level.text}</Text><Solo bond={bond} data={data} team={team} /></div>
        </li>
      ))}
    </ul>
  )
}

/** 這一方已經啟動的羈絆；點開看各等級 */
export function ActiveBonds({ data, team, side }: { data: ChessData; team: Team; side: Side }) {
  const [open, setOpen] = useState<number | null>(null)
  const list = activeBonds(data.bonds, team)
  return (
    <section className="mt-4 border-t border-border pt-3">
      <h2 className="text-[13px] font-bold">{side === 'ally' ? '我方' : '敵方'}已啟動的羈絆<span className="ml-2 font-normal text-text-secondary">{list.length ? `${list.length} 個，點開看各等級` : '還沒有'}</span></h2>
      {side === 'enemy' && list.length > 0 && <p className="mt-1 text-[12px] text-text-secondary">說明照遊戲原文，這裡的「我方」是指敵方自己這一隊。</p>}
      <ul className="mt-2 space-y-1.5">
        {list.map(({ bond, level }) => {
          const opened = open === bond.id, note = notCounted(bond.id), rally = rallyBonus(bond, team)
          return (
            <li key={bond.id} className="rounded-md border border-border bg-bg-card">
              <button type="button" aria-expanded={opened} onClick={() => setOpen(opened ? null : bond.id)} className="flex w-full cursor-pointer items-start gap-2 p-2 text-left hover:bg-accent-yellow/5">
                <BondIcon bond={bond} className="size-8" />
                <span className="min-w-0 flex-1 text-[12px] leading-relaxed">
                  <span className="flex flex-wrap items-center gap-x-2">
                    <b className="text-[13px]">{bond.name}</b>
                    <span className="text-accent-yellow">{bondCount(bond, team)} 人</span>
                    {rally > 0 && <span className="text-text-primary">目前耐久與傷害各 +{Math.round(rally * 100)}%</span>}
                    {note && <span className="rounded border border-border px-1 text-[11px] leading-tight text-text-secondary">{note}</span>}
                  </span>
                  {!opened && <span className="block text-text-secondary"><Text>{level.text}</Text></span>}
                </span>
                <span aria-hidden className={`mt-1 text-[11px] text-text-secondary transition-transform ${opened ? 'rotate-180' : ''}`}>▼</span>
              </button>
              {opened
                ? <div className="px-2 pb-2"><BondLevels bond={bond} data={data} team={team} /></div>
                : bond.solo && <div className="pr-2 pb-2 pl-12 text-[12px] leading-relaxed"><Solo bond={bond} data={data} team={team} onlyActive /></div>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
