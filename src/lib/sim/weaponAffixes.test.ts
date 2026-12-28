// PLAN-065-E：武器隨機詞條的清單與輸入
//   npm test   →   node --test "src/**/*.test.ts"

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { WeaponKind } from '../../types/enums.ts'
import { AFFIX_KEYS, affixEntries, affixLabel, affixOptions, affixValue, cleanAffixes, hasAffixes } from './weaponAffixes.ts'

test('每一種武器都決定過：沒有要填的只有盾牌與換不了的武裝', () => {
  const none = Object.values(WeaponKind).filter((k) => !hasAffixes(k))
  assert.deepEqual(none.sort(), [WeaponKind.Shield, WeaponKind.Buckler, WeaponKind.ParticlePod, WeaponKind.FixedArmament].sort())
})

test('階數決定等級與範圍；沒改裝就沒有', () => {
  assert.deepEqual(affixOptions('刀劍', 0), [])
  assert.deepEqual(affixOptions('大盾', 4), [])
  assert.deepEqual(affixOptions('刀劍', 4).map((o) => o.key), [...AFFIX_KEYS])
  const pick = (kind: string, step: number) => { const o = affixOptions(kind, step)[0]; return [o.name, o.bufId, o.min, o.max] }
  assert.deepEqual(pick('刀劍', 4), ['攻堅強襲Ⅹ', 756101, 63, 95])
  assert.deepEqual(pick('刀劍', 1), ['攻堅強襲Ⅳ', 756041, 14, 21])
  assert.deepEqual(pick('機槍', 4), ['攻堅強襲Ⅹ', 758101, 145, 220])
})

test('編號不重複，都查得到名稱', () => {
  const all = ['刀劍', '狙擊步槍', '機槍', '導彈', '火箭', '電磁炮', '浮游炮'].flatMap((k) => [1, 2, 3, 4].flatMap((s) => affixOptions(k, s)))
  for (const o of all) assert.equal(affixLabel(o.bufId), o.name)
  // 七種詞條 × 四階：五種共用，兩種每一組武器各一個
  assert.equal(new Set(all.map((o) => o.bufId)).size, (5 + 2 * 7) * 4)
  assert.equal(affixLabel(204412), undefined)
})

test('數值：空白、範圍外、不是整數', () => {
  const range = { min: 63, max: 95 }
  assert.deepEqual([' ', '63', ' 95 ', '62', '96', '70.5', 'abc', '-70'].map((t) => affixValue(t, range)), [null, 63, 95, undefined, undefined, undefined, undefined, undefined])
})

test('送出：沒填數值、範圍外、同一條重複的都不送，最多兩條', () => {
  assert.deepEqual(affixEntries('刀劍', 4, undefined), [])
  assert.deepEqual(affixEntries('刀劍', 4, [{ key: 'above', value: '95' }, { key: 'below', value: '' }]), [{ bufId: 756101, value: 95 }])
  assert.deepEqual(affixEntries('刀劍', 4, [{ key: 'above', value: '95' }, { key: 'above', value: '80' }]), [{ bufId: 756101, value: 95 }])
  assert.deepEqual(affixEntries('刀劍', 4, [{ key: 'above', value: '950' }, { key: 'crit', value: '200' }, { key: 'hit', value: '300' }]), [{ bufId: 751101, value: 200 }])
  assert.deepEqual(affixEntries('刀劍', 0, [{ key: 'above', value: '95' }]), [])
})

test('cleanAffixes：不是清單的回空的', () => {
  for (const x of [null, undefined, 'a', 3, {}, [[]]]) assert.deepEqual(cleanAffixes(x), [])
})
