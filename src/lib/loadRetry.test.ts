// 遊戲資料載入失敗後的重試規則
//
// 為什麼值得測：平常開發資料都抓得到，這段幾乎不會走到；寫錯了畫面也看不出來，
// 只會在使用者被限流的當下每秒送出上百次請求（2026-12-24 實測 8 秒 1700 次）。
// 抖動固定 random＝0.5（間隔不變），不真的等待。

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  LOAD_RETRY_DELAYS_AFTER_BACKOFF_MS,
  LOAD_RETRY_DELAYS_MS,
  LOAD_RETRY_JITTER,
  LoadRetryTracker,
  loadRetryDelay,
} from './loadRetry.ts'
import { RETRY_DELAYS_MS } from './api/workerData.ts'

const mid = () => 0.5

test('間隔逐次拉長，次數用完回 null', () => {
  const delays = LOAD_RETRY_DELAYS_MS.map((_, i) => loadRetryDelay(i + 1, {}, mid))
  assert.deepEqual(delays, [...LOAD_RETRY_DELAYS_MS])
  for (let i = 1; i < LOAD_RETRY_DELAYS_MS.length; i++) {
    assert.ok(LOAD_RETRY_DELAYS_MS[i] > LOAD_RETRY_DELAYS_MS[i - 1])
  }
  assert.equal(loadRetryDelay(LOAD_RETRY_DELAYS_MS.length + 1, {}, mid), null)
})

test('抖動落在 ±LOAD_RETRY_JITTER 之內', () => {
  const base = LOAD_RETRY_DELAYS_MS[0]
  assert.equal(loadRetryDelay(1, {}, () => 0), base * (1 - LOAD_RETRY_JITTER))
  assert.equal(loadRetryDelay(1, {}, () => 1), base * (1 + LOAD_RETRY_JITTER))
})

test('下層已退避過的失敗：只再試一次', () => {
  assert.equal(loadRetryDelay(1, { backedOff: true }, mid), LOAD_RETRY_DELAYS_AFTER_BACKOFF_MS[0])
  assert.equal(loadRetryDelay(2, { backedOff: true }, mid), null)
})

test('一輪的請求總數是個位數（含下層的重試）', () => {
  const plain = 1 + LOAD_RETRY_DELAYS_MS.length
  const backedOff = (1 + LOAD_RETRY_DELAYS_AFTER_BACKOFF_MS.length) * (1 + RETRY_DELAYS_MS.length)
  assert.ok(plain < 10, `斷線：${plain}`)
  assert.ok(backedOff < 10, `限流：${backedOff}`)
})

test('沒失敗過的集合不受影響', () => {
  const t = new LoadRetryTracker<string>()
  assert.equal(t.isHeld('pilots'), false)
  t.succeed('pilots')
  t.newVisit()
  assert.equal(t.isHeld('pilots'), false)
})

/** 模擬原本的迴圈：每次失敗都引發重新渲染，effect 立刻再呼叫一次 ensureLoaded。 */
function runLoop(t: LoadRetryTracker<string>, key: string, failure = {}) {
  let requests = 0
  const waits: number[] = []
  const attempt = () => {
    requests++
    const delay = t.fail(key, failure, mid)
    for (let i = 0; i < 100; i++) if (!t.isHeld(key)) attempt()   // effect 重跑 100 次
    return delay
  }
  for (let delay = attempt(); delay !== null; delay = attempt()) {
    waits.push(delay)
    t.release(key)
    assert.equal(t.isHeld(key), false, '計時器到了要放行')
  }
  return { requests, waits }
}

test('失敗引發的重複呼叫不會送出請求；一直失敗會停在上限', () => {
  const t = new LoadRetryTracker<string>()
  const { requests, waits } = runLoop(t, 'pilotSkills')
  assert.equal(requests, 1 + LOAD_RETRY_DELAYS_MS.length)
  assert.deepEqual(waits, [...LOAD_RETRY_DELAYS_MS])
  assert.equal(t.isHeld('pilotSkills'), true, '次數用完後持續擋下')
})

test('次數用完：換頁後重新給一輪；reset 也是', () => {
  const t = new LoadRetryTracker<string>()
  runLoop(t, 'pilotSkills')
  t.newVisit()
  assert.equal(t.isHeld('pilotSkills'), false)
  assert.equal(runLoop(t, 'pilotSkills').requests, 1 + LOAD_RETRY_DELAYS_MS.length)
  t.reset()
  assert.equal(t.isHeld('pilotSkills'), false)
})

test('還在等計時器時換頁：照原定時間走，不提早放行、也不重新計次', () => {
  const t = new LoadRetryTracker<string>()
  assert.equal(t.fail('mechs', {}, mid), LOAD_RETRY_DELAYS_MS[0])
  t.newVisit()
  assert.equal(t.isHeld('mechs'), true)
  t.release('mechs')
  assert.equal(t.fail('mechs', {}, mid), LOAD_RETRY_DELAYS_MS[1])
})

test('成功後失敗次數歸零；各集合互不影響', () => {
  const t = new LoadRetryTracker<string>()
  t.fail('mechs', {}, mid)
  t.fail('buffs', {}, mid)
  t.release('mechs')
  t.succeed('mechs')
  assert.equal(t.isHeld('mechs'), false)
  assert.equal(t.isHeld('buffs'), true)
  assert.equal(t.fail('mechs', {}, mid), LOAD_RETRY_DELAYS_MS[0])
})
