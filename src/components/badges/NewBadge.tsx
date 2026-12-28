import { NEW_BADGE_DAYS } from '../../lib/recentAdditions'

const TITLE = `最近 ${NEW_BADGE_DAYS} 天內新增`

/**
 * 「NEW」標記：最近新增到網站的資料（規則見 lib/recentAdditions.ts）。
 *
 * 實心黃底黑字，全站只有這裡這樣用：半透明的底疊在立繪上會看不清楚，
 * 而橘色在導覽列代表「目前所在」、在卡片上代表機師職業與按鈕，混用會誤讀。
 */
export function NewBadge({ className = '' }: { className?: string }) {
  return (
    <span
      title={TITLE}
      className={`inline-block shrink-0 rounded px-1 py-0.5 text-[10px] leading-none font-black tracking-wider
                  font-[Orbitron,sans-serif] text-[#12151c] bg-[#ffd54f] ${className}`}
    >
      NEW
    </span>
  )
}

/** 放不下字的地方（收合的導覽鈕、手機 Tab Bar）用的小圓點，定位由呼叫端給。 */
export function NewDot({ className = '' }: { className?: string }) {
  return (
    <span title={TITLE} className={`block w-1.5 h-1.5 rounded-full bg-[#ffd54f] ${className}`}>
      <span className="sr-only">有新增資料</span>
    </span>
  )
}
