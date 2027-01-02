// PLAN-052-B A-1：級聯（reconcile）的驗收
//   npm test   →   node --test "src/**/*.test.ts"
//
// 每一則測試對應計畫書決策三那張表的一列。表上寫「換機甲（中甲→輕/重）→ 肩槽整列消失」，
// 這裡就要真的看到肩部武器被移除、而且 toast 講得出被移除了什麼。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Backpack, Component, ExSkill, LoadoutDraft, Mech, MechForm, Module, NeuralDrive, Pilot, PilotSkillDoc, Training, Weapon } from '../../types/index.ts'
import { INITIAL_SIM_STATE, isEmptyDraft, reconcile, simReduce, type LoadoutAction, type SimState } from './simReducer.ts'
import { buildWorld, buildContext, loadoutBudget, type LoadoutWorld } from '../../utils/loadoutRules.ts'
import { equipSetKeys } from '../../utils/forms.ts'
import { ArmorType, BackpackType, MechLicense, MechRestriction, WeaponEquipSlot, WeaponType, MechPartPosition, ModuleSlot, PartInterface } from '../../types/enums.ts'

// ─── fixtures ───────────────────────────────────────────────────────────────

const part = (weight: number, output?: number) =>
  ({ position: 'torso', durable: 0, armor: 0, firepower: 0, weight, output, interface: 'Ⅱ型接口' }) as never

const mech = (id: string, name: string, armorType: ArmorType): Mech => ({
  id, name, armorType, firepower: 0, armor: 0, evasion: 0, mobility: 0, weight: 825, output: 3375,
  parts: { torso: part(300, 3375), leftArm: part(175), rightArm: part(175), legs: part(175) },
  moduleFixedIds: [],
})

const 彌造者 = mech('mech_052', '彌造者', ArmorType.MEDIUM)
const 輕型機 = mech('mech_light', '輕型機', ArmorType.LIGHT)
const 重型機 = mech('mech_heavy', '重型機', ArmorType.HEAVY)
/** 第二台中甲：換機甲時「同機種換一台」用（執照一對一之後，跨機種那種換法會先被擋下） */
const 中甲機2 = mech('mech_053', '中甲機2', ArmorType.MEDIUM)

/** 部件混搭的來源（PLAN-052-G Phase D）：同為中甲、每個部位都更輕，換過去數值才動得到 */
const 輕量中甲: Mech = {
  ...mech('mech_lw', '輕量中甲', ArmorType.MEDIUM),
  weight: 525, output: 3000,
  parts: { torso: part(150, 3000), leftArm: part(125), rightArm: part(125), legs: part(125) },
}

const weapon = (over: Partial<Weapon> & Pick<Weapon, 'id' | 'name' | 'weight' | 'equipSlot'>): Weapon => ({
  type: WeaponType.Melee, kind: '刀劍', kindCoefficient: 1, attack: 0, accuracy: 0, critValue: 0,
  rangeType: 'manhattan', minRange: 1, maxRange: 1, ammoCount: 0, hitCount: 1, rarity: 'SS',
  mechRestriction: MechRestriction.NONE, isExclusive: false, triggerSlots: 3, effectSlots: 3, componentLimit: 4,
  fixedMod: { planName: '', maxLevel: 0, effects: [] },
  floatingMod: { planName: '', slots: 0, possibleEffects: [] }, skills: [], ...over,
} as Weapon)

const 群山之力 = weapon({ id: 'w_008', name: '群山之力', weight: 800, equipSlot: WeaponEquipSlot.DUAL_HAND })
const 藝術突襲 = weapon({ id: 'w_016', name: '藝術突襲', weight: 420, equipSlot: WeaponEquipSlot.SINGLE_HAND, type: WeaponType.Assault })
const 夜魘     = weapon({ id: 'w_017', name: '夜魘',     weight: 500, equipSlot: WeaponEquipSlot.SINGLE_HAND, type: WeaponType.Assault })
const 熔火     = weapon({ id: 'w_044', name: '熔火', weight: 1200, equipSlot: WeaponEquipSlot.SHOULDER, type: WeaponType.Heavy, mechRestriction: MechRestriction.MEDIUM_ONLY })
const 炬塔     = weapon({ id: 'w_049', name: '炬塔', weight: 1100, equipSlot: WeaponEquipSlot.BACK,     type: WeaponType.Heavy, mechRestriction: MechRestriction.MEDIUM_ONLY })

const backpack = (over: Partial<Backpack> & Pick<Backpack, 'id' | 'name' | 'weight'>): Backpack => ({
  type: BackpackType.HEAL, rarity: 'S', slot: WeaponEquipSlot.BACK, assemblableArmorType: [],
  repairAmount: 0, skillIds: [], ...over,
})
// ⚠ `skillIds` 決定出力加成（PLAN-043 Phase F 起鍵是技能族而非背包 id），拿掉就變空背包。
const 強襲者背包 = backpack({ id: '60101706', name: '強襲者背包', weight: 150, type: BackpackType.BACKUP_EQUIPMENT, skillIds: ['bpskill_強襲者驅動·增傷'] })
const 出力背包Ⅲ  = backpack({ id: '60100104', name: '出力背包Ⅲ', weight: 150, type: BackpackType.POWERADD, skillIds: ['bpskill_出力增幅@3'] })

/**
 * 神經驅動分區 fixture。`minSum` 階梯**逐機師不同**是本組測試的重點 ——
 * 兩位機師都有 γ1／γ2，但同一個 Lv 換出來的算力值不一樣，所以換機師時不能沿用舊 Lv。
 */
const drive = (name: string, minSums: number[]): NeuralDrive => ({
  name, icon: '', slots: [],
  levels: minSums.map((minSum, i) => ({
    level: i + 1, minSum, effect: '', skillName: `${name}能力${i + 1}`,
    skillIcon: '', iconLocal: '', effects: [], buffIds: [],
  })),
})

const 海莉絲: Pilot = { id: 'pilot_h', name: '海莉絲', license: MechLicense.MEDIUM } as Pilot
const 輕型機師: Pilot = { id: 'pilot_l', name: '小輕', license: MechLicense.LIGHT } as Pilot
/** 無形態的中型執照機師：測純結構級聯時用它，免得形態白名單搶先把武器擋掉 */
const 中型機師: Pilot = { id: 'pilot_m', name: '阿中', license: MechLicense.MEDIUM } as Pilot
/** 帶神經驅動的兩位機師（PLAN-052-I D-2）。γ 階梯刻意不同：ND甲 Lv3=7、ND乙 Lv3=13 */
const ND甲: Pilot = {
  id: 'pilot_nd_a', name: 'ND甲', license: MechLicense.MEDIUM,
  neuralDrive: [drive('γ1', [1, 4, 7, 10, 13, 16]), drive('γ2', [1, 4, 7, 10, 13, 16])],
} as Pilot
const ND乙: Pilot = {
  id: 'pilot_nd_b', name: 'ND乙', license: MechLicense.MEDIUM,
  neuralDrive: [drive('γ1', [4, 8, 13]), drive('α1', [2, 5])],
} as Pilot

// ─── 技能 fixture（PLAN-052-L D-3）──────────────────────────────────────────
//   一位機師的九筆技能裡混著兩種**選不動**的：職業單元（unitType '6'）與天生技能
//   （manual）。候選池規則見 `carriedSkills.ts`。

const skillDoc = (id: string, over: Partial<PilotSkillDoc> = {}): PilotSkillDoc => ({
  id, name: id.replace(/^skill_/, ''), type: '被動技能',
  description: '', icon: '', effects: [], buffIds: [], ...over,
})

const 職業單元 = skillDoc('skill_職業單元', { unitType: '6' })
/** 帶 `manual` 的一般技能。⚠ 它**是可選的** —— `manual` 記的是「這筆資料誰建的」，不是「天生」 */
const 手建技能 = skillDoc('skill_手建', { manual: true })
const 技能甲 = skillDoc('skill_甲')
const 技能乙 = skillDoc('skill_乙')
const 技能丙 = skillDoc('skill_丙')
const 技能丁 = skillDoc('skill_丁')
/** 別人的技能：換機師時要被掃掉的那一個 */
const 技能戊 = skillDoc('skill_戊')

const SKILLS: PilotSkillDoc[] = [職業單元, 手建技能, 技能甲, 技能乙, 技能丙, 技能丁, 技能戊]

/** 帶技能的機師（不動既有的機師 fixture —— 那幾位有各自的測試在依賴它們的形狀） */
const 技能機師: Pilot = {
  id: 'pilot_sk', name: '技能機師', license: MechLicense.MEDIUM,
  skills: [職業單元.id, 手建技能.id, 技能甲.id, 技能乙.id, 技能丙.id, 技能丁.id],
} as Pilot
const 技能機師2: Pilot = {
  id: 'pilot_sk2', name: '技能機師二號', license: MechLicense.MEDIUM,
  skills: [職業單元.id, 技能戊.id],
} as Pilot

const form = (id: string, name: string, order: number, allow: string[]): MechForm => ({
  id, pilotId: 海莉絲.id, name, order, description: '', independentLoadout: true,
  restrict: { kind: 'weaponType', allow },
} as MechForm)
const 先鋒形態 = form('form_h_先鋒', '先鋒形態', 1, [WeaponType.Melee, WeaponType.Sniper])
const 突擊形態 = form('form_h_突擊', '突擊形態', 2, [WeaponType.Assault])
/**
 * 第三個形態。`WeaponType.Heavy` 的值就是「戰術」（enums.ts）——
 * 而實測全庫 44 把戰術武器**只有 back 22 ＋ shoulder 22**，一把都上不了手部槽。
 * 這條資料事實是 052-F A-2 訂正 E-1 配對的理由：先鋒／突擊能裝的武器全在手部、
 * 背槽都空著 ⇒ 兩者都掛得上強襲者背包 ⇒ **出力同為 3675**，拿它們對帳測不出東西。
 */
const 戰術形態 = form('form_h_戰術', '戰術形態', 3, [WeaponType.Heavy])

// ─── 元件 fixture（PLAN-052-D Phase B）──────────────────────────────────────

const comp = (over: Partial<Component> & Pick<Component, 'id' | 'name' | 'componentType'>): Component => ({
  moduleSubtype: 1, probabilityLevel: 5, description: '', rarity: 'S',
  allowedWeaponTypes: [WeaponType.Sniper, WeaponType.Melee, WeaponType.Assault, WeaponType.Heavy],
  componentsWType: 'Normal',
  ...(over.componentType === 'Condition' ? { conditionType: 'always', condition: '' } : {}),
  ...over,
} as Component)

const 觸憑逸W = comp({ id: 'c_001', name: '觸元件W-憑逸', componentType: 'Condition', componentsWType: 'W' })
const 觸憑逸  = comp({ id: 'c_002', name: '觸元件-憑逸',  componentType: 'Condition' })
const 觸沉著  = comp({ id: 'c_003', name: '觸元件-沉著',  componentType: 'Condition' })
const 觸壓迫  = comp({ id: 'c_004', name: '觸元件-壓迫',  componentType: 'Condition' })
const 觸擊破  = comp({ id: 'c_005', name: '觸元件-擊破',  componentType: 'Condition' })
const 應戰慄  = comp({ id: 'c_101', name: '應元件-戰慄',  componentType: 'Function' })
const 應穿甲  = comp({ id: 'c_102', name: '應元件-穿甲',  componentType: 'Function' })
/** 警戒族實測限定「射擊」（7 筆部分限定之一） */
const 觸警戒  = comp({ id: 'c_006', name: '觸元件-警戒', componentType: 'Condition', allowedWeaponTypes: [WeaponType.Sniper] })

const COMPONENTS = [觸憑逸W, 觸憑逸, 觸沉著, 觸壓迫, 觸擊破, 應戰慄, 應穿甲, 觸警戒]

// ─── 模組 fixture（PLAN-052-G C-1）──────────────────────────────────────────
//   接口 ＝ f(quality, position)：S ⇒ ⅡⅡⅡⅡ／A ⇒ ⅠⅡⅡⅠ／B ⇒ 無接口（mechInterface.ts）

const ifacePart = (weight: number, iface: string, output?: number) =>
  ({ position: 'torso', durable: 0, armor: 0, firepower: 0, weight, output, interface: iface }) as never

/** A 品質中甲：軀幹與腿部 Ⅰ 型（只收 A 級模組），雙臂 Ⅱ 型 */
const A級中甲: Mech = {
  ...mech('mech_a', 'A級中甲', ArmorType.MEDIUM),
  parts: {
    torso:    ifacePart(300, PartInterface.TYPE_I, 3375),
    leftArm:  ifacePart(175, PartInterface.TYPE_II),
    rightArm: ifacePart(175, PartInterface.TYPE_II),
    legs:     ifacePart(175, PartInterface.TYPE_I),
  },
}

/** B 品質中甲：四格全空 ＝ **這台沒有模組接口**（不是「未建檔」） */
const B級中甲: Mech = {
  ...mech('mech_b', 'B級中甲', ArmorType.MEDIUM),
  parts: {
    torso:    ifacePart(300, '', 3375),
    leftArm:  ifacePart(175, ''),
    rightArm: ifacePart(175, ''),
    legs:     ifacePart(175, ''),
  },
}

const mod = (over: Partial<Module> & Pick<Module, 'id' | 'name' | 'rarity'>): Module => ({
  slot: ModuleSlot.UNIVERSAL, boundMechId: null, boundPart: null,
  dmg: 0, crit_rate: 0, critDmg: 0, acc_rate: 0, firepower_rate: 0, armor_rate: 0,
  crit_resist_rate: 0, output_bonus: 0, dodge_rate: 0, durable_rate: 0, dmg_resist_rate: 0,
  description: '',
  levels: [1, 2, 3, 4].map((level) => ({ level, dmg: level * 2 })) as never,
  ...over,
} as Module)

