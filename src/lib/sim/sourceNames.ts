// ─── 效果來源 → 站上名稱（PLAN-065-C C-4）──────────────────────────────────────
//
// 回應裡的效果來源只有 { kind, id }（遊戲 ID）。這裡把站上各集合的 gameRef 反查成名稱，
// 讓「已計入／未計入」清單看得懂。查不到就只寫種類，不猜；驗證台另外把遊戲 ID 寫出來（showCodes）。
// 不同集合的編號會撞在一起（技能與元件就撞過），所以一種來源只在它自己的集合裡找，其他集合剛好同號不算。
//
// 純函式，可單測（npm test）。

import type {
  Backpack, Boss, Component, DescriptionRefs, ExSkill, GameBuff, Mech, MechForm, Module, NeuralDriveAbility, Pilot, PilotSkillDoc, Training, Weapon,
} from '../../types/index.ts'
import { resolveNeuralDriveLevel } from '../../utils/neuralDriveAbilities.ts'
import { displayKeyword } from '../../utils/refKey.ts'
import { allyLabel } from './allyEffects.ts'
import type { GameId, ReasonCode, SourceRef } from './contract.ts'
import type { CodeOption } from './situation.ts'
import { affixLabel } from './weaponAffixes.ts'

export type SourceCollection =
  | 'pilots' | 'mechs' | 'weapons' | 'modules' | 'components' | 'backpacks' | 'pilotSkills' | 'exSkills' | 'trainings' | 'forms' | 'bosses'

/** 站上的一段說明與裡面 [xxx] 指到什麼；分級的東西各級寫在 levels，沒寫的沿用外層 */
interface Described {
  description?: string
  descriptionRefs?: DescriptionRefs
  levels?: ReadonlyArray<{ level: number; description?: string; descriptionRefs?: DescriptionRefs }>
}

type Named = Described & { name: string }

interface SourceHit { collection: SourceCollection; name: string; doc: Named }

/** 天賦、神經驅動給的攻擊指令：玩家不能自己帶，站上的技能資料沒有登錄編號，所以另外列。後端多給一種時補在這裡，沒補之前畫面不會列出來 */
const GRANTED_SKILLS: ReadonlyArray<[id: GameId, name: string]> = [[400541, '雙肩打擊'], [400550, '雙肩打擊']]

export interface SourceNameIndex {
  byId: ReadonlyMap<GameId, ReadonlyArray<SourceHit>>
  /** 指令技能、EX 技能與效果給的指令的編號 → 站上的技能（出手的技能用得到，見 findSource、skillName） */
  mainSkills: ReadonlyMap<GameId, readonly SourceHit[]>
  /** BUFF 文件 ID → 名稱（說明裡的引用寫的是文件 ID） */
  buffNameOf: ReadonlyMap<string, string>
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
  buffs?: Iterable<GameBuff>
}

export function buildSourceNameIndex(input: SourceNameInput): SourceNameIndex {
  const byId = new Map<GameId, SourceHit[]>()
  const mainSkills = new Map<GameId, SourceHit[]>()
  const add = (id: GameId | undefined, collection: SourceCollection, doc: Named, into = byId) => {
    if (id === undefined || !Number.isFinite(id)) return
    const list = into.get(id) ?? []
    if (!list.some((x) => x.collection === collection && x.name === doc.name)) list.push({ collection, name: doc.name, doc })
    into.set(id, list)
  }
  for (const x of input.pilots ?? []) add(x.gameRef?.pilotInfoId, 'pilots', x)
  for (const x of input.mechs ?? []) add(x.gameRef?.suitId, 'mechs', x)
  for (const x of input.weapons ?? []) add(x.gameRef?.weaponInfoId, 'weapons', x)
  for (const x of input.modules ?? []) {
    add(x.gameRef?.entryId, 'modules', x)
    add(x.gameRef?.itemId, 'modules', x)
  }
  for (const x of input.components ?? []) add(x.gameRef?.weaponEntryId, 'components', x)
  for (const x of input.backpacks ?? []) add(x.gameRef?.backpackInfoId, 'backpacks', x)
  for (const x of input.pilotSkills ?? []) {
    const r = x.gameRef
    for (const id of [...(r?.mainSkillIds ?? []), ...(r?.passiveSkillIds ?? []), ...(r?.activeSkillIds ?? [])]) add(id, 'pilotSkills', x)
    for (const id of r?.mainSkillIds ?? []) add(id, 'pilotSkills', x, mainSkills)
  }
  for (const x of input.exSkills ?? []) {
    add(x.gameId, 'exSkills', x)
    add(x.gameId, 'exSkills', x, mainSkills)
  }
  for (const [id, name] of GRANTED_SKILLS) if (!mainSkills.has(id)) add(id, 'pilotSkills', { name }, mainSkills)
  for (const x of input.trainings ?? []) add(x.id, 'trainings', x)
  for (const x of input.forms ?? []) add(x.gameRef?.passiveSkillId, 'forms', x)
  for (const x of input.bosses ?? []) {
    for (const v of Object.values(x.variants ?? {})) add(v?.templateId, 'bosses', x)
  }
  return { byId, mainSkills, buffNameOf: new Map([...(input.buffs ?? [])].map((x) => [x.id, x.name])) }
}

