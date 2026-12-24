import { assetUrl } from '../../../utils/assets'
import type { ReplayUnit } from '../../../lib/raidGuides'

/** 單位的小頭像：機師與首領用官方頭部特寫，其他單位用短標。我方圓形、敵方方形，與棋盤一致。 */
export function ReplayFace({ unit, tag, className = 'w-10 h-10' }: { unit: ReplayUnit; tag: string; className?: string }) {
  if (unit.face) {
    return <img src={assetUrl(`/images/game/${unit.face}_head.webp`)} alt="" width={90} height={90} className={`${className} shrink-0 border-2 bg-bg-dark object-cover ${unit.side === 'ally' ? 'rounded-full border-accent-cyan' : 'rounded-md border-accent-red'}`} />
  }
  return (
    <span aria-hidden className={`${className} shrink-0 inline-flex items-center justify-center bg-bg-dark border-2 font-bold ${unit.side === 'ally' ? 'rounded-full border-accent-cyan text-accent-cyan' : 'rounded-md border-accent-red text-accent-red'}`}>
      {tag}
    </span>
  )
}