const 通用S = mod({ id: 'mod_4101', name: '通用S模組', rarity: 'S' })
const 通用S2 = mod({ id: 'mod_4103', name: '第二顆S模組', rarity: 'S' })
const 通用A = mod({ id: 'mod_4102', name: '通用A模組', rarity: 'A' })
/** 綁機甲的專屬模組：分享碼可能把它灌進來，但只有那台裝得上 */
const 破曉專屬 = mod({ id: 'mod_9001', name: '匯流樞紐', rarity: 'S', slot: ModuleSlot.EXCLUSIVE, boundMechId: 'mech_026' })

const MODULES = [通用S, 通用S2, 通用A, 破曉專屬]

const TORSO = { kind: 'module', position: MechPartPosition.TORSO } as const
const L_ARM = { kind: 'module', position: MechPartPosition.LEFT_ARM } as const
const LEGS  = { kind: 'module', position: MechPartPosition.LEGS } as const

const WORLD = buildWorld({
  pilots: [海莉絲, 輕型機師, 中型機師, ND甲, ND乙, 技能機師, 技能機師2],
  mechs: [彌造者, 輕型機, 重型機, 中甲機2, A級中甲, B級中甲, 輕量中甲],
  weapons: [群山之力, 藝術突襲, 夜魘, 熔火, 炬塔],
  backpacks: [強襲者背包, 出力背包Ⅲ],
  forms: [先鋒形態, 突擊形態, 戰術形態],
  components: COMPONENTS,
  modules: MODULES,
  pilotSkills: SKILLS,
})

/**
 * **技能庫尚未載入**的世界（PLAN-052-L D-3 的載入 gate）。
 *
 * ⚠ 這一份比元件／模組那兩個 gate 更容易踩到：`pilotSkills` **不在**
 *   `LOADOUT_STAGE_KEYS` 裡，所以「還沒載入」在頁面上是常態而不是開頁的一瞬間。
 */
const WORLD_NO_SKILLS = buildWorld({
  pilots: [海莉絲, 輕型機師, 中型機師, ND甲, ND乙, 技能機師, 技能機師2],
  mechs: [彌造者, 輕型機, 重型機, 中甲機2, A級中甲, B級中甲, 輕量中甲],
  weapons: [群山之力, 藝術突襲, 夜魘, 熔火, 炬塔],
  backpacks: [強襲者背包, 出力背包Ⅲ],
  forms: [先鋒形態, 突擊形態, 戰術形態],
  components: COMPONENTS,
  modules: MODULES,
  // ⚠ 缺欄位 ＝「這個集合根本沒進來」，不是「這個世界沒有技能」
})

/**
 * 元件與模組**尚未載入**的世界（PLAN-052-D 決策六 ／ PLAN-052-G 決策六）。
 * 分享碼／本機書架／雲端存檔都可能在這兩個集合到齊之前就把草稿灌進來。
 */
const WORLD_LOADING = buildWorld({
  pilots: [海莉絲, 輕型機師, 中型機師, ND甲, ND乙],
  mechs: [彌造者, 輕型機, 重型機, 中甲機2, A級中甲, B級中甲, 輕量中甲],
  weapons: [群山之力, 藝術突襲, 夜魘, 熔火, 炬塔],
  backpacks: [強襲者背包, 出力背包Ⅲ],
  forms: [先鋒形態, 突擊形態, 戰術形態],
})

/**
 * **forms 尚未載入**的世界（PLAN-052-F D-1 的載入 gate）。
 * 分享碼／localStorage 草稿／雲端存檔都可能在 forms 到齊之前就把草稿灌進來，
 * 而那一份草稿的鍵是 formId —— 沒有 forms 就認不得它們。
 */
const WORLD_NO_FORMS = buildWorld({
  pilots: [海莉絲, 輕型機師, 中型機師, ND甲, ND乙],
  mechs: [彌造者, 輕型機, 重型機, 中甲機2, A級中甲, B級中甲, 輕量中甲],
  weapons: [群山之力, 藝術突襲, 夜魘, 熔火, 炬塔],
  backpacks: [強襲者背包, 出力背包Ⅲ],
  forms: [],                     // ⚠ 空陣列 ＝「這個集合根本沒進來」，不是「這個世界沒有形態」
  components: COMPONENTS,
  modules: MODULES,
})

/**
 * **mechs 尚未載入**的世界（PLAN-052-G Phase D 的載入 gate）。
 * 部件混搭記的是「部位 → 來源機甲 id」，集合沒到齊時每一格都會「查不到」——
 * 照著「查不到就刪」做，症狀是貼一次分享碼、混搭的部件就被靜默清空一次。
 */
const WORLD_NO_MECHS = buildWorld({
  pilots: [海莉絲, 輕型機師, 中型機師, ND甲, ND乙],
  mechs: [],                     // ⚠ 空陣列 ＝「這個集合根本沒進來」
  weapons: [群山之力, 藝術突襲, 夜魘, 熔火, 炬塔],
  backpacks: [強襲者背包, 出力背包Ⅲ],
  forms: [先鋒形態, 突擊形態, 戰術形態],
  components: COMPONENTS,
  modules: MODULES,
})

const HAND_L = { bank: 'main', slot: WeaponEquipSlot.SINGLE_HAND, side: 'left' } as const
const HAND_R = { bank: 'main', slot: WeaponEquipSlot.SINGLE_HAND, side: 'right' } as const
const DUAL   = { bank: 'main', slot: WeaponEquipSlot.DUAL_HAND } as const
const BKUP_L = { bank: 'backup', slot: WeaponEquipSlot.SINGLE_HAND, side: 'left' } as const
const SHO_L  = { bank: 'main', slot: WeaponEquipSlot.SHOULDER, side: 'left' } as const
const BACK   = { bank: 'main', slot: WeaponEquipSlot.BACK } as const

/** 依序派發一串動作，回傳最終狀態。每一步都真的走 reducer —— 這裡測的就是「連著做」。 */
const run = (...actions: Parameters<typeof simReduce>[1][]): SimState =>
  actions.reduce<SimState>((s, a) => simReduce(s, a, WORLD), INITIAL_SIM_STATE)

const setOf = (s: SimState, key = s.draft.activeSetKey) => s.draft.sets[key] ?? { mounts: [] }
const names = (s: SimState) => (s.notice?.removed ?? []).map((r) => r.name)

// ─── 基本流程 ───────────────────────────────────────────────────────────────

test('選機師 → 選機甲 → 裝武器：一路走下來沒有任何級聯回饋（沒事就不跳 toast）', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id },
  )
  assert.equal(setOf(s).mounts.length, 1)
  assert.equal(s.notice, null)
})

test('分頁鍵一律取自 equipSetKeys()：海莉絲有 3 個獨立配裝分頁，預設落在第一個', () => {
  const s = run({ type: 'selectPilot', pilotId: 海莉絲.id })
  assert.deepEqual(
    equipSetKeys(海莉絲.id, [突擊形態, 戰術形態, 先鋒形態]),
    [先鋒形態.id, 突擊形態.id, 戰術形態.id],
    '順序由 order 決定，不是由傳入順序或寫入順序決定',
  )
  assert.equal(s.draft.activeSetKey, 先鋒形態.id)
})

test('換機師會讓舊 formId 分頁整批失效（不是留著一個點不到的孤兒分頁）', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id },
    { type: 'selectPilot', pilotId: 輕型機師.id },
  )
  assert.equal(s.draft.activeSetKey, 'default')
  assert.deepEqual(Object.keys(s.draft.sets), [])
})

// ─── 決策三那張表 ───────────────────────────────────────────────────────────

test('換機師（執照容不下）→ 機甲移除 → 連帶 mounts 與背包', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id },
    { type: 'selectPilot', pilotId: 輕型機師.id },
  )
  assert.equal(s.draft.mechId, undefined)
  assert.ok(names(s).includes('彌造者'))
  assert.match(s.notice!.removed[0].why, /輕型執照/)
})

// ⚠ 執照與裝甲一對一（2026-08-25）之後，一位機師換不到別的機種，而槽位形狀是 armorType 的函式，
//   所以「換機甲→肩槽整列消失」在 reducer 層已經走不到了：跨機種的那一步會先被執照擋下。
//   槽位縮水本身仍有覆蓋 —— loadoutRules.test「非中甲沒有肩槽 → NO_SLOT」與下面的換背包那則。
test('換機甲跨機種（中甲→輕型）→ 執照擋下，整台連同該套裝備退回', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 中型機師.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipWeapon', ref: SHO_L, weaponId: 熔火.id },
    { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id },
    { type: 'selectMech', mechId: 輕型機.id },
  )
  assert.equal(s.draft.mechId, undefined)
  assert.deepEqual(names(s), ['輕型機'])
  assert.match(s.notice!.removed[0].why, /中型執照/)
  assert.equal(setOf(s).mounts.length, 0)
})

test('換機甲不清空其餘裝備：「試試看換一台」不該每次都要重配一輪', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 中型機師.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id },
    { type: 'equipBackpack', backpackId: 出力背包Ⅲ.id },
    { type: 'selectMech', mechId: 中甲機2.id },        // 同機種換一台 —— 執照擋不住的那種換法
  )
  assert.equal(s.draft.mechId, 中甲機2.id)
  assert.equal(setOf(s).mounts.length, 1)
  assert.equal(setOf(s).backpackId, 出力背包Ⅲ.id)
})

test('換背包（強襲者→一般）→ 備用槽消失 → 兩格武器移除 ＋ 出力變化寫進 toast', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'setActiveSet', key: 突擊形態.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipBackpack', backpackId: 強襲者背包.id },
    { type: 'equipWeapon', ref: BKUP_L, weaponId: 藝術突襲.id },
    { type: 'equipWeapon', ref: { bank: 'backup', slot: WeaponEquipSlot.SINGLE_HAND, side: 'right' }, weaponId: 夜魘.id },
    { type: 'equipBackpack', backpackId: 出力背包Ⅲ.id },
  )
  assert.deepEqual(names(s).sort(), ['夜魘', '藝術突襲'])
  // 強襲者 +300、出力背包Ⅲ +300 → 這一則的 note 只有在數字真的變了才出現
  assert.equal(setOf(s).mounts.length, 0)
})

test('裝背部武器 → 背包自動卸下（背槽擇一），且 toast 可 [復原]', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'setActiveSet', key: 突擊形態.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipBackpack', backpackId: 出力背包Ⅲ.id },
    { type: 'equipWeapon', ref: BACK, weaponId: 炬塔.id },
  )
  assert.equal(setOf(s).backpackId, undefined)
  assert.ok(names(s).includes('出力背包Ⅲ'))
  assert.equal(s.notice!.undoable, true)
  // 背包 +300 出力沒了 —— 這是玩家最容易漏看的一件事，所以與移除項並列
  assert.ok(s.notice!.notes.some((n) => n.includes('可用出力') && n.includes('-300')))
})

test('[復原] 還原整批，而不是逐件', () => {
  const before = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'setActiveSet', key: 突擊形態.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipBackpack', backpackId: 強襲者背包.id },
    { type: 'equipWeapon', ref: BKUP_L, weaponId: 藝術突襲.id },
  )
  const after = simReduce(before, { type: 'equipBackpack', backpackId: 出力背包Ⅲ.id }, WORLD)
  assert.equal((after.draft.sets[突擊形態.id]?.mounts ?? []).length, 0)
  const undone = simReduce(after, { type: 'undo' }, WORLD)
  assert.deepEqual(undone.draft, before.draft)
  assert.equal(undone.undo, null)          // 復原不可再被復原
})

test('裝雙手武器 → 兩隻手都被取代；再裝單手 → 雙手武器被取代', () => {
  const a = run(
    { type: 'selectPilot', pilotId: 中型機師.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipWeapon', ref: HAND_L, weaponId: 藝術突襲.id },
    { type: 'equipWeapon', ref: HAND_R, weaponId: 夜魘.id },
  )
  assert.equal(setOf(a).mounts.length, 2)

  const b = simReduce(a, { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id }, WORLD)
  assert.equal(setOf(b).mounts.length, 1)
  assert.equal(setOf(b).mounts[0].slot, WeaponEquipSlot.DUAL_HAND)
  assert.deepEqual(names(b).sort(), ['夜魘', '藝術突襲'])

  const c = simReduce(b, { type: 'equipWeapon', ref: HAND_L, weaponId: 藝術突襲.id }, WORLD)
  assert.equal(setOf(c).mounts.length, 1)
  assert.deepEqual(names(c), ['群山之力'])
})

// ─── 超重：不自動卸、不阻擋 ─────────────────────────────────────────────────

test('超重不自動移除任何東西（決策三：擋了就會把人卡在既不能改也不能存的死狀態）', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 中型機師.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipWeapon', ref: SHO_L, weaponId: 熔火.id },
    { type: 'equipWeapon', ref: { bank: 'main', slot: WeaponEquipSlot.SHOULDER, side: 'right' }, weaponId: 熔火.id },
    { type: 'equipWeapon', ref: BACK, weaponId: 炬塔.id },
  )
  const ctx = buildContext(s.draft, s.draft.activeSetKey, WORLD)
  assert.equal(loadoutBudget(ctx).over, true)
  assert.equal(setOf(s).mounts.length, 3)
})

