import { useId, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { assetUrl } from '../../../utils/assets'
import {
  CELL_LABEL, EFFECT_SOURCE, cellKind, cellsOfUnit, isDown, pathLength, shortNumber, walkMs,
  type Bounds, type CellKind, type Frame, type Impact, type PartHp, type RangeView, type ReplayStage, type ReplayStep,
} from '../../../lib/raidGuides'

// ─── 重播棋盤（PLAN-069 B-1、F）─────────────────────────────────────────────
//
// 資料的 y 往上、SVG 的 y 往下，換算只在 px() 一處。我方圓形、敵方方形，不只靠顏色分敵我。
// 一步的演出順序：沿路線逐格走到位 → 攻擊連線 → 目標頭上跳出傷害數字。
// 攻擊範圍墊在最底下：淺色是可以指定的格子，深色是會打到的格子。
// 傷害連線：實線＝這一步的出手者，虛線＝隊友協力攻擊或對方回擊。

const C = 40
const SIDE = { ally: 'var(--color-accent-cyan)', enemy: 'var(--color-accent-red)' } as const
const ROUTE = 'var(--color-accent-orange)'
const CELL_FILL: Record<CellKind, string> = {
  floor: 'rgb(255 255 255 / 0.07)',
  water: 'rgb(59 130 246 / 0.22)',
  pit: 'rgb(0 0 0 / 0.35)',
  low: 'rgb(234 179 8 / 0.2)',
  high: 'rgb(234 179 8 / 0.42)',
}
type Point = { x: number; y: number }

/** 從 a 指向 b，停在 b 外緣 gap 的地方 */
function short(a: Point, b: Point, gap: number): Point {
  const k = Math.max(0, 1 - gap / Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)))
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }
}

/** 路線經過的每一格 */
function cellsOf(path: [number, number][]): [number, number][] {
  const out: [number, number][] = [path[0]]
  for (const [x, y] of path.slice(1)) {
    let [cx, cy] = out.at(-1)!
    while (cx !== x || cy !== y) {
      cx += Math.sign(x - cx)
      cy += Math.sign(y - cy)
      out.push([cx, cy])
    }
  }
  return out
}

/** 一群格子的外框。只畫沒有相鄰同伴的那一側，範圍才會看起來是一整塊 */
function outline(cells: [number, number][], px: (x: number, y: number) => Point): string {
  const set = new Set(cells.map(String)), h = C / 2
  return cells.flatMap(([x, y]) => {
    const p = px(x, y), side = (dx: number, dy: number, d: string) => (set.has(`${x + dx},${y + dy}`) ? [] : [d])
    return [
      ...side(0, 1, `M${p.x - h} ${p.y - h}h${C}`), ...side(0, -1, `M${p.x - h} ${p.y + h}h${C}`),
      ...side(-1, 0, `M${p.x - h} ${p.y - h}v${C}`), ...side(1, 0, `M${p.x + h} ${p.y - h}v${C}`),
    ]
  }).join('')
}

