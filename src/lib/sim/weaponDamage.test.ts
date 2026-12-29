// PLAN-065-D B-4：一把武器的開場與疊滿
//
// 驗送了幾個請求、各送什麼：第一次分兩次、猜中一次算完、猜錯從頭疊、疊滿後多出新的再疊一輪、不會沒完沒了。

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ScenarioSwitch, SimLoadoutV1, SimRequestV1, SimResponseV1, SimResultV1 } from './contract.ts'
import { defaultScenario } from './requestBuilder.ts'
import { EMPTY_SITUATION, fillStacks, situationScenario } from './situation.ts'
import { evaluateWeapon, fullStacks, isHeavy, weaponRequest, type DamageConditions, type Stacks, type WeaponDamage } from './weaponDamage.ts'

const COND: DamageConditions = {
  loadout: { pilot: { pilotInfoId: 1 } } as unknown as SimLoadoutV1,
  target: { kind: 'training', battleMapId: 1, templateId: 2 },
  scenario: { ...defaultScenario(), switches: { distance: 3, 'layers:9': false } },
}
const ACTION = { weaponKey: 'm-rh', skill: 'default' } as const

const sw = (id: string, over: Partial<ScenarioSwitch> = {}): ScenarioSwitch =>
  ({ id, kind: 'stacks', side: 'atk', default: 0, min: 0, max: 5, sources: [{ kind: 'talent', id: 1, owner: 'atk' }], tier: 'T2c', ...over })
const STACK = sw('stack:1')
const HAS = sw('layers:2', { kind: 'bool', tier: 'T2b', default: false, max: undefined })

/** 假引擎：傷害＝100＋送出的層數合計；列出哪些開關由 ask 決定 */
function engine(ask: (switches: Stacks) => ScenarioSwitch[], supported = true) {
  const sent: Stacks[][] = []
  const send = async (req: SimRequestV1): Promise<SimResponseV1> => {
    sent.push(req.jobs.map((j) => req.scenarios[j.s].switches))
    const results = req.jobs.map((j, job): SimResultV1 => {
      const given = req.scenarios[j.s].switches
      const mean = 100 + Object.values(given).reduce<number>((n, v) => n + (typeof v === 'number' ? v : 0), 0)
      return {
        job, status: supported ? 'ok' : 'unsupported', switches: ask(given), derived: { panel: {} }, warnings: [],
        ...(supported && { L0: { perAction: { mean }, segments: [], approx: true, badge: 'approx' } }),
      }
    })
    return { results } as unknown as SimResponseV1
  }
  return { send, sent }
}

test('fullStacks：層數到上限、狀態算有；數量與靠運氣的不動，和戰況欄的「疊滿」一致', () => {
  const list = [STACK, HAS, sw('stack:3', { max: undefined }), sw('distance', { tier: 'num' }), sw('proc:4', { kind: 'bool', tier: 'T1b' }),
    sw('stack:5', { sources: [{ kind: 'override', id: 5, owner: 'atk' }] })]
  const got = fullStacks({ switches: list } as SimResultV1)
  assert.deepEqual(got, { 'stack:1': 5, 'layers:2': true })
  const asked = list.slice(0, 5).map((s) => ({ ...s, jobs: [0] }))
  assert.deepEqual(situationScenario({ ...EMPTY_SITUATION, asked, values: fillStacks({ ...EMPTY_SITUATION, asked }) }).switches, got)
})

test('weaponRequest：只算這一把、只要它的面板；疊的層數蓋在玩家填的上面', () => {
  const req = weaponRequest(COND, ACTION, [null, { 'stack:1': 5, 'layers:9': true }])
  assert.deepEqual(req.output, { level: 'L1', panels: 'action' })
  assert.deepEqual(req.jobs, [{ l: 0, t: 0, s: 0, action: ACTION }, { l: 0, t: 0, s: 1, action: ACTION }])
  assert.deepEqual(req.scenarios.map((s) => s.switches), [{ distance: 3, 'layers:9': false }, { distance: 3, 'layers:9': true, 'stack:1': 5 }])
})

test('第一次：先開場，看到能疊的再送疊滿；中間先回報開場', async () => {
  const e = engine(() => [STACK, HAS])
  const partial: WeaponDamage[] = []
  const { damage, stacks } = await evaluateWeapon(COND, ACTION, { send: e.send, onOpening: (d) => partial.push(d) })
  assert.deepEqual(e.sent.map((x) => x.length), [1, 1])
  assert.deepEqual(stacks, { 'stack:1': 5, 'layers:2': true })
  assert.deepEqual([damage.opening.L0?.perAction.mean, damage.stacked?.L0?.perAction.mean, damage.complete], [103, 108, true])
  assert.deepEqual(partial.map((d) => [d.opening.L0?.perAction.mean, d.stacked, d.complete]), [[103, undefined, false]])
  // 記下兩次各送了什麼：玩家填的加上疊的
  assert.deepEqual(damage.given, { opening: { distance: 3, 'layers:9': false }, stacked: { distance: 3, 'layers:9': false, 'stack:1': 5, 'layers:2': true } })
})