test('[自動卸至符合] 由重到輕卸，且每一步重算（手部取較重組會讓一次算完的版本卸不夠）', () => {
  const over = run(
    { type: 'selectPilot', pilotId: 中型機師.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipWeapon', ref: SHO_L, weaponId: 熔火.id },
    { type: 'equipWeapon', ref: { bank: 'main', slot: WeaponEquipSlot.SHOULDER, side: 'right' }, weaponId: 熔火.id },
    { type: 'equipWeapon', ref: BACK, weaponId: 炬塔.id },
  )
  assert.equal(loadoutBudget(buildContext(over.draft, over.draft.activeSetKey, WORLD)).over, true)
  const fixed = simReduce(over, { type: 'autoUnloadToFit' }, WORLD)
  const ctx = buildContext(fixed.draft, fixed.draft.activeSetKey, WORLD)
  assert.equal(loadoutBudget(ctx).over, false)
  assert.ok(fixed.notice!.removed.some((r) => r.why === '自動卸至符合出力'))
})

// ─── reconcile 本身 ─────────────────────────────────────────────────────────

test('reconcile 對合法草稿是恆等的（不會每次 render 都製造一則假 toast）', () => {
  const draft = {
    pilotId: 海莉絲.id, mechId: 彌造者.id, activeSetKey: 先鋒形態.id,
    sets: { [先鋒形態.id]: { mounts: [{ weaponId: 群山之力.id, bank: 'main' as const, slot: WeaponEquipSlot.DUAL_HAND }] } },
  }
  const { draft: after, removed } = reconcile(draft, WORLD)
  assert.deepEqual(removed, [])
  assert.deepEqual(after, draft)
})

test('reconcile 掃得掉指向已刪除資料的裝備（改版下架一把武器不該讓整頁壞掉）', () => {
  const draft = {
    pilotId: 海莉絲.id, mechId: 彌造者.id, activeSetKey: 先鋒形態.id,
    sets: { [先鋒形態.id]: { mounts: [{ weaponId: 'w_不存在', bank: 'main' as const, slot: WeaponEquipSlot.DUAL_HAND }] } },
  }
  const { draft: after, removed } = reconcile(draft, WORLD)
  assert.equal(after.sets[先鋒形態.id].mounts.length, 0)
  assert.match(removed[0].why, /已不存在/)
})

test('loadDraft（舊存檔／分享碼）一樣要過 reconcile，不合法的部分會被掃掉', () => {
  const s = simReduce(INITIAL_SIM_STATE, {
    type: 'loadDraft',
    draft: {
      pilotId: 輕型機師.id, mechId: 重型機.id, activeSetKey: 'default',
      sets: { default: { mounts: [{ weaponId: 炬塔.id, bank: 'main', slot: WeaponEquipSlot.BACK }] } },
    },
  }, WORLD)
  assert.equal(s.draft.mechId, undefined)          // 輕型執照駕駛不了重型機甲
  assert.equal(s.notice!.undoable, false)          // 手上本來是空的，沒有東西可以復原
})

test('loadDraft 蓋掉配到一半的草稿時可以復原，而且提示不會自己消失（PLAN-052-H A-5）', () => {
  const mine = simReduce(INITIAL_SIM_STATE, { type: 'selectPilot', pilotId: 輕型機師.id }, WORLD)
  const incoming = { pilotId: 海莉絲.id, mechId: 彌造者.id, activeSetKey: 先鋒形態.id, sets: {} }
  const loaded = simReduce(mine, { type: 'loadDraft', draft: incoming }, WORLD)
  assert.equal(loaded.draft.pilotId, 海莉絲.id)
  assert.equal(loaded.notice?.undoable, true, '沒有 [復原] ⇒ 沒存過的草稿就此消失')
  assert.equal(loaded.notice?.sticky, true)
  assert.deepEqual(simReduce(loaded, { type: 'undo' }, WORLD).draft, mine.draft)
})

test('loadDraft 載入同一套時不跳提示（重新整理、再點一次同一個連結）', () => {
  const once = simReduce(INITIAL_SIM_STATE, {
    type: 'loadDraft', draft: { pilotId: 海莉絲.id, mechId: 彌造者.id, activeSetKey: 先鋒形態.id, sets: {} },
  }, WORLD)
  const twice = simReduce(once, { type: 'loadDraft', draft: once.draft }, WORLD)
  assert.equal(twice.notice, null)
})

// ─── 算力配置 ndLevels（PLAN-052-I D-2）──────────────────────────────────────

const ndDraft = (pilotId: string, ndLevels?: Record<string, number>) => ({
  pilotId, mechId: 彌造者.id, activeSetKey: 'default', sets: {},
  ...(ndLevels ? { ndLevels } : {}),
})

test('ndLevels：合法配置原封不動，且不生出任何 removed', () => {
  const draft = ndDraft(ND甲.id, { 'γ1': 3, 'γ2': 4 })   // 7 + 10 = 17 ≤ 23
  const { draft: after, removed } = reconcile(draft, WORLD)
  assert.deepEqual(removed, [])
  assert.deepEqual(after.ndLevels, { 'γ1': 3, 'γ2': 4 })
})

test('ndLevels：不屬於這位機師的分區鍵會被掃掉（換機師的殘留）', () => {
  const { draft } = reconcile(ndDraft(ND乙.id, { 'γ1': 2, 'γ2': 5, 'β9': 1 }), WORLD)
  // γ2 / β9 不在 ND乙 身上 → 丟掉。**沒被提到的分區（α1）不會被補成 0**：
  // 那是「未設定」，讀取端一律 `{ ...defaultNdLevels(), ...ndLevels }` 疊上去，
  // 補 0 等於把一個玩家沒下過的「全關」決定寫死進草稿。
  assert.deepEqual(draft.ndLevels, { 'γ1': 2 })
})

test('ndLevels：Lv 超出該區級數會被 clamp，不會留下一個查無此級的數字', () => {
  const { draft } = reconcile(ndDraft(ND乙.id, { 'γ1': 99 }), WORLD)
  assert.deepEqual(draft.ndLevels, { 'γ1': 3 })
})

test('ndLevels：α／β 那一鍵一律掃掉（PLAN-052-M 起鎖死滿級、不開放調整）', () => {
  // ⚠ 這會改寫舊分享碼的語意：帶著 α 的舊碼貼進來之後 α 回到滿級。
  //   那是刻意的 —— 鎖死之後玩家自己再也改不回來，留著它等於製造一個
  //   「面板上看得到、誰都動不了」的狀態。丟掉之後 defaultNdLevels() 給滿級。
  const { draft } = reconcile(ndDraft(ND乙.id, { 'γ1': 2, 'α1': 1 }), WORLD)
  assert.deepEqual(draft.ndLevels, { 'γ1': 2 })

  // 整份只有 α 時 → 沒有東西留下 ⇒ 欄位本身不存在（同「未設定」）
  const { draft: onlyAlpha } = reconcile(ndDraft(ND乙.id, { 'α1': 1 }), WORLD)
  assert.equal('ndLevels' in onlyAlpha, false)
})

test('ndLevels：γ 合計超過上限 → 整份退場，回到「未設定」而不是被砍一半', () => {
  // γ1 Lv6 = 16、γ2 Lv6 = 16 → 合計 32 > 23
  const { draft } = reconcile(ndDraft(ND甲.id, { 'γ1': 6, 'γ2': 6 }), WORLD)
  assert.equal('ndLevels' in draft, false)
})

test('ndLevels：未設定時欄位不存在（不是 undefined —— 三態撞上 stripUndefined 會清不掉）', () => {
  const { draft } = reconcile(ndDraft(ND甲.id), WORLD)
  assert.equal('ndLevels' in draft, false)
  // 沒有機師時同樣整份退場
  const { draft: noPilot } = reconcile({ activeSetKey: 'default', sets: {}, ndLevels: { 'γ1': 3 } }, WORLD)
  assert.equal('ndLevels' in noPilot, false)
})

test('換機師時算力重置：兩位機師都有 γ1，但 Lv3 的算力值不同，不得沿用', () => {
  const a = simReduce(INITIAL_SIM_STATE, { type: 'selectPilot', pilotId: ND甲.id }, WORLD)
  const withNd = simReduce(a, { type: 'setNdLevels', levels: { 'γ1': 3, 'γ2': 2 } }, WORLD)
  assert.deepEqual(withNd.draft.ndLevels, { 'γ1': 3, 'γ2': 2 })

  const b = simReduce(withNd, { type: 'selectPilot', pilotId: ND乙.id }, WORLD)
  assert.equal('ndLevels' in b.draft, false)
})

test('setNdLevels：不動裝備、不跳 toast，且同一份配置重送是恆等的', () => {
  const base = simReduce(INITIAL_SIM_STATE, { type: 'selectPilot', pilotId: ND甲.id }, WORLD)
  const s1 = simReduce(base, { type: 'setNdLevels', levels: { 'γ1': 2, 'γ2': 2 } }, WORLD)
  assert.equal(s1.notice, null)
  const s2 = simReduce(s1, { type: 'setNdLevels', levels: { 'γ1': 2, 'γ2': 2 } }, WORLD)
  assert.equal(s2, s1)
})

// ─── 方案名稱 name（PLAN-052-I E-1）────────────────────────────────────────────

test('setName：寫入時就清洗（換行折成空白、前後空白 trim），不留給渲染端', () => {
  const s = simReduce(INITIAL_SIM_STATE, { type: 'setName', name: '  星芒\n雙持流  ' }, WORLD)
  assert.equal(s.draft.name, '星芒 雙持流')
  assert.equal(s.notice, null)      // 命名不跳 toast
})

test('setName：清成空 → 欄位不存在（不是空字串）', () => {
  const named = simReduce(INITIAL_SIM_STATE, { type: 'setName', name: '甲案' }, WORLD)
  assert.equal(named.draft.name, '甲案')
  const cleared = simReduce(named, { type: 'setName', name: '   ' }, WORLD)
  assert.equal('name' in cleared.draft, false)
})

test('setName：同一個清洗結果重送是恆等的（每一鍵都新建 draft 會一直寫 localStorage）', () => {
  const a = simReduce(INITIAL_SIM_STATE, { type: 'setName', name: '甲案' }, WORLD)
  const b = simReduce(a, { type: 'setName', name: '甲案 ' }, WORLD)   // 清洗後同字
  assert.equal(b, a)
})

test('reconcile：外部來源（分享碼／localStorage 手改）的髒名稱一樣要被清掉', () => {
  const { draft } = reconcile({
    pilotId: 海莉絲.id, mechId: 彌造者.id, activeSetKey: 先鋒形態.id, sets: {},
    name: '換行\n進來的\t名字',
  }, WORLD)
  assert.equal(draft.name, '換行 進來的 名字')

  const { draft: blank } = reconcile({
    pilotId: 海莉絲.id, mechId: 彌造者.id, activeSetKey: 先鋒形態.id, sets: {}, name: '   ',
  }, WORLD)
  assert.equal('name' in blank, false)
})

test('reconcile：乾淨名稱不觸發改寫（合法草稿必須是恆等的）', () => {
  const draft = {
    pilotId: 海莉絲.id, mechId: 彌造者.id, activeSetKey: 先鋒形態.id,
    sets: { [先鋒形態.id]: { mounts: [] } }, name: '乾淨名稱',
  }
  const { draft: after } = reconcile(draft, WORLD)
  assert.deepEqual(after, draft)
})


// ─── 元件（PLAN-052-D Phase B）──────────────────────────────────────────────

/** 走到「已選機師機甲、雙手裝了群山之力」的起點 */
const armed = () => run(
  { type: 'selectPilot', pilotId: 中型機師.id },
  { type: 'selectMech', mechId: 彌造者.id },
  { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id },
)
const setupOf = (s: SimState, i = 0) => setOf(s).mounts[i]?.setup

test('B-1：裝上一顆觸元件，落在 triggerComponentIds', () => {
  const s = simReduce(armed(), { type: 'equipComponent', ref: DUAL, componentId: 觸沉著.id }, WORLD)
  assert.deepEqual(setupOf(s)?.triggerComponentIds, [觸沉著.id])
  assert.equal(setupOf(s)?.effectComponentIds, undefined, '空的那一條不留空陣列')
  // 沒有任何東西被移除 ⇒ 不跳 toast（沿用既有設計：每個動作都跳就等於沒有提示）。
  // 那顆元件就在面板上，看得見；與裝上武器、改算力、改名同一條理由。
  assert.equal(s.notice, null)
})

test('B-1：應元件落在 effectComponentIds（兩條清單分開）', () => {
  const s = simReduce(armed(), { type: 'equipComponent', ref: DUAL, componentId: 應戰慄.id }, WORLD)
  assert.deepEqual(setupOf(s)?.effectComponentIds, [應戰慄.id])
  assert.equal(setupOf(s)?.triggerComponentIds, undefined)
})

test('B-1：空格裝不了元件（元件掛在武器上，不是掛在格子上）', () => {
  const before = armed()
  const after = simReduce(before, { type: 'equipComponent', ref: SHO_L, componentId: 觸沉著.id }, WORLD)
  assert.equal(after, before, '狀態原樣回傳，不產生 notice')
})

test('B-1：重複裝同一顆不動作（不是裝兩份，也不是報錯）', () => {
  const s1 = simReduce(armed(), { type: 'equipComponent', ref: DUAL, componentId: 觸沉著.id }, WORLD)
  const s2 = simReduce(s1, { type: 'equipComponent', ref: DUAL, componentId: 觸沉著.id }, WORLD)
  assert.equal(s2, s1)
})

test('B-1：卸下最後一顆之後，setup 欄位整個消失（不留 {} 也不留空陣列）', () => {
  const s1 = simReduce(armed(), { type: 'equipComponent', ref: DUAL, componentId: 觸沉著.id }, WORLD)
  const s2 = simReduce(s1, { type: 'unequipComponent', ref: DUAL, componentId: 觸沉著.id }, WORLD)
  assert.equal(setupOf(s2), undefined)
  assert.equal(s2.notice, null, '卸下是玩家主動且看得見的動作，不需要 toast')
})

test('B-1：卸下沒裝的元件不動作', () => {
  const before = armed()
  assert.equal(simReduce(before, { type: 'unequipComponent', ref: DUAL, componentId: 觸沉著.id }, WORLD), before)
})

test('B-1：解法按鈕派來的 unequipComponent 走的是同一條路（形狀與 ResolutionAction 一致）', () => {
  // 同族已滿時 canEquipComponent 給的 action，直接餵給 reducer 要能生效
  const s1 = simReduce(armed(), { type: 'equipComponent', ref: DUAL, componentId: 觸憑逸W.id }, WORLD)
  const s2 = simReduce(s1, { type: 'unequipComponent', ref: DUAL, componentId: 觸憑逸W.id }, WORLD)
  assert.equal(setupOf(s2), undefined)
})

test('B-2：換掉武器，元件跟著清空（placeWeapon 不帶 setup）', () => {
  const s1 = simReduce(armed(), { type: 'equipComponent', ref: DUAL, componentId: 觸沉著.id }, WORLD)
  const s2 = simReduce(s1, { type: 'equipWeapon', ref: HAND_L, weaponId: 藝術突襲.id }, WORLD)
  // 雙手武器被單手擠掉 ⇒ 那筆 mount 連同 setup 一起消失
  assert.equal(setOf(s2).mounts.length, 1)
  assert.equal(setupOf(s2), undefined)
  assert.ok(names(s2).includes('群山之力'), 'toast 說得出被取代的是哪一把')
})

test('B-2：換機甲讓武器整批失效時，元件跟著走（不需要第二條級聯）', () => {
  const s1 = run(
    { type: 'selectPilot', pilotId: 中型機師.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipWeapon', ref: SHO_L, weaponId: 熔火.id },
  )
  const s2 = simReduce(s1, { type: 'equipComponent', ref: SHO_L, componentId: 觸沉著.id }, WORLD)
  assert.deepEqual(setupOf(s2)?.triggerComponentIds, [觸沉著.id])
  // 中甲限定的熔火在輕型機上裝不了 —— 但中型執照開不了輕型機，改用 reconcile 直接驗
  const moved = reconcile({ ...s2.draft, mechId: 輕型機.id }, WORLD)
  assert.equal(moved.draft.sets[s2.draft.activeSetKey]?.mounts.length ?? 0, 0)
})

test('B-2 ⚠ 最危險的一條：components 尚未載入時，元件原樣保留', () => {
  // 分享碼／本機書架／雲端存檔都可能比集合早到。照抄武器那套「查不到就刪」，
  // 症狀是貼一次分享碼、元件就被靜默清空一次，而且連 toast 都不會跳。
  const draft = {
    pilotId: 中型機師.id, mechId: 彌造者.id, activeSetKey: 'default',
    sets: { default: { mounts: [{
      weaponId: 群山之力.id, bank: 'main' as const, slot: WeaponEquipSlot.DUAL_HAND,
      setup: { triggerComponentIds: [觸沉著.id, 觸壓迫.id], effectComponentIds: [應戰慄.id] },
    }] } },
  }
  const { draft: out, removed } = reconcile(draft, WORLD_LOADING)
  assert.deepEqual(out.sets.default.mounts[0].setup?.triggerComponentIds, [觸沉著.id, 觸壓迫.id])
  assert.deepEqual(out.sets.default.mounts[0].setup?.effectComponentIds, [應戰慄.id])
  assert.deepEqual(removed, [], '一句話都不該說 —— 它根本沒有資格判斷')
})

test('B-2：載入完成後同一份草稿會被正常驗證（證明上一則不是因為規則沒接上）', () => {
  const draft = {
    pilotId: 中型機師.id, mechId: 彌造者.id, activeSetKey: 'default',
    sets: { default: { mounts: [{
      weaponId: 群山之力.id, bank: 'main' as const, slot: WeaponEquipSlot.DUAL_HAND,
      setup: { triggerComponentIds: [觸憑逸W.id, 觸憑逸.id] },   // 同族兩顆
    }] } },
  }
  const { draft: out, removed } = reconcile(draft, WORLD)
  assert.deepEqual(out.sets.default.mounts[0].setup?.triggerComponentIds, [觸憑逸W.id], '第一顆留下')
  assert.equal(removed.length, 1)
  assert.equal(removed[0].kind, 'component')
  assert.equal(removed[0].name, '觸元件-憑逸')
})

test('B-2：元件 doc 不存在（後台刪了）⇒ 移除並說得出來', () => {
  const draft = {
    pilotId: 中型機師.id, mechId: 彌造者.id, activeSetKey: 'default',
    sets: { default: { mounts: [{
      weaponId: 群山之力.id, bank: 'main' as const, slot: WeaponEquipSlot.DUAL_HAND,
      setup: { triggerComponentIds: ['c_已刪除'] },
    }] } },
  }
  const { draft: out, removed } = reconcile(draft, WORLD)
  assert.equal(out.sets.default.mounts[0].setup, undefined)
  assert.equal(removed[0].why, '元件資料已不存在')
  assert.equal(removed[0].name, 'c_已刪除', '查不到就退回 id，讓斷鏈被看見')
})

test('B-2：壞掉的外部來源把同一顆掛兩次 ⇒ 留一顆並報出重複', () => {
  const draft = {
    pilotId: 中型機師.id, mechId: 彌造者.id, activeSetKey: 'default',
    sets: { default: { mounts: [{
      weaponId: 群山之力.id, bank: 'main' as const, slot: WeaponEquipSlot.DUAL_HAND,
      setup: { triggerComponentIds: [觸沉著.id, 觸沉著.id] },
    }] } },
  }
  const { draft: out, removed } = reconcile(draft, WORLD)
  assert.deepEqual(out.sets.default.mounts[0].setup?.triggerComponentIds, [觸沉著.id])
  assert.match(removed[0].why, /重複/)
})

test('B-2：超量的 setup（外部來源帶 5 顆）截到 componentLimit，且逐顆說明', () => {
  const draft = {
    pilotId: 中型機師.id, mechId: 彌造者.id, activeSetKey: 'default',
    sets: { default: { mounts: [{
      weaponId: 群山之力.id, bank: 'main' as const, slot: WeaponEquipSlot.DUAL_HAND,
      setup: {
        triggerComponentIds: [觸沉著.id, 觸壓迫.id, 觸擊破.id],
        effectComponentIds: [應戰慄.id, 應穿甲.id],
      },
    }] } },
  }
  const { draft: out, removed } = reconcile(draft, WORLD)
  const setup = out.sets.default.mounts[0].setup!
  assert.equal((setup.triggerComponentIds?.length ?? 0) + (setup.effectComponentIds?.length ?? 0), 4)
  assert.equal(removed.length, 1)
  assert.equal(removed[0].name, '應元件-穿甲', '超出的是最後一顆')
})

// ─── 武器種類不合的元件：早就裝著的留下並說明，新裝的擋掉 ─────────────────────
//   站上以前只看武器大類，放行過遊戲裡裝不上的組合；那些分享碼與草稿還在外面。

/** 〈觸元件-壓迫〉S 級的官方編號：導彈裝不上 */
const 官方壓迫 = comp({ id: 'c_143', name: '觸元件-壓迫', componentType: 'Condition', gameRef: { weaponEntryId: 1143 } })
const 官方增幅 = comp({ id: 'c_243', name: '應元件-增幅', componentType: 'Function', gameRef: { weaponEntryId: 2143 } })
const 導彈 = weapon({ id: 'w_201', name: '導彈甲', weight: 100, equipSlot: WeaponEquipSlot.SHOULDER, type: WeaponType.Heavy, kind: '導彈' })
const 種類世界 = {
  ...WORLD,
  weapons: new Map([...WORLD.weapons, [導彈.id, 導彈]]),
  components: new Map([...WORLD.components, [官方壓迫.id, 官方壓迫], [官方增幅.id, 官方增幅]]),
}
/** 左肩導彈，帶著一顆遊戲裡裝不上的觸元件與一顆裝得上的應元件 */
const 舊配裝 = () => ({
  pilotId: 中型機師.id, mechId: 彌造者.id, activeSetKey: 'default',
  sets: { default: { mounts: [{
    weaponId: 導彈.id, bank: 'main' as const, slot: WeaponEquipSlot.SHOULDER, side: 'left' as const,
    setup: { triggerComponentIds: [官方壓迫.id], effectComponentIds: [官方增幅.id] },
  }] } },
})
const 載入舊配裝 = () => simReduce(INITIAL_SIM_STATE, { type: 'loadDraft', draft: 舊配裝() }, 種類世界)

test('B-2：載入的配裝帶著武器種類不合的元件 ⇒ 兩顆都留著，提示說得出是哪一顆、在哪一把', () => {
  const s = 載入舊配裝()
  assert.deepEqual(setupOf(s), 舊配裝().sets.default.mounts[0].setup)
  assert.deepEqual(s.notice?.removed, [], '沒有東西被拿掉')
  assert.match(s.notice!.notes[0], /1 顆元件.*左肩 導彈甲的觸元件-壓迫/)
  // 同一套再載一次（重新整理、再點一次連結）不重複打擾
  assert.equal(simReduce(s, { type: 'loadDraft', draft: s.draft }, 種類世界).notice, null)
})

test('B-2：蓋掉原本那一套時，提示同時有「裝不上」與「復原」兩句', () => {
  const s = simReduce(armed(), { type: 'loadDraft', draft: 舊配裝() }, 種類世界)
  assert.equal(s.notice?.notes.length, 2)
  assert.match(s.notice!.notes[0], /觸元件-壓迫/)
  assert.match(s.notice!.notes[1], /復原/)
})

test('B-2：換別的東西時，武器種類不合的元件不會默默消失；卸下只拿掉指定的那一顆', () => {
  const s = [
    { type: 'equipWeapon' as const, ref: HAND_L, weaponId: 藝術突襲.id },
    { type: 'equipBackpack' as const, backpackId: 強襲者背包.id },
    { type: 'setNdLevels' as const, levels: {} },
    { type: 'unequip' as const, ref: HAND_L },
  ].reduce((acc, a) => simReduce(acc, a, 種類世界), 載入舊配裝())
  const 肩 = () => setOf(s).mounts.find((m) => m.weaponId === 導彈.id)?.setup
  assert.deepEqual(肩(), 舊配裝().sets.default.mounts[0].setup)

  const off = simReduce(s, { type: 'unequipComponent', ref: SHO_L, componentId: 官方壓迫.id }, 種類世界)
  assert.deepEqual(setOf(off).mounts.find((m) => m.weaponId === 導彈.id)?.setup, { effectComponentIds: [官方增幅.id] })
})

test('B-2：武器種類不合的元件裝不上去，提示寫出原因', () => {
  const s0 = simReduce(載入舊配裝(), { type: 'unequipComponent', ref: SHO_L, componentId: 官方壓迫.id }, 種類世界)
  const s1 = simReduce(s0, { type: 'equipComponent', ref: SHO_L, componentId: 官方壓迫.id }, 種類世界)
  assert.deepEqual(s1.draft, s0.draft)
  assert.match(s1.notice!.notes[0], /不可裝在.*導彈.*導彈甲是導彈/)
  // 退回大類的那一種也一樣：警戒限定「射擊」，藝術突襲是「突擊」
  const s2 = simReduce(run(
    { type: 'selectPilot', pilotId: 中型機師.id }, { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipWeapon', ref: HAND_L, weaponId: 藝術突襲.id },
  ), { type: 'equipComponent', ref: HAND_L, componentId: 觸警戒.id }, WORLD)
  assert.equal(setupOf(s2), undefined)
  assert.match(s2.notice!.notes[0], /僅限射擊武器.*藝術突襲/)
})

test('B-2：留著的那一顆仍然佔格、也照樣和同族互斥（不是免檢）', () => {
  const draft = 舊配裝()
  const 壓迫A = comp({ id: 'c_142', name: '觸元件-壓迫', componentType: 'Condition', rarity: 'A', gameRef: { weaponEntryId: 1143 } })
  draft.sets.default.mounts[0].setup.triggerComponentIds = [官方壓迫.id, 壓迫A.id]
  const world = { ...種類世界, components: new Map([...種類世界.components, [壓迫A.id, 壓迫A]]) }
  const { draft: out, removed } = reconcile(draft, world)
  assert.deepEqual(out.sets.default.mounts[0].setup?.triggerComponentIds, [官方壓迫.id])
  assert.deepEqual(removed.map((r) => r.id), [壓迫A.id])
})

test('B-3：元件被移除時 where 是純槽位標籤（混進武器名會讓 flash 對不上任何一格）', () => {
  const draft = {
    pilotId: 中型機師.id, mechId: 彌造者.id, activeSetKey: 'default',
    sets: { default: { mounts: [{
      weaponId: 藝術突襲.id, bank: 'main' as const, slot: WeaponEquipSlot.SINGLE_HAND, side: 'right' as const,
      setup: { triggerComponentIds: [觸憑逸W.id] },   // W 型只給雙手與背部
    }] } },
  }
  const { removed } = reconcile(draft, WORLD)
  assert.equal(removed[0].where, '右手')
  assert.ok(!removed[0].where!.includes('藝術突襲'), '武器名歸 why 講')
})

test('B-3：元件的移除會跳 toast，而且 [復原] 拿得回來', () => {
  const s1 = simReduce(armed(), { type: 'equipComponent', ref: DUAL, componentId: 觸沉著.id }, WORLD)
  const s2 = simReduce(s1, { type: 'equipWeapon', ref: HAND_L, weaponId: 藝術突襲.id }, WORLD)
  assert.ok(s2.notice, '換武器丟掉元件必須有回饋')
  assert.equal(s2.notice?.undoable, true)
  const s3 = simReduce(s2, { type: 'undo' }, WORLD)
  assert.deepEqual(s3.draft.sets[s3.draft.activeSetKey].mounts[0].setup?.triggerComponentIds, [觸沉著.id])
})

test('B-3：換掉一把帶元件的武器，toast 要說出連同幾顆元件一起沒了', () => {
  // 元件隨 mount 一起走、不各自進 removed；但「已由 X 取代」讀起來像只換掉一把武器，
  // 而玩家配的四顆元件也一起沒了 —— 數量補在 why 裡
  const s1 = simReduce(armed(), { type: 'equipComponent', ref: DUAL, componentId: 觸沉著.id }, WORLD)
  const s2 = simReduce(s1, { type: 'equipComponent', ref: DUAL, componentId: 應戰慄.id }, WORLD)
  const s3 = simReduce(s2, { type: 'equipWeapon', ref: HAND_L, weaponId: 藝術突襲.id }, WORLD)
  const item = (s3.notice?.removed ?? []).find((r) => r.name === '群山之力')
  assert.match(item!.why, /連同 2 顆元件/)
})

test('B-3：沒有元件的武器被取代時，不畫蛇添足加「連同 0 顆」', () => {
  const s = simReduce(armed(), { type: 'equipWeapon', ref: HAND_L, weaponId: 藝術突襲.id }, WORLD)
  const item = (s.notice?.removed ?? []).find((r) => r.name === '群山之力')
  assert.ok(!item!.why.includes('連同'))
})

test('B-3：主手與備用各裝一把同型武器，元件互不影響', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 中型機師.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipBackpack', backpackId: 強襲者背包.id },
    { type: 'equipWeapon', ref: HAND_L, weaponId: 藝術突襲.id },
    { type: 'equipWeapon', ref: BKUP_L, weaponId: 藝術突襲.id },
    { type: 'equipComponent', ref: HAND_L, componentId: 觸沉著.id },
    { type: 'equipComponent', ref: BKUP_L, componentId: 觸壓迫.id },
  )
  const main = setOf(s).mounts.find((m) => m.bank === 'main')
  const backup = setOf(s).mounts.find((m) => m.bank === 'backup')
  assert.deepEqual(main?.setup?.triggerComponentIds, [觸沉著.id])
  assert.deepEqual(backup?.setup?.triggerComponentIds, [觸壓迫.id])
})

// ─── 模組接口（PLAN-052-G C-1）─────────────────────────────────────────────

test('052-G：裝上一顆模組 —— 寫進 draft.modules，未裝的部位欄位不存在', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipModule', ref: TORSO, moduleId: 通用S.id },
  )
  assert.deepEqual(s.draft.modules, { torso: 通用S.id })
  // ⚠ 沒裝的三格**不可以**是 null（stripUndefined 的老坑）
  assert.equal('leftArm' in (s.draft.modules ?? {}), false)
  // 沒有任何東西被移除 ⇒ 不跳 toast（每個動作都跳就等於沒有提示，見 commit()）
  assert.equal(s.notice, null)
})

