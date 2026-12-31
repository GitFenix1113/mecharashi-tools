import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Component, DescriptionRefs, ExSkill, GameBuff, Module, NeuralDriveAbility, Pilot, PilotSkillDoc } from '../../types/index.ts'
import type { SourceRef } from './contract.ts'
import { buildSourceNameIndex, loadoutSourceNames, skillName } from './sourceNames.ts'

const ref = (refType: DescriptionRefs[string]['refType'], refId: string) => ({ refType, refId })
const REFS = { 情報: ref('buff', 'b_info'), 架起: ref('buff', 'b_stand'), 迴避提升Ⅱ: ref('buff', 'b_dodge'), 興奮: ref('term', 't_hot'), 強襲領域: ref('term', 't_zone'), 再攻擊: ref('skill', 's_again') }
const skill = (id: number, name: string, description = '') => ({ name, description, descriptionRefs: REFS, gameRef: { passiveSkillIds: [id] } }) as unknown as PilotSkillDoc

const PILOT = {
  name: '甲', gameRef: { pilotInfoId: 101 },
  talents: [{ name: '掌舵人', description: '每次出手後獲得 1 層[情報]，可疊加 5 層', descriptionRefs: REFS }],
  neuralDrive: [
    { name: 'γ1', levels: [{ level: 1, skillName: '運動戰1', effect: '' }] },
    { name: 'γ2', levels: [{ level: 1, skillName: '', effect: '', abilityId: 'nd_1' }, { level: 2, skillName: '', effect: '', abilityId: '沒建檔' }] },
  ],
} as unknown as Pilot
const ABILITIES = new Map([['nd_1', { id: 'nd_1', name: '勇虎之心1', description: '對處於[強襲領域]內的目標傷害提升', descriptionRefs: REFS } as unknown as NeuralDriveAbility]])

const INDEX = buildSourceNameIndex({
  pilots: [PILOT],
  buffs: [{ id: 'b_info', name: '情報' }, { id: 'b_dodge', name: '迴避提升' }] as unknown as GameBuff[],
  modules: [{ name: '遠雷', description: '通用說明', descriptionRefs: REFS, gameRef: { entryId: 20 }, levels: [{ level: 1, description: '沒有寫' }, { level: 2, description: '擁有[迴避提升Ⅱ]，最多可疊加 3 層' }] }] as unknown as Module[],
  components: [{ name: '應元件', description: '獲得[架起]', descriptionRefs: REFS, gameRef: { weaponEntryId: 30 } }] as unknown as Component[],
  pilotSkills: [
    skill(1, '架起', '進入[架起]狀態'), skill(2, '全能', '立即獲得 1 層[情報]或 2 層[興奮]'), skill(3, '極魂', '行動開始時獲得 1 層[興奮]'), skill(4, '兩種', '獲得[架起]，並獲得[迴避提升Ⅱ]'),
    skill(5, '定局者', '強化[掌舵人]效果：暴擊率提升'), skill(6, '明日', '強化[掌舵人]效果：獲得[架起]'), skill(7, '別人的', '強化[身經百戰]效果：暴擊率提升'),
    skill(8, '累積', '獲得1點[架起]'), skill(9, '沒關係', '擊破[架起]的目標，獲得經驗'), skill(10, '篤志', ''),
  ],
})
const NAMES = loadoutSourceNames(INDEX, { pilot: PILOT, ndAbilities: ABILITIES, weaponName: (key) => (key === 'm-rh' ? '碎狼牙' : undefined) })
const at = (kind: SourceRef['kind'], id: number, more: Partial<SourceRef> = {}): SourceRef => ({ kind, id, owner: 'atk', ...more })
const passive = (id: number, more: Partial<SourceRef> = {}) => at('weaponPassive', id, more)

test('sourceText：天賦與神經驅動寫這位機師自己的名稱', () => {
  assert.equal(NAMES.sourceText(at('talent', 900151)), '天賦〈掌舵人〉')
  assert.equal(NAMES.sourceText(at('ndEffect', 101, { level: 1, slot: 'zone0' })), '神經驅動〈運動戰1〉（γ1）')
  // 名稱寫在能力那邊的（等級裡是空的）也查得到
  assert.equal(NAMES.sourceText(at('ndEffect', 101, { level: 1, slot: 'zone1' })), '神經驅動〈勇虎之心1〉（γ2）')
  assert.equal(NAMES.sourceText(passive(3, { slot: 'm-rh' })), '武器被動〈極魂〉（碎狼牙）')
  assert.equal(NAMES.sourceText(at('pilotTpl', 101)), '機師〈甲〉')
  assert.equal(NAMES.sourceText(at('pilotTpl', 10)), '機師技能〈篤志〉')
})

