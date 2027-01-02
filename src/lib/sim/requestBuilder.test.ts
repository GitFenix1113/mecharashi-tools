// PLAN-065-C B-2：配裝 → 傷害模擬請求
//   npm test   →   node --test "src/**/*.test.ts"
//
// 驗的是「查表有沒有查對」：槽位／武器組／混搭部件／元件／技能／形態對到哪個 gameRef，
// 查不到的有沒有列進 unmapped、該整套送不出去時是不是 null。
// 武裝討伐的 fixture 取自 2026-10-24 匯入草稿的實際值（第 18、15、11、3 期），
// 並與私有引擎資料的目標鍵（battleMapId:templateId、期數、關卡序、難度、首領序號）逐一對過。

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Backpack, Boss, Component, ExSkill, Mech, MechForm, Module, Pilot, PilotSkillDoc, RaidSeason, Stage, Weapon } from '../../types/index.ts'
import type { EquipSet, LoadoutDraft } from '../../types/loadout.ts'
import { buildWorld } from '../../utils/loadoutRules.ts'
import {
  buildRaidTarget, buildSimLoadout, buildSingleRequest, defaultScenario, highestRaidDifficulty, MAX_SIM_WEAPONS, simSlotOf, simWeaponKey,
  type GrowthAssumptions,
} from './requestBuilder.ts'
import { ALLY_EFFECTS, declaredKey } from './allyEffects.ts'
import type { SimRequestV1, SimResponseV1, SimResultV1 } from './contract.ts'
import { situationScenario } from './situation.ts'
import { affixOptions } from './weaponAffixes.ts'
import { buildCaseFile } from './verifyCase.ts'
import { weaponRequest } from './weaponDamage.ts'

// ─── fixtures ────────────────────────────────────────────────────────────────

const part = (position: string, over: Record<string, unknown> = {}) => ({
  position, durable: 100, armor: 10, firepower: 10, weight: 100, interface: 'Ⅱ型接口', ...over,
})

const mech = (id: string, suitId: number | null, over: Partial<Mech> = {}): Mech => ({
  id, name: id, armorType: '中甲', firepower: 0, armor: 0, evasion: 0, mobility: 0, weight: 400, output: 3000,
  parts: {
    torso: part('torso', { output: 3000 }), leftArm: part('leftArm'), rightArm: part('rightArm'), legs: part('legs'),
  },
  moduleFixedIds: [],
  ...(suitId === null ? {} : { gameRef: { suitId } }),
  ...over,
} as unknown as Mech)

const pilot = (id: string, pilotInfoId: number | null, over: Partial<Pilot> = {}): Pilot => ({
  id, name: id,
  neuralDrive: [{ name: 'γ1', icon: '', slots: [], levels: [{ level: 1, minSum: 1 }] }],
  ...(pilotInfoId === null ? {} : { gameRef: { pilotInfoId } }),
  ...over,
} as unknown as Pilot)

const weapon = (id: string, equipSlot: string, weaponInfoId: number | null): Weapon => ({
  id, name: id, equipSlot, weight: 100,
  ...(weaponInfoId === null ? {} : { gameRef: { weaponInfoId } }),
} as unknown as Weapon)

const component = (id: string, weaponEntryId: number | null): Component => ({
  id, name: id, componentType: 'Condition',
  ...(weaponEntryId === null ? {} : { gameRef: { weaponEntryId } }),
} as unknown as Component)

const lv = (n: number) => Array.from({ length: n }, (_, i) => ({ level: i + 1, description: '' }))
const module = (id: string, name: string, gameRef: Module['gameRef'] | null, add = 1, levels = 4): Module => ({
  id, name, slot: '通用模組', boundMechId: null, boundPart: null, moduleAddLevel: add, levels: lv(levels),
  ...(gameRef === null ? {} : { gameRef }),
} as unknown as Module)

const skill = (id: string, gameRef: PilotSkillDoc['gameRef'] | null): PilotSkillDoc => ({
  id, name: id, type: '被動技能', description: '', icon: '', effects: [], buffIds: [],
  ...(gameRef === null ? {} : { gameRef }),
} as unknown as PilotSkillDoc)

const backpack = (id: string, backpackInfoId: number | null): Backpack => ({
  id, name: id, type: 'BackupEquipment', rarity: 'SS', weight: 100, slot: 'back',
  ...(backpackInfoId === null ? {} : { gameRef: { backpackInfoId } }),
} as unknown as Backpack)

const form = (id: string, pilotId: string, passiveSkillId: number | null, order = 1): MechForm => ({
  id, pilotId, name: id, order, description: '', independentLoadout: true,
  restrict: { kind: 'weaponType', allow: [] },
  ...(passiveSkillId === null ? {} : { gameRef: { passiveSkillId } }),
} as unknown as MechForm)

const fixedForm = (id: string, pilotId: string, passiveSkillId: number, mounts: unknown[], order = 2): MechForm => ({
  ...form(id, pilotId, passiveSkillId, order), independentLoadout: undefined, restrict: { kind: 'fixedArmament', mounts },
} as unknown as MechForm)

/** 分區：α／β 各 3 級、γ1／γ2 各 6 級，門檻同遊戲。 */
const zone = (name: string, costs: number[]) => ({ name, icon: '', slots: [], levels: costs.map((minSum, i) => ({ level: i + 1, minSum })) })
const FOUR_ZONES = [zone('α', [1, 4, 7]), zone('β', [1, 4, 7]), zone('γ1', [1, 4, 7, 10, 13, 16]), zone('γ2', [1, 4, 7, 10, 13, 16])]

