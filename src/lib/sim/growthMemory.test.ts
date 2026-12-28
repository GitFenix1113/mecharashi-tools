// PLAN-065-D B-3：養成假設的本機記憶
//   npm test   →   node --test "src/**/*.test.ts"

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_GROWTH, GROWTH_KEY, growthAssumptions, parseGrowth, readGrowth, writeGrowth, type GrowthMemory } from './growthMemory.ts'

const store = (raw?: string) => {
  const m = new Map<string, string>(raw === undefined ? [] : [[GROWTH_KEY, raw]])
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } }
}

const SAVED: GrowthMemory = {
  research: 'none', refit: { normal: 5, advanced: 0 }, chips: { pilot_001: { shooting: '1469.3' }, pilot_002: { melee: '20' } },
  affixes: { w_a: [{ key: 'above', value: '95' }, { key: 'crit', value: '' }] },
}

test('沒存過：科研全滿、滿改、沒有隨機詞條與晶片', () => {
  assert.deepEqual(readGrowth(store()), { research: 'full', refit: { normal: 8, advanced: 4 }, chips: {}, affixes: {} })
})

test('存了再讀要一樣', () => {
  const s = store()
  writeGrowth(SAVED, s)
  assert.deepEqual(readGrowth(s), SAVED)
})

test('壞掉的內容整份退回預設', () => {
  for (const raw of ['', '{', 'null', '[]', '"full"', '42', 'undefined']) assert.deepEqual(readGrowth(store(raw)), DEFAULT_GROWTH, raw)
})

test('只有壞掉的欄位退回預設，其餘照用', () => {
  assert.deepEqual(parseGrowth({ research: 'custom', refit: { normal: 3, advanced: 9 }, chips: SAVED.chips }), {
    research: 'full', refit: { normal: 3, advanced: 4 }, chips: SAVED.chips, affixes: {},
  })
  assert.deepEqual(parseGrowth({ research: 'none', refit: 'max' }), { research: 'none', refit: { normal: 8, advanced: 4 }, chips: {}, affixes: {} })
  for (const bad of [-1, 2.5, '3', null, NaN]) assert.equal(parseGrowth({ refit: { normal: bad } }).refit.normal, 8, String(bad))
})

test('晶片：認不得的屬性、超出範圍與不是字串的丟掉，丟完是空的就不留那位機師', () => {
  assert.deepEqual(parseGrowth({
    chips: { a: { shooting: '100', speed: '5', melee: '99999', tactics: 'abc', assault: 12, engineering: '' }, b: { speed: '1' }, c: null, d: [1] },
  }).chips, { a: { shooting: '100' } })
})

test('隨機詞條：認不得的、重複的、多出來的丟掉，丟完是空的就不留那一把', () => {
  assert.deepEqual(parseGrowth({
    affixes: {
      a: [{ key: 'above', value: '9' }, { key: 'above', value: '95' }, { key: 'speed', value: '1' }, { key: 'crit', value: 200 }, { key: 'hit', value: '300' }, { key: 'light', value: '600' }],
      b: [{ key: 'speed', value: '1' }], c: 'x', d: [null],
    },
  }).affixes, { a: [{ key: 'above', value: '9' }, { key: 'hit', value: '300' }] })
})

test('讀寫都丟例外時照樣能用', () => {
  const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('quota') } }
  assert.deepEqual(readGrowth(broken), DEFAULT_GROWTH)
  assert.doesNotThrow(() => writeGrowth(SAVED, broken))
})

test('組請求：晶片只取這位機師的，改裝明寫', () => {
  assert.deepEqual(growthAssumptions(SAVED, 'pilot_001'), { research: 'none', refit: { default: { normal: 5, advanced: 0 } }, chips: { shooting: 1469.3 }, affixes: SAVED.affixes })
  assert.deepEqual(growthAssumptions({ ...SAVED, affixes: {} }, 'pilot_003'), { research: 'none', refit: { default: { normal: 5, advanced: 0 } } })
  assert.deepEqual(growthAssumptions(DEFAULT_GROWTH, undefined), { research: 'full', refit: { default: { normal: 8, advanced: 4 } } })
})