test('052-G：卸下最後一顆之後，modules 欄位本身消失（不留一個空物件）', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipModule', ref: TORSO, moduleId: 通用S.id },
    { type: 'unequipModule', ref: TORSO },
  )
  assert.equal('modules' in s.draft, false)
  assert.equal(s.notice, null)
})

test('052-G：同一格換一顆 —— 被換掉的那顆要進 toast（不是靜默覆蓋）', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipModule', ref: TORSO, moduleId: 通用S.id },
    { type: 'equipModule', ref: TORSO, moduleId: 通用S2.id },
  )
  assert.deepEqual(s.draft.modules, { torso: 通用S2.id })
  assert.deepEqual(names(s), [通用S.name])
  assert.match(s.notice!.removed[0].why, /已由第二顆S模組取代/)
  assert.equal(s.notice!.removed[0].where, '軀幹')
})

test('052-G：四個接口各裝一顆，彼此不互斥（模組沒有同族、也沒有容量帳）', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipModule', ref: TORSO, moduleId: 通用S.id },
    { type: 'equipModule', ref: L_ARM, moduleId: 通用S2.id },
    { type: 'equipModule', ref: LEGS, moduleId: 通用A.id },
  )
  assert.deepEqual(s.draft.modules, { torso: 通用S.id, leftArm: 通用S2.id, legs: 通用A.id })
  assert.equal(s.notice, null)
})

