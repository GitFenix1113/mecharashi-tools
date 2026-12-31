import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chosenSkill, skillChoices, type SkillChoiceInput } from './skillChoices.ts'

const NAMES = new Map([[41, '雙打'], [50, '雙打'], [60, '另一招']])
const base: SkillChoiceInput = { carried: [{ id: 1, name: '甲' }, { id: 2, name: '乙' }], granted: [], nameOf: (id) => NAMES.get(id), blocked: new Map(), reactions: false }
const list = (over: Partial<SkillChoiceInput>) => skillChoices({ ...base, ...over })
const names = (over: Partial<SkillChoiceInput>) => list(over).map((s) => s.name)

test('後端沒有列效果給的指令：清單就是一般攻擊與自己帶的', () => {
  assert.deepEqual(list({}), [{ id: 'default', name: '一般攻擊' }, { id: 1, name: '甲', blocked: undefined }, { id: 2, name: '乙', blocked: undefined }])
  assert.deepEqual(names({ carried: [] }), ['一般攻擊'])
})

test('效果給的接在自己帶的後面、協力與反擊前面；查不到名稱的不列，也不把編號寫出來', () => {
  assert.deepEqual(names({ granted: [41, 999], reactions: true }), ['一般攻擊', '甲', '乙', '雙打', '協力攻擊', '反擊'])
})

test('同名的只列一個：先用第一個，後端說不是他的就換下一個', () => {
  const at = (over: Partial<SkillChoiceInput>) => list(over).find((s) => s.name === '雙打')
  assert.deepEqual(at({ granted: [41, 50] }), { id: 41, name: '雙打', blocked: undefined })
  assert.equal(at({ granted: [41, 50], blocked: new Map([[41, 'skillNotOwned']]) })?.id, 50)
  assert.deepEqual(at({ granted: [41], blocked: new Map([[41, 'skillHasNoAttack']]) }), { id: 41, name: '雙打', blocked: 'skillHasNoAttack' })
  assert.equal(list({ carried: [{ id: 41, name: '雙打' }], granted: [41] }).length, 2)
})

test('選過的：換了編號的同名指令跟著換；已經沒有就回到一般攻擊，再出現又選得回來', () => {
  const pick = (granted: number[], picked: number | 'default' | 'link') => chosenSkill(list({ granted, reactions: true }), picked, base)
  assert.equal(pick([41], 41), 41)
  assert.equal(pick([50], 41), 50)
  assert.equal(pick([], 41), 'default')
  assert.equal(pick([60], 41), 'default', '別招不能頂替')
  assert.equal(pick([], 2), 2)
  assert.equal(pick([], 999), 'default')
  assert.deepEqual([pick([], 'default'), pick([], 'link'), chosenSkill(list({}), 'link', base)], ['default', 'link', 'default'])
})
