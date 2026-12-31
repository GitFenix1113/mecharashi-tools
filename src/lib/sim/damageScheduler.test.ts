// PLAN-065-D B-4：傷害模式的計算排程
//
// 用假時鐘與假後端：驗什麼時候送、先送哪一把、送了幾個、換條件與失敗時怎麼處理。不打網路、不真的等。

import { afterEach, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'
import type { ScenarioSwitch, SimLoadoutV1, SimRequestV1, SimResponseV1, SimResultV1, SimSegmentV1 } from './contract.ts'
import { createDamageScheduler, SEND_DELAY_MS, type DamagePlan } from './damageScheduler.ts'
import { defaultScenario } from './requestBuilder.ts'
import { resetSimClientState, SimApiError } from './simClient.ts'
import type { WeaponAction } from './weaponDamage.ts'

beforeEach(() => { resetSimClientState(); mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 }) })
afterEach(() => mock.timers.reset())

/** 還沒收過回應時，兩個請求之間的間隔 */
const GAP = 500
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)) }
/** 時鐘往前走，並讓途中的 promise 都跑完 */
async function advance(ms: number) {
  for (let left = ms; left > 0; left -= 50) { mock.timers.tick(Math.min(50, left)); await flush() }
}

/** power 代表裝備；換一個值就是換了裝備 */
const plan = (power: number, weapons: string[] = ['a'], over: { pilot?: number; boss?: number; part?: 'leg'; skill?: WeaponAction['skill']; kinds?: number[] } = {}): DamagePlan => ({
  loadout: { pilot: { pilotInfoId: over.pilot ?? 1 }, power, weapons: [...weapons].sort().map((key, i) => ({ key, weaponInfoId: over.kinds?.[i] ?? i + 1 })) } as unknown as SimLoadoutV1,
  target: { kind: 'training', battleMapId: 1, templateId: over.boss ?? 1, ...(over.part && { part: over.part }) },
  scenario: defaultScenario(),
  actions: weapons.map((weaponKey) => ({ weaponKey, skill: over.skill ?? 'default' })),
})

const STACK: ScenarioSwitch = { id: 'stack:1', kind: 'stacks', side: 'atk', default: 0, min: 0, max: 5, sources: [], tier: 'T2c' }

/** 三個靠運氣的效果：算起來比較重 */
const LUCK = [1, 2, 3].map((i): ScenarioSwitch => ({ id: `proc:${i}`, kind: 'bool', side: 'atk', default: false, sources: [], tier: 'T1b' }))

/** 假後端：傷害＝power，疊滿加 5。manual 時要自己呼叫 replies 才會回應；heavy 時回應裡有好幾個靠運氣的效果 */
function backend({ manual = false, stack = false, heavy = false } = {}) {
  const sent: string[] = []
  const replies: Array<() => void> = []
  /** block：這次請求不能這樣出手的原因代碼 */
  const state = {
    fail: undefined as unknown, version: '1',
    block: undefined as undefined | ((skill: unknown, weaponInfoId: number, req: SimRequestV1) => string | undefined),
    /** 這次請求的配裝，效果給了哪些指令；power 代表裝備。沒有＝回應沒有這個欄位 */
    give: undefined as undefined | ((power: number, weaponInfoId: number) => number[] | undefined),
    /** 這一版後端會問的戰況 */
    asks: undefined as undefined | ((action: SimRequestV1['jobs'][number]['action']) => ScenarioSwitch[]),
  }
  let aborted = 0
  const send = async (req: SimRequestV1, signal: AbortSignal): Promise<SimResponseV1> => {
    const { power } = req.loadouts[0] as unknown as { power: number }
    sent.push(`${req.jobs[0].action.weaponKey}${power}${req.jobs.length > 1 ? '＋' : 'stack:1' in req.scenarios[0].switches ? '疊' : ''}`)
    if (manual) {
      await new Promise<void>((resolve, reject) => {
        replies.push(resolve)
        signal.addEventListener('abort', () => { aborted++; reject(signal.reason) })
      })
    }
    if (state.fail) throw state.fail
    const { action } = req.jobs[0]
    const { weaponInfoId } = req.loadouts[0].weapons.find((w) => w.key === action.weaponKey)!
    const code = state.block?.(action.skill, weaponInfoId, req), grantedSkills = state.give?.(power, weaponInfoId)
    if (code) return { engineVersion: state.version, results: req.jobs.map((_, job) => ({ job, status: 'unsupported', switches: [], derived: { panel: {} }, warnings: [{ code }], grantedSkills })) } as unknown as SimResponseV1
    return {
      engineVersion: state.version,
      results: req.jobs.map((j, job): SimResultV1 => ({
        job, status: 'ok', switches: [...(stack ? [STACK] : []), ...(heavy ? LUCK : []), ...(state.asks?.(j.action) ?? [])], derived: { panel: {} }, warnings: [], grantedSkills,
        L0: { perAction: { mean: power + Number(req.scenarios[j.s].switches['stack:1'] ?? 0) }, segments: heavy ? [{} as SimSegmentV1] : [], approx: true, badge: 'approx' },
      })),
    } as unknown as SimResponseV1
  }
  const s = createDamageScheduler({ send })
  /** 每把武器：開場／疊滿，舊的加「舊」 */
  const view = () => Object.fromEntries([...s.getSnapshot().entries].map(([k, e]) => [k,
    e.damage ? `${e.old ? '舊' : ''}${e.damage.opening.L0?.perAction.mean}${e.damage.stacked ? `/${e.damage.stacked.L0?.perAction.mean}` : e.damage.complete ? '' : '/…'}` : '-']))
  return { s, sent, replies, state, view, aborted: () => aborted }
}

