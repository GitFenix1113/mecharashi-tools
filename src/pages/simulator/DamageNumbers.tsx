import type { DamageEntry } from '../../lib/sim/damageScheduler'
import { HUD } from '../../components/loadout/loadoutTheme'

const amount = (mean: number): string => Math.round(mean).toLocaleString('zh-TW')

/** 一把武器的「開場」與「疊滿」。換條件後、新的還沒算出來之前，留著上一次的數字並標「舊」 */
export function DamageNumbers({ entry, busy, large }: { entry: DamageEntry | undefined; busy: boolean; large?: boolean }) {
  const d = entry?.damage
  if (!d) return <span className="text-[12px] text-text-dim">{busy ? '計算中…' : '—'}</span>
  const num = large ? HUD.numMd : HUD.numSm
  return (
    <span className={`flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[12px] text-text-dim ${entry.old ? 'opacity-60' : ''}`}>
      {!d.opening.L0 ? '算不了' : (
        <>
          {/* 「約」留在等寬字型外面：那個字型沒有中文，會退成點陣字 */}
          <span>開場約 <span className={`${num} text-text-primary`}>{amount(d.opening.L0.perAction.mean)}</span></span>
          {d.stacked?.L0 && <span>疊滿約 <span className={`${num} text-accent-orange`}>{amount(d.stacked.L0.perAction.mean)}</span></span>}
          {!d.complete && busy && <span>疊滿計算中…</span>}
        </>
      )}
      {entry.old && <span className="px-1 rounded border border-border text-[11px]">舊</span>}
    </span>
  )
}
