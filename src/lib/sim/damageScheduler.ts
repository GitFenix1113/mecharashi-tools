// ─── 傷害模式的計算排程（PLAN-065-D B-4）───────────────────────────────────────
//
// 決定什麼時候送、先送哪一把、什麼時候不必送：
//   · 停手才送：條件一變就重新倒數，連續換裝只算最後一次。
//   · 一次一把，照傳進來的順序（第一把＝目前選的）；每把各自一個請求，算完馬上顯示。
//   · 相同條件不重算：算過的留在記憶體，換回來直接顯示、不送請求。引擎或資料換版就全部作廢。
//   · 換條件就取消：正在算的那一把如果新條件用不到，立刻中止；還用得到就讓它算完。
//   · 失敗就停：連不上時後面幾把也一樣，不一把一把去試。保留上一次的結果（entry.old），
//     條件再變或按重試才再送；後端說要等多久就等多久。
//   · 送的速度照後端建議（limits.maxRps）。同一把武器的補算不必等，但一樣算次數，下一把會等久一點。
//
// 這裡不管「能不能用」：沒開放、還沒選好、資料沒載齊時由呼叫端 update(null)，就不會有任何請求。
//
// 不碰 React 與網路（send 由外面傳入），可單測（npm test）。

import type { SimRequestV1, SimResponseV1 } from './contract.ts'
import { getLatestSimLimits, SimApiError } from './simClient.ts'
import { evaluateWeapon, type DamageConditions, type Stacks, type WeaponAction, type WeaponDamage } from './weaponDamage.ts'

/** 停手多久才送（毫秒）。 */
export const SEND_DELAY_MS = 500
/** 留幾把武器的結果；一套配裝通常 2～6 把。 */
const CACHE_SIZE = 100
/** 還沒收過回應時的送出速度（每秒幾個請求） */
const DEFAULT_RPS = 2
/** 後端要求等的時間最多照多久 */
const MAX_BLOCK_MS = 3_600_000

export interface DamagePlan extends DamageConditions {
  /** 要算的武器，第一把＝目前選的；同一把武器只列一次 */
  actions: readonly WeaponAction[]
}

export interface DamageEntry {
  action: WeaponAction
  /** 還沒有任何結果時沒有 */
  damage?: WeaponDamage
  /** true＝damage 是換條件之前的，不是目前這套的 */
  old: boolean
  /** 換條件之前算完的那一次，用來比差多少；同一格第一次算、或換過機師或目標時沒有 */
  previous?: WeaponDamage
}

export interface DamageSnapshot {
  /** weaponKey → 結果，依計算順序 */
  entries: ReadonlyMap<string, DamageEntry>
  /** 還有武器等著算（包含等玩家停手；後端要求先別送的那段時間不算） */
  busy: boolean
  /** 上一次送出失敗的原因；重新送出時清掉 */
  error: unknown
}

export interface DamageScheduler {
  /** 換條件；null＝不算（取消正在算的，不再送） */
  update: (plan: DamagePlan | null) => void
  /** 失敗後立刻再試一次 */
  retry: () => void
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => DamageSnapshot
}

interface Item {
  action: WeaponAction
  /** 條件＋動作，同一把鑰匙＝同一個結果 */
  key: string
  /** 畫面上的哪一格：武器＋技能。換裝備後靠它找到上一次的結果 */
  slot: string
  /** 「上次疊了什麼」的鍵：機師＋slot，換目標也沿用 */
  guess: string
  done: boolean
}

const EMPTY: DamageSnapshot = { entries: new Map(), busy: false, error: null }

/** 上一次的結果只在同一位機師、同一個目標（不分部位）之間有意義；換掉就不顯示舊的。 */
const subjectOf = ({ loadout, target }: DamagePlan): string =>
  JSON.stringify([loadout.pilot.pilotInfoId, { ...target, part: undefined }])

function toItems(plan: DamagePlan): Item[] {
  const cond = JSON.stringify([plan.loadout, plan.target, plan.scenario])
  return plan.actions.map((action) => {
    const slot = `${action.weaponKey}|${action.skill}`
    return { action, slot, key: `${slot}|${cond}`, guess: `${plan.loadout.pilot.pilotInfoId}|${slot}`, done: false }
  })
}

const versionOf = (r: SimResponseV1): string => [r.engineVersion, r.dataVersion, r.buildNum, r.overridesVersion, r.flagsDigest].join('|')