test('停手才送：連續換裝只算最後一次', async () => {
  const b = backend()
  b.s.update(plan(1))
  await advance(SEND_DELAY_MS - 100)
  b.s.update(plan(2))
  await advance(SEND_DELAY_MS - 100)
  assert.deepEqual(b.sent, [])
  assert.equal(b.s.getSnapshot().busy, true)
  await advance(100)
  assert.deepEqual(b.sent, ['a2'])
  assert.deepEqual([b.view(), b.s.getSnapshot().busy], [{ a: '2' }, false])
})

test('目前選的先算，其他一把一個請求、依序送；算完一把就顯示一把', async () => {
  const b = backend({ manual: true })
  b.s.update(plan(1, ['b', 'a', 'c']))
  await advance(SEND_DELAY_MS)
  assert.deepEqual(b.sent, ['b1'])
  await advance(5000)
  assert.deepEqual(b.sent, ['b1'], '前一把還沒回來，不送下一把')
  b.replies[0](); await flush()
  assert.deepEqual([b.sent, b.view()], [['b1', 'a1'], { b: '1', a: '-', c: '-' }])
  b.replies[1](); await flush()
  await advance(GAP)
  b.replies[2](); await flush()
  assert.deepEqual([b.sent, b.view(), b.s.getSnapshot().busy], [['b1', 'a1', 'c1'], { b: '1', a: '1', c: '1' }, false])
})

test('兩把之間照建議的速度隔開；同一把補算疊滿不等，下一把多等一點', async () => {
  const b = backend({ stack: true })
  b.s.update(plan(1, ['a', 'b']))
  await advance(SEND_DELAY_MS)
  assert.deepEqual([b.sent, b.view()], [['a1', 'a1疊'], { a: '1/6', b: '-' }])
  await advance(GAP * 2 - 50)
  assert.equal(b.sent.length, 2)
  await advance(50)
  assert.deepEqual(b.sent, ['a1', 'a1疊', 'b1', 'b1疊'])
})

test('換裝備後用上次疊的內容先猜：一個請求算完兩種', async () => {
  const b = backend({ stack: true })
  b.s.update(plan(1)); await advance(5000)
  b.s.update(plan(2)); await advance(5000)
  b.s.update(plan(2, ['a'], { boss: 2 })); await advance(5000)
  assert.deepEqual([b.sent, b.view()], [['a1', 'a1疊', 'a2＋', 'a2＋'], { a: '2/7' }])
})

test('算起來很重的：換裝備後照樣先猜，但開場與疊滿分兩個請求', async () => {
  const b = backend({ stack: true, heavy: true })
  b.s.update(plan(1))
  await advance(SEND_DELAY_MS + GAP)
  b.s.update(plan(2))
  await advance(SEND_DELAY_MS + GAP * 2)
  assert.deepEqual([b.sent, b.view()], [['a1', 'a1疊', 'a2', 'a2疊'], { a: '2/7' }])
})