const DOCS: Parameters<typeof buildWorld>[0] = {
  pilots: [
    pilot('pilot_nd', 10103165, { neuralDrive: FOUR_ZONES } as unknown as Partial<Pilot>),
    pilot('pilot_a', 10103174),
    pilot('pilot_noref', null),
    pilot('pilot_form', 10103160),
    pilot('pilot_yao', 10103199),
    pilot('pilot_sets', 10103174),
    pilot('pilot_two', 10103173),
  ],
  mechs: [
    mech('mech_a', 1011),
    mech('mech_b', 2022),
    mech('mech_noref', null),
    mech('mech_fixed', 3033, {
      parts: {
        torso: part('torso', { output: 3000 }),
        leftArm: part('leftArm', { fixedArmament: [{ weaponId: 'w_fixed', slot: 'shoulder' }] }),
        rightArm: part('rightArm'), legs: part('legs'),
      },
    } as Partial<Mech>),
  ],
  weapons: [
    weapon('w_lh', 'singleHand', 50101),
    weapon('w_rh', 'singleHand', 50102),
    weapon('w_dual', 'dualHand', 50103),
    weapon('w_ls', 'shoulder', 50104),
    weapon('w_rs', 'shoulder', 50105),
    weapon('w_back', 'back', 50106),
    weapon('w_noref', 'singleHand', null),
    weapon('w_own_rh', 'singleHand', 50201),
    weapon('w_own_back', 'back', 50202),
  ],
  backpacks: [backpack('bp_a', 60101706), backpack('bp_b', 60101707), backpack('bp_noref', null)],
  forms: [
    form('form_x_先鋒', 'pilot_form', 5223, 1),
    form('form_x_突擊', 'pilot_form', null, 2),
    { ...form('form_曜_巡航', 'pilot_yao', 7777), independentLoadout: false } as MechForm,
    // 顯示順序（最後一欄）故意和官方編號相反：第幾套只能看編號
    fixedForm('form_s_自帶', 'pilot_sets', 8003, [{ weaponId: 'w_own_rh', slot: 'singleHand', side: 'right' }, { weaponId: 'w_own_back', slot: 'back' }], 1),
    form('form_s_甲', 'pilot_sets', 8001, 3),
    form('form_s_乙', 'pilot_sets', 8002, 2),
    { ...form('form_t_一般', 'pilot_two', 8101), independentLoadout: false } as MechForm,
    fixedForm('form_t_自帶', 'pilot_two', 8102, [{ weaponId: 'w_own_rh', slot: 'singleHand', side: 'right' }]),
  ],
  components: [component('c_t1', 70001), component('c_e1', 70002), component('c_noref', null)],
  modules: [
    module('mod_2a', '刀劍模組Ⅱ', { entryId: 3001, itemId: 300102 }, 2, 4),
    module('mod_1b', '校準模組Ⅰ', { entryId: 3002 }, 1, 4),
    module('mod_noref', '未連結模組', null),
    module('mod_3041', '強擊模組', { entryId: 3041, itemId: 30411 }, 2, 8),
  ],
  pilotSkills: [
    skill('skill_main', { mainSkillIds: [202102, 202102], passiveSkillIds: [] }),
    skill('skill_passive', { passiveSkillIds: [202103] }),
    skill('skill_empty', { mainSkillIds: [] }),
    skill('skill_noref', null),
  ],
  exSkills: [{ id: 'ex_500001', gameId: 500001, name: '熱血一擊·改' } as unknown as ExSkill],
}
const WORLD = buildWorld(DOCS)

const RESEARCH_ONLY: GrowthAssumptions = { research: 'full' }

const draftOf = (over: Partial<LoadoutDraft> & { set?: EquipSet } = {}): LoadoutDraft => {
  const { set, ...rest } = over
  const key = rest.activeSetKey ?? 'default'
  return {
    pilotId: 'pilot_a',
    mechId: 'mech_a',
    activeSetKey: key,
    sets: { [key]: set ?? { mounts: [{ weaponId: 'w_rh', bank: 'main', slot: 'singleHand', side: 'right' }] } },
    ...rest,
  }
}

// ─── 槽位與武器組 ────────────────────────────────────────────────────────────

test('simSlotOf：六種槽位，缺左右時回 null', () => {
  assert.equal(simSlotOf({ slot: 'singleHand', side: 'left' }), 'lh')
  assert.equal(simSlotOf({ slot: 'singleHand', side: 'right' }), 'rh')
  assert.equal(simSlotOf({ slot: 'dualHand' }), 'dual')
  assert.equal(simSlotOf({ slot: 'shoulder', side: 'left' }), 'ls')
  assert.equal(simSlotOf({ slot: 'shoulder', side: 'right' }), 'rs')
  assert.equal(simSlotOf({ slot: 'back' }), 'back')
  assert.equal(simSlotOf({ slot: 'singleHand' }), null)
  assert.equal(simSlotOf({ slot: 'shoulder' }), null)
  assert.equal(simWeaponKey('main', 'rh'), 'm-rh')
  assert.equal(simWeaponKey('backup', 'ls'), 'b-ls')
  assert.equal(simWeaponKey('main', 'rh', 0), 'g0-m-rh')
})

test('武器：槽位、武器組、key 固定且依順序排列；weaponKeys 對回站上的格子', () => {
  const r = buildSimLoadout({
    world: WORLD, growth: RESEARCH_ONLY,
    draft: draftOf({
      set: {
        backpackId: 'bp_a',
        mounts: [
          // 刻意打亂順序：輸出應依 第一組→第二組、lh→rh→dual→ls→rs→back
          { weaponId: 'w_back', bank: 'main', slot: 'back' },
          { weaponId: 'w_rs', bank: 'main', slot: 'shoulder', side: 'right' },
          { weaponId: 'w_lh', bank: 'backup', slot: 'singleHand', side: 'left' },
          { weaponId: 'w_ls', bank: 'main', slot: 'shoulder', side: 'left' },
          { weaponId: 'w_dual', bank: 'main', slot: 'dualHand' },
        ],
      },
    }),
  })
  assert.ok(r.loadout)
  assert.deepEqual(
    r.loadout.weapons.map((w) => [w.key, w.slot, w.bank, w.weaponInfoId]),
    [
      ['m-dual', 'dual', 0, 50103],
      ['m-ls', 'ls', 0, 50104],
      ['m-rs', 'rs', 0, 50105],
      ['m-back', 'back', 0, 50106],
      ['b-lh', 'lh', 1, 50101],
    ],
  )
  assert.deepEqual(r.weaponKeys.find((k) => k.key === 'b-lh'),
    { key: 'b-lh', bank: 'backup', slot: 'singleHand', side: 'left', simSlot: 'lh', weaponDocId: 'w_lh' })
  assert.deepEqual(r.weaponKeys.find((k) => k.key === 'm-dual'),
    { key: 'm-dual', bank: 'main', slot: 'dualHand', simSlot: 'dual', weaponDocId: 'w_dual' })
  for (const w of r.loadout.weapons) assert.match(w.key, /^[A-Za-z0-9_-]{1,16}$/)
  assert.deepEqual(r.loadout.backpack, { backpackInfoId: 60101706 })
})

test('形態還沒連結遊戲 ID 時排不出第幾套：只轉目前分頁的武器與背包', () => {
  const r = buildSimLoadout({
    world: WORLD, growth: RESEARCH_ONLY,
    draft: {
      pilotId: 'pilot_form', mechId: 'mech_a', activeSetKey: 'form_x_先鋒',
      sets: {
        'form_x_先鋒': { mounts: [{ weaponId: 'w_rh', bank: 'main', slot: 'singleHand', side: 'right' }] },
        'form_x_突擊': { backpackId: 'bp_a', mounts: [{ weaponId: 'w_lh', bank: 'main', slot: 'singleHand', side: 'left' }] },
      },
    },
  })
  assert.ok(r.loadout)
  assert.deepEqual(r.loadout.weapons.map((w) => w.weaponInfoId), [50102])
  assert.equal(r.loadout.backpack, undefined)
  assert.equal('group' in r.loadout.weapons[0], false)
})

// ─── 能切換整套裝備的機師 ────────────────────────────────────────────────────

const rhand = (weaponId: string, bank: 'main' | 'backup' = 'main') => ({ weaponId, bank, slot: 'singleHand' as const, side: 'right' as const })
const setsDraft = (activeSetKey: string, over: Partial<LoadoutDraft> = {}): LoadoutDraft => ({
  pilotId: 'pilot_sets', mechId: 'mech_a', activeSetKey,
  sets: {
    form_s_甲: { backpackId: 'bp_a', mounts: [rhand('w_rh')] },
    form_s_乙: { backpackId: 'bp_b', mounts: [{ weaponId: 'w_lh', bank: 'main', slot: 'singleHand', side: 'left', setup: { triggerComponentIds: ['c_t1'] } }] },
  },
  ...over,
})

