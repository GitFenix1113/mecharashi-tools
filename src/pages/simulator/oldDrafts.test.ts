// PLAN-065-D：以前存下來的草稿、流出去的分享碼，載入後開傷害模式不會出錯
//
// 走的是頁面還原的同一條路：分享碼解碼（或讀 localStorage 的 JSON）→ loadDraft → 組成計算請求。
// 分享碼用 codec 凍起來的那一份（__fixtures__/v1.json），之後改版面也必須照樣能算。

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { buildSimLoadout, defaultScenario } from '../../lib/sim/requestBuilder.ts'
import { mergeAsked, situationFor, situationScenario, withoutGone, EMPTY_SITUATION, type AskedSwitch, type SituationInput } from '../../lib/sim/situation.ts'
import { weaponRequest } from '../../lib/sim/weaponDamage.ts'
import type { MechForm } from '../../types/index.ts'
import type { LoadoutDraft } from '../../types/loadout.ts'
import { equipSetKeys } from '../../utils/forms.ts'
import { buildWorld } from '../../utils/loadoutRules.ts'
import { decodeLoadout, type ShareIndexes } from '../../utils/loadoutCode/codec.ts'
import { buildShareIndex } from '../../utils/loadoutCode/shareId.ts'
import { INITIAL_SIM_STATE, simReduce } from './simReducer.ts'

const { universe: U, cases } = JSON.parse(fs.readFileSync(new URL('../../utils/loadoutCode/__fixtures__/v1.json', import.meta.url), 'utf8')) as {
  universe: Record<'pilot' | 'mech' | 'weapon' | 'component' | 'backpack' | 'module' | 'pilotSkill', string[]> & Record<'moduleAliases' | 'pilotSkillAliases', Record<string, number>>
  cases: Array<{ name: string; draft: LoadoutDraft; code: string }>
}
const INDEXES: ShareIndexes = {
  pilot: buildShareIndex('pilot', U.pilot), mech: buildShareIndex('mech', U.mech), weapon: buildShareIndex('weapon', U.weapon), component: buildShareIndex('component', U.component),
  backpack: buildShareIndex('backpack', U.backpack), module: buildShareIndex('module', U.module, U.moduleAliases), pilotSkill: buildShareIndex('pilotSkill', U.pilotSkill, U.pilotSkillAliases),
}

const PARTS = Object.fromEntries(['torso', 'leftArm', 'rightArm', 'legs'].map((position) => [position, { position, durable: 1, armor: 1, firepower: 1, weight: 1, interface: 'Ⅱ型接口', output: 9000 }]))
const SLOT: Record<string, string> = { weapon_016_藝術突襲EX: 'dualHand', weapon_049_炬塔_LW: 'singleHand', weapon_176_耀星: 'shoulder', weapon_182_夜燼: 'back' }
const FORMS = ['先鋒', '戰術', '突擊'].map((name, order) => ({ id: `form_海莉絲_${name}`, pilotId: U.pilot[1], name, order, description: '', independentLoadout: true, restrict: { kind: 'weaponType', allow: ['突擊步槍'] }, gameRef: { passiveSkillId: order + 1 } })) as unknown as MechForm[]
/** 站上的資料；removed＝後來下架的、unlinked＝還沒連結到官方編號的 */
const worldOf = ({ removed = [], unlinked = [] }: { removed?: string[]; unlinked?: string[] } = {}) => {
  const list = (ids: string[], ref: string, more: (id: string) => object) => ids.filter((id) => !removed.includes(id))
    .map((id, i) => ({ id, name: id, weight: 1, ...more(id), ...(!unlinked.includes(id) && { gameRef: { [ref]: i + 1 } }) }))
  return buildWorld({
    pilots: list(U.pilot, 'pilotInfoId', () => ({ skills: U.pilotSkill, neuralDrive: [{ name: 'γ1', icon: '', slots: [], levels: [{ level: 1, minSum: 1 }] }] })),
    mechs: list(U.mech, 'suitId', () => ({ armorType: '中甲', output: 9000, parts: PARTS, moduleFixedIds: [] })),
    weapons: list(U.weapon, 'weaponInfoId', (id) => ({ equipSlot: SLOT[id], type: '突擊步槍' })),
    components: list(U.component, 'weaponEntryId', (id) => ({ componentType: id.includes('觸元件') ? 'Condition' : 'Effect' })),
    backpacks: list(U.backpack, 'backpackInfoId', () => ({ slot: 'back', rarity: 'SS', type: 'BackupEquipment' })),
    modules: list(U.module, 'entryId', () => ({ slot: '通用模組', boundMechId: null, boundPart: null, moduleAddLevel: 1, levels: [{ level: 1, description: '' }] })),
    pilotSkills: U.pilotSkill.map((id, i) => ({ id, name: id, gameRef: { mainSkillIds: [i + 1] } })),
    forms: FORMS,
  } as unknown as Parameters<typeof buildWorld>[0])
}

