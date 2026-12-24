import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { FallbackImage } from '../common/FallbackImage'
import { ModuleIcon } from '../icons/ModuleIcon'
import { WeaponIcon } from '../icons/WeaponIcon'
import { useGameData } from '../../contexts/GameDataContext'
import type { ActionKey } from '../../lib/analytics/actions'
import { trackAction } from '../../lib/analytics/track'
import { countIds, loadSiteLoadouts, siteLoadoutsOf, type SiteLoadout, type SiteLoadoutFile } from '../../lib/siteLoadouts'
import { mechPortraitPath } from '../../utils/assets'
import { backpackIconCandidates } from '../../utils/gameIcons'
import { SHARE_PARAM } from '../../utils/loadoutCode/shareLink'

// ─── 站長的配裝（PLAN-052-H A-3／A-4）────────────────────────────────────────
//
// 機師頁與模擬器共用同一份元件，差別只在按下去的動作：
//   機師頁 ＝ 連到 `/simulator?b=…`（可以開新分頁）；模擬器 ＝ 呼叫 `onApply`，不離開頁面。
//
// ⚠ 沒有配裝的機師、還沒載到、載入失敗，一律**整塊不出現**：這是附加資訊，
//   不值得為它畫骨架或錯誤訊息。
//
// 每套只佔兩行高：上行機甲＋武器背包小圖示、下行模組。**模組要直接寫出名稱**，那是一套配裝的重點；
// 武器名稱在滑鼠停留／鍵盤聚焦時才浮出。
// 機師頁的主角是底下的天賦與技能，原本的直式卡片約 400px 高，會把它們擠出第一個畫面
// （站長 2026-12-24 回饋）。技能也不列：帶什麼技能看關卡決定，不屬於這套配裝的重點。

interface Props {
  pilotId: string
  title: ReactNode
  /** 有給 ⇒ 模擬器內就地套用；沒給 ⇒ 連到模擬器 */
  onApply?: (code: string) => void
  /** 先收成一行、點開才列出。給手機的機甲選單用：那裡的主角是機甲清單，不能被擠出畫面 */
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
    if (has) gd.ensureLoaded(hasBackpack ? ['mechs', 'weapons', 'modules', 'backpacks'] : ['mechs', 'weapons', 'modules'])
  }, [has, hasBackpack, gd])

  if (!file || !has) return null

  // 手機固定一排、橫向滑動；sm 以上，機師頁放得下就同一排，模擬器的中欄較窄、固定一套一列
  const chips = (
    <div className={`flex min-w-0 gap-2 overflow-x-auto snap-x pb-1 sm:overflow-visible sm:pb-0 ${onApply ? 'sm:flex-col' : 'sm:flex-wrap'}`}>
      {list.map((l) => <LoadoutChip key={l.code} loadout={l} updatedAt={file.updatedAt} onApply={onApply} />)}
    </div>
  )

  if (collapsible) {
    return (
      <details aria-label="站長的配裝" className={`rounded-xl border border-accent-orange/40 bg-accent-orange/5 px-3 ${className}`}>
        <summary className="cursor-pointer py-2.5 text-accent-orange marker:text-accent-orange">
          <span className="inline-flex items-baseline gap-2">{title}<span className="text-[12px]">{list.length} 套</span></span>
        </summary>
        <div className="pb-3">{chips}</div>
      </details>
    )
  }

  return (
    <section
      className={`flex flex-col gap-x-3 gap-y-1.5 ${onApply ? '' : 'sm:flex-row sm:items-center'} ${className}`}
      aria-label="站長的配裝"
    >
      <div className="flex shrink-0 items-baseline gap-2">
        {title}
        {/* 觸控裝置沒有浮窗，這句只能直接寫出來 */}
        <span className="text-[12px] text-text-dim sm:hidden">模擬器以滿級計算</span>
      </div>
      {chips}
    </section>
  )
}

// 手機限寬：比畫面窄才看得出旁邊還有下一套，模組名稱在框內換行、不會被切掉
const CHIP_CLASS =
  'group relative flex max-w-[82%] only:max-w-full sm:max-w-none sm:only:max-w-none shrink-0 snap-start items-center gap-2 rounded-lg border border-border bg-bg-card px-2 py-1.5 text-left no-underline '
  + 'transition-colors hover:border-accent-orange/60 focus-visible:border-accent-orange focus-visible:outline-none cursor-pointer'

interface Item { key: string; name: string; count: number; icon: ReactNode }