test('每一套裝備都送：標明第幾套（依官方編號，不看顯示順序），形態自帶的武裝也在內', () => {
  const r = buildSimLoadout({ world: WORLD, growth: { research: 'full', refit: { default: { normal: 8, advanced: 4 } } }, draft: setsDraft('form_s_乙') })
  assert.ok(r.loadout)
  assert.deepEqual(r.loadout.weapons.map((w) => [w.key, w.group, w.weaponInfoId, w.refit?.normal, w.components?.trigger]), [
    ['g0-m-rh', 0, 50102, 8, undefined],
    ['g1-m-lh', 1, 50101, 8, [70001]],
    ['g2-m-rh', 2, 50201, undefined, undefined],   // 自帶的武裝沒有自己的改裝
    ['g2-m-back', 2, 50202, undefined, undefined],
  ])
  assert.deepEqual(r.weaponKeys.map((k) => [k.key, k.set?.name, k.set?.current, k.set?.fixed]), [
    ['g0-m-rh', 'form_s_甲', false, false],
    ['g1-m-lh', 'form_s_乙', true, false],
    ['g2-m-rh', 'form_s_自帶', false, true],
    ['g2-m-back', 'form_s_自帶', false, true],
  ])
  // 用哪一套由武器決定，不能再綁一個形態
  assert.equal(r.loadout.pilot.form, undefined)
  // 目前這一套的背包與其他套的分開
  assert.deepEqual(r.loadout.backpack, { backpackInfoId: 60101707 })
  assert.deepEqual(r.loadout.otherBackpacks, [60101706])
  assert.deepEqual(r.unmapped, [])
  assert.deepEqual(r.notes, ['神經驅動有沒調整過的分區，照模擬器的預設等級送出：γ1 1 級', '沒有填晶片，結果不含晶片屬性'])
})

test('每一套裝備都送：背包相同只送一次；目前分頁對不到形態時照送並附註', () => {
  const same = buildSimLoadout({
    world: WORLD, growth: RESEARCH_ONLY,
    draft: setsDraft('form_s_甲', { sets: { form_s_甲: { backpackId: 'bp_a', mounts: [rhand('w_rh')] }, form_s_乙: { backpackId: 'bp_a', mounts: [] } } }),
  })
  assert.deepEqual(same.loadout?.backpack, { backpackInfoId: 60101706 })
  assert.equal('otherBackpacks' in (same.loadout ?? {}), false)

  const none = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: setsDraft('default') })
  assert.ok(none.loadout)
  assert.equal(none.loadout.weapons.length, 4)
  assert.deepEqual(none.loadout.otherBackpacks, [60101706, 60101707])
  assert.ok(none.notes.some((n) => n.includes('不對應任何形態')))
})

test('不分頁配裝、但有自帶武裝形態的機師（曜）：一般那一套是第 0 套', () => {
  const r = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf({ pilotId: 'pilot_two' }) })
  assert.ok(r.loadout)
  assert.deepEqual(r.loadout.weapons.map((w) => [w.key, w.group, w.weaponInfoId]), [['g0-m-rh', 0, 50102], ['g1-m-rh', 1, 50201]])
  assert.deepEqual(r.weaponKeys.map((k) => [k.set?.current, k.set?.fixed]), [[true, false], [false, true]])
  assert.equal(r.notes.some((n) => n.includes('形態')), false)
})

test('形態焊死的背包（曜巡航的浮滄）跟著送，當成其他套的背包', () => {
  const forms = DOCS.forms!.map((f) => (f.id === 'form_t_自帶' ? { ...f, restrict: { ...f.restrict, backpackId: 'bp_b' } } as MechForm : f))
  const r = buildSimLoadout({
    world: buildWorld({ ...DOCS, forms }), growth: RESEARCH_ONLY,
    draft: draftOf({ pilotId: 'pilot_two', sets: { default: { backpackId: 'bp_a', mounts: [rhand('w_rh')] } } }),
  })
  assert.deepEqual(r.loadout?.backpack, { backpackInfoId: 60101706 })
  assert.deepEqual(r.loadout?.otherBackpacks, [60101707])
  assert.deepEqual(r.unmapped, [])
})

test('武器超過上限：先留目前這一套與自帶的，從其他套的備用開始捨，並列出捨了哪幾把', () => {
  const seven = [
    ...(['main', 'backup'] as const).flatMap((bank) => [
      rhand('w_rh', bank), { weaponId: 'w_lh', bank, slot: 'singleHand' as const, side: 'left' as const },
      { weaponId: 'w_ls', bank, slot: 'shoulder' as const, side: 'left' as const },
    ]),
    { weaponId: 'w_rs', bank: 'main' as const, slot: 'shoulder' as const, side: 'right' as const },
    { weaponId: 'w_back', bank: 'main' as const, slot: 'back' as const },
  ]
  const r = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: setsDraft('form_s_乙', { sets: { form_s_甲: { mounts: seven }, form_s_乙: { mounts: seven } } }) })
  assert.ok(r.loadout)
  assert.equal(r.loadout.weapons.length, MAX_SIM_WEAPONS)
  assert.equal(r.weaponKeys.length, MAX_SIM_WEAPONS)
  assert.deepEqual([0, 1, 2].map((g) => r.loadout!.weapons.filter((w) => w.group === g).length), [6, 8, 2])
  assert.ok(r.notes.some((n) => n.includes('未送出：w_rh（g0-b-rh）、w_ls（g0-b-ls）')))
})

// ─── 機甲：混搭部件與模組 ────────────────────────────────────────────────────

test('機甲：四部位預設同一套裝；混搭的部位換成來源機甲的 suitId；品質一律 SS', () => {
  const same = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf() })
  assert.ok(same.loadout)
  assert.equal(same.loadout.mech.quality, 'SS')
  assert.deepEqual(same.loadout.mech.parts,
    { body: { suitId: 1011 }, larm: { suitId: 1011 }, rarm: { suitId: 1011 }, leg: { suitId: 1011 } })

  const mixed = buildSimLoadout({
    world: WORLD, growth: RESEARCH_ONLY, draft: draftOf({ parts: { leftArm: 'mech_b', legs: 'mech_b' } }),
  })
  assert.ok(mixed.loadout)
  assert.deepEqual(mixed.loadout.mech.parts,
    { body: { suitId: 1011 }, larm: { suitId: 2022 }, rarm: { suitId: 1011 }, leg: { suitId: 2022 } })
})

test('混搭部件的來源機甲沒有 gameRef → 整套送不出去，列一次 unmapped', () => {
  const r = buildSimLoadout({
    world: WORLD, growth: RESEARCH_ONLY, draft: draftOf({ parts: { leftArm: 'mech_noref', rightArm: 'mech_noref' } }),
  })
  assert.equal(r.loadout, null)
  assert.deepEqual(r.unmapped.filter((u) => u.collection === 'mechs').map((u) => [u.docId, u.reason]),
    [['mech_noref', 'noGameRef']])
})