export function createDamageScheduler({ send }: { send: (req: SimRequestV1, signal: AbortSignal) => Promise<SimResponseV1> }): DamageScheduler {
  /** 算完的結果；最近用過的排在後面，滿了從前面丟 */
  const cache = new Map<string, WeaponDamage>()
  /** 每一格最近一次的結果，可能是舊條件的、也可能疊滿還沒算完 */
  const shown = new Map<string, { key: string; damage: WeaponDamage }>()
  /** 每一格最近兩次「算完」的結果，新的在前；取消的、還缺疊滿的不算，才不會拿半套數字來比 */
  const finished = new Map<string, Array<{ key: string; damage: WeaponDamage }>>()
  const guesses = new Map<string, Stacks>()
  const listeners = new Set<() => void>()

  let current: { plan: DamagePlan; items: Item[] } | null = null
  let subject = ''
  let version = ''
  let running: { key: string; ctrl: AbortController } | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let error: unknown = null
  /** 後端要求等到什麼時候 */
  let blockedUntil = 0
  /** 下一把武器最早什麼時候可以送 */
  let nextSendAt = 0
  let snapshot = EMPTY

  const pending = () => current?.items.find((i) => !i.done)

  function publish() {
    snapshot = current
      ? {
          entries: new Map(current.items.map((i) => {
            const last = shown.get(i.slot)
            const previous = last && finished.get(i.slot)?.find((f) => f.key !== last.key)?.damage
            return [i.action.weaponKey, { action: i.action, damage: last?.damage, old: last !== undefined && last.key !== i.key, previous }]
          })),
          busy: running !== null || (timer !== undefined && blockedUntil <= Date.now()),
          error,
        }
      : EMPTY
    for (const l of listeners) l()
  }

  function stopTimer() {
    clearTimeout(timer)
    timer = undefined
  }

  function cancelRunning() {
    running?.ctrl.abort()
    running = null
  }

  /** 過 delay 毫秒後開始送；已經在倒數就重新倒數 */
  function schedule(delay: number) {
    stopTimer()
    if (!pending()) return
    timer = setTimeout(() => { timer = undefined; void run() }, delay)
  }

  function remember(key: string, damage: WeaponDamage) {
    cache.delete(key)
    cache.set(key, damage)
    if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!)
  }

  /** 這一格算完了：顯示它，並記下來給下一次比 */
  function finish({ slot, key }: Item, damage: WeaponDamage) {
    remember(key, damage)
    shown.set(slot, { key, damage })
    const was = finished.get(slot) ?? []
    if (was[0]?.key !== key) finished.set(slot, [{ key, damage }, ...was.slice(0, 1)])
  }

  async function run() {
    const item = pending()
    // 正在算的那一把算完會自己接著往下
    if (!item || !current || running) return
    // 等間隔的時候不佔位：這段時間改選別把，就先送新選的
    const wait = nextSendAt - Date.now()
    if (wait > 0) { schedule(wait); publish(); return }
    const { plan } = current
    const ctrl = new AbortController()
    running = { key: item.key, ctrl }
    error = null
    publish()
    try {
      const { damage, stacks } = await evaluateWeapon(plan, item.action, {
        guess: guesses.get(item.guess),
        onOpening: (partial) => {
          if (ctrl.signal.aborted) return
          shown.set(item.slot, { key: item.key, damage: partial })
          publish()
        },
        send: async (req) => {
          const now = Date.now()
          nextSendAt = Math.max(nextSendAt, now) + 1000 / (getLatestSimLimits()?.maxRps || DEFAULT_RPS)
          const res = await send(req, ctrl.signal)
          ctrl.signal.throwIfAborted()
          if (versionOf(res) !== version) { version = versionOf(res); cache.clear(); finished.clear() }
          return res
        },
      })
      ctrl.signal.throwIfAborted()
      if (Object.keys(stacks).length > 0) guesses.set(item.guess, stacks)
      else guesses.delete(item.guess)
      finish(item, damage)
    } catch (e) {
      if (ctrl.signal.aborted) return // 取消的人已經把 running 清掉、也安排好下一步
      running = null
      error = e
      blockedUntil = e instanceof SimApiError && e.retryAfterMs ? Date.now() + Math.min(e.retryAfterMs, MAX_BLOCK_MS) : 0
      publish()
      return
    }
    running = null
    // 算的途中可能換過條件（這一把還用得到才沒被取消），要在目前的清單上打勾
    for (const i of current?.items ?? []) if (i.key === item.key) i.done = true
    if (timer === undefined && pending()) void run()
    else publish()
  }

  return {
    update(plan) {
      if (!plan) {
        if (!current) return
        current = null
        stopTimer()
        cancelRunning()
        error = null
        publish()
        return
      }
      const items = toItems(plan)
      if (current && items.length === current.items.length && items.every((i, n) => i.key === current!.items[n].key)) return

      const nextSubject = subjectOf(plan)
      if (nextSubject !== subject) { shown.clear(); finished.clear() }
      subject = nextSubject
      for (const i of items) {
        const hit = cache.get(i.key)
        if (!hit) continue
        finish(i, hit)
        i.done = true
      }
      current = { plan, items }
      if (running && !items.some((i) => i.key === running!.key)) cancelRunning()
      if (!pending()) error = null
      schedule(Math.max(SEND_DELAY_MS, blockedUntil - Date.now()))
      publish()
    },
    retry() {
      if (running) return
      blockedUntil = 0
      schedule(0)
      publish()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    getSnapshot: () => snapshot,
  }
}
