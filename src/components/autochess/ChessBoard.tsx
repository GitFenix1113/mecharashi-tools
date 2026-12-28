import { useId } from 'react'
import { BOARD_H, BOARD_W, FLOOR, cellOf, inZone, xOf, yOf } from '../../lib/autochess/engine'
import type { ChessPilot, Side, Star } from '../../lib/autochess/types'
import { ChessFace } from './ChessArt'

// 爭鋒戰局的 8×8 棋盤（PLAN-071）。資料的 y 往上、從 FLOOR 開始，畫面的 y 往下，換算只在這個檔案。

export interface BoardToken {
  key: string
  side: Side
  pilot: number
  star: Star
  cell: number
  /** 這回合行動過了（逐步模式） */
  done?: boolean
  hidden?: boolean
}
export interface BoardArrow {
  from: number
  to: number
  tone: 'ally' | 'enemy' | 'heal' | 'move'
  /** 0～1，越高越粗越實 */
  weight?: number
}

const TONE = { ally: 'var(--color-accent-cyan)', enemy: 'var(--color-accent-red)', heal: 'var(--color-accent-green)', move: 'var(--color-accent-orange)' } as const
const HEIGHT = BOARD_H - FLOOR
const ROWS = Array.from({ length: HEIGHT }, (_, i) => BOARD_H - 1 - i)
const COLS = Array.from({ length: BOARD_W }, (_, i) => i)
const center = (cell: number) => ({ x: xOf(cell) + 0.5, y: BOARD_H - yOf(cell) - 0.5 })

function Arrow({ arrow, marker }: { arrow: BoardArrow; marker: string }) {
  const a = center(arrow.from), b = center(arrow.to), length = Math.hypot(b.x - a.x, b.y - a.y)
  if (!length) return null
  // 兩頭各留一點，並往旁邊偏一些，互打的兩條線才不會疊在一起
  const ux = (b.x - a.x) / length, uy = (b.y - a.y) / length, off = 0.07, w = arrow.weight ?? 1, move = arrow.tone === 'move'
  return (
    <line
      x1={a.x + ux * 0.34 - uy * off} y1={a.y + uy * 0.34 + ux * off} x2={b.x - ux * 0.38 - uy * off} y2={b.y - uy * 0.38 + ux * off}
      stroke={TONE[arrow.tone]} strokeWidth={move ? 0.05 : 0.04 + 0.05 * w} strokeOpacity={move ? 0.9 : 0.3 + 0.65 * w}
      strokeDasharray={move ? '0.12 0.1' : undefined} strokeLinecap="round" markerEnd={`url(#${marker}${arrow.tone})`}
    />
  )
}

export function ChessBoard({ tokens, nameOf, pilots, selected, placing, onToken, onCell, arrows = [], impact = [], label, className = '' }: {
  tokens: BoardToken[]
  nameOf: (key: string) => string
  pilots: ReadonlyMap<number, ChessPilot>
  selected?: string | null
  /** 正在幫哪一方排陣：佈陣區加亮，選了機體時空格可以點 */
  placing?: Side
  onToken?: (key: string) => void
  onCell?: (cell: number) => void
  arrows?: BoardArrow[]
  /** 範圍攻擊的作用格 */
  impact?: number[]
  label: string
  className?: string
}) {
  const uid = useId()
  const at = new Map(tokens.map((t) => [t.cell, t])), hot = new Set(impact)
  return (
    <div role="group" aria-label={label} className={`relative select-none ${className}`}>
      <div className="grid grid-cols-8 gap-px overflow-hidden rounded-lg border border-border-accent bg-border-subtle">
        {ROWS.flatMap((y) => COLS.map((x) => {
          const cell = cellOf(x, y), token = at.get(cell), side: Side | null = inZone('ally', cell) ? 'ally' : inZone('enemy', cell) ? 'enemy' : null
          const tint = hot.has(cell) ? 'bg-accent-orange/35' : side === 'ally' ? 'bg-[#10202b]' : side === 'enemy' ? 'bg-[#261619]' : 'bg-bg-dark'
          const open = !token && onCell && side && side === placing
          return (
            <div key={cell} className={`relative aspect-square ${tint}`}>
              {token && (
                <button
                  type="button"
                  disabled={!onToken}
                  aria-pressed={selected === token.key}
                  aria-label={`${token.side === 'ally' ? '我方' : '敵方'}${nameOf(token.key)}，${token.star} 星`}
                  title={nameOf(token.key)}
                  onClick={() => onToken?.(token.key)}
                  className={`absolute inset-0 flex items-center justify-center rounded-md enabled:cursor-pointer ${selected === token.key ? 'bg-accent-orange/30 ring-2 ring-inset ring-accent-orange' : ''} ${token.done ? 'opacity-55' : ''}`}
                >
                  <ChessFace pilot={token.pilot} name={nameOf(token.key)} side={token.side} cost={pilots.get(token.pilot)?.cost} className={`size-[84%] ${token.hidden ? 'opacity-50' : ''}`} />
                  <span aria-hidden className="absolute inset-x-0 bottom-0 text-center text-[10px] sm:text-[12px] leading-none text-accent-yellow [text-shadow:0_0_2px_#000,0_0_3px_#000,0_1px_2px_#000]">{'★'.repeat(token.star)}</span>
                </button>
              )}
              {open && <button type="button" aria-label={`放到第 ${x + 1} 行、第 ${y - FLOOR + 1} 列`} onClick={() => onCell(cell)} className="absolute inset-0 cursor-pointer hover:bg-accent-orange/20" />}
            </div>
          )
        }))}
      </div>
      <svg viewBox={`0 0 ${BOARD_W} ${HEIGHT}`} aria-hidden className="pointer-events-none absolute inset-0 size-full">
        <defs>
          {Object.entries(TONE).map(([tone, color]) => (
            <marker key={tone} id={uid + tone} viewBox="0 0 10 10" refX={7} refY={5} markerWidth={0.24} markerHeight={0.24} markerUnits="userSpaceOnUse" orient="auto">
              <path d="M0 0 L10 5 L0 10 Z" fill={color} />
            </marker>
          ))}
        </defs>
        {arrows.map((a, i) => <Arrow key={i} arrow={a} marker={uid} />)}
      </svg>
    </div>
  )
}