test('模組：送 entryId／itemId 與站上模擬器的同族等級；沒有 gameRef 的列 unmapped', () => {
  const r = buildSimLoadout({
    world: WORLD, growth: RESEARCH_ONLY,
    draft: draftOf({ modules: { torso: 'mod_2a', leftArm: 'mod_2a', rightArm: 'mod_1b', legs: 'mod_noref' } }),
  })
  assert.ok(r.loadout)
  // 刀劍模組Ⅱ 每顆 +2、兩顆 = 4（上限 4）；校準模組Ⅰ 一顆 = 1
  assert.deepEqual(r.loadout.mech.modules, [
    { position: 'body', entryId: 3001, itemId: 300102, level: 4 },
    { position: 'larm', entryId: 3001, itemId: 300102, level: 4 },
    { position: 'rarm', entryId: 3002, level: 1 },
  ])
  assert.ok(r.loadout.mech.modules.every((m) => m.position !== 'innate'))
  assert.deepEqual(r.unmapped, [
    { collection: 'modules', docId: 'mod_noref', name: '未連結模組', reason: 'noGameRef', where: 'leg' },
  ])
})

test('部件上有固定武裝：不送、附註說明', () => {
  const r = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf({ mechId: 'mech_fixed' }) })
  assert.ok(r.loadout)
  assert.deepEqual(r.loadout.weapons.map((w) => w.weaponInfoId), [50102])
  assert.ok(r.notes.some((n) => n.includes('固定武裝')))
})

// ─── 元件、改裝、技能、形態 ──────────────────────────────────────────────────

test('元件：觸／應各自轉 weaponEntryId；沒有 gameRef 的不送並標出在哪一把', () => {
  const r = buildSimLoadout({
    world: WORLD, growth: RESEARCH_ONLY,
    draft: draftOf({
      set: {
        mounts: [{
          weaponId: 'w_rh', bank: 'main', slot: 'singleHand', side: 'right',
          setup: { triggerComponentIds: ['c_t1', 'c_noref'], effectComponentIds: ['c_e1'] },
        }, { weaponId: 'w_lh', bank: 'main', slot: 'singleHand', side: 'left' }],
      },
    }),
  })
  assert.ok(r.loadout)
  const rh = r.loadout.weapons.find((w) => w.key === 'm-rh')
  assert.deepEqual(rh?.components, { trigger: [70001], effect: [70002] })
  assert.equal(r.loadout.weapons.find((w) => w.key === 'm-lh')?.components, undefined)
  assert.deepEqual(r.unmapped, [
    { collection: 'components', docId: 'c_noref', name: 'c_noref', reason: 'noGameRef', where: 'm-rh' },
  ])
})

test('元件：遊戲裡裝不上那把武器的不送，並記在那把武器上、附註寫出是哪一顆', () => {
  const world = {
    ...WORLD,
    weapons: new Map([...WORLD.weapons, ['w_missile', { ...weapon('w_missile', 'shoulder', 50999), type: '戰術', kind: '導彈' } as Weapon]]),
    components: new Map([...WORLD.components, ['c_壓迫', component('c_壓迫', 1143)], ['c_憑逸', component('c_憑逸', 1183)]]),
  }
  const r = buildSimLoadout({
    world, growth: RESEARCH_ONLY,
    draft: draftOf({
      set: {
        mounts: [{
          weaponId: 'w_missile', bank: 'main', slot: 'shoulder', side: 'left',
          setup: { triggerComponentIds: ['c_壓迫', 'c_憑逸'], effectComponentIds: ['c_e1'] },
        }, { weaponId: 'w_rh', bank: 'main', slot: 'singleHand', side: 'right' }],
      },
    }),
  })
  assert.ok(r.loadout)
  assert.deepEqual(r.loadout.weapons.find((w) => w.weaponInfoId === 50999)?.components, { trigger: [1183], effect: [70002] })
  assert.deepEqual(r.weaponKeys.map((w) => w.skipped), [undefined, ['c_壓迫']])
  assert.deepEqual(r.notes.filter((n) => n.includes('裝不上')), ['武器〈w_missile〉的c_壓迫在遊戲裡裝不上，未送出'])
  assert.deepEqual(r.unmapped, [])
})

test('改裝：省略＝不送；有 default 時每把都送，perWeapon 依 key 覆寫', () => {
  const mounts = [
    { weaponId: 'w_rh', bank: 'main' as const, slot: 'singleHand' as const, side: 'right' as const },
    { weaponId: 'w_lh', bank: 'main' as const, slot: 'singleHand' as const, side: 'left' as const },
  ]
  const none = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf({ set: { mounts } }) })
  assert.ok(none.loadout)
  assert.ok(none.loadout.weapons.every((w) => !('refit' in w)))
  assert.deepEqual(none.loadout.growth, { research: 'full' })

  const some = buildSimLoadout({
    world: WORLD,
    growth: {
      research: 'none',
      refit: { default: { normal: 8, advanced: 4 }, perWeapon: { 'm-lh': { normal: 3, advanced: 0, advValue: 12 } } },
    },
    draft: draftOf({ set: { mounts } }),
  })
  assert.ok(some.loadout)
  assert.deepEqual(some.loadout.weapons.map((w) => [w.key, w.refit]), [
    ['m-lh', { normal: 3, advanced: 0, advValue: 12 }],
    ['m-rh', { normal: 8, advanced: 4 }],
  ])
  assert.deepEqual(some.loadout.growth, { research: 'none' })
})

/** 同一個世界，武器都當作刀劍：才有隨機詞條可以填 */
const ARMED = { ...WORLD, weapons: new Map([...WORLD.weapons].map(([id, w]) => [id, { ...w, kind: '刀劍' }])) }

test('隨機詞條：依武器記；同一把裝兩份各記各的；沒填的不送；盾牌與自帶武裝沒有', () => {
  const twice = draftOf({ set: { mounts: [
    { weaponId: 'w_rh', bank: 'main', slot: 'singleHand', side: 'right' },
    { weaponId: 'w_rh', bank: 'main', slot: 'singleHand', side: 'left' },
  ] } })
  const full = { default: { normal: 8, advanced: 4 } }
  const ask = (world: typeof WORLD, growth: Partial<GrowthAssumptions>) => {
    const r = buildSimLoadout({ world, growth: { research: 'full', refit: full, ...growth }, draft: twice })
    assert.ok(r.loadout)
    return { keys: r.weaponKeys.map((w) => w.affixKey), sent: r.loadout.weapons.map((w) => w.randomEntries) }
  }
  assert.deepEqual(ask(ARMED, {}), { keys: ['w_rh', 'w_rh#2'], sent: [undefined, undefined] })
  assert.deepEqual(ask(ARMED, { affixes: { 'w_rh#2': [{ key: 'above', value: '95' }, { key: 'crit', value: '' }] } }).sent, [undefined, [{ bufId: 756101, value: 95 }]])
  // 改裝階數決定詞條等級與範圍：4 階的 95 在 1 階是超出範圍；沒送改裝時後端以滿改計
  const picks = { w_rh: [{ key: 'above', value: '95' }] } as const
  assert.deepEqual(ask(ARMED, { affixes: picks, refit: { default: { normal: 8, advanced: 1 } } }).sent, [undefined, undefined])
  assert.deepEqual(ask(ARMED, { affixes: picks, refit: undefined }).sent, [[{ bufId: 756101, value: 95 }], undefined])
  const shields = { ...WORLD, weapons: new Map([...WORLD.weapons].map(([id, w]) => [id, { ...w, kind: '大盾' }])) }
  assert.deepEqual(ask(shields, { affixes: picks }), { keys: [undefined, undefined], sent: [undefined, undefined] })
})

