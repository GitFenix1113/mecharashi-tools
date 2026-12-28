// 把一次決定翻成玩家看得懂的理由（PLAN-071）。

import type { Decision, Unit } from './types'

export function explain(d: Decision, nameOf: (u: Unit) => string): string {
  const again = d.lost ? '原本的目標倒下或打不到了，重新挑。' : ''
  switch (d.kind) {
    case 'lock': return `鎖定的${nameOf(d.target!)}還打得到，繼續打。${d.affected.length > 1 ? `範圍以它為中心，波及 ${d.affected.length} 台。` : ''}`
    case 'near':
    case 'far': {
      const sign = d.kind === 'near' ? 1 : -1
      const pool = [...(d.pool ?? [])].sort((a, b) => sign * (a.distance - b.distance)).map((p) => `${nameOf(p.unit)} ${p.distance} 格`)
      if (pool.length === 1) return `${again}打得到的只有${nameOf(d.pool![0].unit)}。`
      return `${again}打得到：${pool.join('、')}。選最${d.kind === 'near' ? '近' : '遠'}的${(d.tie ?? 1) > 1 ? '，一樣遠時選左邊' : ''}。`
    }
    case 'weak': return '不鎖定，每次重選：快倒下的優先，再看反擊射程最長、剩餘耐久比例最低。'
    case 'aoe': return `${again}範圍攻擊挑能打到最多台的位置（${d.affected.length} 台）。${d.target ? `落點上有${nameOf(d.target)}，從此鎖定它。` : '落點是空格，沒有鎖定任何人，下次重新挑。'}`
    case 'heal': return '有隊友耐久低於 65% 或部位損毀，先修理。'
    case 'single': return `${again}依技能的優先順序出手。`
    case 'walk': return `${again}這回合誰都打不到，往最近的敵人靠近。`
    case 'wait': return `${again}打不到人，也沒有路可以靠近。`
  }
}