test('相同條件用上次的結果：馬上顯示、不送請求；只換目前選的武器也一樣', async () => {
  const b = backend()
  b.s.update(plan(1, ['a', 'b'])); await advance(5000)
  b.s.update(plan(2, ['a', 'b'])); await advance(5000)
  assert.equal(b.sent.length, 4)
  b.s.update(plan(1, ['b', 'a']))
  assert.deepEqual([b.view(), b.s.getSnapshot().busy], [{ b: '1', a: '1' }, false])
  b.s.update(null)
  b.s.update(plan(2, ['a', 'b']))
  await advance(5000)
  assert.deepEqual([b.sent.length, b.view()], [4, { a: '2', b: '2' }])
})

test('內容一樣的新物件不當成換條件', async () => {
  const b = backend()
  b.s.update(plan(1))
  await advance(SEND_DELAY_MS - 100)
  const before = b.s.getSnapshot()
  b.s.update(plan(1))
  assert.equal(b.s.getSnapshot(), before)
  await advance(100)
  assert.deepEqual(b.sent, ['a1'])
})

test('換條件：算到一半的取消、結果不採用；換之前的數字先留著並標舊', async () => {
  const b = backend({ manual: true })
  b.s.update(plan(1)); await advance(SEND_DELAY_MS)
  b.replies[0](); await flush()
  b.s.update(plan(2)); await advance(SEND_DELAY_MS)
  assert.deepEqual(b.view(), { a: '舊1' })
  b.s.update(plan(3))
  assert.equal(b.aborted(), 1)
  b.replies[1](); await advance(SEND_DELAY_MS)
  assert.deepEqual([b.sent, b.view()], [['a1', 'a2', 'a3'], { a: '舊1' }])
  b.replies[2](); await flush()
  assert.deepEqual(b.view(), { a: '3' })
})

test('只換目前選的武器：算到一半的那把還用得到，不取消；算完接著算新選的', async () => {
  const b = backend({ manual: true })
  b.s.update(plan(1, ['a', 'b', 'c'])); await advance(SEND_DELAY_MS)
  b.s.update(plan(1, ['c', 'a', 'b']))
  await advance(SEND_DELAY_MS * 2)
  assert.deepEqual([b.sent, b.aborted()], [['a1'], 0])
  b.replies[0](); await flush()
  assert.deepEqual(b.sent, ['a1', 'c1'])
})

test('等間隔的時候改選別把：先送新選的', async () => {
  const b = backend()
  b.s.update(plan(1, ['a', 'b', 'c'])); await advance(SEND_DELAY_MS)
  assert.deepEqual([b.sent, b.s.getSnapshot().busy], [['a1'], true])
  b.s.update(plan(1, ['c', 'a', 'b']))
  await advance(5000)
  assert.deepEqual(b.sent, ['a1', 'c1', 'b1'])
})

test('換機師或換目標：不顯示之前的數字；只換瞄準部位會留著', async () => {
  const b = backend()
  b.s.update(plan(1)); await advance(5000)
  b.s.update(plan(1, ['a'], { part: 'leg' }))
  assert.deepEqual(b.view(), { a: '舊1' })
  b.s.update(plan(1, ['a'], { boss: 2 }))
  assert.deepEqual(b.view(), { a: '-' })
  await advance(5000)
  b.s.update(plan(1, ['a'], { boss: 2, pilot: 2 }))
  assert.deepEqual(b.view(), { a: '-' })
})

test('和上一次比：拿換條件之前算完的那一次；取消的不算，換回來就反過來比', async () => {
  const b = backend({ manual: true, stack: true })
  const before = () => b.s.getSnapshot().entries.get('a')?.previous?.opening.L0?.perAction.mean
  const reply = async () => { b.replies.shift()!(); await flush() }
  b.s.update(plan(1)); await advance(SEND_DELAY_MS)
  await reply(); await reply()
  assert.deepEqual([b.view(), before()], [{ a: '1/6' }, undefined])
  // 第二套只算完開場就換掉：先和第一套比，換掉之後也不會變成「上一次」
  b.s.update(plan(2)); await advance(SEND_DELAY_MS)
  b.s.update(plan(3)); await advance(5000)
  b.replies.splice(0, b.replies.length - 1)
  await reply()
  assert.deepEqual([b.view(), before()], [{ a: '3/8' }, 1])
  b.s.update(plan(1))
  assert.deepEqual([b.view(), before()], [{ a: '1/6' }, 3])
  // 只換目前選的武器，不影響比的對象
  b.s.update(plan(1, ['b', 'a']))
  assert.equal(before(), 3)
})

