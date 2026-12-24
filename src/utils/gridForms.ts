// 遊戲的「格型」→ 棋盤格子（PLAN-069 G）
//
// 官方用格型名稱描述射程與作用範圍：Rhombus3 是 3 格內的菱形、Sector5 是往一個方向展開 5 排的扇形。
// 這裡只收重播用得到的寫法；認不得的回 null，由呼叫端決定不畫，不拿相近的形狀頂替。
//
// 方向寫在冒號後面：`Sector5:N` 朝上、`Line5:*` 四個方向都可以。座標 y 往上，和重播資料一致。

export type GridPoint = [number, number]
/** 佔好幾格的單位：左下角相對於紀錄座標的位移，以及寬高 */
export type GridArea = [dx: number, dy: number, w: number, h: number]

const STEP: Record<string, GridPoint> = { N: [0, 1], S: [0, -1], E: [1, 0], W: [-1, 0] }
const ONE: GridArea = [0, 0, 1, 1]

/** 單位實際佔的格子 */
export function footprint([x, y]: GridPoint, area: GridArea = ONE): GridPoint[] {
  const out: GridPoint[] = []
  for (let j = 0; j < area[3]; j++) for (let i = 0; i < area[2]; i++) out.push([x + area[0] + i, y + area[1] + j])
  return out
}

type Shape =
  | { kind: 'self' }
  | { kind: 'rhombus' | 'square' | 'cross'; from: number; to: number }
  | { kind: 'line'; depth: number; width: number }
  | { kind: 'sector'; depth: number }

function shapeOf(name: string): Shape | null {
  const n = (re: RegExp) => name.match(re)?.slice(1).map(Number)
  if (name === 'SingleGridOrSelf') return { kind: 'self' }
  if (name === 'Dir') return { kind: 'rhombus', from: 1, to: 1 }
  if (name === 'EightDir') return { kind: 'square', from: 1, to: 1 }
  let m = n(/^Rhombus(\d+)$/)
  if (m) return { kind: 'rhombus', from: 1, to: m[0] }
  m = n(/^RingRhombus(\d+)to(\d+)$/)
  if (m) return { kind: 'rhombus', from: m[0], to: m[1] }
  m = n(/^Square(\d+)$/)
  if (m) return { kind: 'square', from: 1, to: m[0] }
  m = n(/^Cross(\d+)to(\d+)$/)
  if (m) return { kind: 'cross', from: m[0], to: m[1] }
  m = n(/^Line(\d+)by(\d+)$/)
  if (m) return m[1] % 2 ? { kind: 'line', depth: m[0], width: m[1] } : null
  m = n(/^Line(\d+)$/)
  if (m) return { kind: 'line', depth: m[0], width: 1 }
  m = n(/^Sector(\d+)$/)
  if (m) return { kind: 'sector', depth: m[0] }
  return null
}

/**
 * 格型蓋到的格子（絕對座標，不含單位自己站的格子；`center` 為真時含中心，用在「以目標格為中心」的作用範圍）。
 * 認不得、或需要方向卻沒寫方向時回 null。
 */
export function gridFormCells(form: string, origin: GridPoint, { area = ONE, center = false }: { area?: GridArea; center?: boolean } = {}): GridPoint[] | null {
  const [name, dir] = form.split(':')
  const shape = shapeOf(name)
  if (!shape) return null
  const own = footprint(origin, area)
  if (shape.kind === 'self') return own
  const x0 = origin[0] + area[0], y0 = origin[1] + area[1], x1 = x0 + area[2] - 1, y1 = y0 + area[3] - 1
  const out: GridPoint[] = center ? [...own] : []

  if (shape.kind === 'line' || shape.kind === 'sector') {
    const dirs = dir === '*' ? Object.values(STEP) : dir && STEP[dir] ? [STEP[dir]] : null
    if (!dirs) return null
    const seen = new Set<string>()
    for (const [dx, dy] of dirs) for (let k = 1; k <= shape.depth; k++) {
      const half = shape.kind === 'line' ? (shape.width - 1) / 2 : k
      const [lo, hi] = dx ? [y0 - half, y1 + half] : [x0 - half, x1 + half]
      for (let s = lo; s <= hi; s++) {
        const p: GridPoint = dx ? [dx > 0 ? x1 + k : x0 - k, s] : [s, dy > 0 ? y1 + k : y0 - k]
        if (seen.has(p.join())) continue
        seen.add(p.join())
        out.push(p)
      }
    }
    return out
  }

  // 距離從離得最近的那一格算起：大型單位的射程是從外框往外量
  for (let y = y0 - shape.to; y <= y1 + shape.to; y++) for (let x = x0 - shape.to; x <= x1 + shape.to; x++) {
    const gx = Math.max(x0 - x, 0, x - x1), gy = Math.max(y0 - y, 0, y - y1)
    const d = shape.kind === 'square' ? Math.max(gx, gy) : gx + gy
    if (d < shape.from || d > shape.to || (shape.kind === 'cross' && gx && gy)) continue
    out.push([x, y])
  }
  return out
}

/** 給讀者看的說法。方向由棋盤上的圖形表示，不寫進文字 */
export function gridFormLabel(form: string): string {
  const [name, dir] = form.split(':')
  if (name === 'All') return '全場'
  if (name === 'Dir') return '相鄰 4 格'
  if (name === 'EightDir') return '相鄰 8 格'
  const s = shapeOf(name)
  if (!s) return name
  if (s.kind === 'self') return '單一目標'
  if (s.kind === 'line') return `直線 ${s.depth} 格${s.width > 1 ? `、寬 ${s.width} 格` : ''}`
  if (s.kind === 'sector') return `${dir === '*' ? '四個方向的' : ''}扇形 ${s.depth} 格`
  const span = s.from === s.to ? `${s.to} 格` : s.from > 1 ? `${s.from}～${s.to} 格` : `${s.to} 格內`
  return s.kind === 'cross' ? `十字直線 ${span}` : s.kind === 'square' ? `${s.to} 圈（含斜角）` : span
}