test('052-G 級聯：換到 A 級機甲 —— Ⅰ 型的軀幹／腿部掉 S 級模組，Ⅱ 型的手臂留著', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipModule', ref: TORSO, moduleId: 通用S.id },
    { type: 'equipModule', ref: L_ARM, moduleId: 通用S2.id },
    { type: 'equipModule', ref: LEGS, moduleId: 通用A.id },
    { type: 'selectMech', mechId: A級中甲.id },
  )
  // 軀幹是 Ⅰ 型 ⇒ S 級掉；左臂是 Ⅱ 型 ⇒ 留；腿部是 Ⅰ 型但裝的是 A 級 ⇒ 留
  assert.deepEqual(s.draft.modules, { leftArm: 通用S2.id, legs: 通用A.id })
  assert.deepEqual(names(s), [通用S.name])
  assert.match(s.notice!.removed[0].why, /只能裝 A 級模組/)
})

test('052-G 級聯：換到 B 級機甲 —— 四格全掉，且每一顆都講得出原因', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipModule', ref: TORSO, moduleId: 通用S.id },
    { type: 'equipModule', ref: L_ARM, moduleId: 通用S2.id },
    { type: 'selectMech', mechId: B級中甲.id },
  )
  assert.equal('modules' in s.draft, false)
  assert.deepEqual(names(s).sort(), [通用S.name, 通用S2.name].sort())
  for (const r of s.notice!.removed) assert.match(r.why, /沒有模組接口/)
})

test('052-G 級聯：同品質換一台 —— 模組原封不動留著（不是「換機甲就清空」）', () => {
  // 與同一支 reconcile() 對武器的處置一致：直接清空會讓「試試看換一台」
  // 這個最常見的動作變成每次都要重配一輪。模組不綁機甲，S 模組在另一台 S 機甲上照樣合法。
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipModule', ref: TORSO, moduleId: 通用S.id },
    { type: 'selectMech', mechId: 中甲機2.id },
  )
  assert.deepEqual(s.draft.modules, { torso: 通用S.id })
  assert.equal(s.notice, null)
})

test('052-G 級聯：移除機甲 —— 四格全清，理由是「沒有機甲就沒有模組接口」', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipModule', ref: TORSO, moduleId: 通用S.id },
    { type: 'clearMech' },
  )
  assert.equal('modules' in s.draft, false)
  assert.match(s.notice!.removed.find((r) => r.kind === 'module')!.why, /沒有機甲就沒有模組接口/)
})

test('052-G 級聯：外來草稿帶進別台機甲的專屬模組 —— 過 reconcile 被擋下並說明', () => {
  const { draft, removed } = reconcile(
    {
      activeSetKey: 'default', sets: {},
      pilotId: 海莉絲.id, mechId: 彌造者.id,
      modules: { torso: 破曉專屬.id, leftArm: 通用S.id, legs: 'mod_不存在' },
    },
    WORLD,
  )
  assert.deepEqual(draft.modules, { leftArm: 通用S.id })
  assert.deepEqual(
    removed.filter((r) => r.kind === 'module').map((r) => r.why).sort(),
    ['模組資料已不存在', `${破曉專屬.name}是另一台機甲的專屬模組，不可自由裝配`].sort(),
  )
})

test('052-G 決策六（本計畫最重要的一條）：modules 未載入時，reconcile 不動 draft.modules', () => {
  // 空 Map ＝ 還沒載入，不是「這個世界沒有模組」。照抄武器那套「查不到就刪」的症狀是
  // **貼一次分享碼、四顆模組就被靜默清空一次**，而畫面上什麼都不會說。
  const before = {
    activeSetKey: 'default', sets: {},
    pilotId: 海莉絲.id, mechId: 彌造者.id,
    // 連「這台 B 級機甲根本沒有接口」這種必定非法的組合都不可以動 ——
    // 因為我們現在還不知道 mod_4101 是什麼，任何判斷都是猜的
    modules: { torso: 通用S.id, leftArm: 破曉專屬.id },
  }
  const { draft, removed } = reconcile(before, WORLD_LOADING)
  assert.deepEqual(draft.modules, before.modules)
  assert.deepEqual(removed.filter((r) => r.kind === 'module'), [])
})

test('052-G：合法草稿過 reconcile 恆等（不產生新參考、也不跳 toast）', () => {
  const before = {
    activeSetKey: 'default', sets: {},
    pilotId: 海莉絲.id, mechId: 彌造者.id,
    modules: { torso: 通用S.id, leftArm: 通用A.id },
  }
  const { draft, removed } = reconcile(before, WORLD)
  assert.deepEqual(removed.filter((r) => r.kind === 'module'), [])
  assert.equal(draft.modules, before.modules, 'modules 應原樣傳遞，不必要地換參考會讓 memo 全部失效')
})

test('052-G：[復原] 把被級聯清掉的模組整批救回來', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipModule', ref: TORSO, moduleId: 通用S.id },
    { type: 'selectMech', mechId: B級中甲.id },
  )
  assert.equal('modules' in s.draft, false)
  const back = simReduce(s, { type: 'undo' }, WORLD)
  assert.deepEqual(back.draft.modules, { torso: 通用S.id })
})


// ─── 部件混搭：swapPart / resetPart 與級聯（PLAN-052-G Phase D）──────────────
//
// `draft.parts` 只記**與原廠不同**的部位。與原廠相同時刪鍵而不是寫入自己的 mechId ——
// 後者會讓每一份分享碼都多帶四個永遠不變的號碼，而 §PARTS 是變長段。
//
// ⚠ 這一段最容易長出來的錯是「換機甲就整批清空 parts」。同裝甲類型換一台時那些部件
//   **仍然合法**，清掉它是替玩家做了一個他沒下過的決定 —— 與武器、模組在同一支
//   reconcile() 裡的處置逐字同一條理由。真正必須清的是**跨裝甲類型**那一種。

const 混搭起點 = () => run(
  { type: 'selectPilot', pilotId: 海莉絲.id },
  { type: 'selectMech', mechId: 彌造者.id },
)

test('052-G D：swapPart 只寫入被換掉的那一格', () => {
  const s = simReduce(混搭起點(), { type: 'swapPart', position: MechPartPosition.TORSO, sourceMechId: 輕量中甲.id }, WORLD)
  assert.deepEqual(s.draft.parts, { torso: 輕量中甲.id })
})

test('052-G D：換回基底機甲 ⇒ 刪鍵，不是寫入自己的 mechId', () => {
  const s = step(混搭起點(),
    { type: 'swapPart', position: MechPartPosition.TORSO, sourceMechId: 輕量中甲.id },
    { type: 'swapPart', position: MechPartPosition.TORSO, sourceMechId: 彌造者.id },   // 挑選器裡原廠排第一
  )
  assert.equal('parts' in s.draft, false, '整份都空了就把欄位本身拿掉（否則會編出一段空的 §PARTS）')
})

test('052-G D：resetPart 還原單一格，其餘不動', () => {
  const s = step(混搭起點(),
    { type: 'swapPart', position: MechPartPosition.TORSO, sourceMechId: 輕量中甲.id },
    { type: 'swapPart', position: MechPartPosition.LEGS, sourceMechId: 輕量中甲.id },
    { type: 'resetPart', position: MechPartPosition.TORSO },
  )
  assert.deepEqual(s.draft.parts, { legs: 輕量中甲.id })
})

// ─── applyChassisOf：四格一次套用（使用者要求 2026-08-29）────────────────────

test('applyChassisOf：四個部位一次全部換成同一台', () => {
  const s = simReduce(混搭起點(), { type: 'applyChassisOf', sourceMechId: 輕量中甲.id }, WORLD)
  assert.deepEqual(s.draft.parts, {
    torso: 輕量中甲.id, leftArm: 輕量中甲.id, rightArm: 輕量中甲.id, legs: 輕量中甲.id,
  })
})

test('applyChassisOf：傳基底機甲 ⇒ 整台還原成原廠（刪掉 parts 欄位本身）', () => {
  const s = step(混搭起點(),
    { type: 'swapPart', position: MechPartPosition.TORSO, sourceMechId: 輕量中甲.id },
    { type: 'swapPart', position: MechPartPosition.LEGS, sourceMechId: 輕量中甲.id },
    { type: 'applyChassisOf', sourceMechId: 彌造者.id },
  )
  assert.equal('parts' in s.draft, false, '與 swapPart 換回原廠同一條收斂：刪鍵，不是寫入自己的 mechId')
})

test('applyChassisOf ⚠ 任一格不合法就**整批不做**（半套比什麼都沒發生更難解釋）', () => {
  const base = 混搭起點()
  const s = simReduce(base, { type: 'applyChassisOf', sourceMechId: 輕型機.id }, WORLD)
  assert.equal(s, base, '跨裝甲類型 ⇒ 整個 state 原封不動，不留半套的 parts')
})

test('applyChassisOf：從只換了軀幹的狀態接上去，其餘三格會補齊', () => {
  const s = step(混搭起點(),
    { type: 'swapPart', position: MechPartPosition.TORSO, sourceMechId: 輕量中甲.id },
    { type: 'applyChassisOf', sourceMechId: 輕量中甲.id },
  )
  assert.deepEqual(s.draft.parts, {
    torso: 輕量中甲.id, leftArm: 輕量中甲.id, rightArm: 輕量中甲.id, legs: 輕量中甲.id,
  })
  // ⚠ 這一步沒有任何裝備被級聯移除 ⇒ **不提供 [復原]**（`undo` 是級聯專用的，
  //   見 `commit()`：`removed.length > 0` 才設）。寫成「一次套用是一步 undo」是錯的，
  //   而那個誤解會讓人在 UI 上做出一顆按了沒反應的復原鍵。
  assert.equal(s.undo, null, '沒有東西被移除 ⇒ 不掛 [復原]')
})

test('applyChassisOf：覆蓋掉既有的混搭，四格一律指向目標（不是只補沒換過的那幾格）', () => {
  const s = step(混搭起點(),
    { type: 'swapPart', position: MechPartPosition.TORSO, sourceMechId: 中甲機2.id },
    { type: 'swapPart', position: MechPartPosition.LEGS, sourceMechId: 輕量中甲.id },
    { type: 'applyChassisOf', sourceMechId: 輕量中甲.id },
  )
  assert.deepEqual(s.draft.parts, {
    torso: 輕量中甲.id, leftArm: 輕量中甲.id, rightArm: 輕量中甲.id, legs: 輕量中甲.id,
  }, '軀幹原本是中甲機2 的，套用之後要被蓋掉')
})