test('和上一次比：開場先算完就先比；換目標、引擎換版之後沒有上一次', async () => {
  const b = backend({ manual: true, stack: true })
  const before = () => b.s.getSnapshot().entries.get('a')?.previous?.opening.L0?.perAction.mean
  const reply = async () => { b.replies.shift()!(); await flush() }
  const both = async () => { while (b.replies.length) await reply() }
  b.s.update(plan(1)); await advance(SEND_DELAY_MS); await both()
  b.s.update(plan(2)); await advance(5000); await both()
  assert.deepEqual([b.view(), before()], [{ a: '2/7' }, 1])
  b.s.update(plan(2, ['a'], { boss: 2 })); await advance(5000); await both()
  assert.deepEqual([b.view(), before()], [{ a: '2/7' }, undefined])
  b.s.update(plan(3, ['a'], { boss: 2 })); await advance(5000); await both()
  assert.equal(before(), 2)
  b.state.version = '2'
  b.s.update(plan(4, ['a'], { boss: 2 })); await advance(5000); await both()
  assert.deepEqual([b.view(), before()], [{ a: '4/9' }, undefined], '不同版本的數字不能拿來比')
})

test('連不上：保留上一次並標舊，後面幾把不去試；條件不變就不自動重送', async () => {
  const b = backend()
  b.s.update(plan(1, ['a', 'b'])); await advance(5000)
  b.state.fail = new TypeError('Failed to fetch')
  b.s.update(plan(2, ['a', 'b'])); await advance(60_000)
  assert.deepEqual(b.sent, ['a1', 'b1', 'a2'])
  assert.deepEqual([b.view(), b.s.getSnapshot().busy, b.s.getSnapshot().error], [{ a: '舊1', b: '舊1' }, false, b.state.fail])
  // 換回算過的：不是舊的，也沒有錯誤
  b.s.update(plan(1, ['a', 'b']))
  assert.deepEqual([b.view(), b.s.getSnapshot().error], [{ a: '1', b: '1' }, null])
})

test('重試：立刻再送；再變條件也會再送', async () => {
  const b = backend()
  b.state.fail = new TypeError('Failed to fetch')
  b.s.update(plan(1)); await advance(5000)
  b.state.fail = undefined
  b.s.retry(); await advance(50)
  assert.deepEqual([b.sent, b.view(), b.s.getSnapshot().error], [['a1', 'a1'], { a: '1' }, null])
  b.s.retry(); await advance(5000)
  assert.equal(b.sent.length, 2, '都算完了，按重試沒有事做')
})

test('後端要求等一段時間：期間換條件也不送，時間到才送最後一次的條件', async () => {
  const b = backend()
  b.state.fail = new SimApiError({ status: 503, error: 'disabled', retryAfterMs: 60_000 })
  b.s.update(plan(1)); await advance(SEND_DELAY_MS)
  b.state.fail = undefined
  b.s.update(plan(2)); await advance(30_000)
  b.s.update(plan(3)); await advance(29_000)
  assert.deepEqual([b.sent, b.s.getSnapshot().busy], [['a1'], false])
  assert.ok(b.s.getSnapshot().error)
  await advance(1500)
  assert.deepEqual([b.sent, b.view(), b.s.getSnapshot().error], [['a1', 'a3'], { a: '3' }, null])
})

test('開場算完、疊滿失敗：開場的數字留著，重試時整把重算', async () => {
  const b = backend({ manual: true, stack: true })
  b.s.update(plan(1)); await advance(SEND_DELAY_MS)
  b.replies[0](); await flush()
  assert.deepEqual([b.sent, b.view()], [['a1', 'a1疊'], { a: '1/…' }])
  b.state.fail = new TypeError('Failed to fetch')
  b.replies[1](); await flush()
  assert.deepEqual([b.view(), b.s.getSnapshot().busy], [{ a: '1/…' }, false])
})

test('update(null)：取消正在算的、倒數中的也不送', async () => {
  const b = backend({ manual: true })
  b.s.update(plan(1)); b.s.update(null); await advance(5000)
  assert.deepEqual(b.sent, [])
  b.s.update(plan(1, ['a', 'b'])); await advance(SEND_DELAY_MS)
  b.s.update(null); await advance(5000)
  assert.deepEqual([b.sent, b.aborted(), b.view(), b.s.getSnapshot().busy], [['a1'], 1, {}, false])
})

