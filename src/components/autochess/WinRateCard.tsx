import { WIN_BANDS, shownRate, winBand } from '../../lib/autochess/winRate'
import type { SeasonCheck } from '../../lib/autochess/seasons'

/**
 * 我方勝率評估（PLAN-071 E）。提醒文字和數字放在同一張卡、不收合：這個數字很容易被當成保證。
 * rate 是 null ⇒ 還在算，progress 0～1。
 */
export function WinRateCard({ rate, progress, checked }: { rate: number | null; progress: number; checked: SeasonCheck | null }) {
  const shown = rate === null ? null : shownRate(rate), band = shown === null ? -1 : winBand(shown)
  const past = checked?.winRate[band], top = band > 0 ? WIN_BANDS[band - 1].min - 5 : 95
  return (
    <section aria-label="我方勝率評估" className="mb-4 rounded-lg border border-border bg-bg-card p-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-[13px] font-bold text-text-secondary">我方勝率評估</h2>
        {shown === null
          ? <span role="status" className="text-[13px] text-text-secondary">推演中… {Math.floor(progress * 10) * 10}%</span>
          : <><b className="text-2xl leading-none">約 {shown}%</b><span className="text-[14px]">{WIN_BANDS[band].label}</span></>}
      </div>
      <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-bg-dark">
        <div className="h-full rounded-full bg-accent-orange" style={{ width: `${shown ?? 0}%` }} />
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-accent-yellow">
        <b>有隨機成分，這只是評估，不是保證。</b>傷害、暴擊和敵方能力都看運氣，同一個陣型重打一次，結果也可能不同。
      </p>
      {shown !== null && (
        <p className="mt-1 text-[12px] leading-relaxed text-text-secondary">
          {past ? `過去評估落在 ${WIN_BANDS[band].min || 5}～${top}% 的 ${past.battles} 場實戰，實際贏了 ${past.won} 場。` : '這一屆還沒有和實戰的勝負核對過。'}適合拿來比較同一隊的不同站位，差 5～10% 可以當成一樣。
        </p>
      )}
    </section>
  )
}
