import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import type { Training } from '../types'
import {
  findTrainingConflicts, placeTraining, reconcileTrainings, rejectTraining, setTraining, trainingGroups, trainingSections,
  trainingShortName, weaponScopeOf, type TrainingContext,
} from './trainingRules.ts'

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

// ─── 整組配裝的操作（Phase C）─────────────────────────────────────────────────

const MAP = new Map(ALL.map((t) => [t.id, t]))
const 會心 = ALL.find((t) => t.name === '攻堅改造-會心' && t.scope === '格鬥武器')!

test('裝進一埠：互斥的那一個被換掉，其他埠不動', () => {
  const before = { weapon: { 1: 命中.id, 2: 會心.id } }
  assert.deepEqual(placeTraining(before, 3, 暴擊, MAP), { weapon: { 2: 會心.id, 3: 暴擊.id } })
  assert.deepEqual(before, { weapon: { 1: 命中.id, 2: 會心.id } }, '不可以改到傳進來的物件')
  assert.deepEqual(placeTraining({ weapon: { 1: 命中.id } }, 2, 命中, MAP), { weapon: { 2: 命中.id } }, '同一個＝移過去')
  assert.deepEqual(placeTraining(undefined, 1, 命中, MAP), { weapon: { 1: 命中.id } })
})

test('卸到全空：回 undefined，不留空物件', () => {
  assert.equal(setTraining({ weapon: { 1: 命中.id } }, 'weapon', 1, null), undefined)
  assert.equal(setTraining(undefined, 'mech', 2, null), undefined)
})

test('掃描：不合職業、裝甲、互斥的掃掉並說得出原因；不認得的編號留著；沒變動時回原物件', () => {
  const pilot = ALL.find((t) => t.kind === 'pilot' && t.scope === '狙擊手' && t.ports.includes(1))!
  const mech = ALL.find((t) => t.kind === 'mech' && t.scope === '重型' && !t.anyScope && t.ports.includes(1))!
  const r = reconcileTrainings({ pilot: { 1: pilot.id, 2: 999 }, mech: { 1: mech.id }, weapon: { 1: 命中.id, 2: 暴擊.id } }, MAP, CTX)
  assert.deepEqual(r.trainings, { pilot: { 2: 999 }, weapon: { 1: 命中.id } })
  assert.deepEqual(r.dropped.map((d) => d.why), ['限狙擊手', '限重型機甲', '與第 1 埠的格鬥武器-命中改造互斥'])
  const fine = { weapon: { 1: 命中.id } }
  assert.equal(reconcileTrainings(fine, MAP, CTX).trainings, fine)
  assert.equal(reconcileTrainings(fine, new Map(), CTX).trainings, fine, '沒給資料就不動')
})

test('選單：每一埠列的都放得進去，沒有重複，也沒有漏掉', () => {
  for (const kind of ['pilot', 'mech', 'weapon'] as const) {
    for (const port of [1, 2, 3] as const) {
      const items = trainingSections({ kind, port }, ALL, CTX, new Set()).flatMap((s) => s.items)
      assert.equal(new Set(items).size, items.length)
      assert.equal(items.length, ALL.filter((t) => !rejectTraining(t, { kind, port }, {}, CTX)).length, `${kind}${port}`)
    }
  }
})

test('選單：這套有帶的武器大類排最前面，Ⅰ 階收在最後一段', () => {
  const s = trainingSections({ kind: 'weapon', port: 1 }, ALL, CTX, new Set(['戰術武器']))
  assert.equal(s[0].title, '戰術武器')
  assert.equal(s[1].title.endsWith('（這套沒帶）'), true)
  assert.ok(s.at(-1)!.items.includes(命中) && !s.slice(0, -1).some((x) => x.items.includes(命中)))
})

test('武器大類：盾牌自成一類', () => {
  assert.equal(weaponScopeOf({ type: '格鬥', kind: '大盾' }), '盾牌武器')
  assert.equal(weaponScopeOf({ type: '射擊', kind: '狙擊步槍' }), '射擊武器')
  const scopes = new Set(ALL.filter((t) => t.kind === 'weapon').map((t) => t.scope as string))
  for (const type of ['格鬥', '突擊', '射擊', '戰術']) assert.ok(scopes.has(weaponScopeOf({ type, kind: '' })))
})

test('短名：同一格的選項不會因為縮短而撞名', () => {
  assert.equal(trainingShortName(named('狙擊手-防禦特訓')), '防禦特訓')
  assert.equal(trainingShortName(named('身體綜合改造-中Ⅱ')), '身體綜合改造Ⅱ')
  assert.equal(trainingShortName(命中Ⅱ), '格鬥-命中改造Ⅱ')
  for (const kind of ['pilot', 'mech'] as const) {
    for (const scope of new Set(ALL.filter((t) => t.kind === kind).map((t) => t.scope))) {
      const l = ALL.filter((t) => t.kind === kind && t.scope === scope)
      assert.equal(new Set(l.map(trainingShortName)).size, new Set(l.map((t) => t.name)).size, String(scope))
    }
  }
})

test('分組：沒裝的種類不出現，照機師→機甲→武器排', () => {
  assert.deepEqual(trainingGroups(undefined, MAP), [])
  const g = trainingGroups({ weapon: { 2: 會心.id, 1: 命中.id }, pilot: { 3: 999 } }, MAP)
  assert.deepEqual(g.map((x) => [x.label, x.items.map((t) => t.name)]), [['武器', ['格鬥武器-命中改造', '攻堅改造-會心']]])
})