test('引擎換版：之前算的全部作廢，但不會因此自動重送', async () => {
  const b = backend()
  b.s.update(plan(1, ['a', 'b'])); await advance(5000)
  b.state.version = '2'
  b.s.update(plan(2, ['a', 'b'])); await advance(60_000)
  assert.equal(b.sent.length, 4)
  b.s.update(plan(1, ['a', 'b'])); await advance(5000)
  assert.equal(b.sent.length, 6, '舊版的結果不能再用')
})

test('subscribe：有變才通知，取消後不再通知', async () => {
  const b = backend()
  let n = 0
  const off = b.s.subscribe(() => { n++ })
  b.s.update(plan(1)); await advance(5000)
  assert.ok(n > 0)
  const had = n
  b.s.update(plan(1))
  assert.equal(n, had)
  off()
  b.s.update(null)
  assert.equal(n, had)
})

// ── C-4：選技能時，不能這樣出手的組合只問一次 ──

test('技能本身不攻擊：問一把就知道其他把，換裝備、換目標也不再問；換技能或換機師照問', async () => {
  const b = backend()
  b.state.block = (skill) => (skill === 7 ? 'skillHasNoAttack' : undefined)
  b.s.update(plan(1, ['a', 'b', 'c'], { skill: 7 })); await advance(10_000)
  assert.deepEqual([b.sent, b.s.getSnapshot().busy, [...b.s.getSnapshot().entries.keys()]], [['a1'], false, ['a', 'b', 'c']])
  assert.ok([...b.s.getSnapshot().entries.values()].every((e) => e.damage?.opening.warnings[0].code === 'skillHasNoAttack'))
  assert.deepEqual([...b.s.getSnapshot().blocked], [[7, 'skillHasNoAttack']])
  b.s.update(plan(2, ['a', 'b', 'c'], { skill: 7 })); await advance(10_000)
  b.s.update(plan(2, ['a', 'b', 'c'], { skill: 7, boss: 9 })); await advance(10_000)
  assert.equal(b.sent.length, 1)
  b.s.update(plan(2, ['a'], { skill: 8 })); await advance(10_000)
  assert.deepEqual([b.sent, b.view(), [...b.s.getSnapshot().blocked.keys()]], [['a1', 'a2'], { a: '2' }, [7]])
  b.s.update(plan(2, ['a'], { skill: 7, pilot: 2 })); await advance(10_000)
  assert.equal(b.sent.length, 3)
})

test('這種武器用不了：只跳過同一種武器，別種照算；同一格換了武器會重問', async () => {
  const b = backend()
  b.state.block = (skill, weapon) => (skill === 7 && weapon === 1 ? 'skillWeaponMismatch' : undefined)
  b.s.update(plan(1, ['a', 'b', 'c'], { skill: 7, kinds: [1, 2, 1] })); await advance(10_000)
  assert.deepEqual([b.sent, b.view(), b.s.getSnapshot().blocked.size], [['a1', 'b1'], { a: 'undefined', b: '1', c: 'undefined' }, 0])
  b.s.update(plan(2, ['a', 'b'], { skill: 7, kinds: [2, 1] })); await advance(10_000)
  assert.deepEqual([b.sent, b.view()], [['a1', 'b1', 'a2'], { a: '2', b: 'undefined' }])
})

test('不會協力或反擊的武器只問一次，不算整種出手方式都不能用；snapshot 帶著引擎版本', async () => {
  const b = backend()
  assert.equal(b.s.getSnapshot().engine, undefined)
  b.state.block = (skill, weapon) => (skill === 'link' && weapon === 1 ? 'weaponCannotLink' : skill === 'counter' ? 'weaponCannotCounter' : undefined)
  for (const power of [1, 2]) { b.s.update(plan(power, ['a', 'b'], { skill: 'link', kinds: [1, 2] })); await advance(10_000) }
  assert.deepEqual([b.sent, b.view(), b.s.getSnapshot().blocked.size, b.s.getSnapshot().engine], [['a1', 'b1', 'b2'], { a: 'undefined', b: '2' }, 0, '1'])
  b.s.update(plan(2, ['a'], { skill: 'counter', kinds: [1] })); await advance(10_000)
  assert.equal(b.sent.length, 4)
})

