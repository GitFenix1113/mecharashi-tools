import type { ResolvedRaidProduct } from '../../hooks/useRaidProducts'
import { usePilotBriefMap } from '../../hooks/useFirestore'
import { productionRows, raidProductKey, type RaidProduct, type RaidProduction } from '../../utils/raidProduction'
import { isCompositeWeapon } from '../../utils/weaponUpgrade'
import { BACKPACK_TYPE_CONFIG, BackpackIcon } from '../badges/BackpackBadges'
import { WeaponIcon } from '../icons/WeaponIcon'
import { RefTile } from '../refs/RefTile'

// ─── 本期武裝生產（PLAN-070 C-1）──────────────────────────────────────────────
//
// 名單來自遊戲的生產清單：S+「·改」用懸賞勳章做，再用武器手冊升成專武；背包圖紙另列。
// 每一件都接上圖鑑：滑過預覽技能、點擊釘選（手機開底部面板）。站上還沒建檔的只寫名字。

function kindText({ weapon, backpack }: ResolvedRaidProduct): string {
  if (weapon) return [weapon.kind, isCompositeWeapon(weapon) ? '特種背包製作' : weapon.isExclusive ? '專武' : weapon.rarity].join('・')
  const type = backpack && BACKPACK_TYPE_CONFIG[backpack.type]?.label
  return type ? `${type}背包` : backpack ? '背包' : ''
}

function ProductTile({ item, className = '' }: { item: ResolvedRaidProduct; className?: string }) {
  const { weapon, backpack } = item
  const box = `flex min-h-11 min-w-0 items-center gap-2 px-1.5 py-1 ${className}`
  const body = (
    <>
      {weapon ? <WeaponIcon gameId={weapon.gameId} icon={weapon.icon} name="" size="sm" isExclusive={weapon.isExclusive} />
        : backpack ? <BackpackIcon gameId={backpack.gameId} icon={backpack.icon} name="" rarity={backpack.rarity} size="sm" />
          : <span className="h-8 w-8 shrink-0 rounded-lg border border-dashed border-border" aria-hidden />}
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-bold leading-tight text-text-primary">{item.name}</span>
        <span className="block text-[11px] leading-tight text-text-dim">{kindText(item)}</span>
      </span>
    </>
  )
  return item.entity ? <RefTile entity={item.entity} label={item.name} className={box}>{body}</RefTile> : <span className={box}>{body}</span>
}

export function RaidProductionPanel({ production, resolve }: {
  production: RaidProduction
  resolve: (p: RaidProduct) => ResolvedRaidProduct
}) {
  const { data: pilots } = usePilotBriefMap()
  const { weapons, special } = productionRows(production)
  return (
    <section aria-label="本期武裝生產" className="rounded-lg border border-border bg-bg-card px-3 py-2.5">
      <div className="mb-1 flex flex-wrap items-baseline gap-x-2 px-1.5">
        <h2 className="text-[13.5px] font-bold text-text-primary">本期武裝生產</h2>
        <span className="text-[12px] text-text-dim">材料由各關掉落，見關卡情報的「掉落材料」</span>
      </div>
      <div className="grid gap-x-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <ul>
          {weapons.map(({ base, product }) => {
            const item = resolve(product)
            const pilotId = item.weapon?.exclusiveFor
            const pilot = pilotId ? pilots[pilotId]?.name : undefined
            return (
              <li key={raidProductKey(product)} className="flex flex-wrap items-center">
                {base && <ProductTile item={resolve(base)} className="basis-full sm:basis-0 sm:grow-[2]" />}
                <span className="flex min-w-0 basis-full items-center sm:basis-0 sm:grow-[3]">
                  {base && <span className="w-6 shrink-0 text-center text-accent-orange" title="升級成">→</span>}
                  <ProductTile item={item} className="flex-1" />
                  {pilotId && pilot && (
                    <RefTile entity={{ refType: 'pilot', refId: pilotId }} label={pilot} className="flex min-h-11 shrink-0 items-center px-1.5 text-[13px] text-accent-orange underline decoration-dotted underline-offset-2">
                      {pilot}
                    </RefTile>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
        {special.length > 0 && (
          <ul className="mt-1 border-t border-border/60 pt-1 lg:mt-0 lg:border-t-0 lg:pt-0">
            {special.map((p) => <li key={raidProductKey(p)}><ProductTile item={resolve(p)} className="w-full" /></li>)}
          </ul>
        )}
      </div>
    </section>
  )
}
