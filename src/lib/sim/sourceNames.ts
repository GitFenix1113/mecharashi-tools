// ─── 效果來源 → 站上名稱（PLAN-065-C C-4）──────────────────────────────────────
//
// 回應裡的效果來源只有 { kind, id }（遊戲 ID）。這裡把站上各集合的 gameRef 反查成名稱，
// 讓「已計入／未計入」清單看得懂。查不到就只寫種類，不猜；驗證台另外把遊戲 ID 寫出來（showCodes）。
// 不同集合的編號會撞在一起（技能與元件就撞過），所以一種來源只在它自己的集合裡找，其他集合剛好同號不算。
//
// 純函式，可單測（npm test）。

import type { Backpack, Boss, Component, ExSkill, Mech, MechForm, Module, Pilot, PilotSkillDoc, Training, Weapon } from '../../types/index.ts'
import { allyLabel } from './allyEffects.ts'
import type { GameId, ReasonCode, SourceRef } from './contract.ts'
import type { CodeOption } from './situation.ts'
import { affixLabel } from './weaponAffixes.ts'

export type SourceCollection =
  | 'pilots' | 'mechs' | 'weapons' | 'modules' | 'components' | 'backpacks' | 'pilotSkills' | 'exSkills' | 'trainings' | 'forms' | 'bosses'

export interface SourceNameIndex {
  byId: ReadonlyMap<GameId, ReadonlyArray<{ collection: SourceCollection; name: string }>>
}

export interface SourceNameInput {
  pilots?: Iterable<Pilot>
  mechs?: Iterable<Mech>
  weapons?: Iterable<Weapon>
  modules?: Iterable<Module>
  components?: Iterable<Component>
  backpacks?: Iterable<Backpack>
  pilotSkills?: Iterable<PilotSkillDoc>
  exSkills?: Iterable<ExSkill>
  trainings?: Iterable<Training>
  forms?: Iterable<MechForm>
  bosses?: Iterable<Boss>
}

export function buildSourceNameIndex(input: SourceNameInput): SourceNameIndex {
  const byId = new Map<GameId, Array<{ collection: SourceCollection; name: string }>>()
  const add = (id: GameId | undefined, collection: SourceCollection, name: string) => {
    if (id === undefined || !Number.isFinite(id)) return
    const list = byId.get(id) ?? []
    if (!list.some((x) => x.collection === collection && x.name === name)) list.push({ collection, name })
    byId.set(id, list)
  }
  for (const x of input.pilots ?? []) add(x.gameRef?.pilotInfoId, 'pilots', x.name)
  for (const x of input.mechs ?? []) add(x.gameRef?.suitId, 'mechs', x.name)
  for (const x of input.weapons ?? []) add(x.gameRef?.weaponInfoId, 'weapons', x.name)
  for (const x of input.modules ?? []) {
    add(x.gameRef?.entryId, 'modules', x.name)
    add(x.gameRef?.itemId, 'modules', x.name)
  }
  for (const x of input.components ?? []) add(x.gameRef?.weaponEntryId, 'components', x.name)
  for (const x of input.backpacks ?? []) add(x.gameRef?.backpackInfoId, 'backpacks', x.name)
  for (const x of input.pilotSkills ?? []) {
    const r = x.gameRef
    for (const id of [...(r?.mainSkillIds ?? []), ...(r?.passiveSkillIds ?? []), ...(r?.activeSkillIds ?? [])]) add(id, 'pilotSkills', x.name)
  }
  for (const x of input.exSkills ?? []) add(x.gameId, 'exSkills', x.name)
  for (const x of input.trainings ?? []) add(x.id, 'trainings', x.name)
  for (const x of input.forms ?? []) add(x.gameRef?.passiveSkillId, 'forms', x.name)
  for (const x of input.bosses ?? []) {
    for (const v of Object.values(x.variants ?? {})) add(v?.templateId, 'bosses', x.name)
  }
  return { byId }
}

/** 效果來源的種類名稱。 */
export const SOURCE_KIND_LABEL: Readonly<Record<SourceRef['kind'], string>> = {
  pilotTpl: '機師',
  computerUnit: '仿生電腦',
  talent: '天賦',
  ndEffect: '神經驅動',
  mainSkill: '指令技能',
  activeSkill: '出手的技能',
  part: '機甲部位',
  wapEntryLevel: '模組',
  weapon: '武器',
  weaponPassive: '武器被動',
  weaponRandomPassive: '武器隨機詞條',
  refit: '改裝',
  research: '科研',
  training: '科研特訓',
  chip: '晶片',
  backpack: '背包',
  componentPair: '元件',
  form: '形態',
  raidEnhance: '討伐強化詞條',
  raidWeek: '討伐週詞條',
  mapGlobal: '地圖效果',
  bossTpl: '首領',
  bossTrigger: '首領機制',
  override: '指定的效果',
}

/** 每種來源在哪些集合裡找名稱，前面的優先；沒列的種類沒有名稱可找。 */
const NAMED_IN: Partial<Record<SourceRef['kind'], SourceCollection[]>> = {
  pilotTpl: ['pilots'],
  computerUnit: ['pilotSkills', 'pilots'],
  ndEffect: ['pilots'],
  part: ['mechs'],
  weapon: ['weapons'],
  refit: ['weapons'],
  backpack: ['backpacks'],
  componentPair: ['components'],
  wapEntryLevel: ['modules'],
  form: ['forms'],
  bossTpl: ['bosses'],
  bossTrigger: ['bosses'],
  mainSkill: ['pilotSkills', 'exSkills'],
  training: ['trainings'],
  activeSkill: ['pilotSkills'],
  talent: ['pilotSkills'],
  weaponPassive: ['pilotSkills'],
}