test('別的原因算不出來：不記住，條件變了要重問；引擎換版也重問', async () => {
  const b = backend()
  b.state.block = () => 'transformSourceMissing'
  b.s.update(plan(1, ['a'], { skill: 7 })); await advance(10_000)
  b.s.update(plan(2, ['a'], { skill: 7 })); await advance(10_000)
  assert.deepEqual(b.sent, ['a1', 'a2'])
  b.state.block = (skill) => (skill === 7 ? 'skillHasNoAttack' : undefined)
  b.s.update(plan(3, ['a'], { skill: 7 })); await advance(10_000)
  b.state.version = '2'
  b.s.update(plan(3, ['a'], { skill: 8 })); await advance(10_000)
  b.s.update(plan(4, ['a'], { skill: 7 })); await advance(10_000)
  assert.deepEqual(b.sent, ['a1', 'a2', 'a3', 'a3', 'a4'])
})

test('latest：換目標、換技能、重算時都留著最近一次的結果，換機師才清掉', async () => {
  const b = backend({ stack: true })
  const latest = () => { const x = b.s.getSnapshot().entries.get('a')?.latest; return x && [x.opening, x.stacked].flatMap((r) => r?.switches.map((s) => s.id) ?? ['沒有']) }
  b.s.update(plan(1))
  assert.equal(latest(), undefined)
  await advance(3000)
  assert.deepEqual(latest(), ['stack:1', 'stack:1'])
  for (const next of [plan(2), plan(2, ['a'], { boss: 9 }), plan(2, ['a'], { boss: 9, skill: 7 })]) {
    b.s.update(next)
    assert.deepEqual(latest(), ['stack:1', 'stack:1'])
  }
  await advance(3000)
  b.s.update(null)
  b.s.update(plan(2, ['a'], { boss: 9, skill: 7 }))
  assert.deepEqual(latest(), ['stack:1', 'stack:1'])
  b.s.update(plan(2, ['a'], { pilot: 2 }))
  assert.equal(latest(), undefined)
})

// ── 天賦、神經驅動給的指令（grantedSkills）──

/** 同一套配裝、同一招，只換戰況 */
const reloading = (p: DamagePlan, on: boolean): DamagePlan => ({ ...p, scenario: { ...p.scenario, switches: on ? { reload: true } : {} } })
const GIVEN = 41, GIVEN_LOW = 50

test('效果給的指令：回應列了才有，後端沒有這個欄位時一直是空的；不多送請求', async () => {
  const b = backend()
  b.s.update(plan(1, ['a', 'b'])); await advance(5000)
  assert.deepEqual([b.sent.length, b.s.getSnapshot().granted], [2, []])
  const n = backend(); n.state.give = () => [GIVEN]
  n.s.update(plan(1, ['a', 'b'])); await advance(5000)
  assert.deepEqual([n.sent, n.s.getSnapshot().granted], [b.sent, [GIVEN]])
})

test('效果給的指令：有數字卻沒列就拿掉，換了編號就跟著換，沒有數字的回應沒列不算；換機師先清掉', async () => {
  const b = backend()
  const granted = async (p: DamagePlan) => { b.s.update(p); await advance(5000); return b.s.getSnapshot().granted }
  b.state.give = (power) => [[GIVEN], undefined, [GIVEN_LOW]][power - 1]
  assert.deepEqual(await granted(plan(1)), [GIVEN])
  assert.deepEqual(await granted(plan(2)), [])
  assert.deepEqual(await granted(plan(3)), [GIVEN_LOW])
  b.state.block = (skill) => (skill === 7 ? 'skillWeaponMismatch' : undefined)
  b.state.give = () => undefined
  assert.deepEqual(await granted(plan(3, ['a'], { skill: 7 })), [GIVEN_LOW])
  b.s.update(plan(3, ['a'], { pilot: 2 }))
  assert.deepEqual(b.s.getSnapshot().granted, [])
})

test('效果給的指令：有好幾套裝備時各記各的，清單是合起來的', async () => {
  const b = backend()
  b.state.give = (_, weaponInfoId) => (weaponInfoId === 1 ? [GIVEN] : undefined)
  const p = plan(1, ['a', 'b'])
  p.loadout.weapons[1].group = 1
  b.s.update(p); await advance(5000)
  assert.deepEqual(b.s.getSnapshot().granted, [GIVEN], '第二套沒有，不會把第一套的蓋掉')
})

