import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import type { RaidSource } from '../../hooks/useRaidSource'
import { raidMaterialName } from '../../lib/raidProductionData'
import { raidStagePath } from '../../lib/raidGuides'
import { mainStage, materialsByStage } from '../../utils/raidProduction'

// ─── 武器與背包的取得方式：出自哪一期武裝討伐（PLAN-070 B）────────────────────────

const LINK = 'text-accent-cyan hover:underline'
const seasonTitle = ({ season }: RaidSource) => `第 ${season.seq} 期「${season.name}」`

/** 完整版：期數、材料、掉落關卡。排成 dt／dd，放進武器頁的製作卡或背包浮窗 */
export function RaidSourceRows({ source, onNavigate }: { source: RaidSource; onNavigate?: () => void }) {
  const { season, production, product } = source
  const when = season.twDate ? `${season.twStatus === 'planned' ? '台版預計' : '台版'} ${season.twDate}` : ''
  return (
    <>
      <div className="flex items-start gap-3">
        <dt className="w-16 shrink-0 pt-0.5 text-xs text-text-dim">取得</dt>
        <dd className="min-w-0 text-[13px] text-text-secondary">
          武裝討伐 <Link to={`/raids/${season.id}`} onClick={onNavigate} className={LINK}>{seasonTitle(source)}</Link>
          {(season.twVersion || when) && <span className="block text-[11.5px] text-text-dim">{[season.twVersion, when].filter(Boolean).join('・')}</span>}
        </dd>
      </div>
      <div className="flex items-start gap-3">
        {/* 圖紙＝特種背包製作：材料換到的是製作圖紙，不是成品 */}
        <dt className="w-16 shrink-0 pt-0.5 text-xs text-text-dim">{product.kind === 'special' ? '圖紙材料' : '材料'}</dt>
        <dd className="min-w-0 space-y-1.5 text-[13px] text-text-secondary">
          {materialsByStage(production, product).map(({ groups, materials }) => (
            <div key={groups.join()}>
              {materials.map(([id, count]) => (
                <div key={id}>{raidMaterialName(id)} <span className="font-[JetBrains_Mono,monospace] text-text-primary">×{count}</span></div>
              ))}
              <div className="text-[12px] text-text-dim">
                {groups.map((g, i) => {
                  const stage = season.groups.find((x) => x.group === g)
                  return (
                    <Fragment key={g}>
                      {i > 0 && '、'}
                      <Link to={raidStagePath(season.id, g)} onClick={onNavigate} className={`${LINK} whitespace-nowrap`}>
                        {stage ? [stage.name, ...stage.bosses.map((b) => b.name)].join('・') : `第 ${g} 關`}
                      </Link>
                    </Fragment>
                  )
                })} <span className="whitespace-nowrap">掉落</span>
              </div>
            </div>
          ))}
        </dd>
      </div>
    </>
  )
}

/** 一行版：引用浮窗底部。滑過預覽時不能點，只寫字 */
export function RaidSourceLine({ source, interactive, onNavigate }: { source: RaidSource; interactive: boolean; onNavigate?: () => void }) {
  const group = mainStage(source.production, source.product)
  const text = <>武裝討伐 <b className="font-bold">{seasonTitle(source)}</b></>
  const box = 'flex min-h-9 items-center justify-between gap-2 rounded-lg border border-accent-orange/30 bg-accent-orange/5 px-3 py-1.5 text-[13px] text-text-secondary'
  if (!interactive) return <div className={box}>{text}</div>
  return (
    <Link
      to={group ? raidStagePath(source.season.id, group) : `/raids/${source.season.id}`}
      onClick={onNavigate}
      className={`${box} no-underline transition-colors hover:border-accent-orange hover:text-text-primary`}
    >
      <span className="min-w-0">{text}</span>
      <span className="shrink-0 text-accent-orange" aria-hidden>→</span>
    </Link>
  )
}
