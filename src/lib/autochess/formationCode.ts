// 陣型碼（PLAN-071 A-5）：分享連結 ?f= 的內容，也是瀏覽器記住上次佈陣的格式。
//
//   1.a3k2fc.b21p2ey …   版本號，後面每台一段：陣營(a／b) ＋ 星級 ＋ 格子(36 進位兩碼) ＋ 機師(36 進位)
//
// 機師用官方編號、不用陣列順序，之後資料增減時舊連結仍然能開。段落的順序就是同速時的先後。

import { BOARD_H, BOARD_W, inZone } from './engine.ts'
import type { ChessPilot, Placement, Side, Star } from './types'

const VERSION = '1'
/** 官方編號都是 111xxxxx，扣掉共同的部分讓連結短一點 */
const BASE = 11100000
/** 一方最多幾台：我方是遊戲的上陣上限，敵方是各關名單裡最多的一隊 */
export const MAX_TEAM: Record<Side, number> = { ally: 8, enemy: 9 }

export function encodeFormation(list: Placement[]): string {
  return [VERSION, ...list.map((p) => (p.side === 'ally' ? 'a' : 'b') + p.star + p.cell.toString(36).padStart(2, '0') + (p.pilot - BASE).toString(36))].join('.')
}

/** 格式不對、機師不存在、格子重複或不在佈陣區 ⇒ null */
export function decodeFormation(code: string, pilots: ReadonlyMap<number, ChessPilot>): Placement[] | null {
  const [version, ...parts] = code.trim().split('.')
  if (version !== VERSION || !parts.length) return null
  const out: Placement[] = [], cells = new Set<number>(), count: Record<Side, number> = { ally: 0, enemy: 0 }
  for (const part of parts) {
    const m = /^([ab])([123])([0-9a-z]{2})([0-9a-z]{1,5})$/.exec(part)
    if (!m) return null
    const side: Side = m[1] === 'a' ? 'ally' : 'enemy', cell = parseInt(m[3], 36), pilot = parseInt(m[4], 36) + BASE
    if (cell >= BOARD_W * BOARD_H || cells.has(cell) || !inZone(side, cell) || !pilots.has(pilot) || ++count[side] > MAX_TEAM[side]) return null
    cells.add(cell)
    out.push({ key: `u${out.length}`, side, pilot, star: Number(m[2]) as Star, cell })
  }
  return out
}