/** 指令技能的編號 → 名稱；查不到回 undefined，不要把編號寫給玩家看。 */
export const skillName = (idx: SourceNameIndex, id: GameId): string | undefined => idx.mainSkills.get(id)?.[0].name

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
  pilotTpl: ['pilots', 'pilotSkills'],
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

/** 這套配裝自己的資料：天賦與神經驅動站上掛在機師底下，要看配裝才知道是哪一個。 */
export interface LoadoutOwn {
  pilot?: Pilot
  ndAbilities?: Map<string, NeuralDriveAbility>
  /** 武器 key → 畫面上的說法；回 undefined 就不寫 */
  weaponName?: (key: string) => string | undefined
}

const zoneOf = (slot: string | undefined): number => Number(/^zone(\d+)$/.exec(slot ?? '')?.[1] ?? -1)

/** 這位機師自己的天賦或神經驅動能力；目標那邊的、認不出是哪一個的不猜。 */
function ownSource(ref: SourceRef, { pilot, ndAbilities }: LoadoutOwn): Named | undefined {
  if (!pilot || ref.owner !== 'atk') return undefined
  if (ref.kind === 'talent') return pilot.talents?.length === 1 ? pilot.talents[0] : undefined
  if (ref.kind !== 'ndEffect') return undefined
  const level = pilot.neuralDrive?.[zoneOf(ref.slot)]?.levels.find((l) => l.level === ref.level)
  return level && resolveNeuralDriveLevel(level, ndAbilities ?? new Map())
}

const findSource = (ref: SourceRef, idx: SourceNameIndex): SourceHit | undefined => {
  const hits = idx.byId.get(ref.id) ?? []
  const hit = (NAMED_IN[ref.kind] ?? []).map((c) => hits.find((h) => h.collection === c)).find(Boolean)
  if (hit || ref.kind !== 'activeSkill') return hit
  // 站上的技能登錄的是指令技能的編號；出手的那一招是它後面再多一碼（同一個技能有好幾招時依序排）
  const main = idx.mainSkills.get(Math.floor(ref.id / 10)) ?? []
  return main.length === 1 ? main[0] : undefined
}

export interface SourceLabelOption extends CodeOption { own?: LoadoutOwn }

/**
 * 「武器〈碎狼牙〉」；查不到時只寫「武器」。有 slot 時附在後面。
 * @param slotName 槽位代號 → 畫面上的說法（武器 key、部位、神經驅動分區…）；回 undefined 就不寫
 * showCodes：查不到名稱寫「武器 #10203」，查不到槽位照寫代號
 */