test('applyChassisOf：重量與出力真的跟著四格一起走（不是只換了名字）', () => {
  const before = 混搭起點()
  const after = simReduce(before, { type: 'applyChassisOf', sourceMechId: 輕量中甲.id }, WORLD)
  const b = loadoutBudget(buildContext(before.draft, before.draft.activeSetKey, WORLD))
  const a = loadoutBudget(buildContext(after.draft, after.draft.activeSetKey, WORLD))
  assert.equal(b.weight.total, 825, '彌造者 Σ 四部位')
  assert.equal(a.weight.total, 525, '輕量中甲 Σ 四部位')
  assert.equal(a.output.total, 3000, '出力只看軀幹，跟著換過去')
})

test('052-G D：跨裝甲類型的來源一律不收（規則層擋在 reducer 裡，不靠 UI）', () => {
  const base = 混搭起點()
  const s = simReduce(base, { type: 'swapPart', position: MechPartPosition.TORSO, sourceMechId: 輕型機.id }, WORLD)
  // 整個 state 原封不動：不寫入、不跳新 toast、不留 undo 紀錄
  assert.equal(s, base, '被規則擋下的動作要完全不動狀態')
})

test('052-G D ⚠ 換機甲的級聯：同裝甲類型換一台 ⇒ 部件留著（不是「換機甲就清空」）', () => {
  const s = step(混搭起點(),
    { type: 'swapPart', position: MechPartPosition.TORSO, sourceMechId: 輕量中甲.id },
    { type: 'selectMech', mechId: 中甲機2.id },
  )
  assert.deepEqual(s.draft.parts, { torso: 輕量中甲.id }, '規則只有一行「同裝甲類型」，換一台中甲不會讓它失效')
})

test('052-G D ⚠ 「換裝甲類型」在 UI 上沒有路徑 —— 換機師時機甲先失效，部件跟著走', () => {
  // ⚠ 這一則原本想測「換到別的裝甲類型的基底機甲 ⇒ 部件清掉」，但那個情境**到不了**：
  //   執照鎖死裝甲類型，挑選器根本列不出別型的機甲。真正會發生的是換機師 ——
  //   機甲先因執照失效被移除，`reconcileParts` 於是走「沒有機甲」那條。
  //   （與 052-G E-2 實測到的同一件事：「換裝甲類型」不是一個獨立的操作入口。）
  const s = step(
    run({ type: 'selectPilot', pilotId: 中型機師.id }, { type: 'selectMech', mechId: 彌造者.id }),
    { type: 'swapPart', position: MechPartPosition.TORSO, sourceMechId: 輕量中甲.id },
    { type: 'selectPilot', pilotId: 輕型機師.id },       // 執照換掉 ⇒ 中甲整台失效
  )
  assert.equal('parts' in s.draft, false)
  const parts = (s.notice?.removed ?? []).filter((r) => r.kind === 'part')
  assert.equal(parts.length, 1, '不可靜默清空')
  assert.equal(parts[0].where, '軀幹', '要說得出是哪一格')
  assert.match(parts[0].why, /沒有機甲/)
})

test('052-G D：跨型的部件只可能從外來草稿進來，而它會被擋下並說明', () => {
  // UI 到不了的那條路（見上一則），分享碼／書架／雲端存檔到得了 —— gate 因此不能省。
  const bad: LoadoutDraft = {
    pilotId: 海莉絲.id, mechId: 彌造者.id,
    activeSetKey: 'default', sets: {},
    parts: { torso: 重型機.id },
  }
  const s = simReduce(INITIAL_SIM_STATE, { type: 'loadDraft', draft: bad }, WORLD)
  assert.equal('parts' in s.draft, false)
  const r = (s.notice?.removed ?? []).find((x) => x.kind === 'part')
  assert.match(r?.why ?? '', /跨裝甲類型/)
  assert.match(r?.why ?? '', /重型/)
  assert.match(r?.why ?? '', /中型/, '兩型都要講出來（畫面印短名，PLAN-059 決策十）')
})

test('052-G D：機甲被移除 ⇒ 四格全清，理由是「沒有機甲就沒有可以替換的部位」', () => {
  const s = step(混搭起點(),
    { type: 'swapPart', position: MechPartPosition.TORSO, sourceMechId: 輕量中甲.id },
    { type: 'clearMech' },
  )
  assert.equal('parts' in s.draft, false)
  const parts = (s.notice?.removed ?? []).filter((r) => r.kind === 'part')
  assert.equal(parts.length, 1)
  assert.match(parts[0].why, /沒有機甲/)
})

test('052-G D ⚠ 最危險的一條：mechs 尚未載入時，混搭的部件不可以被靜默刪掉', () => {
  const incoming: LoadoutDraft = {
    pilotId: 海莉絲.id, mechId: 彌造者.id,
    activeSetKey: 'default', sets: {},
    parts: { torso: 輕量中甲.id, legs: 輕量中甲.id },
  }
  const s = simReduce(INITIAL_SIM_STATE, { type: 'loadDraft', draft: incoming }, WORLD_NO_MECHS)
  assert.deepEqual(s.draft.parts, { torso: 輕量中甲.id, legs: 輕量中甲.id })
})

test('052-G D：mechs 到齊之後，同一份草稿會被正常驗證（證明上一則不是因為規則沒接上）', () => {
  const bad: LoadoutDraft = {
    pilotId: 海莉絲.id, mechId: 彌造者.id,
    activeSetKey: 'default', sets: {},
    parts: { torso: 輕型機.id },        // 跨型
  }
  const s = simReduce(INITIAL_SIM_STATE, { type: 'loadDraft', draft: bad }, WORLD)
  assert.equal('parts' in s.draft, false)
})

test('052-G D：來源機甲的 doc 不存在（後台刪了）⇒ 移除並說得出來', () => {
  const bad: LoadoutDraft = {
    pilotId: 海莉絲.id, mechId: 彌造者.id,
    activeSetKey: 'default', sets: {},
    parts: { torso: 'mech_不存在' },
  }
  const s = simReduce(INITIAL_SIM_STATE, { type: 'loadDraft', draft: bad }, WORLD)
  assert.equal('parts' in s.draft, false)
  // ⚠ 與上面的載入 gate 是兩件事：集合空＝還沒到，單一台查不到＝真的斷鏈
  assert.match((s.notice?.removed ?? []).find((r) => r.kind === 'part')?.why ?? '', /已不存在/)
})

test('052-G D：[復原] 把被級聯清掉的部件救回來', () => {
  const s = step(
    run({ type: 'selectPilot', pilotId: 中型機師.id }, { type: 'selectMech', mechId: 彌造者.id }),
    { type: 'swapPart', position: MechPartPosition.TORSO, sourceMechId: 輕量中甲.id },
    { type: 'clearMech' },
  )
  assert.equal('parts' in s.draft, false)
  const back = simReduce(s, { type: 'undo' }, WORLD)
  assert.deepEqual(back.draft.parts, { torso: 輕量中甲.id })
})

// ─── 形態分頁：什麼隨套走、什麼四套共用（PLAN-052-F B-2）────────────────────
//
// 分頁列一旦存在，這件事就會被玩家一直做，而**串味不會有任何錯誤訊息**：
// 在先鋒配好的那把武器出現在突擊頁、或是在突擊頁裝的模組把先鋒頁的一起換掉，
// 兩者在畫面上都長得像「正常運作」。型別註解已經寫明歸屬
// （`EquipSet` ＝ 隨套；`LoadoutDraft.modules` / `.ndLevels` / `mechId` ＝ 頂層共用），
// 但在本組測試之前**沒有任何一條測試釘住它**。
//
// 先鋒 allow 格鬥／射擊、突擊 allow 突擊、戰術 allow 戰術 —— 各套刻意用**裝不進對方**的武器，
// 免得測試在「其實兩邊共用同一份 mounts」時仍然全綠。

/** 走到「海莉絲 ＋ 彌造者、停在先鋒分頁」的共同起點 */
const 兩分頁起點 = () => run(
  { type: 'selectPilot', pilotId: 海莉絲.id },
  { type: 'selectMech', mechId: 彌造者.id },
)
const step = (s: SimState, ...actions: Parameters<typeof simReduce>[1][]): SimState =>
  actions.reduce<SimState>((acc, a) => simReduce(acc, a, WORLD), s)

test('052-F B-2：切分頁只換 activeSetKey —— 兩套裝備一件都不動，也不跳 toast', () => {
  const s = step(兩分頁起點(),
    { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id },
    { type: 'setActiveSet', key: 突擊形態.id },
  )
  assert.equal(s.draft.activeSetKey, 突擊形態.id)
  assert.equal(s.draft.sets[先鋒形態.id]?.mounts.length, 1, '離開的那一頁要原封不動')
  assert.equal(s.draft.sets[突擊形態.id], undefined, '沒配過的分頁不該被預先建成空物件')
  assert.equal(s.notice, null)
})

test('052-F B-2：兩個分頁各配一套 —— 各自成立，互不覆蓋', () => {
  const s = step(兩分頁起點(),
    { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id },     // 先鋒（格鬥）
    { type: 'setActiveSet', key: 突擊形態.id },
    { type: 'equipWeapon', ref: HAND_R, weaponId: 藝術突襲.id },   // 突擊（突擊）
  )
  assert.deepEqual(s.draft.sets[先鋒形態.id]?.mounts.map((m) => m.weaponId), [群山之力.id])
  assert.deepEqual(s.draft.sets[突擊形態.id]?.mounts.map((m) => m.weaponId), [藝術突襲.id])
})

test('052-F B-2：背包隨套走（背槽是 EquipSet 的欄位，不是機甲的）', () => {
  const s = step(兩分頁起點(),
    { type: 'equipBackpack', backpackId: 強襲者背包.id },
    { type: 'setActiveSet', key: 突擊形態.id },
  )
  assert.equal(s.draft.sets[先鋒形態.id]?.backpackId, 強襲者背包.id)
  assert.equal(s.draft.sets[突擊形態.id]?.backpackId, undefined, '另一頁不該跟著長出一個背包')
})

test('052-F B-2：元件隨套走 —— 兩頁各一把同型武器，元件互不影響', () => {
  const s = step(兩分頁起點(),
    { type: 'setActiveSet', key: 突擊形態.id },
    { type: 'equipWeapon', ref: HAND_R, weaponId: 藝術突襲.id },
    { type: 'equipComponent', ref: HAND_R, componentId: 觸沉著.id },
    { type: 'setActiveSet', key: 先鋒形態.id },
    { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id },
    { type: 'equipComponent', ref: DUAL, componentId: 觸壓迫.id },
  )
  const 突擊手 = s.draft.sets[突擊形態.id]?.mounts.find((m) => m.weaponId === 藝術突襲.id)
  const 先鋒手 = s.draft.sets[先鋒形態.id]?.mounts.find((m) => m.weaponId === 群山之力.id)
  assert.deepEqual(突擊手?.setup?.triggerComponentIds, [觸沉著.id])
  assert.deepEqual(先鋒手?.setup?.triggerComponentIds, [觸壓迫.id])
})

test('052-F B-2：模組四套共用 —— 在哪一頁裝的都寫進 draft.modules 同一份', () => {
  const s = step(兩分頁起點(),
    { type: 'equipModule', ref: TORSO, moduleId: 通用S.id },
    { type: 'setActiveSet', key: 突擊形態.id },
    { type: 'equipModule', ref: L_ARM, moduleId: 通用A.id },
  )
  // 兩顆都在頂層那一份，而**不是**各自跑進所屬分頁的 EquipSet
  assert.deepEqual(s.draft.modules, { torso: 通用S.id, leftArm: 通用A.id })
  assert.equal('modules' in (s.draft.sets[先鋒形態.id] ?? {}), false)
  assert.equal('modules' in (s.draft.sets[突擊形態.id] ?? {}), false)
})

test('052-F B-2：機甲四套共用 —— 換機甲不是換分頁，四套一起重掃', () => {
  const s = step(兩分頁起點(),
    { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id },     // 先鋒（格鬥）
    { type: 'setActiveSet', key: 戰術形態.id },
    { type: 'equipWeapon', ref: SHO_L, weaponId: 熔火.id },        // 戰術（戰術・中甲限定）
    { type: 'setActiveSet', key: 先鋒形態.id },
    { type: 'selectMech', mechId: 中甲機2.id },
  )
  assert.equal(s.draft.mechId, 中甲機2.id)
  // 同品質中甲 ⇒ 兩套都留著。重點是「換的是同一台機甲」而不是「換了目前這一頁的機甲」——
  // 站在先鋒分頁上按下換機甲，另外兩頁一樣要被重掃過
  assert.equal(s.draft.sets[先鋒形態.id]?.mounts.length, 1)
  assert.equal(s.draft.sets[戰術形態.id]?.mounts.length, 1)
})

test('052-F B-2：神經驅動算力四套共用（掛在機師身上，不隨形態變動）', () => {
  const s = step(
    run({ type: 'selectPilot', pilotId: ND甲.id }, { type: 'selectMech', mechId: 彌造者.id }),
    { type: 'setNdLevels', levels: { γ1: 2, γ2: 3 } },
  )
  assert.deepEqual(s.draft.ndLevels, { γ1: 2, γ2: 3 })
  assert.equal('ndLevels' in (s.draft.sets[s.draft.activeSetKey] ?? {}), false)
})

test('052-F B-2：切到不存在的分頁鍵不動作 —— 不留一個畫面看不到、卻收得下裝備的幽靈鍵', () => {
  const s = step(兩分頁起點(), { type: 'setActiveSet', key: 'form_不存在' })
  assert.equal(s.draft.activeSetKey, 先鋒形態.id)
  // 若這裡沒擋，畫面會退回第一個分頁（useLoadoutController 的 fallback），
  // 但 equipWeapon 讀的是 draft.activeSetKey 本人 ⇒ 武器寫進幽靈鍵、看起來憑空消失
  const t = step(s, { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id })
  assert.deepEqual(Object.keys(t.draft.sets), [先鋒形態.id])
})

