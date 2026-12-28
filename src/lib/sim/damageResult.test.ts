// PLAN-065-D C-3：結果列的數字與文字
//   npm test   →   node --test "src/**/*.test.ts"

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { SimResultV1 } from './contract.ts'
import { assumptionText, changeOf, figuresOf, fullResult, skillBlockText, whyNoDamage, whyNoDamageShort } from './damageResult.ts'
import { DEFAULT_GROWTH } from './growthMemory.ts'

const ok = (mean: number): SimResultV1 => ({
  job: 0, status: 'ok', switches: [], derived: { panel: {} }, warnings: [],
  L0: {
    perAction: { mean }, approx: true, badge: 'approx',
    segments: [{ stage: 'first', occurProb: 1, hits: 4, expected: mean, perHitMean: 260.4, hitRate: 0.96, critRate: 0.38 }],
  },
})
const none = (...codes: string[]): SimResultV1 =>
  ({ job: 0, status: 'unsupported', switches: [], derived: { panel: {} }, warnings: codes.map((code) => ({ code })) })

test('figuresOf：取整數；算不出來或沒有攻擊段是 null', () => {
  assert.deepEqual(figuresOf(ok(1000.4)), { total: 1000, perHit: 260, hits: 4, hitRate: 0.96, critRate: 0.38 })
  assert.equal(figuresOf(none('x')), null)
  assert.equal(figuresOf(undefined), null)
  const empty = ok(1)
  assert.equal(figuresOf({ ...empty, L0: { ...empty.L0!, segments: [] } }), null)
})

test('fullResult：沒有東西可以疊時疊滿就是開場；還在算時沒有', () => {
  const [opening, stacked] = [ok(1), ok(2)]
  assert.equal(fullResult({ opening, stacked, complete: true }), stacked)
  assert.equal(fullResult({ opening, complete: true }), opening)
  assert.equal(fullResult({ opening, complete: false }), undefined)
})

test('changeOf：多了、少了、一樣；任一邊沒有數字就不比，上一次是 0 時不寫幅度', () => {
  assert.deepEqual(changeOf(ok(1129), ok(1000)), { diff: 129, ratio: 0.129 })
  assert.deepEqual(changeOf(ok(750), ok(1000)), { diff: -250, ratio: -0.25 })
  assert.deepEqual(changeOf(ok(1000.2), ok(1000)), { diff: 0, ratio: 0 })
  assert.deepEqual(changeOf(ok(5), ok(0)), { diff: 5 })
  assert.equal(changeOf(none('x'), ok(1)), null)
  assert.equal(changeOf(ok(1), none('x')), null)
  assert.equal(changeOf(ok(1), undefined), null)
})

test('whyNoDamage：從附註裡找認得的原因；認不得的不把代碼寫給玩家看', () => {
  assert.match(whyNoDamage(none('refitAssumedMax', 'transformSourceMissing')), /其他幾套裝備/)
  assert.match(whyNoDamage(none('unknownTarget')), /目標/)
  for (const r of [none(), none('internalError'), none('constructor')]) assert.equal(whyNoDamage(r), '這個組合目前還算不出來。')
})

test('武器旁的短說法與技能按鈕的提示', () => {
  assert.equal(whyNoDamageShort(none('skillWeaponMismatch')), '這招不能用')
  assert.equal(whyNoDamageShort(none('skillHasNoAttack')), '算不了')
  assert.match(skillBlockText('skillHasNoAttack'), /不是攻擊/)
  assert.doesNotMatch(skillBlockText('somethingNew'), /somethingNew/)
})

test('assumptionText：預設、自訂改裝、沒有科研與改裝、填了晶片', () => {
  assert.equal(assumptionText(DEFAULT_GROWTH, 0), '科研全滿、改裝全滿、沒有晶片、機率效果取平均')
  assert.equal(assumptionText({ ...DEFAULT_GROWTH, refit: { normal: 8, advanced: 2 } }, 3), '科研全滿、一般改裝 8 階、進階改裝 2 階、晶片已填 3 項、機率效果取平均')
  assert.equal(assumptionText({ ...DEFAULT_GROWTH, research: 'none', refit: { normal: 0, advanced: 0 } }, 0), '沒有科研、沒有改裝、沒有晶片、機率效果取平均')
})
