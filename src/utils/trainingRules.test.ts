import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import type { Training } from '../types'
import { findTrainingConflicts, rejectTraining, type TrainingContext } from './trainingRules.ts'

const ALL = (JSON.parse(fs.readFileSync(new URL('../data/research/trainings.json', import.meta.url), 'utf8')) as { trainings: Training[] }).trainings
const named = (n: string) => ALL.find((t) => t.name === n) ?? assert.fail(`找不到特訓 ${n}`)
const CTX: TrainingContext = { pilotClass: '格鬥家', armorType: '輕型' }
const at = (kind: Training['kind'], port: number) => ({ kind, port })
const 命中 = named('格鬥武器-命中改造'), 命中Ⅱ = named('格鬥武器-命中改造Ⅱ'), 暴擊 = named('格鬥武器-暴擊改造')

test('互斥：同組只能裝一個，Ⅰ／Ⅱ 階也算同組', () => {
  assert.deepEqual(rejectTraining(暴擊, at('weapon', 2), { 1: 命中 }, CTX), { reason: 'exclusive', with: 命中, port: 1 })
  assert.equal(rejectTraining(命中Ⅱ, at('weapon', 2), { 1: 命中 }, CTX)?.reason, 'exclusive')
  assert.equal(rejectTraining(命中, at('weapon', 2), { 1: 命中 }, CTX)?.reason, 'exclusive')
  // 浮游刃改造是陸版先行內容，一樣在這一組
  assert.equal(rejectTraining(named('格鬥武器-浮游刃改造'), at('weapon', 3), { 1: 命中 }, CTX)?.reason, 'exclusive')
})

test('互斥只看別的埠：換掉自己那一埠是可以的', () => {
  assert.equal(rejectTraining(暴擊, at('weapon', 1), { 1: 命中 }, CTX), null)
})

test('不同組可以並存', () => {
  const other = ALL.find((t) => t.name === '攻堅改造-會心' && t.kind === 'weapon') ?? assert.fail('找不到攻堅改造-會心')
  assert.notEqual(other.group, 命中.group)
  assert.equal(rejectTraining(other, at('weapon', other.ports[0]), { [other.ports[0] === 1 ? 2 : 1]: 命中 }, CTX), null)
})

test('埠位：限定埠的放不進別的埠', () => {
  const fixed = ALL.find((t) => t.kind === 'mech' && t.scope === '輕型' && t.ports.length === 1 && t.ports[0] === 2)
    ?? assert.fail('找不到限定 2 號埠的輕型特訓')
  assert.deepEqual(rejectTraining(fixed, at('mech', 1), {}, CTX), { reason: 'port', ports: [2] })
  assert.equal(rejectTraining(fixed, at('mech', 2), {}, CTX), null)
})

test('職業與裝甲：不合就擋；還沒選機師／機甲時不判斷', () => {
  const pilot = ALL.find((t) => t.kind === 'pilot' && t.scope === '狙擊手')!
  assert.deepEqual(rejectTraining(pilot, at('pilot', pilot.ports[0]), {}, CTX), { reason: 'class', needs: '狙擊手' })
  assert.equal(rejectTraining(pilot, at('pilot', pilot.ports[0]), {}, { pilotClass: null, armorType: null }), null)
  const heavy = ALL.find((t) => t.kind === 'mech' && t.scope === '重型' && !t.anyScope)!
  assert.deepEqual(rejectTraining(heavy, at('mech', heavy.ports[0]), {}, CTX), { reason: 'armor', needs: '重型' })
  const any = ALL.find((t) => t.anyScope && t.scope === '重型')!
  assert.equal(rejectTraining(any, at('mech', any.ports[0]), {}, CTX), null)
})

test('放錯種類的埠一律擋', () => {
  assert.deepEqual(rejectTraining(命中, at('mech', 1), {}, CTX), { reason: 'kind' })
})

test('整組檢查：互斥的兩邊都會列出來，合規的一組是空的', () => {
  assert.deepEqual(findTrainingConflicts('weapon', { 1: 命中, 3: 暴擊 }, CTX).map((c) => c.port), [1, 3])
  assert.deepEqual(findTrainingConflicts('weapon', { 1: 命中 }, CTX), [])
})
