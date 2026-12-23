import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ACTION_LABELS, ACTION_PREFIX, splitActions } from './actions.ts'
import { ROUTE_PATTERNS, toPageKey } from './routeKeys.ts'

test('動作鍵符合 Worker 的格式防護，而且不會與頁面鍵撞名', () => {
  // 與 workers/src/collect.ts 的 KEY_RE 相同：不合格的鍵會被 Worker 靜默丟掉
  for (const k of Object.keys(ACTION_LABELS)) {
    assert.match(k, /^[a-z][a-z0-9_]{0,39}$/)
    assert.ok(k.startsWith(ACTION_PREFIX))
  }
  for (const p of ROUTE_PATTERNS) assert.ok(!toPageKey(p).startsWith(ACTION_PREFIX), `${p} 會被當成動作扣掉`)
})

test('splitActions：動作移出 byRoute，總瀏覽數扣回來', () => {
  const day = splitActions({
    date: '2026-12-25', pv: 15, upv: 9,
    byRoute: { pilots_detail: { pv: 11, upv: 7 }, act_loadout_apply_pilot: { pv: 4, upv: 2 } },
  })
  assert.equal(day.pv, 11)
  assert.equal(day.upv, 7)
  assert.deepEqual(day.byRoute, { pilots_detail: { pv: 11, upv: 7 } })
  assert.deepEqual(day.actions, { act_loadout_apply_pilot: { pv: 4, upv: 2 } })
})

test('splitActions：沒有動作的日子與空白日原樣回傳', () => {
  const blank = { date: '2026-12-01' }
  assert.equal(splitActions(blank), blank)
  const plain = { date: '2026-12-02', pv: 3, byRoute: { home: { pv: 3, upv: 1 } } }
  assert.equal(splitActions(plain), plain)
})