test('猜中：一個請求算完兩種，不回報中間結果', async () => {
  const e = engine(() => [STACK])
  const { damage, stacks } = await evaluateWeapon(COND, ACTION, { send: e.send, guess: { 'stack:1': 5 }, onOpening: () => assert.fail('不該有中間結果') })
  assert.deepEqual(e.sent.map((x) => x.length), [2])
  assert.deepEqual([damage.stacked?.L0?.perAction.mean, stacks], [108, { 'stack:1': 5 }])
})

test('很重的分兩個請求送：猜中只送兩次，猜錯從頭疊，結果都和沒猜一樣', async () => {
  const cold = await evaluateWeapon(COND, ACTION, { send: engine(() => [STACK]).send })
  for (const [guess, sizes] of [[{ 'stack:1': 5 }, [1, 1]], [{ 'stack:1': 9 }, [1, 1]], [{ 'stack:1': 5, 'stack:8': 2 }, [1, 1, 1]]] as Array<[Stacks, number[]]>) {
    const e = engine(() => [STACK])
    let early = 0
    assert.deepEqual(await evaluateWeapon(COND, ACTION, { send: e.send, guess, heavy: true, onOpening: () => early++ }), cold)
    assert.deepEqual([e.sent.map((x) => x.length), early], [sizes, 1])
  }
})

test('重不重：看靠運氣的效果有幾個、打幾段、用幾把武器打，任一種戰況重就算', () => {
  const r = (luck: number, segments: number, again?: number) => ({
    switches: Array.from({ length: luck }, (_, i) => sw(`proc:${i}`, { kind: 'bool', tier: 'T1b' })),
    L0: { segments: Array(segments).fill({}), ...(again === undefined ? {} : { again: { occurProb: 1, sources: [], mean: again } }) },
  }) as unknown as SimResultV1
  assert.deepEqual([isHeavy([r(0, 1)]), isHeavy([r(1, 1)]), isHeavy([r(0, 1, 500)]), isHeavy([r(0, 2)])], [false, true, true, true])
  assert.equal(isHeavy([r(0, 1), r(1, 2)]), true)
  // 兩把武器各打一份要各算一次；附帶的傷害跟著打中的那一下，不另外算
  const parts = (...kinds: string[]) => { const x = r(0, 1); return { ...x, L0: { ...x.L0, segments: [{ volleys: kinds.map((kind) => ({ kind })) }] } } as unknown as SimResultV1 }
  assert.deepEqual([isHeavy([parts('strike', 'strike')]), isHeavy([parts('strike', 'splash')])], [true, false])
  assert.equal(isHeavy([r(0, 1), undefined, { switches: [] } as unknown as SimResultV1]), false)
})

test('猜錯（上限變了、多一項、少一項）：從頭疊，結果和沒猜一樣', async () => {
  const cold = await evaluateWeapon(COND, ACTION, { send: engine(() => [STACK]).send })
  const wrong: Stacks[] = [{ 'stack:1': 9 }, { 'stack:1': 5, 'stack:8': 2 }, { 'stack:8': 2 }]
  for (const guess of wrong) {
    const e = engine(() => [STACK])
    assert.deepEqual(await evaluateWeapon(COND, ACTION, { send: e.send, guess }), cold)
    assert.deepEqual(e.sent.map((x) => x.length), [2, 1])
  }
})

test('疊滿後多出新的要疊：再補一輪；每次都多出新的也只補到上限', async () => {
  const chain = engine((given) => ('stack:1' in given ? [STACK, sw('stack:2', { max: 3 })] : [STACK]))
  const r = await evaluateWeapon(COND, ACTION, { send: chain.send })
  assert.deepEqual([chain.sent.length, r.stacks, r.damage.stacked?.L0?.perAction.mean], [3, { 'stack:1': 5, 'stack:2': 3 }, 111])
  const again = engine((given) => ('stack:1' in given ? [STACK, sw('stack:2', { max: 3 })] : [STACK]))
  const warm = await evaluateWeapon(COND, ACTION, { send: again.send, guess: r.stacks })
  assert.deepEqual([again.sent.length, warm.stacks, warm.damage.stacked?.L0?.perAction.mean], [1, r.stacks, 111], '疊到穩定的內容，下次一猜就中')

  const endless = engine((given) => [STACK, sw(`stack:${Object.keys(given).length + 10}`)])
  assert.equal((await evaluateWeapon(COND, ACTION, { send: endless.send })).damage.complete, true)
  assert.equal(endless.sent.length, 4)
})

test('沒有東西可疊、這把算不了：一個請求就結束', async () => {
  for (const e of [engine(() => [sw('distance', { tier: 'num' })]), engine(() => [STACK], false)]) {
    const { damage, stacks } = await evaluateWeapon(COND, ACTION, { send: e.send })
    assert.deepEqual([e.sent.length, damage.complete, damage.stacked, stacks], [1, true, undefined, {}])
  }
})
