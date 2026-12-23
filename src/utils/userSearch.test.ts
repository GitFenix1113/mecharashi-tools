import assert from 'node:assert/strict'
import { test } from 'node:test'
import { filterUsers } from './userSearch.ts'

const USERS = [
  { email: 'alpha.one@example.com', displayName: '阿爾法' },
  { email: 'bravo@example.org', displayName: 'Bravo' },
  { email: 'charlie@example.com', displayName: '' },
]
const emails = (q: string) => filterUsers(USERS, q).map((u) => u.email)

test('Email 打一小段就找得到，不分大小寫，貼上時的前後空白不影響', () => {
  assert.deepEqual(emails('pha.o'), ['alpha.one@example.com'])
  assert.deepEqual(emails('  BRAVO@Example.org '), ['bravo@example.org'])
  assert.deepEqual(emails('example.com'), ['alpha.one@example.com', 'charlie@example.com'])
})

test('中文輸入法的全形字元也對得上', () => {
  assert.deepEqual(emails('ｂｒａｖｏ＠ｅｘａｍｐｌｅ．ｏｒｇ'), ['bravo@example.org'])
})

test('顯示名稱也找得到；空白搜尋回全部；找不到回空陣列', () => {
  assert.deepEqual(emails('阿爾'), ['alpha.one@example.com'])
  assert.equal(filterUsers(USERS, '   ').length, 3)
  assert.deepEqual(emails('nobody'), [])
})

test('欄位缺值不會出錯', () => {
  const broken = [{ email: undefined, displayName: null }] as unknown as typeof USERS
  assert.deepEqual(filterUsers(broken, 'a'), [])
})