/** 一套配裝的卡片。通關重播（PLAN-069）也用它，所以動作統計鍵由呼叫端決定；名稱要靠呼叫端先 ensureLoaded。 */
export function LoadoutChip({ loadout, updatedAt, onApply, track = 'act_loadout_apply_pilot' }: {
  loadout: SiteLoadout
  updatedAt?: string
  onApply?: (code: string) => void
  /** 連到模擬器時要記的動作 */
  track?: ActionKey
}) {
  const gd = useGameData()
  const mech = gd.mechs.find((m) => m.id === loadout.mech)
  const mechName = mech?.name ?? '…'
  const portrait = mechPortraitPath(mech)
  const action = onApply ? '從這套開始' : '套用到模擬器'

  const items: Item[] = countIds(loadout.weapons).map(({ id, count }) => {
    const w = gd.weapons.find((x) => x.id === id)
    return { key: id, name: w?.name ?? '…', count, icon: <WeaponIcon gameId={w?.gameId} icon={w?.icon} name="" size="sm" /> }
  })
  if (loadout.backpack) {
    const backpack = gd.backpacks.find((b) => b.id === loadout.backpack)
    items.push({
      key: loadout.backpack, name: backpack?.name ?? '…', count: 1,
      icon: (
        <FallbackImage
          candidates={backpackIconCandidates(backpack)}
          alt=""
          className="w-8 h-8 shrink-0 rounded-lg border border-border bg-bg-dark object-contain"
          fallback={<span className="w-8 h-8 shrink-0 rounded-lg border border-border bg-bg-dark" />}
        />
      ),
    })
  }
  const modules: Item[] = countIds(loadout.modules ?? []).map(({ id, count }) => {
    const m = gd.modules.find((x) => x.id === id)
    return { key: id, name: m?.name ?? '…', count, icon: <ModuleIcon mod={m} size={20} /> }
  })
  const withCount = (i: Item) => (i.count > 1 ? `${i.name} ×${i.count}` : i.name)

  const body = (
    <>
      <FallbackImage
        candidates={portrait ? [portrait] : []}
        alt=""
        className="w-11 h-11 shrink-0 rounded-lg border border-border bg-bg-dark object-contain"
        fallback={<span className="w-11 h-11 shrink-0 rounded-lg border border-border bg-bg-dark" />}
      />
      <span className="flex min-w-0 flex-col gap-1">
        <span className="flex items-center gap-2">
          <span className="max-w-[9em] truncate text-[13px] font-bold text-text-primary">{mechName}</span>
          <span className="flex items-center gap-1">
            {items.map((i) => (
              <span key={i.key} className="relative">
                {i.icon}
                {i.count > 1 && (
                  <span className="absolute -bottom-1 -right-1 rounded bg-bg-dark px-0.5 text-[11px] leading-none text-text-secondary tabular-nums">
                    ×{i.count}
                  </span>
                )}
              </span>
            ))}
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-text-secondary sm:flex-nowrap">
          {modules.length === 0 && <span className="text-text-dim">沒裝模組</span>}
          {modules.map((m) => (
            <span key={m.key} className="flex items-center gap-1 whitespace-nowrap">
              {m.icon}{m.name}{m.count > 1 && <span className="text-text-dim tabular-nums">×{m.count}</span>}
            </span>
          ))}
        </span>
      </span>
      <span className="ml-auto shrink-0 pl-1 text-[13px] font-bold text-accent-orange">套用</span>

      {/* 武器背包的完整名稱（模組已經寫在外面）。內容已在 aria-label 裡，不重複念。
          sm 以下不出現：那裡的容器可橫向捲動，浮窗會被它裁掉 */}
      <span
        aria-hidden
        className="pointer-events-none absolute left-0 top-full z-30 mt-1.5 hidden w-max min-w-full max-w-[300px] flex-col gap-1.5 rounded-lg border border-border-accent bg-bg-dark p-3 shadow-xl shadow-black/60 sm:group-hover:flex sm:group-focus-visible:flex"
      >
        <span className="text-[14px] font-bold text-text-primary">{mechName}</span>
        {items.map((i) => (
          <span key={i.key} className="flex items-center gap-2 text-[13px] text-text-secondary">{i.icon}{withCount(i)}</span>
        ))}
        <span className="mt-0.5 border-t border-border pt-1.5 text-[12px] text-text-dim">
          點一下{action}（以滿級計算）{updatedAt && <><br />{updatedAt.replaceAll('-', '/')} 更新</>}
        </span>
      </span>
    </>
  )
  const label = `${action}：${[mechName, ...items.map(withCount), ...modules.map(withCount)].join('、')}`

  return onApply ? (
    <button
      type="button"
      aria-label={label}
      className={CHIP_CLASS}
      onClick={() => { trackAction('act_loadout_apply_sim'); onApply(loadout.code) }}
    >
      {body}
    </button>
  ) : (
    <Link
      to={`/simulator?${SHARE_PARAM}=${loadout.code}`}
      aria-label={label}
      className={CHIP_CLASS}
      onClick={() => trackAction(track)}
    >
      {body}
    </Link>
  )
}
