import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { FallbackImage } from '../common/FallbackImage'
import { WeaponIcon } from '../icons/WeaponIcon'
import { useGameData } from '../../contexts/GameDataContext'
import { trackAction } from '../../lib/analytics/track'
import { countWeapons, loadSiteLoadouts, siteLoadoutsOf, type SiteLoadout, type SiteLoadoutFile } from '../../lib/siteLoadouts'
import { mechPortraitPath } from '../../utils/assets'
import { backpackIconCandidates } from '../../utils/gameIcons'
import { SHARE_PARAM } from '../../utils/loadoutCode/shareLink'

// ─── 站長的配裝（PLAN-052-H A-3／A-4）────────────────────────────────────────
//
// 機師頁與模擬器共用同一份卡片，差別只在按下去的動作：
//   機師頁 ＝ 連到 `/simulator?b=…`（可以開新分頁）；模擬器 ＝ 呼叫 `onApply`，不離開頁面。
//
// ⚠ 沒有配裝的機師、還沒載到、載入失敗，一律**整塊不出現**：這是附加資訊，
//   不值得為它畫骨架或錯誤訊息。

interface Props {
  pilotId: string
  title: ReactNode
  /** 有給 ⇒ 模擬器內就地套用；沒給 ⇒ 連到模擬器 */
  onApply?: (code: string) => void
  /** 先收成一行、點開才列出卡片。給手機的機甲選單用：那裡的主角是機甲清單，不能被卡片擠出畫面 */
  collapsible?: boolean
  className?: string
}

export function SiteLoadouts({ pilotId, title, onApply, collapsible, className = '' }: Props) {
  const [file, setFile] = useState<SiteLoadoutFile | null>(null)
  useEffect(() => {
    let alive = true
    loadSiteLoadouts().then((f) => { if (alive) setFile(f) }).catch(() => { /* 見檔頭：載入失敗就不出現 */ })
    return () => { alive = false }
  }, [])

  const list = useMemo(() => (file ? siteLoadoutsOf(file, pilotId) : []), [file, pilotId])
  const gd = useGameData()
  const has = list.length > 0
  const hasBackpack = list.some((l) => l.backpack)
  // 有配裝才抓；沒有背包的機師不必為了這一塊多抓一個集合
  useEffect(() => {
    if (has) gd.ensureLoaded(hasBackpack ? ['mechs', 'weapons', 'backpacks'] : ['mechs', 'weapons'])
  }, [has, hasBackpack, gd])

  if (!file || !has) return null

  const about = (
    <p className="text-[12px] text-text-dim">
      站長自己在用的配裝，{file.updatedAt.replaceAll('-', '/')} 更新。模擬器一律以滿級計算。
    </p>
  )
  const cards = (
    <>
      {/* 手機橫向滑動：三張直排約 900px，會把底下的天賦整段擠到兩個螢幕之外。
          sm 以上改格線；模擬器的中欄較窄，欄寬下限小一點才排得下兩欄 */}
      <div
        className={`flex gap-2.5 overflow-x-auto snap-x pb-1 sm:grid sm:overflow-visible sm:pb-0 ${onApply
          ? 'sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]'
          : 'sm:grid-cols-[repeat(auto-fill,minmax(260px,1fr))]'}`}
      >
        {list.map((l) => <LoadoutCard key={l.code} loadout={l} onApply={onApply} />)}
      </div>
    </>
  )

  if (collapsible) {
    return (
      <details aria-label="站長的配裝" className={`rounded-xl border border-accent-orange/40 bg-accent-orange/5 px-3 ${className}`}>
        <summary className="cursor-pointer py-2.5 text-accent-orange marker:text-accent-orange">
          <span className="inline-flex items-baseline gap-2">{title}<span className="text-[12px]">{list.length} 套</span></span>
        </summary>
        <div className="space-y-2.5 pb-3">{about}{cards}</div>
      </details>
    )
  }

  return (
    <section className={className} aria-label="站長的配裝">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 mb-2.5">{title}{about}</div>
      {cards}
    </section>
  )
}

const APPLY_CLASS =
  'mt-auto block w-full rounded-lg border border-accent-orange/50 bg-accent-orange/10 px-3 py-2 text-center text-[13px] font-bold '
  + 'text-accent-orange no-underline transition-colors hover:bg-accent-orange/20 cursor-pointer'

function LoadoutCard({ loadout, onApply }: { loadout: SiteLoadout; onApply?: (code: string) => void }) {
  const gd = useGameData()
  const mech = gd.mechs.find((m) => m.id === loadout.mech)
  const backpack = loadout.backpack ? gd.backpacks.find((b) => b.id === loadout.backpack) : undefined
  const portrait = mechPortraitPath(mech)

  return (
    <article className="flex flex-col gap-2.5 rounded-xl border border-border bg-bg-card p-3 min-w-0 w-[80%] shrink-0 snap-start only:w-full sm:w-auto">
      <div className="flex items-center gap-2.5 min-w-0">
        <FallbackImage
          candidates={portrait ? [portrait] : []}
          alt=""
          className="w-11 h-11 shrink-0 rounded-lg border border-border bg-bg-dark object-contain"
          fallback={<span className="w-11 h-11 shrink-0 rounded-lg border border-border bg-bg-dark" />}
        />
        <h4 className="text-[15px] font-bold text-text-primary truncate">{mech?.name ?? '…'}</h4>
      </div>

      <ul className="space-y-1.5">
        {countWeapons(loadout.weapons).map(({ id, count }) => {
          const w = gd.weapons.find((x) => x.id === id)
          return (
            <Row
              key={id}
              icon={<WeaponIcon gameId={w?.gameId} icon={w?.icon} name={w?.name ?? ''} size="sm" />}
              name={w?.name}
              count={count}
            />
          )
        })}
        {loadout.backpack && (
          <Row
            icon={
              <FallbackImage
                candidates={backpackIconCandidates(backpack)}
                alt=""
                className="w-8 h-8 shrink-0 rounded-lg border border-border bg-bg-dark object-contain"
                fallback={<span className="w-8 h-8 shrink-0 rounded-lg border border-border bg-bg-dark" />}
              />
            }
            name={backpack?.name}
          />
        )}
      </ul>

      {/* 套用後會少這一項，要在按下去之前講，不是套用完才發現 */}
      {loadout.missing && (
        <p className="text-[12px] leading-relaxed text-text-dim">
          另有「{loadout.missing.join('」「')}」，站上沒有資料，不會帶入。
        </p>
      )}

      {onApply ? (
        <button
          type="button"
          className={APPLY_CLASS}
          onClick={() => { trackAction('act_loadout_apply_sim'); onApply(loadout.code) }}
        >
          從這套開始
        </button>
      ) : (
        <Link
          to={`/simulator?${SHARE_PARAM}=${loadout.code}`}
          className={APPLY_CLASS}
          onClick={() => trackAction('act_loadout_apply_pilot')}
        >
          套用到模擬器
        </Link>
      )}
    </article>
  )
}

function Row({ icon, name, count = 1 }: { icon: ReactNode; name?: string; count?: number }) {
  return (
    <li className="flex items-center gap-2 min-w-0 text-[13px] text-text-secondary">
      {icon}
      <span className="truncate">{name ?? '…'}</span>
      {count > 1 && <span className="shrink-0 text-text-dim tabular-nums">×{count}</span>}
    </li>
  )
}
