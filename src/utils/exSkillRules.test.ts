import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import type { ExSkill } from '../types'
import { exSkillsFor, exSkillToDoc, keepsExSkill, lacksWeapon } from './exSkillRules.ts'

const ALL = JSON.parse(fs.readFileSync(new URL('../data/research/exSkills.json', import.meta.url), 'utf8')) as ExSkill[]
const MAP = new Map(ALL.map((s) => [s.id, s]))
const named = (n: string) => ALL.find((s) => s.name === n)!

test('護衛·改只有守護者、制式修理·改只有機械師，其餘七職業都能帶', () => {
  const only = ALL.filter((s) => s.classes.length < 7).map((s) => [s.name, s.classes])
  assert.deepEqual(only.filter(([n]) => n === '護衛·改' || n === '制式修理·改'), [['制式修理·改', ['機械師']], ['護衛·改', ['守護者']]])
  assert.ok(exSkillsFor({ class: '守護者' }, ALL).includes(named('護衛·改')))
  assert.ok(!exSkillsFor({ class: '狙擊手' }, ALL).includes(named('護衛·改')))
  assert.deepEqual(exSkillsFor(null, ALL), [])
})

test('換機師：職業帶不動的拿掉，不認得的 id 留著', () => {
  assert.equal(keepsExSkill(named('護衛·改').id, { class: '守護者' }, MAP), true)
  assert.equal(keepsExSkill(named('護衛·改').id, { class: '狙擊手' }, MAP), false)
  assert.equal(keepsExSkill('ex_999999', { class: '狙擊手' }, MAP), true)
})

test('沒帶對應武器只是提醒：多種武器有一種就算數，不看武器的技能一律不提醒', () => {
  assert.equal(lacksWeapon(named('重擊·改'), new Set(['拳套'] as const)), false)
  assert.equal(lacksWeapon(named('重擊·改'), new Set(['刀劍'] as const)), true)
  assert.equal(lacksWeapon(named('護衛·改'), new Set()), false)
})

test('轉成技能文件：名稱、類型、說明與引用都帶著', () => {
  const d = exSkillToDoc(named('火焰噴射·改'))
  assert.equal(d.type, '主動技能')
  assert.equal(d.ap, '3')
  assert.equal(d.descriptionRefs?.['火焰傷害']?.refId, 'TERM_火焰傷害')
})
