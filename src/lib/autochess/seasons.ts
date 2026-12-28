// 爭鋒戰局各屆的內容（PLAN-071 D）。每一屆自己帶一整份資料，互不共用：
// 羈絆成員、門檻與機體數值每屆都會改，共用的話，新一屆上線就會改掉舊連結的結果。
//
// 新增一屆：
//   1. 本機腳本產生 src/data/autochess/season<屆>.json，新羈絆的圖示放進 public/images/game/icons/autochess/
//   2. 在 SEASONS 最前面加一筆；羈絆門檻用 { ...SEASON1_TIERS, 有改的 }
//   3. npm test。引擎不會算的招式、缺的圖示、壞掉的範例都會變紅
// 還沒開放的屆也可以先放：開放時間到之前，頁面預設仍停在目前這一屆。

import season1 from '../../data/autochess/season1.json' with { type: 'json' }
import type { BondTiers } from './bondEffects.ts'
import type { ChessData } from './types.ts'

export interface ChessSeason {
  /** 第幾屆；也是陣型碼的開頭與網址的 ?s= */
  id: number
  name: string
  /** 台版開放期間 */
  from: string
  to: string
  data: ChessData
  tiers: BondTiers
  examples: { label: string; code: string }[]
  /** 和實戰核對的結果；null ⇒ 還沒核對過，頁面會寫明 */
  checked: SeasonCheck | null
  /** 已知的近似，列在規則頁 */
  gaps: string[]
}

export interface SeasonCheck {
  battles: number
  /** 核對了幾次出手，以及單看一下「打誰」的正確率 */
  actions: number
  single: number
  /** 只給開場站位，第 1、2 回合最可能的目標有幾成正確 */
  turns: [number, number]
  /** 勝率評估落在各段（順序同 WIN_BANDS）的實戰場數，以及實際贏了幾場；中途返回重打的算沒贏 */
  winRate: { battles: number; won: number }[]
}

const SEASON1_TIERS: BondTiers = {
  steel: [[2, 0.06], [4, 0.2]],
  finish: [[2, 0.13], [4, 0.36]],
  far: [[2, 0.04], [4, 0.12]],
  dodge: [[2, 0.08], [4, 0.12]],
  assault: [[2, 0.25], [4, 0.8]],
  shield: [[2, 0.1], [4, 0.3]],
  crit: [[2, 0.2], [4, 0.6]],
  tough: [[2, 0.92], [4, 0.8], [6, 0.7]],
  ramp: [[2, 0.05], [4, 0.15]],
  charge: [[2, 2], [4, 1]],
  haste: [[3, 0.1], [5, 0.3]],
  breaker: [[3, 0.3], [5, 0.7]],
  echo: [[2, 0.1], [4, 0.2], [6, 0.3]],
  guard: [[2, { below: 0.5, take: 0.85 }], [4, { below: 0.6, take: 0.65 }], [6, { below: 0.7, take: 0.45 }]],
}

/** 新的在前 */
export const SEASONS: ChessSeason[] = [
  {
    id: 1,
    name: '第一屆',
    from: '2026-12-24T05:00:00+08:00',
    to: '2027-01-14T05:00:00+08:00',
    data: season1 as unknown as ChessData,
    tiers: SEASON1_TIERS,
    examples: [
      { label: '範例 5 對 5', code: '1.b11x1md.b223uq.b11n1mk.b1242ep.b1222f3.a10z1ml.a10p2ea.a20w1mr.a10s1mq.a20juu' },
      { label: '範例 8 對 7', code: '1.b2272eg.b31y2ez.b3251mi.b31xul.b11q2fc.b31z2ev.b3231mg.a30tuu.a2121ml.a20s1mr.a30m2ea.a30v1mq.a2112es.a30u1mm.a1132em' },
    ],
    checked: {
      battles: 170, actions: 7387, single: 99.4, turns: [98, 90],
      // 170 場裡有 8 場在前兩回合就返回，還看不出勝負，不列入
      winRate: [{ battles: 84, won: 83 }, { battles: 36, won: 25 }, { battles: 27, won: 14 }, { battles: 15, won: 3 }],
    },
    gaps: ['維娜的拉拽是近似的；白月的擊退、賽文召喚的波奇沒有放進來。'],
  },
]

export type SeasonStatus = 'upcoming' | 'open' | 'ended'
export const seasonStatus = ({ from, to }: Pick<ChessSeason, 'from' | 'to'>, now: number): SeasonStatus =>
  now < Date.parse(from) ? 'upcoming' : now < Date.parse(to) ? 'open' : 'ended'

/** 預設顯示哪一屆：已經開放過的裡面最新的 */
export const currentSeason = <T extends Pick<ChessSeason, 'from' | 'to'>>(seasons: T[], now: number): T =>
  seasons.find((s) => seasonStatus(s, now) !== 'upcoming') ?? seasons[seasons.length - 1]
