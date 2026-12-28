// 前兩回合的目標預測（PLAN-071）：同一個佈陣推演很多次，統計每台機體打了誰。
// 第三回合起每一次的局面差太多，刻意不做。

import { seeded, type Action, type Battle, type ChessEngine } from './engine.ts'
import type { Placement } from './types'

export const FORECAST_TURNS = 2
/** 粗略模擬夠用的次數：再多，比例也只差一兩個百分點 */
export const FORECAST_RUNS = 120

export interface ForecastTarget {
  kind: 'attack' | 'area' | 'heal' | 'none'
  /** 目標的 Placement.key；none ⇒ 空 */
  keys: string[]
  /** 佔這台出手次數的比例 */
  rate: number
}
export interface ForecastRow {
  key: string
  /** 輪到它時還活著的比例 */
  alive: number
  targets: ForecastTarget[]
}

/** 這兩回合還有沒有機體要行動（不改動 battle） */
export function canStep(engine: ChessEngine, battle: Battle): boolean {
  return !engine.isOver(battle) && (battle.turn < FORECAST_TURNS || battle.units.some((u) => u.hp[0] > 0 && !u.done))
}

const targetOf = ({ decision: d }: Action): Omit<ForecastTarget, 'rate'> => {
  if (d.kind === 'heal') return { kind: 'heal', keys: d.affected.map((u) => u.key).sort() }
  // 落點是空格的範圍招（含維娜的拉拽）沒有單一目標，列出會波及的
  if (d.kind === 'aoe' || (!d.target && d.affected.length)) return { kind: 'area', keys: d.affected.map((u) => u.key).sort() }
  return d.target ? { kind: 'attack', keys: [d.target.key] } : { kind: 'none', keys: [] }
}

/** 可以分批累加的預測：畫面一次跑一小段，不會卡住 */
export function createForecast(engine: ChessEngine, placements: Placement[]) {
  const turns = Array.from({ length: FORECAST_TURNS }, () => new Map<string, { count: number; order: number; targets: Map<string, { target: Omit<ForecastTarget, 'rate'>; count: number }> }>())
  let runs = 0
  return {
    get runs() { return runs },
    run() {
      const battle = engine.start(placements), random = seeded(runs * 7919 + 17)
      for (let order = 0; canStep(engine, battle); order++) {
        const [first] = engine.step(battle, random), rows = turns[battle.turn - 1]
        const row = rows.get(first.actor.key) ?? { count: 0, order: 0, targets: new Map() }
        const target = targetOf(first), id = target.kind + target.keys.join()
        const tally = row.targets.get(id) ?? { target, count: 0 }
        tally.count++
        row.targets.set(id, tally)
        row.count++
        row.order += order
        rows.set(first.actor.key, row)
      }
      runs++
    },
    result(): ForecastRow[][] {
      return turns.map((rows) => [...rows].sort(([, a], [, b]) => a.order / a.count - b.order / b.count).map(([key, r]) => ({
        key,
        alive: r.count / runs,
        targets: [...r.targets.values()].sort((a, b) => b.count - a.count).map((t) => ({ ...t.target, rate: t.count / r.count })),
      })))
    },
  }
}