/** 載入一份草稿，組出每把武器的請求；送得出去的內容要能原樣轉成 JSON */
function open(draft: LoadoutDraft, world: ReturnType<typeof worldOf>, scenario = defaultScenario()) {
  const state = simReduce(INITIAL_SIM_STATE, { type: 'loadDraft', draft }, world)
  // 停在哪一頁：和頁面一樣，已經沒有的分頁就看第一頁
  const keys = state.draft.pilotId ? equipSetKeys(state.draft.pilotId, FORMS) : ['default']
  const activeSetKey = keys.includes(state.draft.activeSetKey) ? state.draft.activeSetKey : keys[0]
  const built = buildSimLoadout({ draft: { ...state.draft, activeSetKey }, world, growth: { research: 'full' } })
  const requests = built.loadout ? built.weaponKeys.map(({ key }) => weaponRequest({ loadout: built.loadout!, target: { kind: 'training', battleMapId: 1, templateId: 1 }, scenario }, { weaponKey: key, skill: 'default' }, [null])) : []
  for (const r of requests) assert.deepEqual(JSON.parse(JSON.stringify(r)), r)
  return { draft: state.draft, built, requests }
}

for (const { name, code, draft } of cases) {
  test(`舊分享碼「${name}」：載入後開傷害模式不會出錯，裝備有幾把就問幾把`, () => {
    const decoded = decodeLoadout(code, INDEXES)
    assert.ok(decoded.ok)
    const { built, requests, draft: loaded } = open(decoded.draft, worldOf())
    const mounted = Object.values(loaded.sets).flatMap((s) => s.mounts)
    if (draft.pilotId && draft.mechId) assert.equal(requests.length, mounted.length)
    else assert.deepEqual([built.loadout, requests.length], [null, 0], '沒選好機師或機甲就不送')
    // 本機草稿存的是同一種形狀，繞一圈 JSON 結果要一樣
    assert.deepEqual(open(JSON.parse(JSON.stringify(decoded.draft)) as LoadoutDraft, worldOf()).requests, requests)
  })
}

test('舊分享碼至少有幾份真的送得出去（上面那些不是全部空過）', () => {
  const sent = cases.map(({ code }) => { const d = decodeLoadout(code, INDEXES); return d.ok ? open(d.draft, worldOf()).requests.length : 0 })
  assert.ok(sent.filter((n) => n > 0).length >= 4, sent.join())
})

// 2026-08 剛推出時的草稿：沒有技能、算力、特訓、潛能、模組，武器也沒有元件欄位
const FIRST = {
  pilotId: U.pilot[3], mechId: U.mech[1], activeSetKey: 'default',
  sets: { default: { mounts: [{ weaponId: U.weapon[0], bank: 'main', slot: 'dualHand' }, { weaponId: U.weapon[2], bank: 'main', slot: 'shoulder', side: 'left' }], backpackId: U.backpack[0] } },
} as unknown as LoadoutDraft

test('最早的草稿沒有技能、算力、特訓、模組：照樣算得出來，指令只有一般攻擊', () => {
  const { built, requests } = open(FIRST, worldOf())
  assert.deepEqual([requests.length, built.commandSkills, built.unmapped], [2, [], []])
})

test('草稿裡的裝備後來下架、或站上還沒連結官方編號：不出錯，算得出來的照算', () => {
  const removed = open(FIRST, worldOf({ removed: [U.weapon[2], U.backpack[0]] }))
  assert.deepEqual(removed.requests.map((r) => r.jobs[0].action.weaponKey), ['m-dual'])
  const unlinked = open(FIRST, worldOf({ unlinked: [U.weapon[0]] }))
  assert.deepEqual([unlinked.requests.map((r) => r.jobs[0].action.weaponKey), unlinked.built.unmapped.map((u) => u.docId)], [['m-ls'], [U.weapon[0]]])
  for (const id of [U.pilot[3], U.mech[1]]) {
    for (const how of ['removed', 'unlinked']) assert.equal(open(FIRST, worldOf({ [how]: [id] })).built.loadout, null, `${how} ${id}`)
  }
})

test('草稿多了現在不認得的欄位、分頁換過名字：不出錯，也不會送出去', () => {
  const odd = { ...FIRST, activeSetKey: '不存在的分頁', damage: { situation: { extra: true } }, skills: { carried: ['已經改名的技能', null] }, sets: { ...FIRST.sets, 舊分頁: { mounts: [{ weaponId: '沒有這把', bank: 'main', slot: 'back' }] } } } as unknown as LoadoutDraft
  const { requests } = open(odd, worldOf())
  assert.equal(requests.length, 2)
  assert.doesNotMatch(JSON.stringify(requests), /situation|舊分頁|沒有這把|null/)
})

test('後端已經不問的戰況：填過的值不會送出，也不留在畫面上；其他照舊', () => {
  const field = (id: string): AskedSwitch => ({ id, kind: 'bool', side: 'atk', default: false, sources: [], tier: 'num', jobs: [0] })
  const old: SituationInput = { ...EMPTY_SITUATION, pilotId: FIRST.pilotId, targetHp: '50', asked: [field('retired'), field('extra')], values: { retired: 'yes', extra: 'yes' } }
  const now = withoutGone(situationFor(old, FIRST.pilotId), new Set(['retired']))
  const { requests } = open(FIRST, worldOf(), { ...defaultScenario(), ...situationScenario(now) })
  for (const r of requests) assert.deepEqual([r.scenarios[0].switches, r.scenarios[0].numeric], [{ extra: true }, situationScenario(old).numeric])
  assert.deepEqual(mergeAsked(now, []).map((s) => s.id), ['extra'])
  assert.equal(withoutGone(old, new Set(['別的'])), old, '沒有要拿掉的就是同一份，不會多算一次')
})
