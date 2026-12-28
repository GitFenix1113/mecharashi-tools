// PLAN-065-C C-2：驗證台的目標選擇——手動填遊戲 ID，其他模式交給共用的 resolveTarget
//   npm test   →   node --test "src/**/*.test.ts"

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveTarget } from '../../../lib/sim/target.ts'
import { resolveVerifyTarget, targetIdText } from './verifyTarget.ts'

test('手動：五個必填欄位填齊才送；首領序號選填、瞄準自動不送', () => {
  const partial = resolveVerifyTarget([], { mode: 'manual', manual: { seasonNo: 18, stageNo: 1, difficulty: 4, battleMapId: 8468 } })
  assert.equal(partial.target, null)
  assert.equal(partial.reason, '手動目標的欄位還沒填完')

  const full = resolveVerifyTarget([], { mode: 'manual', part: 'auto', manual: { seasonNo: 18, stageNo: 1, difficulty: 4, battleMapId: 8468, templateId: 846899 } })
  assert.deepEqual(full.target, { kind: 'raid', seasonNo: 18, stageNo: 1, difficulty: 4, battleMapId: 8468, templateId: 846899 })
  assert.equal(full.label, '手動 18-1（8468:846899）')

  const withBoss = resolveVerifyTarget([], { mode: 'manual', part: 'leg', manual: { seasonNo: 11, stageNo: 1, difficulty: 4, battleMapId: 8356, templateId: 835602, bossIndex: 1 } })
  assert.deepEqual(withBoss.target, { kind: 'raid', seasonNo: 11, stageNo: 1, difficulty: 4, battleMapId: 8356, templateId: 835602, bossIndex: 1, part: 'leg' })
})

test('不是手動就照共用的換算；切走之後手動填的留著也不影響', () => {
  const manual = { seasonNo: 18, stageNo: 1 }
  assert.deepEqual(resolveVerifyTarget([], { mode: 'training', part: 'body', manual }), resolveTarget([], { mode: 'training', part: 'body' }))
  assert.deepEqual(resolveVerifyTarget([], { mode: 'raid', manual }), resolveTarget([], { mode: 'raid' }))
})

test('目標編號的寫法', () => {
  const raid = { kind: 'raid', seasonNo: 18, stageNo: 1, difficulty: 4, battleMapId: 8468, templateId: 846899 } as const
  assert.equal(targetIdText(raid), '18-1・難度 4・8468:846899')
  assert.equal(targetIdText({ ...raid, bossIndex: 0 }), '18-1・難度 4・8468:846899・#0')
  assert.equal(targetIdText({ kind: 'training', battleMapId: 4009, templateId: 400902 }), '4009:400902')
})
