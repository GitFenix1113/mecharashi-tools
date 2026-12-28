import { GAME_PILOT_ART } from '../../data/gameArtIndex'
import { assetUrl } from '../../utils/assets'
import { pilotGameArt } from '../../utils/gameArt'
import type { ChessBond, Side } from '../../lib/autochess/types'

/** 花費（稀有度）的底色，和遊戲圖鑑一致：50 虹、35 橙、25 紫、15 藍、10 灰 */
const COST_BG: Record<number, string> = {
  50: 'bg-linear-to-br from-accent-cyan/50 via-accent-purple/30 to-accent-pink/60',
  35: 'bg-accent-orange/45',
  25: 'bg-accent-purple/45',
  15: 'bg-accent-blue/45',
  10: 'bg-text-dim/45',
}
const SIDE_RING: Record<Side, string> = { ally: 'rounded-full border-accent-cyan', enemy: 'rounded-md border-accent-red' }

/** 機師頭部特寫。有 side ⇒ 我方圓形、敵方方形（和武裝討伐重播同一套，不只靠顏色分）；有 cost ⇒ 稀有度底色 */
export function ChessFace({ pilot, name, side, cost, className = 'size-9' }: { pilot: number; name: string; side?: Side; cost?: number; className?: string }) {
  // 對戰單位的編號 111xxxxx 與機師卡 101xxxxx 只差前三碼
  const gameId = `101${String(pilot).slice(3)}`
  const src = pilotGameArt({ gameId, artKey: GAME_PILOT_ART.get(gameId)?.key }, 'head')
  const look = `${className} shrink-0 ${side ? `border-2 bg-bg-dark ${SIDE_RING[side]}` : 'rounded'} ${cost ? COST_BG[cost] : ''}`
  // 新一屆的機師可能還沒有頭像（站上沒建檔的），用名字的第一個字代替，才不會變成空格
  if (!src) return <span aria-hidden className={`${look} inline-flex items-center justify-center font-bold`}>{name.slice(0, 1)}</span>
  return (
    <img
      src={assetUrl(src)}
      alt=""
      width={90}
      height={90}
      draggable={false}
      className={`${look} object-cover`}
    />
  )
}

export function BondIcon({ bond, className = 'size-8' }: { bond: Pick<ChessBond, 'id'>; className?: string }) {
  return (
    <img src={assetUrl(`/images/game/icons/autochess/Icon_AutoChess_${1000 + bond.id}.webp`)} alt="" width={124} height={124} draggable={false} className={`${className} shrink-0 object-contain`} />
  )
}