export function ReplayBoard({ stage, bounds, frame, maxHp, previous, labels, index, step, impacts, walking, delay, focus, onFocus, range }: {
  stage: ReplayStage
  bounds: Bounds
  frame: Frame
  maxHp: Record<string, PartHp>
  /** 上一步的盤面，用來畫沒有路線的位移 */
  previous?: Frame
  labels: Record<string, { name: string; tag: string }>
  index: number
  /** 沒有 ⇒ 開場站位 */
  step?: ReplayStep
  impacts: Impact[]
  /** 這次換步要演走路 */
  walking: boolean
  /** 走路要多久（毫秒），連線與數字等它走完 */
  delay: number
  focus: string
  onFocus: (unit: string) => void
  range: RangeView | null
}) {
  const uid = useId()
  const svg = useRef<SVGSVGElement>(null)
  const { x0, y0, x1, y1 } = bounds
  const W = (x1 - x0 + 1) * C, H = (y1 - y0 + 1) * C
  const px = (x: number, y: number): Point => ({ x: (x - x0) * C + C / 2, y: (y1 - y) * C + C / 2 })
  /** 佔 2×2 的單位畫在四格中間；k 是放大倍數 */
  const mid = (id: string, x: number, y: number): Point => {
    const [dx, dy, w, h] = stage.units[id].area ?? [0, 0, 1, 1]
    return px(x + dx + (w - 1) / 2, y + dy + (h - 1) / 2)
  }
  const scale = (id: string) => stage.units[id].area?.[2] ?? 1
  const inside = (list: [number, number][]) => list.filter(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)

  const cells = cellsIn(stage, bounds)

  const actor = step?.unit, path = step?.path
  const now = actor ? frame[actor] : undefined
  const was = actor ? previous?.[actor] : undefined
  // 走路以外的位移（技能把自己帶到別格）：從走到的那格接到最後站的那格
  const from = path?.at(-1) ?? was
  const slid = now && from && (now[0] !== from[0] || now[1] !== from[1])
  const route = path?.map(([x, y]) => mid(actor!, x, y))
  if (route) route.push(short(route.at(-2)!, route.pop()!, 19 * scale(actor!)))

  // 沿路線走：CSS transition 只會走直線，所以用 Web Animations 把每個轉折點排進去
  useLayoutEffect(() => {
    if (!walking || !path || !actor) return
    const el = svg.current?.querySelector(`[data-unit="${actor}"]`)
    if (!el) return
    const at = (x: number, y: number) => { const p = mid(actor, x, y); return `translate(${p.x}px, ${p.y}px)` }
    const walk = walkMs(path), end = frame[actor], extra = end[0] !== path.at(-1)![0] || end[1] !== path.at(-1)![1] ? 350 : 0
    const length = pathLength(path), share = walk / (walk + extra)
    const frames: Keyframe[] = path.map((p, i) => ({ transform: at(...p), offset: (pathLength(path.slice(0, i + 1)) / length) * share }))
    if (extra) frames.push({ transform: at(end[0], end[1]), offset: 1 })
    const run = el.animate(frames, { duration: walk + extra })
    return () => run.cancel()
    // 只在換步時演一次；其他值都由 index 決定
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, walking])

  return (
    // 手機上貼齊卡片邊緣：棋盤最寬 15 格，每一點寬度都要留給格子
    <div className="-mx-2.5 sm:mx-0" style={{ '--raid-walk': `${delay}ms` } as CSSProperties}>
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${stage.name}的棋盤，各步驟的內容在步驟清單裡`}
        className="block w-full max-h-[66vh] rounded-lg bg-bg-dark/60"
      >
        <defs>
          <clipPath id={`${uid}c`}><circle r={15.5} /></clipPath>
          <marker id={`${uid}a`} viewBox="0 0 10 10" refX={6} refY={5} markerWidth={3.6} markerHeight={3.6} orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 Z" fill={ROUTE} />
          </marker>
        </defs>
        {cells.map(({ x, y, kind }) => {
          const p = px(x, y)
          return <rect key={`${x},${y}`} x={p.x - C / 2 + 0.75} y={p.y - C / 2 + 0.75} width={C - 1.5} height={C - 1.5} rx={3} fill={CELL_FILL[kind]} />
        })}
        {range && [['select', 0.13], ['area', 0.34]].map(([k, opacity]) => {
          const list = inside(range[k as 'select' | 'area']), color = SIDE[stage.units[range.unit].side]
          return list.length > 0 && (
            <g key={`${index}${k}${range.unit}`} className="raid-hit pointer-events-none" data-range={k}>
              {list.map(([x, y]) => { const p = px(x, y); return <rect key={`${x},${y}`} x={p.x - C / 2} y={p.y - C / 2} width={C} height={C} fill={color} opacity={opacity} /> })}
              <path d={outline(list, px)} stroke={color} strokeWidth={k === 'area' ? 2.5 : 1.75} strokeLinecap="round" opacity={k === 'area' ? 0.95 : 0.7} />
            </g>
          )
        })}
        {path && uniq(cellsOf(path).flatMap(([x, y]) => cellsOfUnit(stage.units[actor!], x, y))).map(([x, y]) => {
          const p = px(x, y)
          return <rect key={`r${x},${y}`} x={p.x - C / 2 + 0.75} y={p.y - C / 2 + 0.75} width={C - 1.5} height={C - 1.5} rx={3} fill={ROUTE} opacity={0.2} />
        })}
        {step?.at && (
          <rect
            x={px(...step.at).x - C / 2 + 2} y={px(...step.at).y - C / 2 + 2} width={C - 4} height={C - 4} rx={4}
            fill="none" stroke="var(--color-accent-yellow)" strokeWidth={2} strokeDasharray="5 4"
          />
        )}
        {route && (
          <>
            <circle cx={route[0].x} cy={route[0].y} r={6} fill="none" stroke={ROUTE} strokeWidth={2.5} />
            <polyline points={route.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={ROUTE} strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" markerEnd={`url(#${uid}a)`} />
          </>
        )}
        {slid && (
          <line
            x1={mid(actor!, from[0], from[1]).x} y1={mid(actor!, from[0], from[1]).y} x2={mid(actor!, now[0], now[1]).x} y2={mid(actor!, now[0], now[1]).y}
            stroke="var(--color-text-secondary)" strokeWidth={2} strokeDasharray="2 5" strokeLinecap="round"
          />
        )}
        {now && actor && (() => {
          const p = mid(actor, now[0], now[1]), w = C * scale(actor)
          return <rect x={p.x - w / 2 + 1.5} y={p.y - w / 2 + 1.5} width={w - 3} height={w - 3} rx={4} fill="none" stroke={ROUTE} strokeWidth={3} />
        })()}
        {Object.entries(stage.units).map(([id, u]) => {
          const s = frame[id]
          if (!s) return null
          const p = mid(id, s[0], s[1]), color = SIDE[u.side], down = isDown(s)
          const ratio = (s[2] + s[3] + s[4] + s[5]) / Math.max(1, maxHp[id].reduce((a, b) => a + b, 0))
          return (
            <g
              key={id}
              data-unit={id}
              onClick={() => onFocus(id)}
              className="cursor-pointer transition-[transform,opacity] duration-300 motion-reduce:transition-none"
              style={{
                transform: `translate(${p.x}px, ${p.y}px)`, opacity: down ? 0.28 : 1, transitionDelay: `${delay}ms`,
                // 走路由上面的動畫負責，這裡再過渡一次會打架
                ...(id === actor && path && walking ? { transitionProperty: 'opacity' } : {}),
              }}
            >
              <title>{labels[id].name}</title>
              <g transform={u.area ? `scale(${scale(id)})` : undefined}>
              {u.side === 'enemy'
                ? <rect x={-16} y={-17} width={32} height={32} rx={5} fill="var(--color-bg-dark)" stroke={color} strokeWidth={u.boss ? 4 : 2} />
                : <circle r={17} fill="var(--color-bg-dark)" stroke={color} strokeWidth={2.5} />}
              {u.face
                ? <image href={assetUrl(`/images/game/${u.face}_head.webp`)} x={-15} y={-16} width={30} height={30} clipPath={u.side === 'ally' ? `url(#${uid}c)` : undefined} preserveAspectRatio="xMidYMid slice" />
                : <text textAnchor="middle" y={5} fontSize={labels[id].tag.length > 1 ? 15 : 17} fontWeight={700} fill={color}>{labels[id].tag}</text>}
              {id === focus && <path d="M-6 -24 L6 -24 L0 -18 Z" fill="var(--color-text-primary)" />}
              <rect x={-16} y={16} width={32} height={4} rx={2} fill="rgb(0 0 0 / 0.75)" />
              <rect
                x={-16} y={16} width={32 * Math.max(0, Math.min(1, ratio))} height={4} rx={2} fill={color}
                className="transition-[width] duration-300 motion-reduce:transition-none" style={{ transitionDelay: `${delay}ms` }}
              />
              </g>
            </g>
          )
        })}
        {/* 連線與數字畫在棋子上面才看得到；不吃點擊。key 換掉才會每一步重演 */}
        <g key={index} className="pointer-events-none">
          <g className="raid-hit">
            {impacts.flatMap((t) => t.sources.map((s) => {
              const a = frame[s.from], b = frame[t.to]
              if (s.from === EFFECT_SOURCE || !s.damage || !a || !b || s.from === t.to) return null
              const from = mid(s.from, a[0], a[1]), to = mid(t.to, b[0], b[1]), p = short(to, from, 18 * scale(s.from)), q = short(from, to, 20 * scale(t.to)), own = s.relation === 'self'
              return (
                <line
                  key={`${s.from}>${t.to}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y}
                  stroke={SIDE[stage.units[s.from].side]} strokeWidth={own ? 3.5 : 2} strokeLinecap="round"
                  strokeDasharray={own ? undefined : '3 6'} opacity={own ? 0.9 : 0.6}
                />
              )
            }))}
          </g>
          {impacts.map((t) => {
            const s = frame[t.to]
            if (!s || (!t.damage && !t.heal)) return null
            const p = mid(t.to, s[0], s[1])
            return (
              <text
                key={t.to} x={p.x} y={Math.max(17, p.y - 21 * scale(t.to))} textAnchor="middle" fontSize={18} fontWeight={800} className="raid-number"
                fill={t.damage ? (stage.units[t.to].side === 'enemy' ? '#ffe066' : '#ff9b9b') : '#7ee2a0'} stroke="#0a0c10" strokeWidth={4.5} strokeLinejoin="round" paintOrder="stroke"
              >
                {t.damage ? shortNumber(t.damage) : `+${shortNumber(t.heal)}`}
              </text>
            )
          })}
        </g>
      </svg>
    </div>
  )
}

const uniq = (cells: [number, number][]) => [...new Map(cells.map((p) => [String(p), p])).values()]

const cellsIn = (stage: ReplayStage, { x0, y0, x1, y1 }: Bounds) => {
  const out: { x: number; y: number; kind: CellKind }[] = []
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push({ x, y, kind: cellKind(stage.board.cells[y * stage.board.cols + x]) })
  return out
}

/** 圖例。和棋盤分開放：手機上棋盤底下要直接接播放鍵 */
export function ReplayLegend({ stage, bounds }: { stage: ReplayStage; bounds: Bounds }) {
  const kinds = [...new Set(cellsIn(stage, bounds).map((c) => c.kind))].filter((k) => k !== 'floor')
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-text-secondary">
      <Key><span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-accent-cyan" />我方</Key>
      <Key><span className="inline-block w-3.5 h-3.5 rounded-[3px] border-2 border-accent-red" />敵方</Key>
      {kinds.map((k) => <Key key={k}><span className="inline-block w-3.5 h-3.5 rounded-[3px] border border-border" style={{ background: CELL_FILL[k] }} />{CELL_LABEL[k]}</Key>)}
      <Key><span className="inline-block w-3.5 h-3.5 border border-accent-cyan/80 bg-accent-cyan/15" />攻擊範圍（深色是會打到的格子）：只看格數，沒有算地形遮擋</Key>
      <Key>連線：實線是本人出手，虛線是協力攻擊或回擊</Key>
      <Key><span className="inline-block h-[3px] w-4 shrink-0 rounded bg-accent-orange" />移動路線：紀錄只有起點和終點，中間依地形推算</Key>
    </div>
  )
}

function Key({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5">{children}</span>
}
