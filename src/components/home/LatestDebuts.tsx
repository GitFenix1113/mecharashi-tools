import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { usePatchVersions } from '../../hooks/usePatchVersions'
import { imageCandidates } from '../../utils/assets'
import { latestDebut, type DebutEntity, type LatestDebut } from '../../utils/latestDebut'
import { FallbackImage } from '../common/FallbackImage'
import NavIcon from '../icons/NavIcon'

/**
 * 首頁「最新登場」（2026-12-28，使用者反饋「想在首頁看到最新的角色與機甲」）。
 *
 * 台服與陸服**各一組**：兩邊差約五個月，只寫「最新」沒有人知道是哪一邊的。
 * 名單、圖片與連結都來自版本情報（patchVersions），日期一到自動換人，不必手動更新。
 *
 * ⚠ 只讀 patchVersions（壓縮後約 28 KB），刻意不碰 pilots／mechs 整包資料，也不掛 hover 浮窗：
 *   浮窗會在滑鼠經過時去載整包機師，首頁不該付這個成本。點下去進詳情頁就好。
 */

/** 圖框高度。首頁在 1920×1080 剛好一頁放完，調高會長出捲軸（見 HomePage 的版面說明）。 */
const THUMB_H = 'h-[4.75rem]'

const THUMB_BOX = `block ${THUMB_H} rounded-lg overflow-hidden border border-border bg-bg-card transition-colors group-hover:border-accent-orange`

function EntityTile({ entity, kind }: { entity: DebutEntity; kind: 'pilot' | 'mech' }) {
  const isPilot = kind === 'pilot'
  const inner = (
    <>
      <span className={THUMB_BOX}>
        <FallbackImage
          candidates={imageCandidates(entity.image)}
          // 一律靠上裁切：機甲立繪的頭都貼著上緣，置中裁會切掉頭
          // 名稱就印在圖下面，再放 alt 會讓讀屏軟體唸兩次
          alt=""
          className="w-full h-full object-cover object-top transition-transform group-hover:scale-105"
          // 素材還沒到（資料常比圖早建）：留一個同尺寸的框，不讓版面塌一塊
          fallback={
            <span className="w-full h-full grid place-items-center text-text-dim" title="圖片整理中">
              <NavIcon name={kind} className="w-7 h-7" />
            </span>
          }
        />
      </span>
      <span className="block mt-1 text-xs font-bold text-text-primary truncate transition-colors group-hover:text-accent-orange">
        {entity.name}
      </span>
    </>
  )
  // 機師是 1:1 半身像、機甲是橫幅，各給貼近原圖的比例
  const size = isPilot ? 'w-[4.75rem] shrink-0' : 'flex-1 min-w-[6.5rem]'
  if (!entity.id) return <div className={size}>{inner}</div>
  return (
    <Link to={`/${isPilot ? 'pilots' : 'mechs'}/${entity.id}`} className={`group block no-underline ${size}`}>
      {inner}
    </Link>
  )
}

function DebutPanel({ title, debut, accent }: {
  title: string
  debut: LatestDebut
  accent: { edge: string; text: string }
}) {
  return (
    <section className={`flex-1 basis-56 min-w-0 rounded-r-lg border border-border/40 border-l-2 ${accent.edge} bg-bg-dark/60 backdrop-blur-sm px-3 py-2`}>
      <h3 className="flex items-baseline gap-2 mb-1.5 whitespace-nowrap">
        <span className={`text-[13px] font-bold ${accent.text}`}>{title}</span>
        <span className="text-[11px] font-normal text-text-secondary">{debut.label} · {debut.dateLabel} 起</span>
      </h3>
      <div className="flex flex-wrap gap-2.5">
        {debut.pilots.map((p) => <EntityTile key={p.name} entity={p} kind="pilot" />)}
        {debut.mechs.map((m) => <EntityTile key={m.name} entity={m} kind="mech" />)}
      </div>
    </section>
  )
}

/** 與 DebutPanel 同高的佔位，資料到了不會把下面的內容往下推 */
function PanelSkeleton() {
  return (
    <div className="flex-1 basis-56 min-w-0 rounded-r-lg border border-border/40 border-l-2 bg-bg-dark/60 px-3 py-2 animate-pulse">
      <div className="h-5 w-32 mb-1.5 rounded bg-bg-card" />
      <div className="flex gap-2.5">
        <div className={`${THUMB_H} w-[4.75rem] rounded-lg bg-bg-card`} />
        <div className={`${THUMB_H} flex-1 rounded-lg bg-bg-card`} />
      </div>
      <div className="h-4 mt-1" />
    </div>
  )
}

export default function LatestDebuts() {
  const { data, loading, error } = usePatchVersions()
  const { tw, cn } = useMemo(() => {
    const now = new Date()
    return { tw: latestDebut(data, 'tw', now), cn: latestDebut(data, 'cn', now) }
  }, [data])

  // ⚠ 讀取中與讀取失敗時，`data` 是打包進來的**舊靜態資料**（只到 v3.3）。
  //   照著畫會把好幾個月前的角色標成「最新」，所以前者畫佔位、後者整塊不出現。
  if (error || (!loading && !tw && !cn)) return null

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-[15px] font-bold tracking-[2px] text-accent-orange font-[Orbitron,sans-serif]">
        最新登場
      </h2>
      <div className="flex flex-wrap gap-3">
        {loading ? (
          <><PanelSkeleton /><PanelSkeleton /></>
        ) : (
          <>
            {tw && <DebutPanel title="台服最新" debut={tw} accent={{ edge: 'border-l-accent-orange', text: 'text-accent-orange' }} />}
            {cn && <DebutPanel title="陸服最新" debut={cn} accent={{ edge: 'border-l-accent-cyan', text: 'text-accent-cyan' }} />}
          </>
        )}
      </div>
    </div>
  )
}