test('效果給的指令：現在沒有不記成這位機師永遠沒有；換回來就能再算', async () => {
  const b = backend()
  b.state.give = (power) => (power === 1 ? [GIVEN] : [GIVEN_LOW])
  b.state.block = (skill, _, req) => (skill === GIVEN && (req.loadouts[0] as unknown as { power: number }).power !== 1 ? 'skillNotOwned' : undefined)
  b.s.update(plan(1)); await advance(5000)
  b.s.update(plan(2, ['a'], { skill: GIVEN })); await advance(5000)
  assert.deepEqual([b.s.getSnapshot().granted, [...b.s.getSnapshot().blocked]], [[GIVEN_LOW], []])
  b.s.update(plan(1, ['a'], { skill: GIVEN })); await advance(5000)
  assert.deepEqual(b.view(), { a: '1' })
})

test('效果給的指令：列了、去問卻說沒有，同一套配裝就不再列；換了裝備重新看', async () => {
  const b = backend()
  b.state.give = () => [GIVEN]
  b.state.block = (skill) => (skill === GIVEN ? 'skillNotOwned' : undefined)
  b.s.update(plan(1)); await advance(5000)
  assert.deepEqual(b.s.getSnapshot().granted, [GIVEN])
  b.s.update(plan(1, ['a'], { skill: GIVEN })); await advance(5000)
  assert.deepEqual(b.s.getSnapshot().granted, [])
  b.s.update(plan(1)); await advance(5000)
  assert.deepEqual(b.s.getSnapshot().granted, [], '畫面退回一般攻擊後不能又冒出來，否則會一直換')
  b.s.update(plan(2)); await advance(5000)
  assert.deepEqual(b.s.getSnapshot().granted, [GIVEN])
  b.s.update(plan(2, ['a'], { skill: GIVEN })); await advance(5000)
  assert.deepEqual(b.s.getSnapshot().granted, [])
  b.state.version = '2'
  b.state.block = undefined
  b.s.update(plan(2, ['a'], { boss: 2 })); await advance(5000)
  assert.deepEqual(b.s.getSnapshot().granted, [GIVEN], '後端換版後重新看')
})

test('效果給的指令：算出數字、那筆卻沒列時不拿掉，選到的才不會自己跳走', async () => {
  const b = backend()
  b.state.give = () => [GIVEN]
  b.s.update(plan(1)); await advance(5000)
  b.state.give = undefined
  b.s.update(plan(1, ['a'], { skill: GIVEN })); await advance(5000)
  assert.deepEqual([b.view(), b.s.getSnapshot().granted], [{ a: '1' }, [GIVEN]])
})

test('記住「不能這樣出手」時不連清單一起記：之後拿那筆來用，不會把舊的指令帶回來', async () => {
  const b = backend()
  b.state.give = (power) => (power === 1 ? [GIVEN] : undefined)
  b.state.block = (skill) => (skill === 7 ? 'skillWeaponMismatch' : undefined)
  b.s.update(plan(1, ['a'], { skill: 7 })); await advance(5000)
  b.s.update(plan(2)); await advance(5000)
  assert.deepEqual(b.s.getSnapshot().granted, [])
  b.s.update(plan(2, ['a'], { skill: 7 })); await advance(5000)
  assert.deepEqual([b.sent.length, b.s.getSnapshot().granted], [2, []])
})

/** 一肩、兩肩各看過一次之後，選著整套都算不了的「反擊」裝回兩肩 */
async function backToTwoShoulders(b: ReturnType<typeof backend>, at: (power: number, skill?: WeaponAction['skill']) => DamagePlan) {
  const granted = async (p: DamagePlan) => { b.s.update(p); await advance(5000); return b.s.getSnapshot().granted }
  b.state.block = (skill) => (skill === 'counter' ? 'weaponCannotCounter' : undefined)
  assert.deepEqual(await granted(at(2)), [GIVEN])
  assert.deepEqual(await granted(at(1)), [], '一肩：有數字卻沒列')
  assert.deepEqual(await granted(at(1, 'counter')), [])
  const before = b.sent.length
  return { ids: await granted(at(2, 'counter')), more: b.sent.length - before, granted }
}

