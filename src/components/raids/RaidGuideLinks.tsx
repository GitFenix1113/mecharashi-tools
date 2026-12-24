import { Link } from 'react-router-dom'
import { raidGuidePath, type RaidGuideEntry } from '../../lib/raidGuides'

/** 單期頁上方的重播捷徑（PLAN-069 E）：直接跳到那一關、那個難度，並展開重播。 */
export function RaidGuideLinks({ entry }: { entry: RaidGuideEntry }) {
  return (
    <nav aria-label="通關重播" className="flex flex-wrap items-center gap-2 text-[13px]">
      <span className="text-text-secondary">站長的{entry.difficultyName}通關重播</span>
      {entry.stages.map((s) => (
        <Link
          key={s.group}
          to={raidGuidePath(entry, s.group)}
          className="inline-flex min-h-9 items-center rounded border border-accent-cyan/40 px-3 text-accent-cyan no-underline transition-colors hover:border-accent-cyan hover:bg-accent-cyan/10"
        >
          {s.name}
        </Link>
      ))}
    </nav>
  )
}