test('機師：pilotInfoId、潛能預設滿潛、等級不送；攜帶技能取 gameRef（去掉空陣列與重複）', () => {
  const r = buildSimLoadout({
    world: WORLD, growth: RESEARCH_ONLY,
    draft: draftOf({ skills: { carried: ['skill_main', 'skill_noref', 'skill_passive', 'skill_empty', 'skill_gone'] } }),
  })
  assert.ok(r.loadout)
  const p = r.loadout.pilot
  assert.equal(p.pilotInfoId, 10103174)
  assert.equal(p.potential, 5)
  assert.equal('level' in p, false)
  assert.deepEqual(p.carried, [{ mainSkillIds: [202102] }, { passiveSkillIds: [202103] }])
  assert.deepEqual(r.unmapped.map((u) => [u.collection, u.docId, u.reason]), [
    ['pilotSkills', 'skill_noref', 'noGameRef'],
    ['pilotSkills', 'skill_empty', 'noGameRef'],
    ['pilotSkills', 'skill_gone', 'notFound'],
  ])
  const lowered = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf({ potential: 2 }) })
  assert.equal(lowered.loadout?.pilot.potential, 2)
})

test('EX 技能送官方編號；查不到的列 unmapped', () => {
  const r = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf({ skills: { carried: ['skill_main'], mod: 'ex_500001' } }) })
  assert.deepEqual(r.loadout?.pilot.carried, [{ mainSkillIds: [202102] }, { mainSkillIds: [500001] }])
  const gone = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf({ skills: { carried: [], mod: 'ex_9' } }) })
  assert.deepEqual(gone.unmapped.map((u) => [u.collection, u.docId, u.reason]), [['exSkills', 'ex_9', 'notFound']])
})

test('神經驅動：依分區順序送生效等級；沒調整過的用模擬器預設並附註；模組給的算力算進去', () => {
  const nd = (over: Partial<LoadoutDraft>, ndAbilityOf?: Parameters<typeof buildSimLoadout>[0]['ndAbilityOf']) => {
    const r = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf({ pilotId: 'pilot_nd', ...over }), ndAbilityOf })
    return { levels: r.loadout?.pilot.ndEffective.map((x) => [x.zoneIndex, x.level]), noted: r.notes.some((n) => n.includes('預設等級')) }
  }
  // 沒動過：α／β 滿、γ 用模擬器的預設
  assert.deepEqual(nd({}), { levels: [[0, 3], [1, 3], [2, 3], [3, 1]], noted: true })
  const all = { α: 3, β: 3, γ1: 3, γ2: 6 }
  assert.deepEqual(nd({ ndLevels: all }), { levels: [[0, 3], [1, 3], [2, 3], [3, 6]], noted: false })
  // 滿級〈強擊模組〉：最低的 γ 區算力 +3（γ1 7 → 10，3 級 → 4 級）；沒滿級就沒有
  const four = { torso: 'mod_3041', leftArm: 'mod_3041', rightArm: 'mod_3041', legs: 'mod_3041' }
  assert.deepEqual(nd({ ndLevels: all, modules: four }).levels, [[0, 3], [1, 3], [2, 4], [3, 6]])
  assert.deepEqual(nd({ ndLevels: all, modules: { ...four, legs: undefined } }).levels, [[0, 3], [1, 3], [2, 3], [3, 6]])
  // 沒有任何分區的機師：送空陣列
  const none = buildSimLoadout({ world: buildWorld({ ...DOCS, pilots: [pilot('pilot_a', 10103174, { neuralDrive: [] } as Partial<Pilot>)] }), growth: RESEARCH_ONLY, draft: draftOf() })
  assert.deepEqual(none.loadout?.pilot.ndEffective, [])
})

test('科研特訓：官方編號依 機師→機甲→武器、埠號 排，重複只送一次；沒裝不送欄位', () => {
  const r = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf({ trainings: { weapon: { 1: 31001071 }, pilot: { 2: 11001102, 1: 11001101, 3: 11001101 }, mech: { 3: 21001101 } } }) })
  assert.deepEqual(r.loadout?.growth.trainings, [11001101, 11001102, 21001101, 31001071])
  for (const trainings of [undefined, {}, { pilot: {} }]) {
    const none = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf({ trainings }) })
    assert.equal('trainings' in (none.loadout?.growth ?? {}), false)
  }
})

test('晶片：有填才送；沒填要附註，不能讓人以為算進去了', () => {
  const chips = { shooting: 1469.3, critShooting: 0 }
  const r = buildSimLoadout({ world: WORLD, growth: { research: 'full', chips }, draft: draftOf() })
  assert.deepEqual(r.loadout?.growth, { research: 'full', chips: { shooting: 1469.3 } })
  assert.equal(r.notes.some((n) => n.includes('晶片')), false)
  const none = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf() })
  assert.equal('chips' in (none.loadout?.growth ?? {}), false)
  assert.ok(none.notes.some((n) => n.includes('沒有填晶片')))
})

test('形態：目前分頁是形態時送 passiveSkillId；形態沒有 gameRef 列 unmapped；default 分頁不送', () => {
  const mounts = [{ weaponId: 'w_rh', bank: 'main' as const, slot: 'singleHand' as const, side: 'right' as const }]
  const withForm = buildSimLoadout({
    world: WORLD, growth: RESEARCH_ONLY,
    draft: draftOf({ pilotId: 'pilot_form', activeSetKey: 'form_x_先鋒', set: { mounts } }),
  })
  assert.deepEqual(withForm.loadout?.pilot.form, { passiveSkillId: 5223 })

  const noRef = buildSimLoadout({
    world: WORLD, growth: RESEARCH_ONLY,
    draft: draftOf({ pilotId: 'pilot_form', activeSetKey: 'form_x_突擊', set: { mounts } }),
  })
  assert.ok(noRef.loadout)
  assert.equal(noRef.loadout.pilot.form, undefined)
  assert.deepEqual(noRef.unmapped.map((u) => [u.collection, u.docId, u.reason]), [['forms', 'form_x_突擊', 'noGameRef']])

  // 有形態、但沒有獨立配裝分頁的機師：不送形態並附註
  const yao = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf({ pilotId: 'pilot_yao' }) })
  assert.ok(yao.loadout)
  assert.equal(yao.loadout.pilot.form, undefined)
  assert.ok(yao.notes.some((n) => n.includes('形態')))
})

// ─── 送不出去的情況 ──────────────────────────────────────────────────────────

test('機師沒有 gameRef → loadout null，其餘仍照常列出 unmapped', () => {
  const r = buildSimLoadout({
    world: WORLD, growth: RESEARCH_ONLY,
    draft: draftOf({ pilotId: 'pilot_noref', set: { mounts: [{ weaponId: 'w_noref', bank: 'main', slot: 'singleHand', side: 'right' }] } }),
  })
  assert.equal(r.loadout, null)
  assert.deepEqual(r.unmapped.map((u) => [u.collection, u.docId, u.reason]), [
    ['pilots', 'pilot_noref', 'noGameRef'],
    ['weapons', 'w_noref', 'noGameRef'],
  ])
})