test('052-F B-2：每一套各自算重量／出力 —— 同一份 draft、兩個 key ⇒ 兩份不同的預算', () => {
  // ⚠ 配對是 **先鋒 vs 戰術**，不是先鋒 vs 突擊（052-F A-2 的訂正）：
  //   先鋒與突擊能裝的武器全在手部槽、背槽都空著 ⇒ 兩者都掛得上強襲者背包 ⇒ 同為 3675，
  //   那樣的斷言會綠，卻正好漏掉它要防的那件事（052-J「把 bug 本身寫進測試」的同一個坑）。
  const s = step(兩分頁起點(),
    { type: 'equipBackpack', backpackId: 強襲者背包.id },          // 先鋒：背槽掛背包
    { type: 'setActiveSet', key: 戰術形態.id },
    { type: 'equipWeapon', ref: BACK, weaponId: 炬塔.id },         // 戰術：背槽被戰術武器佔住
  )
  const 先鋒 = loadoutBudget(buildContext(s.draft, 先鋒形態.id, WORLD))
  const 戰術 = loadoutBudget(buildContext(s.draft, 戰術形態.id, WORLD))
  // 出力：軀幹 3375 ＋ 強襲者背包 300 ＝ 3675；背部武器不給出力 ⇒ 戰術停在 3375。
  // 這組數字就是總綱紅隊拿官方整備截圖對帳出來、A-2 逐項回查資料層釘死的基準。
  assert.equal(先鋒.output.total, 3675)
  assert.equal(戰術.output.total, 3375)
  assert.notEqual(先鋒.output.total, 戰術.output.total)
  assert.equal(先鋒.output.total - 戰術.output.total, 300)
  // 重量：兩套背槽掛的東西不同 ⇒ 總重也各自成立
  assert.equal(先鋒.weight.total, 825 + 150)
  assert.equal(戰術.weight.total, 825 + 1100)
})

// ─── 分享碼的多套語意（PLAN-052-F D-1）──────────────────────────────────────
//
// 分享的語意是「這位機師的**整份**配裝」，不是「目前這一頁」——
// codec 早就是這樣寫的（`encodeSets()` 寫全部的鍵 ＋ 一個 ACTIVE 索引），
// 本組測試釘的是**吃進來的那一端**：`loadDraft` → `reconcile` 有沒有把它們留住。

test('052-F D-1：外來草稿帶三個形態分頁 ⇒ 三套全留，activeSetKey 也照收', () => {
  const incoming: LoadoutDraft = {
    pilotId: 海莉絲.id, mechId: 彌造者.id,
    activeSetKey: 戰術形態.id,
    sets: {
      [先鋒形態.id]: { mounts: [{ weaponId: 群山之力.id, bank: 'main', slot: WeaponEquipSlot.DUAL_HAND }] },
      [突擊形態.id]: { mounts: [{ weaponId: 藝術突襲.id, bank: 'main', slot: WeaponEquipSlot.SINGLE_HAND, side: 'right' }] },
      [戰術形態.id]: { mounts: [{ weaponId: 炬塔.id, bank: 'main', slot: WeaponEquipSlot.BACK }] },
    },
  }
  const s = simReduce(INITIAL_SIM_STATE, { type: 'loadDraft', draft: incoming }, WORLD)
  assert.deepEqual(Object.keys(s.draft.sets).sort(), [先鋒形態.id, 戰術形態.id, 突擊形態.id].sort())
  assert.equal(s.draft.activeSetKey, 戰術形態.id, '分享碼帶的是「他當時看的那一頁」，收進來要停在同一頁')
  assert.deepEqual(s.notice?.removed ?? [], [])
})

test('052-F D-1 ⚠ 最危險的一條：forms 尚未載入時，三個形態分頁不可以被靜默刪掉', () => {
  // 沒有這條 gate 的話：equipSetKeys() 在 forms 為空時對海莉絲也只回 ['default']
  //  ⇒ 三個 formId 分頁全部不在 keys 裡 ⇒ 在鍵的過濾那一步被整批丟掉。
  //  而那一步**不進 removed**，所以不跳 toast、不留 [復原]、畫面一個字都不說。
  assert.deepEqual(equipSetKeys(海莉絲.id, WORLD_NO_FORMS.forms), ['default'], '前提：沒有 forms 就認不得那三個鍵')

  const incoming: LoadoutDraft = {
    pilotId: 海莉絲.id, mechId: 彌造者.id,
    activeSetKey: 突擊形態.id,
    sets: {
      [先鋒形態.id]: { mounts: [{ weaponId: 群山之力.id, bank: 'main', slot: WeaponEquipSlot.DUAL_HAND }] },
      [突擊形態.id]: { mounts: [{ weaponId: 藝術突襲.id, bank: 'main', slot: WeaponEquipSlot.SINGLE_HAND, side: 'right' }] },
    },
  }
  const { draft, removed } = reconcile(incoming, WORLD_NO_FORMS)
  assert.deepEqual(Object.keys(draft.sets).sort(), [先鋒形態.id, 突擊形態.id].sort(), '兩套都要在')
  assert.equal(draft.activeSetKey, 突擊形態.id)
  assert.deepEqual(removed, [])
})

test('052-F D-1：forms 到齊之後，同一份草稿會被正常驗證（證明上一則不是因為規則沒接上）', () => {
  const incoming: LoadoutDraft = {
    pilotId: 海莉絲.id, mechId: 彌造者.id, activeSetKey: 先鋒形態.id,
    sets: {
      [先鋒形態.id]: { mounts: [] },
      form_不存在: { mounts: [{ weaponId: 群山之力.id, bank: 'main', slot: WeaponEquipSlot.DUAL_HAND }] },
    },
  }
  const { draft } = reconcile(incoming, WORLD)
  assert.deepEqual(Object.keys(draft.sets), [先鋒形態.id], '認得 forms 之後，不屬於這位機師的鍵照樣要掃掉')
})

test('052-F D-1：換機師仍然整批失效（gate 不可以順手把這條擋掉）', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id },
    { type: 'selectPilot', pilotId: 中型機師.id },
  )
  assert.deepEqual(Object.keys(s.draft.sets), [])
  assert.equal(s.draft.activeSetKey, 'default')
})

// ─── 攜帶技能（PLAN-052-L Phase D）──────────────────────────────────────────
//
// 這一組的每一條錯法都是**靜默**的：載入 gate 漏了就「貼一次分享碼、技能少一批」，
// 緊湊陣列破了就在 localStorage 往返之後長出一個 null，而兩者都不會報錯。

const 技能草稿 = (carried: string[], over: Partial<LoadoutDraft> = {}): LoadoutDraft => ({
  activeSetKey: 'default', sets: {},
  pilotId: 技能機師.id, mechId: 彌造者.id,
  // ⚠ 空的時候**不放 `skills` 鍵**：未設定＝欄位不存在（見 `LoadoutDraft.skills`）。
  //   留一個 `{ carried: [] }` 會讓「有沒有帶技能」在這裡與 reconcile 之後給出兩種答案。
  ...(carried.length ? { skills: { carried } } : {}),
  ...over,
})

test('技能：放進空格 ⇒ 依序排進三格', () => {
  let st: SimState = { ...INITIAL_SIM_STATE, draft: 技能草稿([]) }
  st = simReduce(st, { type: 'equipSkill', index: 0, skillId: 技能甲.id }, WORLD)
  st = simReduce(st, { type: 'equipSkill', index: 1, skillId: 技能乙.id }, WORLD)
  assert.deepEqual(st.draft.skills?.carried, [技能甲.id, 技能乙.id])
})

test('技能：index 超出目前長度 ⇒ 收斂成 append，不挖洞', () => {
  // 挖洞的話那個洞會在 JSON.stringify（localStorage 草稿／雲端存檔）之後變成 null，
  // 而下游會拿 null 去查技能。
  let st: SimState = { ...INITIAL_SIM_STATE, draft: 技能草稿([]) }
  st = simReduce(st, { type: 'equipSkill', index: 2, skillId: 技能甲.id }, WORLD)
  assert.deepEqual(st.draft.skills?.carried, [技能甲.id])
})

test('技能：同一個技能放到別格是對調不是複製', () => {
  // 畫面上是三個固定的格子，所以「把第 3 格的東西放到第 1 格」＝兩格對調。
  // 插入並往後推是清單語意，那會讓第 2 格的東西自己跑到第 3 格。
  let st: SimState = { ...INITIAL_SIM_STATE, draft: 技能草稿([技能甲.id, 技能乙.id, 技能丙.id]) }
  st = simReduce(st, { type: 'equipSkill', index: 0, skillId: 技能丙.id }, WORLD)
  assert.deepEqual(st.draft.skills?.carried, [技能丙.id, 技能乙.id, 技能甲.id])
  assert.equal(new Set(st.draft.skills?.carried).size, 3, '不可以出現重複的技能')
})

test('技能：滿三格之後再放第四個 ⇒ 只換掉那一格，不會變成四格', () => {
  const st = simReduce(
    { ...INITIAL_SIM_STATE, draft: 技能草稿([技能甲.id, 技能乙.id, 技能丙.id]) },
    { type: 'equipSkill', index: 1, skillId: 技能丁.id }, WORLD,
  )
  assert.deepEqual(st.draft.skills?.carried, [技能甲.id, 技能丁.id, 技能丙.id])
})

test('技能：移除之後陣列往前收，且最後一個移除掉整個欄位', () => {
  let st: SimState = { ...INITIAL_SIM_STATE, draft: 技能草稿([技能甲.id, 技能乙.id]) }
  st = simReduce(st, { type: 'unequipSkill', skillId: 技能甲.id }, WORLD)
  assert.deepEqual(st.draft.skills?.carried, [技能乙.id])
  st = simReduce(st, { type: 'unequipSkill', skillId: 技能乙.id }, WORLD)
  assert.equal('skills' in st.draft, false, '未設定＝欄位不存在，不是留一個空陣列')
})

test('⚠ 技能：職業單元選不進去（天生自帶、不佔格）', () => {
  const st = simReduce(
    { ...INITIAL_SIM_STATE, draft: 技能草稿([]) },
    { type: 'equipSkill', index: 0, skillId: 職業單元.id }, WORLD,
  )
  assert.equal('skills' in st.draft, false, '職業單元不佔格，塞進去要被掃掉')
})

test('⚠ 技能：帶 manual 的一般技能**選得進去** —— manual 不是「天生」的判準', () => {
  // `manual` 記的是「這筆資料是後台手建還是爬蟲抓的」，與要不要攜帶無關。
  // 拿它當判準會讓 3.3+ 那七位機師（九筆技能全帶 manual）的候選池整個歸零。
  const st = simReduce(
    { ...INITIAL_SIM_STATE, draft: 技能草稿([]) },
    { type: 'equipSkill', index: 0, skillId: 手建技能.id }, WORLD,
  )
  assert.deepEqual(st.draft.skills?.carried, [手建技能.id])
})

test('技能：換機師時掃掉不屬於他的那幾個', () => {
  const st = simReduce(
    { ...INITIAL_SIM_STATE, draft: 技能草稿([技能甲.id, 技能乙.id]) },
    { type: 'selectPilot', pilotId: 技能機師2.id }, WORLD,
  )
  assert.equal('skills' in st.draft, false, '新機師一個都帶不動 ⇒ 整個欄位消失')
})

test('⚠ 技能庫尚未載入時 reconcile 一個都不准動（本 Phase 最危險的一條）', () => {
  // 照著武器那套「查不到就刪」做，症狀是**貼一次分享碼、三個技能就被靜默清空一次**，
  // 而畫面上什麼都不會說 —— 連 toast 都不會跳，因為那在它眼裡是一次成功的級聯。
  const draft = 技能草稿([技能甲.id, 職業單元.id, 'skill_誰知道'])
  const st = simReduce({ ...INITIAL_SIM_STATE, draft }, { type: 'loadDraft', draft }, WORLD_NO_SKILLS)
  assert.deepEqual(
    st.draft.skills?.carried, [技能甲.id, 職業單元.id, 'skill_誰知道'],
    '空 Map ＝ 還沒載入，不是「這些技能不存在」',
  )
})

// ─── 第 4 格 EX 技能（PLAN-066）─────────────────────────────────────────────

const 不限EX = { id: 'ex_1', gameId: 1, name: '不限·改', classes: ['突擊手', '守護者'] } as unknown as ExSkill
const 守護EX = { id: 'ex_2', gameId: 2, name: '守護·改', classes: ['守護者'] } as unknown as ExSkill
const 突擊機師 = { ...技能機師, id: 'pilot_ex_a', class: '突擊手' } as Pilot
const 守護機師 = { ...技能機師, id: 'pilot_ex_b', class: '守護者' } as Pilot
const EX世界 = (over: { pilotSkills?: boolean } = {}): LoadoutWorld => ({
  ...(over.pilotSkills === false ? WORLD_NO_SKILLS : WORLD),
  pilots: new Map([突擊機師, 守護機師].map((p) => [p.id, p])),
  exSkills: new Map([不限EX, 守護EX].map((s) => [s.id, s])),
})
const EX跑 = (world: LoadoutWorld, ...actions: LoadoutAction[]) =>
  actions.reduce((s, a) => simReduce(s, a, world), INITIAL_SIM_STATE)

test('EX 技能：選、換、卸下；卸光之後整個 skills 欄位消失', () => {
  const w = EX世界()
  const on = EX跑(w, { type: 'selectPilot', pilotId: 守護機師.id }, { type: 'setExSkill', skillId: 不限EX.id })
  assert.deepEqual(on.draft.skills, { carried: [], mod: 不限EX.id })
  const swap = simReduce(on, { type: 'setExSkill', skillId: 守護EX.id }, w)
  assert.equal(swap.draft.skills?.mod, 守護EX.id)
  assert.equal('skills' in simReduce(swap, { type: 'setExSkill', skillId: null }, w).draft, false)
})

