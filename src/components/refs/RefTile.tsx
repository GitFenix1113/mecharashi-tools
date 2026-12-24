import type { ReactNode } from 'react'
import type { EntityRef } from '../../types'
import { useReference } from '../../contexts/ReferenceContext'

/**
 * 圖示版的引用：外觀由呼叫端決定，行為與 RefChip 相同（桌面滑過預覽、點擊釘選，手機開底部面板）。
 * 給縮小成圖示、名稱寫不下的地方用，所以 label 必填——讀屏與滑鼠停留靠它。
 */
export function RefTile({ entity, label, className = '', children }: {
  entity: EntityRef
  label: string
  className?: string
  children: ReactNode
}) {
  const { hoverRef, leaveRef, pinRef } = useReference()
  return (
    <button
      type="button"
      aria-label={`查看「${label}」`}
      onMouseEnter={(e) => hoverRef(entity, e.currentTarget)}
      onMouseLeave={leaveRef}
      onClick={(e) => { e.stopPropagation(); pinRef(entity, e.currentTarget) }}
      className={`cursor-pointer rounded-lg text-left transition-colors hover:bg-bg-card-hover focus-visible:outline-2 focus-visible:outline-accent-cyan ${className}`}
    >
      {children}
    </button>
  )
}