test('機甲沒有 gameRef、查不到、集合還沒載入 → loadout null', () => {
  const noref = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf({ mechId: 'mech_noref' }) })
  assert.equal(noref.loadout, null)
  assert.deepEqual(noref.unmapped.map((u) => [u.collection, u.docId, u.reason]), [['mechs', 'mech_noref', 'noGameRef']])

  const gone = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf({ mechId: 'mech_gone' }) })
  assert.equal(gone.loadout, null)
  assert.deepEqual(gone.unmapped.map((u) => [u.docId, u.reason]), [['mech_gone', 'notFound']])

  const empty = buildWorld({ pilots: [], mechs: [], weapons: [], backpacks: [] })
  const notLoaded = buildSimLoadout({ world: empty, growth: RESEARCH_ONLY, draft: draftOf() })
  assert.equal(notLoaded.loadout, null)
  assert.deepEqual(notLoaded.unmapped.map((u) => [u.collection, u.reason]), [
    ['pilots', 'notLoaded'], ['mechs', 'notLoaded'], ['weapons', 'notLoaded'],
  ])
})

test('一把武器都送不出去 → loadout null（請求至少要一把）', () => {
  const r = buildSimLoadout({
    world: WORLD, growth: RESEARCH_ONLY,
    draft: draftOf({ set: { backpackId: 'bp_noref', mounts: [{ weaponId: 'w_noref', bank: 'main', slot: 'singleHand', side: 'left' }] } }),
  })
  assert.equal(r.loadout, null)
  assert.deepEqual(r.weaponKeys, [])
  assert.deepEqual(r.unmapped.map((u) => [u.collection, u.docId, u.where]), [['weapons', 'w_noref', 'm-lh'], ['backpacks', 'bp_noref', undefined]])
  assert.ok(r.notes.some((n) => n.includes('武器')))
})

// ─── 武裝討伐目標（實際值）───────────────────────────────────────────────────

const ALL4 = ['normal', 'hard', 'hell', 'd4'] as const

const season = (seq: number, difficulties: readonly string[] = ALL4): RaidSeason => ({
  id: `raid-${String(seq).padStart(2, '0')}`, seq, name: '', nameCn: '', difficulties: [...difficulties],
  difficultyNames: { normal: '初試', hard: '磨鍊', hell: '死境', d4: '煉獄' },
  twStatus: 'open', groups: [], weekBuffs: [], published: true, parserVersion: 1, sourceBuild: '',
} as unknown as RaidSeason)

/** variants：難度 → [battleId, bossIds] */
const stage = (seasonId: string, group: number, variants: Record<string, [number, string[]]>): Stage => ({
  id: `${seasonId}-g${group}`, name: '', category: '討伐', bossIds: [],
  raid: {
    kind: 'dungeon', seasonId, group, order: 5 - group, isFinal: group === 4, unitDict: {}, refDict: {},
    variants: Object.fromEntries(Object.entries(variants).map(([d, [battleId, bossIds]]) =>
      [d, { levelId: 0, battleId, name: '', turnLimit: 0, bossIds, units: [], reinforcements: [], bounties: [] }])),
  },
} as unknown as Stage)

/** variants：難度 → templateId */
const boss = (id: string, name: string, variants: Record<string, number>): Boss => ({
  id, name, skills: [],
  variants: Object.fromEntries(Object.entries(variants).map(([d, templateId]) =>
    [d, { templateId, level: 0, weapons: [], skills: [], estimated: false }])),
} as unknown as Boss)

const S18 = season(18)
const S18_G1 = stage('raid-18', 1, {
  normal: [8465, ['raid-18-g1-b1']], hard: [8466, ['raid-18-g1-b1']], hell: [8467, ['raid-18-g1-b1']], d4: [8468, ['raid-18-g1-b1']],
})
const S18_G2 = stage('raid-18', 2, { hell: [8471, ['raid-18-g2-b1']], d4: [8472, ['raid-18-g2-b1']] })
const S15 = season(15)
const S15_G2 = stage('raid-15', 2, { d4: [8420, ['raid-15-g2-b1']] })
const S11 = season(11)
const S11_G1 = stage('raid-11', 1, { d4: [8356, ['raid-11-g1-b1', 'raid-11-g1-b2']] })
const S03 = season(3, ['normal', 'hard', 'hell'])
const S03_G1 = stage('raid-03', 1, { hell: [8223, ['raid-03-g1-b1']] })
const BOSSES = [
  boss('raid-18-g1-b1', '黛博拉', { normal: 846599, hard: 846699, hell: 846799, d4: 846899 }),
  boss('raid-18-g2-b1', '汙泥', { hell: 847101, d4: 847201 }),
  boss('raid-15-g2-b1', '艾登', { d4: 842001 }),
  boss('raid-11-g1-b1', '隼人', { d4: 835601 }),
  boss('raid-11-g1-b2', '桑尼', { d4: 835602 }),
  boss('raid-03-g1-b1', '加西亞', { hell: 822301 }),
]

test('武裝討伐：預設最高難度（煉獄＝4），對到引擎目標鍵 battleMapId:templateId', () => {
  const key = (r: ReturnType<typeof buildRaidTarget>) =>
    r.target ? `${r.target.battleMapId}:${r.target.templateId} s${r.target.seasonNo} st${r.target.stageNo} d${r.target.difficulty} b${r.target.bossIndex}` : r.reason

  assert.deepEqual(buildRaidTarget({ season: S18, stage: S18_G1, bosses: BOSSES }).target, {
    kind: 'raid', seasonNo: 18, stageNo: 1, difficulty: 4, battleMapId: 8468, templateId: 846899, bossIndex: 0,
  })
  assert.equal(key(buildRaidTarget({ season: S18, stage: S18_G2, bosses: BOSSES })), '8472:847201 s18 st2 d4 b0')
  assert.equal(key(buildRaidTarget({ season: S15, stage: S15_G2, bosses: new Map(BOSSES.map((b) => [b.id, b])) })), '8420:842001 s15 st2 d4 b0')
  // 雙首領關：第二位的序號是 1
  assert.equal(key(buildRaidTarget({ season: S11, stage: S11_G1, bosses: BOSSES })), '8356:835601 s11 st1 d4 b0')
  assert.equal(key(buildRaidTarget({ season: S11, stage: S11_G1, bosses: BOSSES, bossId: 'raid-11-g1-b2' })), '8356:835602 s11 st1 d4 b1')
  // 沒有 d4 的早期：最高難度是 hell（3）
  assert.equal(highestRaidDifficulty(S03), 'hell')
  assert.equal(key(buildRaidTarget({ season: S03, stage: S03_G1, bosses: BOSSES })), '8223:822301 s3 st1 d3 b0')
  // 指定難度與瞄準部位
  assert.deepEqual(buildRaidTarget({ season: S18, stage: S18_G1, bosses: BOSSES, difficulty: 'hell', part: 'body' }).target, {
    kind: 'raid', seasonNo: 18, stageNo: 1, difficulty: 3, battleMapId: 8467, templateId: 846799, bossIndex: 0, part: 'body',
  })
})