test('EX 技能：與前三格互不影響', () => {
  const w = EX世界()
  const s = EX跑(w,
    { type: 'selectPilot', pilotId: 守護機師.id },
    { type: 'equipSkill', index: 0, skillId: 技能甲.id },
    { type: 'setExSkill', skillId: 守護EX.id },
    { type: 'equipSkill', index: 1, skillId: 技能乙.id },
    { type: 'unequipSkill', skillId: 技能甲.id },
  )
  assert.deepEqual(s.draft.skills, { carried: [技能乙.id], mod: 守護EX.id })
  assert.deepEqual(simReduce(s, { type: 'setExSkill', skillId: null }, w).draft.skills, { carried: [技能乙.id] })
})

test('EX 技能：別的職業才能帶的選不上，換機師時也會拿掉；共用的留著', () => {
  const w = EX世界()
  const wrong = EX跑(w, { type: 'selectPilot', pilotId: 突擊機師.id }, { type: 'setExSkill', skillId: 守護EX.id })
  assert.equal(wrong.draft.skills?.mod, undefined)
  const a = EX跑(w, { type: 'selectPilot', pilotId: 守護機師.id }, { type: 'setExSkill', skillId: 守護EX.id }, { type: 'selectPilot', pilotId: 突擊機師.id })
  assert.equal('skills' in a.draft, false)
  const b = EX跑(w, { type: 'selectPilot', pilotId: 守護機師.id }, { type: 'setExSkill', skillId: 不限EX.id }, { type: 'selectPilot', pilotId: 突擊機師.id })
  assert.equal(b.draft.skills?.mod, 不限EX.id)
})

test('EX 技能：技能庫還沒載入也選得動（它是靜態檔，不等 pilotSkills）', () => {
  const s = EX跑(EX世界({ pilotSkills: false }), { type: 'selectPilot', pilotId: 守護機師.id }, { type: 'setExSkill', skillId: 守護EX.id })
  assert.equal(s.draft.skills?.mod, 守護EX.id)
})

test('⚠ 技能：不認得的「改」技能 id 原樣留著（分享碼可能來自比較新的版本）', () => {
  const draft = 技能草稿([技能甲.id], { skills: { carried: [技能甲.id], mod: 'skill_科研改' } })
  const st = simReduce({ ...INITIAL_SIM_STATE, draft }, { type: 'loadDraft', draft }, WORLD)
  assert.equal(st.draft.skills?.mod, 'skill_科研改')
  assert.deepEqual(st.draft.skills?.carried, [技能甲.id])
})

test('技能：三格是上限 —— 外來草稿帶四個進來只留前三個', () => {
  const draft = 技能草稿([技能甲.id, 技能乙.id, 技能丙.id, 技能丁.id])
  const st = simReduce({ ...INITIAL_SIM_STATE, draft }, { type: 'loadDraft', draft }, WORLD)
  assert.deepEqual(st.draft.skills?.carried, [技能甲.id, 技能乙.id, 技能丙.id])
})

// ─── 兩顆清空鍵（使用者回饋 2026-08-30）────────────────────────────────────
//
// 拆之前只有一顆「清空」，做的是 `clearSet`（這一套的裝備），而它旁邊三顆都是
// 「把整份配裝交出去」——於是「清空」讀起來像「全部重來」。這一組釘的就是
// **兩顆各自的邊界**：多清或少清都不會有錯誤訊息，只會讓人回頭找不到東西。

test('清空裝備：卸下武器與背包，但機師／機甲／模組／算力一律留著', () => {
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id },
    { type: 'equipBackpack', backpackId: 強襲者背包.id },
    { type: 'equipModule', ref: TORSO, moduleId: 通用S.id },
    { type: 'clearSet' },
  )
  assert.deepEqual(setOf(s).mounts, [])
  assert.equal(setOf(s).backpackId, undefined)
  assert.equal(s.draft.pilotId, 海莉絲.id, '機師不是裝備')
  assert.equal(s.draft.mechId, 彌造者.id, '機甲不是裝備')
  assert.deepEqual(s.draft.modules, { torso: 通用S.id }, '模組裝在機甲上，不隨裝備一起清')
})

test('清空裝備：只動目前這一個分頁（另外兩個形態的配裝在畫面上看不到，清掉等於靜默損失）', () => {
  const keys = equipSetKeys(海莉絲.id, [先鋒形態, 突擊形態, 戰術形態])
  const s = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    // 兩頁各裝一把「那一頁裝得上」的武器：先鋒收格鬥／狙擊、突擊只收突擊
    { type: 'setActiveSet', key: keys[0] },
    { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id },
    { type: 'setActiveSet', key: keys[1] },
    { type: 'equipWeapon', ref: HAND_L, weaponId: 藝術突襲.id },
    { type: 'clearSet' },
  )
  assert.deepEqual(setOf(s, keys[1]).mounts, [], '站在第二頁按的，清的就是第二頁')
  assert.equal(setOf(s, keys[0]).mounts.length, 1, '第一頁原封不動')
})

test('全部清空：連機師與機甲一起丟掉，回到剛進頁面的樣子', () => {
  const s = run(
    { type: 'selectPilot', pilotId: ND甲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id },
    { type: 'setNdLevels', levels: { 'γ1': 3 } },
    { type: 'setName', name: '我的配裝' },
    { type: 'clearAll' },
  )
  assert.deepEqual(s.draft, INITIAL_SIM_STATE.draft)
})

test('兩顆清空鍵都跳 toast 且都能 [復原] —— 它們相鄰、只差兩個字，按錯的代價是整套配裝', () => {
  const before = run(
    { type: 'selectPilot', pilotId: 海莉絲.id },
    { type: 'selectMech', mechId: 彌造者.id },
    { type: 'equipWeapon', ref: DUAL, weaponId: 群山之力.id },
  )
  for (const type of ['clearSet', 'clearAll'] as const) {
    const cleared = simReduce(before, { type }, WORLD)
    assert.equal(cleared.notice?.undoable, true, `${type} 沒有 [復原] ⇒ 按錯只能憑記憶重配一次`)
    const undone = simReduce(cleared, { type: 'undo' }, WORLD)
    assert.deepEqual(undone.draft, before.draft, `${type} 的 [復原] 沒有把東西拿回來`)
  }
})

test('全部清空：草稿已經是空的就什麼都不做（跳一則「已全部清空」卻沒有變化，比沒有回饋更糟）', () => {
  const s = simReduce(INITIAL_SIM_STATE, { type: 'clearAll' }, WORLD)
  assert.equal(s, INITIAL_SIM_STATE)
  assert.equal(s.notice, null)
})

test('isEmptyDraft：只選了機師也算「有東西」—— 那正是要按全部清空的人', () => {
  assert.equal(isEmptyDraft(INITIAL_SIM_STATE.draft), true)
  const onlyPilot = run({ type: 'selectPilot', pilotId: 海莉絲.id })
  assert.equal(isEmptyDraft(onlyPilot.draft), false, '按鈕會 disabled ⇒ 選錯機師的人清不掉')
})

// ─── 潛能等級 potential（PLAN-052-N C-1）────────────────────────────────────

const potDraft = (potential?: number): LoadoutDraft => ({
  pilotId: 海莉絲.id, mechId: 彌造者.id, activeSetKey: 'default', sets: {},
  ...(potential === undefined ? {} : { potential }),
})

test('potential：滿潛正規化成「欄位不存在」（絕大多數配裝因此不帶這一段）', () => {
  const { draft } = reconcile(potDraft(5), WORLD)
  assert.equal('potential' in draft, false)
})

test('potential：0–4 原封不動', () => {
  for (const p of [0, 1, 2, 3, 4]) {
    assert.equal(reconcile(potDraft(p), WORLD).draft.potential, p)
  }
})

test('potential：超出範圍 clamp 進 0–5（外來草稿／手改 localStorage）', () => {
  assert.equal('potential' in reconcile(potDraft(99), WORLD).draft, false, '超過上限 ⇒ 滿潛 ⇒ 欄位消失')
  assert.equal(reconcile(potDraft(-3), WORLD).draft.potential, 0)
  assert.equal(reconcile(potDraft(2.7), WORLD).draft.potential, 2, '小數截斷')
  assert.equal('potential' in reconcile(potDraft(NaN), WORLD).draft, false, '非數字 ⇒ 退回預設')
})

test('potential ⚠ 換機師時**不清掉** —— 它是與機師無關的純量', () => {
  // 對照 ndLevels：那個要清是因為分區名逐機師不同，潛能沒有這個問題。
  // 清掉的話，玩家在 A 機師調成 2 潛、切到 B 再切回來就變回滿潛，而他從沒動過那個選擇。
  const state: SimState = { ...INITIAL_SIM_STATE, draft: potDraft(2) }
  const next = simReduce(state, { type: 'selectPilot', pilotId: 中型機師.id }, WORLD)
  assert.equal(next.draft.potential, 2)
})

test('setPotential：同值不產生新 state（避免無謂重繪）', () => {
  const state: SimState = { ...INITIAL_SIM_STATE, draft: potDraft(2) }
  assert.equal(simReduce(state, { type: 'setPotential', potential: 2 }, WORLD), state)
  // 未設定（＝滿潛）時派滿潛，也應該是同一個 state
  const full: SimState = { ...INITIAL_SIM_STATE, draft: potDraft() }
  assert.equal(simReduce(full, { type: 'setPotential', potential: 5 }, WORLD), full)
})

test('setPotential：改變時 draft 更新，且不動裝備', () => {
  // ⚠ 用**沒有形態**的機師：海莉絲的 `equipSetKeys()` 不含 'default'，
  //   那一頁會被 reconcile 掃掉，測到的就不是潛能而是形態分頁了
  const withGear: LoadoutDraft = {
    ...potDraft(), pilotId: 中型機師.id,
    sets: { default: { mounts: [{ weaponId: 群山之力.id, bank: 'main', slot: WeaponEquipSlot.DUAL_HAND }] } },
  }
  const next = simReduce({ ...INITIAL_SIM_STATE, draft: withGear }, { type: 'setPotential', potential: 1 }, WORLD)
  assert.equal(next.draft.potential, 1)
  assert.deepEqual(next.draft.sets.default.mounts, withGear.sets.default.mounts, '潛能不動裝備')
  assert.equal(next.notice, null, '不需要 toast —— 選擇器就在眼前')
})

// ─── 科研特訓（PLAN-066 Phase C）─────────────────────────────────────────────

const 特訓 = (id: number, kind: Training['kind'], scope: string, group: number, name = `特訓${id}`): Training =>
  ({ id, kind, scope, group, name, description: '', icon: '', ports: [1, 2, 3], tier: 1 }) as Training
const TRAIN_WORLD: LoadoutWorld = {
  ...EX世界(),
  mechs: new Map([彌造者, 重型機].map((m) => [m.id, m])),
  trainings: new Map([
    特訓(1, 'pilot', '守護者', 1), 特訓(2, 'mech', '中甲', 2), 特訓(3, 'weapon', '格鬥武器', 3), 特訓(4, 'weapon', '格鬥武器', 3),
  ].map((t) => [t.id, t])),
}
const trainRun = (s: SimState, ...actions: LoadoutAction[]) => actions.reduce((acc, a) => simReduce(acc, a, TRAIN_WORLD), s)

test('特訓：裝、互斥時換掉、卸光之後整個欄位消失', () => {
  let s = trainRun(INITIAL_SIM_STATE, { type: 'setTraining', kind: 'weapon', port: 1, trainingId: 3 })
  assert.deepEqual(s.draft.trainings, { weapon: { 1: 3 } })
  assert.equal(isEmptyDraft(s.draft), false, '只裝了特訓也算有內容，全部清空要按得下去')
  s = trainRun(s, { type: 'setTraining', kind: 'weapon', port: 2, trainingId: 4 })
  assert.deepEqual(s.draft.trainings, { weapon: { 2: 4 } })
  s = trainRun(s, { type: 'setTraining', kind: 'weapon', port: 2, trainingId: null })
  assert.equal('trainings' in s.draft, false)
})

test('特訓：種類不符或查無此編號時什麼都不做', () => {
  const s = trainRun(INITIAL_SIM_STATE, { type: 'setTraining', kind: 'pilot', port: 1, trainingId: 3 })
  assert.equal(s, INITIAL_SIM_STATE)
  assert.equal(trainRun(s, { type: 'setTraining', kind: 'pilot', port: 1, trainingId: 99 }), INITIAL_SIM_STATE)
})

test('特訓：換機師、換機甲時掃掉不合的，寫進通知而且可以復原；武器特訓不受影響', () => {
  const full = trainRun(INITIAL_SIM_STATE,
    { type: 'selectPilot', pilotId: 守護機師.id },
    { type: 'setTraining', kind: 'pilot', port: 2, trainingId: 1 },
    { type: 'setTraining', kind: 'weapon', port: 3, trainingId: 3 },
  )
  const swapped = trainRun(full, { type: 'selectPilot', pilotId: 突擊機師.id })
  assert.deepEqual(swapped.draft.trainings, { weapon: { 3: 3 } })
  assert.deepEqual(swapped.notice?.removed.map((r) => [r.kind, r.where, r.why]), [['training', '機師特訓 2', '限守護者']])
  assert.deepEqual(trainRun(swapped, { type: 'undo' }).draft.trainings, full.draft.trainings)
  // 重型機甲裝不了中甲特訓（這裡直接驗 reconcile，不受執照影響）
  const r = reconcile({ activeSetKey: 'default', sets: {}, mechId: 重型機.id, trainings: { mech: { 1: 2 } } }, TRAIN_WORLD)
  assert.equal('trainings' in r.draft, false)
  assert.equal(r.removed[0].why, '限中甲機甲')
})
