// ─── 傷害模式的計算排程（PLAN-065-D B-4）───────────────────────────────────────
//
// 決定什麼時候送、先送哪一把、什麼時候不必送：
//   · 停手才送：條件一變就重新倒數，連續換裝只算最後一次。
//   · 一次一把，照傳進來的順序（第一把＝目前選的）；每把各自一個請求，算完馬上顯示。
//   · 相同條件不重算：算過的留在記憶體，換回來直接顯示、不送請求。引擎或資料換版就全部作廢。
//   · 換條件就取消：正在算的那一把如果新條件用不到，立刻中止；還用得到就讓它算完。
//   · 不能這樣出手的只問一次：技能不攻擊、或這種武器用不了，換什麼條件都一樣，之後不再送。
//     看配裝或戰況的（要兩肩同類、彈藥不夠…）不記，條件變了就重問。
//   · 天賦、神經驅動給的指令（snapshot.granted）以後端最近一次說的為準，不記成「這位機師有或沒有」；
//     不必送、或回應沒說的時候，用同一套配裝上次說的。
//   · 失敗就停：連不上時後面幾把也一樣，不一把一把去試。保留上一次的結果（entry.old），
//     條件再變或按重試才再送；後端說要等多久就等多久。
//   · 送的速度照後端建議（limits.maxRps）。同一把武器的補算不必等，但一樣算次數，下一把會等久一點。
//
// 這裡不管「能不能用」：沒開放、還沒選好、資料沒載齊時由呼叫端 update(null)，就不會有任何請求。
//
// 不碰 React 與網路（send 由外面傳入），可單測（npm test）。

import type { GameId, SimRequestV1, SimResponseV1 } from './contract.ts'
import { getLatestSimLimits, SimApiError } from './simClient.ts'
import { evaluateWeapon, isHeavy, type DamageConditions, type Stacks, type WeaponAction, type WeaponDamage } from './weaponDamage.ts'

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
  /**
   * 同一位機師拿這把武器最近一次的結果，不管技能、目標與條件；疊滿還在算時先沿用上一次的疊滿。
   * 戰況欄靠它列要問什麼：換目標或技能時 damage 會先變空的，欄位不能跟著消失又出現。
   */
  latest?: Pick<WeaponDamage, 'opening' | 'stacked'>
}

/** 整個技能都不能用（和拿哪把武器無關）的原因代碼 */
const SKILL_BLOCKS = ['skillHasNoAttack', 'skillUnsupported', 'skillNotOwned']
/** 只是這種武器用不了。shouldersRequired、weaponRequired 不能放進來：換的是別的位置，這把還是同一把 */
const WEAPON_BLOCKS = ['skillWeaponMismatch', 'weaponCannotLink', 'weaponCannotCounter']
/** 只是目前的戰況放不出來，改回去就行 */
const SITUATION_BLOCKS = ['shoulderBroken', 'ammoShort']

export interface DamageSnapshot {
  /** weaponKey → 結果，依計算順序 */
  entries: ReadonlyMap<string, DamageEntry>
  /** 還有武器等著算（包含等玩家停手；後端要求先別送的那段時間不算） */
  busy: boolean
  /** 上一次送出失敗的原因；重新送出時清掉 */
  error: unknown
  /** 目前這位機師已經問過、拿哪把武器都不能用的技能 → 原因代碼 */
  blocked: ReadonlyMap<WeaponAction['skill'], string>
  /** 天賦或神經驅動現在給了這套配裝哪些攻擊指令；換了裝備或養成，等後端回應才會更新 */
  granted: readonly GameId[]
  /** 後端換版後不再問的戰況欄位；之前填的不要再送，也不要留在畫面上 */
  gone: ReadonlySet<string>
  /** 後端最近一次回應的引擎版本；還沒收過回應時沒有 */
  engine?: string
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
  /** 哪一種武器；同一格換了武器就要重問能不能用 */
  weaponInfoId?: number
  /** 第幾套裝備；只有一套的機師沒有 */
  group?: number
  /** 是哪一套配裝，不管目標與戰況 */
  gear: string
  done: boolean
}

const EMPTY: DamageSnapshot = { entries: new Map(), busy: false, error: null, blocked: new Map(), granted: [], gone: new Set() }

/** 上一次的結果只在同一位機師、同一個目標（不分部位）之間有意義；換掉就不顯示舊的。 */
const subjectOf = ({ loadout, target }: DamagePlan): string =>
  JSON.stringify([loadout.pilot.pilotInfoId, { ...target, part: undefined }])

