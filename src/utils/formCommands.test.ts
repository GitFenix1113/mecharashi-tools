// 變身指令的反查（2027-01-01）
//   node --test src/utils/formCommands.test.ts
//
// 資料取自正式庫曜與海莉絲的實際正文（刪到只剩判斷需要的欄位）。

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { DescriptionRefs, GameBuff, Module, NeuralDriveAbility, Pilot, PilotSkillDoc, Weapon } from '../types/index.ts'
import { commandResources, formCommandView, splitSentences, type FormCommandSources } from './formCommands.ts'

const 變構能: DescriptionRefs = { 變構能: { refType: 'buff', refId: 'buff_變構能' } }
const skill = (id: string, name: string, description: string, descriptionRefs: DescriptionRefs = {}) =>
  ({ id, name, type: '主動技能', description, descriptionRefs, icon: '', effects: [], buffIds: [] }) as PilotSkillDoc
const buff = (id: string, name: string, buffType: string) => ({ id, name, buffType, description: '', effects: [] }) as unknown as GameBuff

const SRC: FormCommandSources = {
  pilotSkills: [
    skill('skill_巡航變構', '巡航變構', '消耗2點[變構能]，切換為[巡航形態]', { ...變構能, 巡航形態: { refType: 'form', refId: 'form_曜_巡航' } }),
    skill('skill_恆態變構', '恆態變構', '消耗2點[變構能]，保持當前形態', 變構能),
    skill('skill_虛冕落穹', '虛冕落穹', '可以使用[虛冕]或[落穹]', {
      虛冕: { refType: 'skill', refId: 'skill_虛冕' }, 落穹: { refType: 'skill', refId: 'skill_落穹' },
    }),
    skill('skill_虛冕', '虛冕', '造成1.6倍範圍傷害，若本次攻擊擊破部位立即獲得1點[變構能]', 變構能),
    // 引用繞回父技能：遞迴必須停得下來
    skill('skill_落穹', '落穹', '若擊破部位立即獲得1點[變構能];命中後接[虛冕落穹]', { ...變構能, 虛冕落穹: { refType: 'skill', refId: 'skill_虛冕落穹' } }),
    skill('skill_構型轉換1', '構型轉換1', '行動結束時可進行[巡航變構]', { 巡航變構: { refType: 'skill', refId: 'skill_巡航變構' } }),
    skill('wskill_專武', '曜變', '攻擊後獲得1點[變構能]', 變構能),
  ],
  buffs: [buff('buff_變構能', '變構能', 'resource'), buff('buff_再動', '再動', 'buff')],
  neuralDriveAbilities: [
    { id: 'nd_3', name: '構型轉換3', description: '主動攻擊若擊破部位，獲得1點[變構能]，每回合最多發動2次', descriptionRefs: 變構能, effects: [], buffIds: [] },
    { id: 'nd_x', name: '無關', description: '傷害提升5%', effects: [], buffIds: [] },
  ] as unknown as NeuralDriveAbility[],
  modules: [
    { id: 'mod_觀星者', name: '觀星者單元', description: '[巡航形態]：移動力+1\n行動結束時，否則獲得1點[變構能]', descriptionRefs: 變構能 },
    { id: 'mod_別的', name: '別的模組', description: '獲得1點[變構能]' },   // 沒建引用的純文字不算
  ] as unknown as Module[],
}

const 曜 = {
  formCommandIds: ['skill_巡航變構', 'skill_恆態變構'],
  skills: ['skill_構型轉換1', 'skill_虛冕落穹'],
  talents: [{
    name: '幽嵐曜變', descriptionRefs: 變構能,
    description: '駕駛的機甲擁有兩種形態；行動開始時獲得2點[變構能]',
    descriptionMax: '駕駛的機甲擁有兩種形態;行動開始時獲得2點[變構能];出擊時獲得2點[變構能];擁有[變構能]時最終傷害提升15%',
  }],
  neuralDrive: [{ name: 'β', levels: [{ level: 1, minSum: 1, abilityId: 'nd_3' }, { level: 2, minSum: 4, abilityId: 'nd_x' }] }],
} as unknown as Pilot

test('沒有設定變身指令的機師回 null（空陣列也算沒設定）', () => {
  assert.equal(formCommandView({ ...曜, formCommandIds: undefined }, SRC), null)
  assert.equal(formCommandView({ ...曜, formCommandIds: [] }, SRC), null)
})

test('指令依後台排的順序；技能庫查不到的略過', () => {
  const v = formCommandView({ ...曜, formCommandIds: ['skill_恆態變構', 'skill_不存在', 'skill_巡航變構'] }, SRC)
  assert.deepEqual(v?.commands.map((c) => c.name), ['恆態變構', '巡航變構'])
})

test('資源由指令正文的引用決定，只認資源型 BUFF、不重複', () => {
  const v = formCommandView(曜, SRC)
  assert.deepEqual(v?.resources.map((b) => b.name), ['變構能'])
  const mixed = skill('s', 's', '[變構能][再動]', { ...變構能, 再動: { refType: 'buff', refId: 'buff_再動' } })
  assert.deepEqual(commandResources([mixed], SRC.buffs).map((b) => b.id), ['buff_變構能'])
})

test('列出天賦、技能（含子技能）、神經驅動、模組裡提到資源的那幾句，指令自己不重複列', () => {
  const v = formCommandView(曜, SRC)
  assert.deepEqual(v?.effects.map((e) => [e.source, e.name, e.lines.length]), [
    ['天賦', '幽嵐曜變', 3],
    ['技能', '虛冕', 1],
    ['技能', '落穹', 1],
    ['β・算力 1', '構型轉換3', 1],
    ['機甲模組', '觀星者單元', 1],
  ])
  assert.equal(v?.effects[2].lines[0].text, '若擊破部位立即獲得1點[變構能]', '同一段裡沒提到資源的句子不列')
  assert.equal(v?.effects[4].lines[0].text, '行動結束時，否則獲得1點[變構能]')
})

test('只有強化後天賦才有的句子會標出來；標點全半形不同不算不同句', () => {
  const lines = formCommandView(曜, SRC)!.effects[0].lines
  assert.deepEqual(lines.map((l) => [l.text, l.strengthenedOnly ?? false]), [
    ['行動開始時獲得2點[變構能]', false],
    ['出擊時獲得2點[變構能]', true],
    ['擁有[變構能]時最終傷害提升15%', true],
  ])
})

test('專武技能提到資源也列出來', () => {
  const w = { id: 'weapon_專武', name: '專武', skills: [{ skillId: 'wskill_專武', activation: 'carry' }] } as unknown as Weapon
  const v = formCommandView(曜, { ...SRC, exclusiveWeapons: [w] })
  assert.deepEqual(v?.effects.find((e) => e.source === '專武')?.name, '曜變')
})

test('BUFF 還沒載入時先給指令，資源與效果留空', () => {
  const v = formCommandView(曜, { ...SRC, buffs: [] })
  assert.equal(v?.commands.length, 2)
  assert.deepEqual([v?.resources, v?.effects], [[], []])
})

test('分句：全半形分號與換行都切，逗號不切', () => {
  assert.deepEqual(splitSentences('甲，乙；丙;丁\n戊\n'), ['甲，乙', '丙', '丁', '戊'])
  assert.deepEqual(splitSentences(undefined), [])
})