test('sourceText：出手的技能從指令技能與 EX 技能的編號找；對到兩個、或那個編號是被動技能的不猜', () => {
  const doc = (name: string, gameRef: PilotSkillDoc['gameRef']) => ({ name, description: '', gameRef }) as unknown as PilotSkillDoc
  const idx = buildSourceNameIndex({
    pilotSkills: [doc('偉大的創造', { mainSkillIds: [300608] }), doc('形態甲', { mainSkillIds: [800201] }), doc('形態乙', { mainSkillIds: [800201] }), doc('鼎新', { passiveSkillIds: [53033] }), doc('雙槍', { activeSkillIds: [2020501] })],
    exSkills: [{ gameId: 700060, name: '精準射擊·改' }] as unknown as ExSkill[],
  })
  const text = (id: number) => loadoutSourceNames(idx, { weaponName: () => '否決' }).sourceText(at('activeSkill', id, { slot: 'm-rh' }))
  assert.equal(text(3006081), '出手的技能〈偉大的創造〉（否決）')
  assert.equal(text(7000601), '出手的技能〈精準射擊·改〉（否決）')
  assert.equal(text(2020501), '出手的技能〈雙槍〉（否決）')
  for (const id of [8002011, 530331, 2011]) assert.equal(text(id), '出手的技能（否決）', String(id))
})

test('skillName：效果給的指令站上沒有登錄編號，用另外列的名稱；登錄了就用登錄的，查不到回 undefined', () => {
  assert.deepEqual([400541, 400550, 999].map((id) => skillName(INDEX, id)), ['雙肩打擊', '雙肩打擊', undefined])
  assert.equal(NAMES.sourceText(at('activeSkill', 4005411, { slot: 'm-rh' })), '出手的技能〈雙肩打擊〉（碎狼牙）')
  const listed = buildSourceNameIndex({ pilotSkills: [{ name: '站上的名稱', gameRef: { mainSkillIds: [400541] } }] as unknown as PilotSkillDoc[] })
  assert.deepEqual([skillName(listed, 400541), listed.mainSkills.get(400541)?.length], ['站上的名稱', 1])
})

test('sourceText：查不到時的退路', () => {
  // 沒建檔的能力、沒有的分區：照舊寫分區與第幾級
  assert.equal(NAMES.sourceText(at('ndEffect', 101, { level: 2, slot: 'zone1' })), '神經驅動 Lv.2（γ2）')
  assert.equal(NAMES.sourceText(at('ndEffect', 101, { level: 9, slot: 'zone0' })), '神經驅動 Lv.9（γ1）')
  // 目標那邊的不拿這位機師的名稱；天賦不只一個時分不出是哪一個
  assert.equal(NAMES.sourceText(at('talent', 900151, { owner: 'def' })), '天賦')
  const two = loadoutSourceNames(INDEX, { pilot: { ...PILOT, talents: [...PILOT.talents, ...PILOT.talents] } })
  assert.equal(two.sourceText(at('talent', 900151)), '天賦')
  assert.equal(loadoutSourceNames(INDEX, {}).sourceText(at('talent', 900151)), '天賦')
  // 驗證台要對帳：第幾級照寫
  const coded = loadoutSourceNames(INDEX, { pilot: PILOT, ndAbilities: ABILITIES }, { showCodes: true })
  assert.equal(coded.sourceText(at('ndEffect', 101, { level: 1, slot: 'zone1' })), '神經驅動〈勇虎之心1〉 Lv.1（γ2）')
})

test('sourceEffect：會疊層的，看說明裡哪一個寫了層數', () => {
  assert.equal(NAMES.sourceEffect([at('talent', 900151)], 'stack'), '情報')
  assert.equal(NAMES.sourceEffect([passive(3)], 'stack'), '興奮')
  // 用總名，不寫說明裡的等級；分級的東西看那一級的說明，引用沿用外層的
  assert.equal(NAMES.sourceEffect([at('wapEntryLevel', 20, { level: 2 })], 'stack'), '迴避提升')
  assert.equal(NAMES.sourceEffect([at('wapEntryLevel', 20, { level: 1 })], 'stack'), undefined)
  // 寫了兩種、或兩個來源各寫各的：不猜
  assert.equal(NAMES.sourceEffect([passive(2)], 'stack'), undefined)
  assert.equal(NAMES.sourceEffect([at('talent', 900151), passive(3)], 'stack'), undefined)
  assert.equal(NAMES.sourceEffect([at('talent', 900151), passive(1)], 'stack'), '情報')
  assert.equal(NAMES.sourceEffect([], 'stack'), undefined)
  assert.equal(NAMES.sourceEffect([passive(999)], 'stack'), undefined)
})

test('sourceEffect：有或沒有的，只認「獲得」與「進入」', () => {
  assert.equal(NAMES.sourceEffect([passive(1)], 'self'), '架起')
  assert.equal(NAMES.sourceEffect([at('componentPair', 30)], 'self'), '架起')
  for (const id of [3, 4, 8, 9]) assert.equal(NAMES.sourceEffect([passive(id)], 'self'), undefined, `技能 ${id}`)
})

test('sourceEffect：專武強化的天賦', () => {
  assert.equal(NAMES.sourceEffect([passive(5)], 'self'), '天賦〈掌舵人〉 的效果')
  // 說明又寫了會獲得別的狀態：分不出問的是哪一個；不是這位機師的天賦：不寫
  assert.equal(NAMES.sourceEffect([passive(6)], 'self'), undefined)
  assert.equal(NAMES.sourceEffect([passive(7)], 'self'), undefined)
})

test('sourceEffect：目標身上的，只認站在哪個領域裡', () => {
  assert.equal(NAMES.sourceEffect([at('ndEffect', 101, { level: 1, slot: 'zone1' })], 'target'), '強襲領域')
  assert.equal(NAMES.sourceEffect([passive(1)], 'target'), undefined)
})
