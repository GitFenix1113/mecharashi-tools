// PLAN-065-D B-3：傷害模式開放給誰
//   npm test   →   node --test "src/**/*.test.ts"

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canUseDamage, DAMAGE_STAGE } from './access.ts'

test('只給管理者：未登入、一般會員、故事館協作編輯與測試員都看不到', () => {
  assert.equal(canUseDamage({}, 'admin'), false)
  assert.equal(canUseDamage({ role: null }, 'admin'), false)
  assert.equal(canUseDamage({ role: 'USER' }, 'admin'), false)
  assert.equal(canUseDamage({ role: 'LORE_EDITOR' }, 'admin'), false)
  assert.equal(canUseDamage({ role: 'USER', tester: true }, 'admin'), false)
  assert.equal(canUseDamage({ role: 'ADMIN' }, 'admin'), true)
  assert.equal(canUseDamage({ role: 'OWNER' }, 'admin'), true)
})

test('開給測試員：任何角色都可以同時是測試員，其他人仍看不到', () => {
  assert.equal(canUseDamage({ role: 'USER', tester: true }, 'tester'), true)
  assert.equal(canUseDamage({ role: 'LORE_EDITOR', tester: true }, 'tester'), true)
  assert.equal(canUseDamage({ role: 'ADMIN' }, 'tester'), true)
  assert.equal(canUseDamage({ role: 'USER' }, 'tester'), false)
  assert.equal(canUseDamage({}, 'tester'), false)
})

test('全開：未登入也看得到', () => {
  assert.equal(canUseDamage({}, 'all'), true)
})

// 開放前要站長同意（計畫書決策六）。真的要開時，連同這一條一起改
test('目前只開給管理者', () => {
  assert.equal(DAMAGE_STAGE, 'admin')
})