test('武裝討伐：資料對不上時回 reason', () => {
  assert.equal(buildRaidTarget({ season: S15, stage: S18_G1, bosses: BOSSES }).target, null)
  assert.equal(buildRaidTarget({ season: S15, stage: S15_G2, bosses: BOSSES, difficulty: 'normal' }).target, null)
  assert.equal(buildRaidTarget({ season: S18, stage: S18_G1, bosses: BOSSES, bossId: 'raid-18-g2-b1' }).target, null)
  assert.equal(buildRaidTarget({ season: S18, stage: S18_G1, bosses: [] }).target, null)
  const plain = { id: 'stage_x', name: '', category: '危境', bossIds: [] } as unknown as Stage
  assert.equal(buildRaidTarget({ season: S18, stage: plain, bosses: BOSSES }).target, null)
  for (const r of [buildRaidTarget({ season: S18, stage: plain, bosses: BOSSES })]) assert.equal(typeof r.reason, 'string')
})

// ─── 請求組裝 ────────────────────────────────────────────────────────────────

test('buildSingleRequest：一套配裝 × 一個目標 × 預設情境，每個動作一個 job', () => {
  const built = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf() })
  assert.ok(built.loadout)
  const target = buildRaidTarget({ season: S18, stage: S18_G1, bosses: BOSSES }).target
  assert.ok(target)
  const req = buildSingleRequest({
    loadout: built.loadout, target, level: 'L2', perHit: true,
    actions: [{ weaponKey: 'm-rh', skill: 'default' }, { weaponKey: 'm-rh', skill: 'equipment', aimPart: 'body' }],
  })
  assert.equal(req.v, 1)
  assert.equal(req.locale, 'zh-TW')
  assert.equal(req.mode, 'single')
  assert.deepEqual(req.output, { level: 'L2', perHit: true })
  assert.equal(req.loadouts.length, 1)
  assert.deepEqual(req.targets, [target])
  assert.deepEqual(req.scenarios, [{
    switchCatalog: '0.0.0', attack: { timing: 'auto' }, switches: {}, declared: {}, numeric: {},
    probability: 'expected', boss: { openingState: true },
  }])
  assert.deepEqual(req.scenarios[0], defaultScenario())
  assert.deepEqual(req.jobs, [
    { l: 0, t: 0, s: 0, action: { weaponKey: 'm-rh', skill: 'default' } },
    { l: 0, t: 0, s: 0, action: { weaponKey: 'm-rh', skill: 'equipment', aimPart: 'body' } },
  ])
  assert.equal('seed' in req, false)
  assert.equal('clientEngineVersion' in req, false)

  const l1 = buildSingleRequest({ loadout: built.loadout, target, level: 'L1', actions: [], clientEngineVersion: '0.2.0' })
  assert.deepEqual(l1.output, { level: 'L1' })
  assert.equal(l1.clientEngineVersion, '0.2.0')
  // JSON 化之後不留 undefined 欄位（Worker 的 schema 拒絕未知欄位）
  assert.deepEqual(JSON.parse(JSON.stringify(req)), req)
})

test('commandSkills：攜帶的指令技能與 EX 技能列出來給動作選；只有被動的不列', () => {
  const r = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: { ...draftOf(), skills: { carried: ['skill_main', 'skill_passive'], mod: 'ex_500001' } } })
  assert.deepEqual(r.commandSkills.map((x) => x.id), [202102, 500001])
  assert.ok(r.commandSkills.every((x) => x.name))
  assert.deepEqual(buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf() }).commandSkills, [])
})

// ─── 契約樣本（PLAN-065-C；給私有 repo 驗證）────────────────────────────────────
//
// 站上真的會送出的請求、驗證台匯出的案例檔，凍成 __fixtures__/sim-contract-samples.json。
// 私有 repo mecharashi-sim 的契約檢查讀這份檔：請求要過 Worker 的 schema、案例檔要讀得懂。
// 這裡只守「樣本＝程式現在的輸出」：請求或案例檔的形狀一改，先紅在這裡；
// 確認私有端也跟著改了，再更新樣本（PowerShell）：
//   $env:UPDATE_SIM_SAMPLES='1'; node --test src/lib/sim/requestBuilder.test.ts; Remove-Item Env:UPDATE_SIM_SAMPLES

const SAMPLES_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '__fixtures__', 'sim-contract-samples.json')

