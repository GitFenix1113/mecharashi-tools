import { Link } from 'react-router-dom'
import { raidGuidePath, type RaidGuideEntry } from '../../lib/raidGuides'

/** 通關重播的入口卡（PLAN-069 C-2）：武裝討伐列表與單期頁共用。 */
export function RaidGuideCard({ entry }: { entry: RaidGuideEntry }) {
  return (
    <Link
      to={raidGuidePath(entry.season)}
      className="block rounded-lg border border-accent-cyan/40 bg-bg-card p-4 no-underline transition-colors hover:border-accent-cyan hover:bg-bg-card-hover"
    >
      <p className="text-[12px] text-accent-cyan">第 {entry.seq} 期・{entry.difficultyName}</p>
      <p className="mt-0.5 text-[16px] font-bold text-text-primary">{entry.name} 通關重播</p>
      <ul className="mt-1.5 space-y-0.5 text-[13px] text-text-secondary">
        {entry.stages.map((s) => <li key={s.group}>{s.name}・{s.win}・{s.turns} 回合</li>)}
      </ul>
    </Link>
  )
}