export function sourceLabel(
  ref: SourceRef, idx: SourceNameIndex, slotName?: (slot: string) => string | undefined, { showCodes = false, own = {} }: SourceLabelOption = {},
): string {
  const text = SOURCE_KIND_LABEL[ref.kind] ?? ref.kind
  if (ref.kind === 'chip') return text // 整套晶片一筆，編號沒有對應的站上資料
  const ally = ref.kind === 'override' && allyLabel(ref.id) // 請求指定「已經在身上」的：編號就是效果
  if (ally) return `隊友效果〈${ally}〉`
  const affix = ref.kind === 'weaponRandomPassive' && affixLabel(ref.id)
  const pick = affix ? undefined : findSource(ref, idx)
  const lv = ref.level !== undefined ? ` Lv.${ref.level}` : ''
  const slot = ref.slot && (slotName?.(ref.slot) ?? (showCodes ? ref.slot : undefined))
  const at = slot && slot !== pick?.name ? `（${slot}）` : ''
  if (affix) return `${text}〈${affix}〉${at}`
  const mine = ownSource(ref, own)?.name
  // 神經驅動能力的名稱自己就帶級數，分區的第幾級只有對帳時才寫
  if (mine) return `${text}〈${mine}〉${ref.kind === 'ndEffect' && !showCodes ? '' : lv}${at}`
  // 神經驅動的編號是機師的，寫分區比寫機師名有用；槽位有名稱時，下面這幾種的編號也沒有多說什麼
  if (slotName && ((ref.kind === 'ndEffect' && slot) || (!pick && NAMED_BY_SLOT.has(ref.kind)))) return `${text}${lv}${at}`
  // 機師的編號有兩種：機師本人，或他天生就會的技能
  const kind = ref.kind === 'pilotTpl' && pick?.collection === 'pilotSkills' ? '機師技能' : text
  return pick ? `${kind}〈${pick.name}〉${lv}${at}` : `${kind}${showCodes ? ` #${ref.id}` : ''}${lv}${at}`
}

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** 說明寫成一層一層疊的：「3 層[甲]」「[甲]，可疊加 4 層」 */
const stacks = (key: string) => new RegExp(`層數?的?\\[${escaped(key)}\\]|\\[${escaped(key)}\\][，,]?(?:最多)?可?疊加`)
/** 說明寫成有或沒有的：「獲得[甲]」「進入[甲]狀態」；「獲得 1 點[甲]」是累積的，不算 */
const enters = (key: string) => new RegExp(`(?:獲得|進入)(?:[^，,；;。\\n]{0,23}[^，,；;。\\n點])?\\[${escaped(key)}\\]`)
/** 目標站在某個領域裡：「[甲]範圍內」 */
const within = (key: string) => new RegExp(`\\[${escaped(key)}\\](?:範圍)?內`)
/** 專武的說明開頭：「強化[甲]效果」 */
const BOOSTED = /^強化\[([^\]]+)\]/

/**
 * 站上沒有對到編號的效果叫什麼：看來源的說明提到哪一個。說明沒寫、或分不出是哪一個就不猜，回 undefined。
 * stack＝會疊層的（用總名，等級不是它的）、self＝自己有或沒有的狀態、target＝目標身上有或沒有的。
 */
export type SourceEffect = (sources: readonly SourceRef[], how: 'stack' | 'self' | 'target') => string | undefined

const only = (found: ReadonlySet<string>): string | undefined => (found.size === 1 ? [...found][0] : undefined)

/** 一套配裝的來源名稱：畫面各處共用同一份，配裝頁與驗證台寫的才會一樣。 */
export function loadoutSourceNames(idx: SourceNameIndex, own: LoadoutOwn, option: CodeOption = {}): { sourceText: (src: SourceRef) => string; sourceEffect: SourceEffect } {
  const slotName = (slot: string) => own.pilot?.neuralDrive?.[zoneOf(slot)]?.name ?? SOURCE_SLOT_LABEL[slot] ?? own.weaponName?.(slot)
  return {
    sourceText: (src) => sourceLabel(src, idx, slotName, { ...option, own }),
    sourceEffect: (sources, how) => {
      const [stacked, states, places, talents] = [new Set<string>(), new Set<string>(), new Set<string>(), new Set<string>()]
      for (const src of sources) {
        const doc: Described | undefined = ownSource(src, own) ?? findSource(src, idx)?.doc
        const level = doc?.levels?.find((l) => l.level === src.level)
        const text = level?.description ?? doc?.description ?? ''
        for (const [key, { refType, refId }] of Object.entries(level?.descriptionRefs ?? doc?.descriptionRefs ?? {})) {
          if (refType !== 'buff' && refType !== 'term') continue
          if (stacks(key).test(text)) stacked.add((refType === 'buff' && idx.buffNameOf.get(refId)) || displayKeyword(key))
          else if (refType === 'buff' && enters(key).test(text)) states.add(displayKeyword(key))
          if (within(key).test(text)) places.add(displayKeyword(key))
        }
        const talent = displayKeyword(BOOSTED.exec(text)?.[1] ?? '')
        if (own.pilot?.talents?.some((t) => t.name === talent)) talents.add(talent)
      }
      if (how !== 'self') return only(how === 'stack' ? stacked : places)
      // 說明寫「強化[天賦]效果」的用那個天賦當名稱；同一段又寫了會獲得別的狀態時，分不出是哪一個
      if (talents.size === 0) return only(states)
      return states.size === 0 && only(talents) ? `${SOURCE_KIND_LABEL.talent}〈${only(talents)}〉 的效果` : undefined
    },
  }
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
