// PLAN-065-E E-1：晶片屬性合計的輸入
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CHIP_STATS, chipTotals, chipValue, parseChipText } from './chips.ts'

test('24 種屬性，鍵與名稱都不重複', () => {
  assert.equal(CHIP_STATS.length, 24)
  assert.equal(new Set(CHIP_STATS.map((s) => s.key)).size, 24)
  assert.equal(new Set(CHIP_STATS.map((s) => s.label)).size, 24)
})

test('chipValue：空白是沒填，範圍外或不是數字是填錯', () => {
  assert.equal(chipValue('  '), null)
  assert.equal(chipValue('1469.3'), 1469.3)
  assert.equal(chipValue('0'), 0)
  for (const bad of ['-1', '10001', 'abc', 'NaN', '1,469']) assert.equal(chipValue(bad), undefined)
})

test('chipTotals：只留有值的，順序固定；都沒有就是 undefined', () => {
  assert.deepEqual(Object.entries(chipTotals({ critShooting: '57', shooting: '1469.3', melee: '', tactics: '0', assault: 'x' })!), [['shooting', 1469.3], ['critShooting', 57]])
  assert.equal(chipTotals({}), undefined)
  assert.equal(chipTotals(undefined), undefined)
  assert.equal(chipTotals({ melee: '0' }), undefined)
})

test('parseChipText：各種分隔與寫法；認不得的要列出來', () => {
  const r = parseChipText('射擊 +1469.3、射擊命中：120\n中型機甲暴傷抵抗 77；格鬥暴擊57, 幸運 5\n射擊暴擊 abc')
  assert.deepEqual(r.values, { shooting: '1469.3', hitShooting: '120', critDamageResistMedium: '77', critMelee: '57' })
  assert.deepEqual(r.errors, ['幸運 5', '射擊暴擊 abc'])
  assert.deepEqual(parseChipText(' \n '), { values: {}, errors: [] })
  assert.deepEqual(parseChipText('射擊 1,469,格鬥 700').values, { shooting: '1469', melee: '700' })
})
