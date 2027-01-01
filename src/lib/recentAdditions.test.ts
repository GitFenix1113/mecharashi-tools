// 圖鑑 NEW 標記的規則：14 天期限、圖鑑看不到的不算、壞資料不影響頁面。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  NEW_BADGE_DAYS, buildRecentIndex, isListedInCatalog, isWithinNewWindow, pickRecent, recentCollectionOfPath,
} from './recentAdditions.ts'
import { ModuleSlot } from '../types/enums.ts'

const DAY = 86_400_000
const NOW = Date.parse('2026-12-28T06:00:00Z')
const ago = (days: number) => new Date(NOW - days * DAY).toISOString()

test('期限：滿 14 天那一刻就熄滅；時間壞掉不算；時鐘誤差造成的未來時間算新增', () => {
  assert.equal(isWithinNewWindow(ago(0), NOW), true)
  assert.equal(isWithinNewWindow(ago(NEW_BADGE_DAYS - 0.01), NOW), true)
  assert.equal(isWithinNewWindow(ago(NEW_BADGE_DAYS), NOW), false)
  assert.equal(isWithinNewWindow('', NOW), false)
  assert.equal(isWithinNewWindow('不是時間', NOW), false)
  assert.equal(isWithinNewWindow(ago(-0.01), NOW), true)
})

test('圖鑑預設看不到的不算新增：專屬模組、副模組、固定武裝', () => {
  assert.equal(isListedInCatalog('modules', { slot: ModuleSlot.EXCLUSIVE }), false)
  assert.equal(isListedInCatalog('modules', { slot: ModuleSlot.BUILT_IN }), false)
  assert.equal(isListedInCatalog('modules', { slot: ModuleSlot.UNIVERSAL }), true)
  assert.equal(isListedInCatalog('weapons', { isFixedArmament: true }), false)
  assert.equal(isListedInCatalog('weapons', {}), true)
  assert.equal(isListedInCatalog('backpacks', { isFixedArmament: true }), false)
  assert.equal(isListedInCatalog('backpacks', {}), true)
  assert.equal(isListedInCatalog('pilots', {}), true)
})

test('pickRecent：只留期限內、看得到的，新的在前，不帶出其他欄位', () => {
  const docs = [
    { id: 'old', createTime: ago(30), fields: {} },
    { id: 'a', createTime: ago(5), fields: { slot: ModuleSlot.UNIVERSAL } },
    { id: 'b', createTime: ago(1), fields: { slot: ModuleSlot.SLOT_8 } },
    { id: 'hidden', createTime: ago(1), fields: { slot: ModuleSlot.EXCLUSIVE } },
  ]
  assert.deepEqual(pickRecent('modules', docs, NOW), [
    { id: 'b', createdAt: ago(1) },
    { id: 'a', createdAt: ago(5) },
  ])
})

test('buildRecentIndex：快取裡已過期的在前台再濾掉一次；沒有新增的集合不出現', () => {
  const index = buildRecentIndex({
    pilots: [{ id: 'pilot_095_卡桑德拉', createdAt: ago(3) }, { id: 'pilot_094_艾蔻', createdAt: ago(38) }],
    mechs: [{ id: 'mech_095_嘲鶇', createdAt: ago(38) }],
  }, NOW)
  assert.deepEqual([...index.keys()], ['pilots'])
  assert.equal(index.get('pilots')?.has('pilot_095_卡桑德拉'), true)
  assert.equal(index.get('pilots')?.has('pilot_094_艾蔻'), false)
})

test('buildRecentIndex：形狀不對一律當作沒有新增，不拋錯', () => {
  for (const bad of [null, undefined, 'x', 3, [], { pilots: 'x' }, { pilots: [null, {}, { id: 1, createdAt: ago(1) }] }]) {
    assert.equal(buildRecentIndex(bad, NOW).size, 0)
  }
})

test('recentCollectionOfPath：只認圖鑑頁本身', () => {
  assert.equal(recentCollectionOfPath('/pilots'), 'pilots')
  assert.equal(recentCollectionOfPath('/raids'), undefined)
  assert.equal(recentCollectionOfPath('/lore'), undefined)
  assert.equal(recentCollectionOfPath('/'), undefined)
})