test('效果給的指令：選著整套都算不了的出手方式時裝回去，不必送請求也要回到清單；後端換版後不沿用', async () => {
  const b = backend(), at = (power: number, skill?: WeaponAction['skill']) => plan(power, ['a', 'b'], { skill })
  b.state.give = (power) => (power === 2 ? [GIVEN] : undefined)
  const { ids, more, granted } = await backToTwoShoulders(b, at)
  assert.deepEqual([ids, more], [[GIVEN], 0])
  assert.deepEqual(await granted(at(1, 'counter')), [], '再拿掉一肩也跟著拿掉')
  b.state.version = '2'
  b.state.give = undefined
  assert.deepEqual(await granted(plan(1, ['a', 'b'], { boss: 2 })), [])
  assert.deepEqual(await granted(at(1, 'counter')), [])
  assert.deepEqual(await granted(at(2, 'counter')), [], '新版沒說過這套配裝有')
})

test('效果給的指令：裝回去時有好幾套裝備，也是各看各的', async () => {
  const b = backend()
  b.state.give = (power, weaponInfoId) => (power === 2 && weaponInfoId === 1 ? [GIVEN] : undefined)
  const { ids } = await backToTwoShoulders(b, (power, skill) => {
    const p = plan(power, ['a', 'b'], { skill })
    p.loadout.weapons[1].group = 1
    return p
  })
  assert.deepEqual(ids, [GIVEN], '第二套沒有，不會把第一套記的蓋掉')
})

test('要兩肩同類的不記：換的是另一肩，這把沒變也要重問', async () => {
  const b = backend()
  b.state.block = (_, __, req) => (new Set(req.loadouts[0].weapons.map((w) => w.weaponInfoId)).size > 1 ? 'shouldersRequired' : undefined)
  b.s.update(plan(1, ['a', 'b'], { skill: 7, kinds: [1, 2] })); await advance(5000)
  assert.deepEqual(b.view(), { a: 'undefined', b: 'undefined' })
  b.s.update(plan(1, ['a', 'b'], { skill: 7, kinds: [1, 1] })); await advance(5000)
  assert.deepEqual(b.view(), { a: '1', b: '1' })
})

for (const code of ['shoulderBroken', 'ammoShort']) {
  test(`${code}：只是目前的戰況，改回去就有數字；害它放不出來的那一欄還留著`, async () => {
    const b = backend({ stack: true })
    b.state.block = (_, __, req) => (req.scenarios[0].switches.reload ? code : undefined)
    const p = plan(1, ['a'], { skill: 7 })
    b.s.update(reloading(p, false)); await advance(5000)
    b.s.update(reloading(p, true)); await advance(5000)
    const { damage, latest } = b.s.getSnapshot().entries.get('a')!
    assert.deepEqual([damage?.opening.L0, latest?.opening.switches.map((s) => s.id), [...b.s.getSnapshot().blocked]], [undefined, ['stack:1'], []])
    b.s.update(reloading({ ...p, loadout: { ...p.loadout, growth: { research: 'full' } } }, false)); await advance(5000)
    assert.deepEqual(b.view(), { a: '1/6' })
  })
}

test('後端換版後不再問的戰況欄位列在 gone；還沒整套問完之前不急著拿掉，之後又問就放回來', async () => {
  const b = backend({ manual: true })
  const ask = (...ids: string[]): ScenarioSwitch[] => ids.map((id) => ({ ...LUCK[0], id }))
  const gone = () => [...b.s.getSnapshot().gone]
  const answer = async () => { b.replies.shift()!(); await flush(); await advance(GAP) }
  b.state.asks = ({ weaponKey }) => ask('old', weaponKey)
  b.s.update(plan(1, ['a', 'b'])); await advance(SEND_DELAY_MS); await answer(); await answer()
  assert.deepEqual(gone(), [])
  // 同一版只是這次沒問到：不算
  b.state.asks = () => ask('other')
  b.s.update(plan(2)); await advance(SEND_DELAY_MS); await answer()
  assert.deepEqual(gone(), [])
  b.state.version = '2'
  b.state.asks = ({ weaponKey }) => ask(weaponKey)
  b.s.update(plan(3, ['a', 'b'])); await advance(SEND_DELAY_MS); await answer()
  assert.deepEqual(gone(), [], '第二把還沒回來，不知道它要不要')
  await answer()
  assert.deepEqual(gone(), ['old', 'other'])
  b.state.asks = () => ask('old')
  b.s.update(plan(4)); await advance(SEND_DELAY_MS); await answer()
  assert.deepEqual(gone(), ['other'])
})