function toItems(plan: DamagePlan): Item[] {
  const gear = JSON.stringify(plan.loadout)
  const cond = `${gear}|${JSON.stringify([plan.target, plan.scenario])}`
  return plan.actions.map((action) => {
    const slot = `${action.weaponKey}|${action.skill}`
    const { weaponInfoId, group } = plan.loadout.weapons.find((w) => w.key === action.weaponKey) ?? {}
    return { action, slot, key: `${slot}|${cond}`, guess: `${plan.loadout.pilot.pilotInfoId}|${slot}`, weaponInfoId, group, gear, done: false }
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
  /** 武器 → 最近一次的結果；換機師才清掉 */
  const latest = new Map<string, NonNullable<DamageEntry['latest']>>()
  const guesses = new Map<string, { guess: Stacks; heavy: boolean }>()
  /** 不能這樣出手的回應；鍵見 blockKeys */
  const blocks = new Map<string, { skill: WeaponAction['skill']; pilot: number; damage: WeaponDamage }>()
  /** 第幾套裝備 → 效果給了哪些指令；換機師才清掉 */
  const granted = new Map<number | undefined, readonly GameId[]>()
  /** 同上，但每一套配裝各記一份（鍵：第幾套＋配裝）：選著整套都算不了的出手方式時不會再送，裝備換回來要靠它 */
  const grantedIn = new Map<string, readonly GameId[]>()
  /** 曾經由效果給過的指令：換一級神經驅動就可能有或沒有 */
  const given = new Set<WeaponAction['skill']>()
  /** 列了、真的去問卻說沒有的（鍵：第幾套＋指令）→ 那時的配裝；同一套配裝不再列，畫面才不會在兩種說法之間換來換去 */
  const denied = new Map<string, string>()
  /** 這一版後端問過的戰況欄位 */
  let listed = new Set<string>()
  /** 上一版問過的；換版後第一次整套算完，才知道哪些不再問 */
  let listedBefore: Set<string> | null = null
  let gone: ReadonlySet<string> = EMPTY.gone
  const listeners = new Set<() => void>()

  let current: { plan: DamagePlan; items: Item[] } | null = null
  let subject = ''
  let pilot: number | undefined
  let version = ''
  let engine: string | undefined
  let running: { key: string; ctrl: AbortController } | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let error: unknown = null
  /** 後端要求等到什麼時候 */
  let blockedUntil = 0
  /** 下一把武器最早什麼時候可以送 */
  let nextSendAt = 0
  let snapshot = EMPTY

  const pending = () => current?.items.find((i) => !i.done)

  /** [整個技能, 技能＋這種武器]：回應屬於哪一種就記在哪一個 */
  const blockKeys = ({ action, weaponInfoId }: Item, pilot: number): [string, string] =>
    [`${pilot}|${action.skill}`, `${pilot}|${action.skill}|${weaponInfoId}`]
  const pilotOf = (plan: DamagePlan) => plan.loadout.pilot.pilotInfoId

  function publish() {
    if (listedBefore && current && !pending()) {
      gone = new Set([...listedBefore].filter((id) => !listed.has(id)))
      listedBefore = null
    }
    snapshot = current
      ? {
          entries: new Map(current.items.map((i) => {
            const last = shown.get(i.slot)
            const previous = last && finished.get(i.slot)?.find((f) => f.key !== last.key)?.damage
            return [i.action.weaponKey, { action: i.action, damage: last?.damage, old: last !== undefined && last.key !== i.key, previous, latest: latest.get(i.action.weaponKey) }]
          })),
          busy: running !== null || (timer !== undefined && blockedUntil <= Date.now()),
          error,
          blocked: new Map([...blocks].flatMap(([, b]) => {
            const code = b.damage.opening.warnings.find((w) => SKILL_BLOCKS.includes(w.code))?.code
            return code && b.pilot === pilotOf(current!.plan) ? [[b.skill, code]] : []
          })),
          granted: [...new Set(current.items.flatMap(({ group, gear }) => (granted.get(group) ?? []).filter((id) => denied.get(`${group}|${id}`) !== gear)))],
          gone,
          engine,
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

  /** 這次的回應說效果給了哪些指令。有數字卻沒列＝沒有；沒有數字的不一定會列，不能當作沒有，改看這套配裝上次說的 */
  function learnGranted({ action: { skill }, group, gear }: Item, { opening: { L0, grantedSkills, warnings } }: WeaponDamage) {
    for (const id of grantedSkills ?? []) given.add(id)
    const gearKey = `${group}|${gear}`
    const ids = grantedSkills ?? (L0 && !given.has(skill) ? [] : grantedIn.get(gearKey))
    if (ids) { granted.set(group, ids); grantedIn.set(gearKey, ids) }
    if (!L0 && given.has(skill) && warnings.some((w) => w.code === 'skillNotOwned')) denied.set(`${group}|${skill}`, gear)
  }

  function show(item: Item, damage: WeaponDamage) {
    const { action, slot, key } = item
    learnGranted(item, damage)
    shown.set(slot, { key, damage })
    for (const { id } of [...damage.opening.switches, ...damage.stacked?.switches ?? []]) {
      listed.add(id)
      if (gone.has(id)) gone = new Set([...gone].filter((x) => x !== id))
    }
    // 戰況害它放不出來時回應不會列欄位：留著上一次的，害它放不出來的那一格才不會標成用不到
    if (latest.has(action.weaponKey) && damage.opening.warnings.some((w) => SITUATION_BLOCKS.includes(w.code))) return
    latest.set(action.weaponKey, { opening: damage.opening, stacked: damage.complete ? damage.stacked : latest.get(action.weaponKey)?.stacked })
  }

  /** 這一格算完了：顯示它，並記下來給下一次比 */
  function finish(item: Item, damage: WeaponDamage) {
    const { slot, key } = item
    remember(key, damage)
    show(item, damage)
    const was = finished.get(slot) ?? []
    if (was[0]?.key !== key) finished.set(slot, [{ key, damage }, ...was.slice(0, 1)])
  }

  /** 不必送就知道答案的（算過、或早就知道不能這樣出手）先填好 */
  function settle(items: Item[], plan: DamagePlan) {
    for (const i of items) {
      const hit = i.done ? undefined : cache.get(i.key) ?? blockKeys(i, pilotOf(plan)).map((k) => blocks.get(k)?.damage).find(Boolean)
      if (!hit) continue
      finish(i, hit)
      i.done = true
    }
  }

  /** 這次的回應如果是「不能這樣出手」就記住 */
  function learnBlock(item: Item, plan: DamagePlan, damage: WeaponDamage) {
    if (damage.opening.L0) return
    const has = (codes: string[]) => damage.opening.warnings.some((w) => codes.includes(w.code))
    const [bySkill, byWeapon] = blockKeys(item, pilotOf(plan))
    // 效果給的指令現在沒有，不代表這位機師永遠沒有
    if (given.has(item.action.skill) && has(['skillNotOwned'])) return
    const key = has(SKILL_BLOCKS) ? bySkill : has(WEAPON_BLOCKS) ? byWeapon : null
    // 之後換了條件也會拿這筆來用，那時效果給的指令可能已經不同，所以不留
    if (key) blocks.set(key, { skill: item.action.skill, pilot: pilotOf(plan), damage: { ...damage, opening: { ...damage.opening, grantedSkills: undefined } } })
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
        ...guesses.get(item.guess),
        onOpening: (partial) => {
          if (ctrl.signal.aborted) return
          show(item, partial)
          publish()
        },
        send: async (req) => {
          const now = Date.now()
          nextSendAt = Math.max(nextSendAt, now) + 1000 / (getLatestSimLimits()?.maxRps || DEFAULT_RPS)
          const res = await send(req, ctrl.signal)
          ctrl.signal.throwIfAborted()
          if (versionOf(res) !== version) {
            if (version) { listedBefore = new Set([...listedBefore ?? [], ...listed, ...gone]); listed = new Set() }
            version = versionOf(res)
            cache.clear(); finished.clear(); blocks.clear(); denied.clear(); grantedIn.clear()
          }
          engine = res.engineVersion
          return res
        },
      })
      ctrl.signal.throwIfAborted()
      if (Object.keys(stacks).length > 0) guesses.set(item.guess, { guess: stacks, heavy: isHeavy([damage.opening, damage.stacked]) })
      else guesses.delete(item.guess)
      finish(item, damage)
      learnBlock(item, plan, damage)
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
    if (current) settle(current.items, current.plan)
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
      if (pilotOf(plan) !== pilot) { latest.clear(); granted.clear() }
      pilot = pilotOf(plan)
      subject = nextSubject
      settle(items, plan)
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
