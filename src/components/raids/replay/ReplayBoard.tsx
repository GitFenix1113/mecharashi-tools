import { useId } from 'react'
import { assetUrl } from '../../../utils/assets'
import { CELL_LABEL, cellKind, isDown, type Bounds, type CellKind, type DamageLine, type Frame, type PartHp, type ReplayStage } from '../../../lib/raidGuides'

// ─── 重播棋盤（PLAN-069 B-1）────────────────────────────────────────────────
//
// 資料的 y 往上、SVG 的 y 往下，換算只在 px() 一處。我方圓形、敵方方形，不只靠顏色分敵我。
// 傷害連線：實線＝這一步的出手者，虛線＝隊友聯動或對方回擊。

const C = 40
const SIDE = { ally: 'var(--color-accent-cyan)', enemy: 'var(--color-accent-red)' } as const
const CELL_FILL: Record<CellKind, string> = {
  floor: 'rgb(255 255 255 / 0.07)',
  water: 'rgb(59 130 246 / 0.22)',
  pit: 'rgb(0 0 0 / 0.35)',
  low: 'rgb(234 179 8 / 0.2)',
  high: 'rgb(234 179 8 / 0.42)',
}

export function ReplayBoard({ stage, bounds, frame, maxHp, previous, labels, actor, at, lines, focus, onFocus }: {
  stage: ReplayStage
  bounds: Bounds
  frame: Frame
  maxHp: Record<string, PartHp>
  /** 上一步的盤面，用來畫移動路徑 */
  previous?: Frame
  labels: Record<string, { name: string; tag: string }>
  actor?: string
  at?: [number, number]
  lines: DamageLine[]
  focus: string
  onFocus: (unit: string) => void
}) {
  const clip = useId()
  const { x0, y0, x1, y1 } = bounds
  const W = (x1 - x0 + 1) * C, H = (y1 - y0 + 1) * C
  const px = (x: number, y: number) => ({ x: (x - x0) * C + C / 2, y: (y1 - y) * C + C / 2 })

  const cells: { x: number; y: number; kind: CellKind }[] = []
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cells.push({ x, y, kind: cellKind(stage.board.cells[y * stage.board.cols + x]) })
  const kinds = [...new Set(cells.map((c) => c.kind))].filter((k) => k !== 'floor')

  const now = actor ? frame[actor] : undefined
  const was = actor ? previous?.[actor] : undefined
  const moved = now && was && (now[0] !== was[0] || now[1] !== was[1])

  return (
    <div>
      {/* 手機上貼齊卡片邊緣：棋盤最寬 15 格，每一點寬度都要留給格子 */}
      <div className="-mx-2.5 sm:mx-0">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${stage.name}的棋盤，各步驟的內容在步驟清單裡`}
        className="block w-full max-h-[62vh] rounded-lg bg-bg-dark/60"
      >
        <defs><clipPath id={clip}><circle r={15.5} /></clipPath></defs>
        {cells.map(({ x, y, kind }) => {
          const p = px(x, y)
          return <rect key={`${x},${y}`} x={p.x - C / 2 + 0.75} y={p.y - C / 2 + 0.75} width={C - 1.5} height={C - 1.5} rx={3} fill={CELL_FILL[kind]} />
        })}
        {at && (
          <rect
            x={px(...at).x - C / 2 + 2} y={px(...at).y - C / 2 + 2} width={C - 4} height={C - 4} rx={4}
            fill="none" stroke="var(--color-accent-yellow)" strokeWidth={2} strokeDasharray="5 4"
          />
        )}
        {moved && (
          <line
            x1={px(was[0], was[1]).x} y1={px(was[0], was[1]).y} x2={px(now[0], now[1]).x} y2={px(now[0], now[1]).y}
            stroke="var(--color-text-secondary)" strokeWidth={2} strokeDasharray="2 5" strokeLinecap="round"
          />
        )}
        {now && (
          <rect
            x={px(now[0], now[1]).x - C / 2 + 1.5} y={px(now[0], now[1]).y - C / 2 + 1.5} width={C - 3} height={C - 3} rx={4}
            fill="none" stroke="var(--color-accent-orange)" strokeWidth={3}
          />
        )}
        {Object.entries(stage.units).map(([id, u]) => {
          const s = frame[id]
          if (!s) return null
          const p = px(s[0], s[1]), color = SIDE[u.side], down = isDown(s)
          const ratio = (s[2] + s[3] + s[4] + s[5]) / Math.max(1, maxHp[id].reduce((a, b) => a + b, 0))
          return (
            <g
              key={id}
              onClick={() => onFocus(id)}
              className="cursor-pointer transition-[transform,opacity] duration-500 motion-reduce:transition-none"
              style={{ transform: `translate(${p.x}px, ${p.y}px)`, opacity: down ? 0.28 : 1 }}
            >
              <title>{labels[id].name}</title>
              {u.side === 'enemy'
                ? <rect x={-16} y={-17} width={32} height={32} rx={5} fill="var(--color-bg-dark)" stroke={color} strokeWidth={u.boss ? 4 : 2} />
                : <circle r={17} fill="var(--color-bg-dark)" stroke={color} strokeWidth={2.5} />}
              {u.face
                ? <image href={assetUrl(`/images/game/${u.face}_head.webp`)} x={-16} y={-16} width={32} height={32} clipPath={`url(#${clip})`} preserveAspectRatio="xMidYMid slice" />
                : <text textAnchor="middle" y={5} fontSize={labels[id].tag.length > 1 ? 15 : 17} fontWeight={700} fill={color}>{labels[id].tag}</text>}
              {id === focus && <path d="M-6 -24 L6 -24 L0 -18 Z" fill="var(--color-text-primary)" />}
              <rect x={-16} y={16} width={32} height={4} rx={2} fill="rgb(0 0 0 / 0.75)" />
              <rect x={-16} y={16} width={32 * Math.max(0, Math.min(1, ratio))} height={4} rx={2} fill={color} className="transition-[width] duration-300 motion-reduce:transition-none" />
            </g>
          )
        })}
        {/* 連線畫在棋子上面才看得到落點；不吃點擊 */}
        <g className="pointer-events-none">
          {lines.map((l) => {
            const a = frame[l.from], b = frame[l.to]
            if (!a || !b || l.from === l.to) return null
            const p = px(a[0], a[1]), c = px(b[0], b[1])
            // 停在棋子外緣，不蓋住目標的字
            const k = Math.max(0, 1 - 20 / Math.hypot(c.x - p.x, c.y - p.y))
            const q = { x: p.x + (c.x - p.x) * k, y: p.y + (c.y - p.y) * k }
            return (
              <line
                key={`${l.from}>${l.to}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y}
                stroke={SIDE[stage.units[l.from].side]} strokeWidth={l.relation === 'self' ? 3.5 : 2} strokeLinecap="round"
                strokeDasharray={l.relation === 'self' ? undefined : '3 6'} opacity={l.relation === 'self' ? 0.9 : 0.6}
              />
            )
          })}
        </g>
      </svg>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-text-secondary">
        <Key><span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-accent-cyan" />我方</Key>
        <Key><span className="inline-block w-3.5 h-3.5 rounded-[3px] border-2 border-accent-red" />敵方</Key>
        {kinds.map((k) => <Key key={k}><span className="inline-block w-3.5 h-3.5 rounded-[3px] border border-border" style={{ background: CELL_FILL[k] }} />{CELL_LABEL[k]}</Key>)}
        <Key>實線＝本人出手，虛線＝聯動或回擊</Key>
      </div>
    </div>
  )
}

function Key({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex items-center gap-1.5">{children}</span>
}