function contractSamples() {
  // 什麼都帶：形態分頁、混搭、模組、攜帶技能、元件、背包、雙武器組、改裝（預設＋單把）、面板覆寫、非預設情境
  const full = buildSimLoadout({
    world: WORLD,
    growth: { research: 'none', refit: { default: { normal: 8, advanced: 4 }, perWeapon: { 'm-lh': { normal: 3, advanced: 0, advValue: 12 } } } },
    draft: {
      pilotId: 'pilot_form', mechId: 'mech_a', activeSetKey: 'form_x_先鋒', potential: 4,
      parts: { leftArm: 'mech_b' },
      modules: { torso: 'mod_2a', leftArm: 'mod_2a', rightArm: 'mod_1b' },
      skills: { carried: ['skill_main', 'skill_passive'], mod: 'ex_500001' },
      ndLevels: { γ1: 1 },
      sets: {
        'form_x_先鋒': {
          backpackId: 'bp_a',
          mounts: [
            { weaponId: 'w_rh', bank: 'main', slot: 'singleHand', side: 'right', setup: { triggerComponentIds: ['c_t1'], effectComponentIds: ['c_e1'] } },
            { weaponId: 'w_lh', bank: 'main', slot: 'singleHand', side: 'left' },
            { weaponId: 'w_ls', bank: 'main', slot: 'shoulder', side: 'left' },
            { weaponId: 'w_rs', bank: 'backup', slot: 'shoulder', side: 'right' },
          ],
        },
      },
    },
  })
  assert.ok(full.loadout)
  const fullTarget = buildRaidTarget({ season: S18, stage: S18_G1, bosses: BOSSES, difficulty: 'hell', part: 'body' }).target
  assert.ok(fullTarget)
  const fullReq = buildSingleRequest({
    // 驗證台的做法：面板覆寫掛在 loadout 上、情境由預設情境改兩個欄位
    loadout: { ...full.loadout, panelOverrides: { melee: 2100, fire: 3200, 'weaponAttack:m-rh': 1500, 'weaponHit:m-rh': 900, 'weaponCrit:m-rh': 300 } },
    target: fullTarget,
    scenario: { ...defaultScenario(), attack: { timing: 'first' }, probability: 'always' },
    level: 'L2', perHit: true,
    actions: [{ weaponKey: 'm-rh', skill: 'default' }, { weaponKey: 'm-ls', skill: 'equipment', aimPart: 'leg' }],
  })

  // 最少：預設配裝、雙首領關的第二位、L1
  const min = buildSimLoadout({ world: WORLD, growth: RESEARCH_ONLY, draft: draftOf() })
  assert.ok(min.loadout)
  const minTarget = buildRaidTarget({ season: S11, stage: S11_G1, bosses: BOSSES, bossId: 'raid-11-g1-b2' }).target
  assert.ok(minTarget)
  const minReq = buildSingleRequest({
    loadout: min.loadout, target: minTarget, level: 'L1', clientEngineVersion: '0.1.0',
    actions: [{ weaponKey: 'm-rh', skill: 'default' }],
  })

  // 雙手武器、沒有煉獄的早期期數
  const dual = buildSimLoadout({
    world: WORLD, growth: RESEARCH_ONLY,
    draft: draftOf({ set: { mounts: [{ weaponId: 'w_dual', bank: 'main', slot: 'dualHand' }] } }),
  })
  assert.ok(dual.loadout)
  const dualTarget = buildRaidTarget({ season: S03, stage: S03_G1, bosses: BOSSES }).target
  assert.ok(dualTarget)
  const dualReq = buildSingleRequest({ loadout: dual.loadout, target: dualTarget, level: 'L2', actions: [{ weaponKey: 'm-dual', skill: 'default' }] })

  // 好幾套裝備、特訓、晶片（PLAN-065-E E-1），第一把武器帶隨機詞條
  const sets = buildSimLoadout({
    world: ARMED,
    growth: { research: 'full', affixes: { w_rh: [{ key: 'above', value: '95' }, { key: 'crit', value: '200' }] }, chips: { shooting: 1469.3, hitShooting: 120, critDamageResistMedium: 77 } },
    draft: setsDraft('form_s_甲', { trainings: { pilot: { 1: 11001101 }, mech: { 1: 21001101 }, weapon: { 1: 31001071 } } }),
  })
  assert.ok(sets.loadout)
  const setsReq = buildSingleRequest({
    loadout: sets.loadout, target: dualTarget, level: 'L1',
    actions: [{ weaponKey: 'g0-m-rh', skill: 'default' }, { weaponKey: 'g2-m-rh', skill: 'default' }],
  })

  // 指令技能與戰況（PLAN-065-E E-1）：是非、整數、百分比、耐久各一；隊友效果疊層與不疊各一
  const situationReq = buildSingleRequest({
    loadout: full.loadout, target: fullTarget, level: 'L1',
    actions: [{ weaponKey: 'm-rh', skill: full.commandSkills[0].id }],
    scenario: {
      ...defaultScenario(),
      ...situationScenario({
        targetHp: '62.5', selfHp: '80', values: { distance: '3', 'hp:target:body': '40', 'layers:1': 'yes', 'stack:2': '4', 'proc:3': 'no' },
        asked: ([['distance', 'int', 'num'], ['hp:target:body', 'percent', 'num'], ['layers:1', 'bool', 'T2b'], ['stack:2', 'stacks', 'T2c'], ['proc:3', 'bool', 'T1b']] as const)
          .map(([id, kind, tier]) => ({ id, kind, tier, side: 'atk' as const, default: kind === 'bool' ? false : 0, sources: [], jobs: [0] })),
        allies: [{ key: 'dmgUp', id: 7100304, layers: '1' }, { key: 'unstable', id: 530572, layers: '4' }],
      }),
    },
  })

  // 配裝頁的傷害模式：一把武器、開場與疊滿兩種戰況（PLAN-065-D B-4）
  const damageModeReq = weaponRequest(
    { loadout: sets.loadout, target: fullTarget, scenario: defaultScenario() },
    { weaponKey: 'g0-m-rh', skill: 'default' },
    [null, { 'layers:1': true, 'stack:2': 4 }],
  )

  // 驗證台匯出的案例檔（結果是假的，只示範形狀；私有端只檢查讀不讀得懂）
  const result = (job: number): SimResultV1 => ({
    job,
    status: 'partial',
    L0: {
      perAction: { mean: 4310 },
      segments: [{ stage: '首擊', occurProb: 1, hits: 1, expected: 4310, perHitMean: 4310, hitRate: 0.95, critRate: 0 }],
      approx: true,
      badge: 'approx',
    },
    L1: {
      zones: [{ key: 'z0', value: 1 }],
      counted: [{ src: { kind: 'weapon', id: 50102, owner: 'atk', slot: 'm-rh' }, bufIds: [] }],
      notCounted: [{ src: { kind: 'talent', id: 202103, owner: 'atk' }, reason: 'funcTypeUnsupported', forceable: false }],
    },
    L2: { parts: { body: { nonCrit: 4310 } } },
    switches: [],
    derived: { panel: { melee: 2100 } },
    warnings: [{ code: 'timingAssumedFirst' }],
  })
  const response: SimResponseV1 = {
    contract: 'v1', engineVersion: '0.1.0', dataVersion: 'sample', buildNum: 'sample', overridesVersion: 'sample', flagsDigest: 'sample',
    limits: { maxJobs: 8, maxBodyBytes: 65536, maxUnits: 2000, maxMcSamples: 0, rotationMaxTurns: 0, maxRps: 2 },
    budget: { units: 20, max: 2000 },
    results: [result(0), result(1)],
  }
  const caseFile = buildCaseFile({
    createdAt: new Date('2026-11-01T00:00:00Z'),
    title: '樣本', note: '假結果，只示範形狀', shareCode: 'SAMPLE',
    context: { pilot: 'pilot_form', mech: 'mech_a', target: '18-1', weapons: { 'm-rh': 'w_rh', 'm-ls': 'w_ls' } },
    request: fullReq,
    response,
    measures: [
      { preview: { perHit: 4311, hits: 1, hitPct: 95, critPct: 0 }, hitLog: '4300 4320! x 體:4310', perHitPointer: '/parts/body/nonCrit', note: '截圖 預覽_01.png' },
      { preview: { hits: 1 }, hitLog: '' },
    ],
  })

  // 隊友效果的常用清單：後端對一般請求只收這些，兩邊的編號與層數上限要一樣
  const allyEffects = Object.fromEntries(ALLY_EFFECTS.flatMap((e) => e.levels.map((l) => [declaredKey(e.side, l.id), l.max ?? 1])))

  // 武器隨機詞條：每一組武器在改裝 1～4 階抽得到的「編號:下限-上限」，要和引擎資料一樣
  const weaponAffixes = Object.fromEntries(['刀劍', '狙擊步槍', '機槍', '導彈', '火箭', '電磁炮', '浮游炮'].map((kind) =>
    [kind, [1, 2, 3, 4].map((step) => affixOptions(kind, step).map((o) => `${o.bufId}:${o.min}-${o.max}`).join(' '))]))

  return { requests: { full: fullReq, minimal: minReq, dualHand: dualReq, equipSets: setsReq, situation: situationReq, damageMode: damageModeReq } satisfies Record<string, SimRequestV1>, caseFile, allyEffects, weaponAffixes }
}

test('契約樣本：與 __fixtures__/sim-contract-samples.json 一致（私有 repo 拿它驗 schema）', () => {
  const now = JSON.parse(JSON.stringify(contractSamples())) as unknown
  if (process.env.UPDATE_SIM_SAMPLES === '1') {
    fs.writeFileSync(SAMPLES_FILE, JSON.stringify(now, null, 2) + '\n')
    return
  }
  const frozen = JSON.parse(fs.readFileSync(SAMPLES_FILE, 'utf8')) as unknown
  assert.deepEqual(now, frozen,
    '請求或案例檔的形狀變了：確認私有 repo 的契約與讀法也跟著改，再用 UPDATE_SIM_SAMPLES=1 更新樣本（見本段開頭）')
})
