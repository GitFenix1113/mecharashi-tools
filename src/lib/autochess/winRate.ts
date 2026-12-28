// 勝率評估（PLAN-071 E）：同一個開場站位從頭打到分出勝負，重複很多次，看我方贏幾成。
//
// 這是評估，不是預測：傷害、暴擊與敵方能力都有隨機，數值也只有開場資訊，所以刻意做了三件事：
//   1. 每一次推演都讓雙方強弱隨機差一點（LUCK）。沒有這個，些微優勢會被算成接近 100%
//   2. 敵方加上後段關卡的平均加成（ENEMY）；頁面不知道玩家在打第幾關
//   3. 結果取到 5% 一格，最高 95%、最低 5%
// 三個數值是拿實戰的勝負校正的，改了要重新核對 seasons.ts 的 winRate。

import { seeded, type ChessEngine } from './engine.ts'
import type { Hp, Placement } from './types'

export const WIN_RUNS = 200
/** 超過這麼多回合還沒打完，就不算贏（實戰最長 14 回合） */
const MAX_TURN = 20
const ENEMY = { hp: 1.05, deal: 0.05 }
const LUCK = 0.15

/** 平均 1、上下浮動約 LUCK 的倍率 */
const luck = (random: () => number) => Math.exp(LUCK * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()))

/** 可以分批累加，畫面一次跑一小段 */
export function createWinRate(engine: ChessEngine, placements: Placement[]) {
  let runs = 0, wins = 0
  return {
    get runs() { return runs },
    run() {
      const random = seeded(runs * 7919 + 29), battle = engine.start(placements), swing = luck(random)
      for (const u of battle.units) {
        const enemy = u.side === 'enemy', by = enemy ? swing : 1 / swing, bond = u.bond!
        u.bond = { ...bond, deal: bond.deal + (enemy ? ENEMY.deal : 0), basic: bond.basic * by, skill: bond.skill * by }
        if (enemy) {
          u.maxHp = u.maxHp.map((v) => Math.round(v * ENEMY.hp)) as Hp
          u.hp = [...u.maxHp]
        }
      }
      while (!engine.isOver(battle) && battle.turn <= MAX_TURN) engine.step(battle, random)
      const standing = (side: Placement['side']) => battle.units.some((u) => u.side === side && u.hp[0] > 0)
      if (standing('ally') && !standing('enemy')) wins++
      runs++
    },
    /** 我方勝率，0～1，沒有修飾過 */
    result: () => wins / Math.max(1, runs),
  }
}

/** 給玩家看的勝率：5% 一格，不寫 0% 或 100% */
export const shownRate = (rate: number) => Math.min(95, Math.max(5, Math.round(rate * 20) * 5))

/** 分成四段；數字只是評估，看落在哪一段比看個位數有意義 */
export const WIN_BANDS = [
  { min: 80, label: '明顯占優' },
  { min: 60, label: '略占優勢' },
  { min: 40, label: '勝負難料' },
  { min: 0, label: '偏不利' },
] as const
export const winBand = (shown: number) => WIN_BANDS.findIndex((b) => shown >= b.min)