/**
 * 「武器〈碎狼牙〉」；查不到時只寫「武器」。有 slot 時附在後面。
 * @param slotName 槽位代號 → 畫面上的說法（武器 key、部位、神經驅動分區…）；回 undefined 就不寫
 * showCodes：查不到名稱寫「武器 #10203」，查不到槽位照寫代號
 */
export function sourceLabel(
  ref: SourceRef, idx: SourceNameIndex, slotName?: (slot: string) => string | undefined, { showCodes = false }: CodeOption = {},
): string {
  const kind = SOURCE_KIND_LABEL[ref.kind] ?? ref.kind
  if (ref.kind === 'chip') return kind // 整套晶片一筆，編號沒有對應的站上資料
  const ally = ref.kind === 'override' && allyLabel(ref.id) // 請求指定「已經在身上」的：編號就是效果
  if (ally) return `隊友效果〈${ally}〉`
  const affix = ref.kind === 'weaponRandomPassive' && affixLabel(ref.id)
  const hits = affix ? [] : idx.byId.get(ref.id) ?? []
  const pick = (NAMED_IN[ref.kind] ?? []).map((c) => hits.find((h) => h.collection === c)).find(Boolean)
  const lv = ref.level !== undefined ? ` Lv.${ref.level}` : ''
  const slot = ref.slot && (slotName?.(ref.slot) ?? (showCodes ? ref.slot : undefined))
  const at = slot && slot !== pick?.name ? `（${slot}）` : ''
  if (affix) return `${kind}〈${affix}〉${at}`
  // 神經驅動的編號是機師的，寫分區比寫機師名有用；槽位有名稱時，下面這幾種的編號也沒有多說什麼
  if (slotName && ((ref.kind === 'ndEffect' && slot) || (!pick && NAMED_BY_SLOT.has(ref.kind)))) return `${kind}${lv}${at}`
  return pick ? `${kind}〈${pick.name}〉${lv}${at}` : `${kind}${showCodes ? ` #${ref.id}` : ''}${lv}${at}`
}

/** 來源的槽位代號 → 說法；武器 key 與神經驅動分區要看配裝，由畫面自己補。 */
export const SOURCE_SLOT_LABEL: Readonly<Record<string, string>> = {
  body: '軀幹', larm: '左臂', rarm: '右臂', leg: '腿部', profession: '職業', size: '尺寸', weaponType: '武器種類',
}

/** 一套配裝只有一份、或靠槽位就認得出來的來源：查不到名稱時不必寫編號。 */
const NAMED_BY_SLOT: ReadonlySet<SourceRef['kind']> = new Set(['part', 'research', 'pilotTpl', 'talent'])

/** 未計入原因的說明（與契約的原因碼一一對應）；驗證台對帳用。 */
export const REASON_LABEL: Readonly<Record<ReasonCode, string>> = {
  condUnsupported: '條件判斷不出來（戰況沒填，或還沒支援）',
  funcTypeUnsupported: '效果尚未支援',
  dynamicUnsupported: '需要戰鬥中的動態狀態',
  timingOutOfScope: '觸發時機不在這次行動內',
  unmappedEntity: '站上實體尚未連結遊戲 ID',
  notInEngineData: '引擎資料沒有這筆記錄',
  twOnly: '台版獨有，資料包沒有',
  serverState: '取決於伺服器端狀態',
  switchOff: '情境開關關閉',
  probabilityExcluded: '機率模式設為不發生',
  flagPending: '待驗證，預設不計',
  bossMechanicExcluded: '首領機制，刻意不計',
  undefinedProperty: '屬性未定義',
}

/** 同一件事寫給玩家看的說法。 */
const PLAYER_REASON: Readonly<Record<ReasonCode, string>> = {
  condUnsupported: '有發動條件，戰況沒填或還不支援，判斷不了',
  funcTypeUnsupported: '還不支援這種效果',
  dynamicUnsupported: '要看戰鬥怎麼進行，只看一次出手算不出來',
  timingOutOfScope: '不是在這次出手時發動',
  unmappedEntity: '站上的資料還沒對上計算用的資料',
  notInEngineData: '計算用的資料還沒有收錄',
  twOnly: '台版才有，計算用的資料還沒有',
  serverState: '由遊戲伺服器決定，算不出來',
  switchOff: '靠運氣才發動，這次當作不發生',
  probabilityExcluded: '靠運氣才發動，這次當作不發生',
  flagPending: '還沒有驗證過，先不算',
  bossMechanicExcluded: '首領的特殊機制，不算在內',
  undefinedProperty: '還不知道這種屬性怎麼影響傷害',
}

/** 未計入的原因；後端比網站新、多了還沒翻的原因碼時寫「其他原因」。 */
export const reasonText = (reason: ReasonCode, { showCodes = false }: CodeOption = {}): string =>
  showCodes ? REASON_LABEL[reason] ?? reason : PLAYER_REASON[reason] ?? '其他原因'
