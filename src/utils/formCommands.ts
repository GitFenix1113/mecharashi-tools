// 變身指令 —— 曜的變構、海莉絲的粒子爆發（2027-01-01）
//
// 遊戲要等機師行動結束、跳出選單時才看得到這些指令，出擊前沒有任何畫面解釋它。
// 本檔把「有哪些指令」「花什麼資源」「那個資源從哪裡來」整理成一份可以直接畫的資料。
//
// 後台只維護兩樣：`pilot.formCommandIds`（指令清單）與 `pilot.formCommandNote`（站方補充）。
// 其餘一律反查，不落盤：
//   · 資源 ← 指令正文引用到的資源型 BUFF（buffType === 'resource'）
//   · 與資源有關的效果 ← 天賦／技能／專武／神經驅動／模組正文裡含 `[資源]` 的那幾句
// 另存一份收支表的話，任何一支技能改數字都得記得回來改它，而兩邊對不上時沒有東西會出聲。
//
// 純函式、無 React / Firestore 依賴，可單測（npm test）。

import type {
  DescriptionRefs, GameBuff, Module, NeuralDriveAbility, Pilot, PilotSkillDoc, Weapon,
} from '../types'
import { buildSkillMap, resolvePilotSkills } from './pilotSkills.ts'
import { resolveWeaponSkills } from './weaponSkills.ts'
import { resolveNeuralDriveLevel, buildNdAbilityMap } from './neuralDriveAbilities.ts'

export interface FormCommandEffectLine {
  text: string
  /** 只出現在強化後天賦裡的句子（潛能第 3 階起才有） */
  strengthenedOnly?: boolean
}

/** 同一個來源（一個天賦、一支技能…）裡與資源有關的句子。 */
export interface FormCommandEffect {
  /** 來源的穩定鍵，供 React key 與去重 */
  key: string
  /** 來源標籤：天賦／技能／專武／`β・算力 1`／模組 */
  source: string
  name: string
  lines: FormCommandEffectLine[]
  refs?: DescriptionRefs
}

export interface FormCommandView {
  commands: PilotSkillDoc[]
  /** 指令花掉的資源（曜＝變構能、海莉絲＝激發能） */
  resources: GameBuff[]
  effects: FormCommandEffect[]
}

export interface FormCommandSources {
  pilotSkills: PilotSkillDoc[]
  buffs: readonly GameBuff[]
  neuralDriveAbilities: NeuralDriveAbility[]
  modules: readonly Module[]
  /** 這位機師的專武；專武技能若提到資源也要列出來 */
  exclusiveWeapons?: readonly Weapon[]
}

/** 官方正文的分句：分號（全半形混用）與換行。逗號是同一句的條件，不切。 */
export const splitSentences = (text: string | undefined): string[] =>
  (text ?? '').split(/[;；\n]/).map((s) => s.trim()).filter(Boolean)

/** 這份側錄表裡，哪些 `[文字]` 指向指定的 BUFF。 */
function tokensOf(refs: DescriptionRefs | undefined, buffIds: ReadonlySet<string>): string[] {
  return Object.entries(refs ?? {})
    .filter(([, r]) => r?.refType === 'buff' && buffIds.has(r.refId))
    .map(([k]) => `[${k}]`)
}

/**
 * 指令正文引用到的資源型 BUFF，依出現順序去重。
 * `buffs` 還沒載入時回空陣列——畫面先只畫指令，等載完再補上資源與效果。
 */
export function commandResources(commands: readonly PilotSkillDoc[], buffs: readonly GameBuff[]): GameBuff[] {
  const out: GameBuff[] = []
  for (const c of commands) {
    for (const r of Object.values(c.descriptionRefs ?? {})) {
      if (r?.refType !== 'buff' || out.some((b) => b.id === r.refId)) continue
      const buff = buffs.find((b) => b.id === r.refId)
      if (buff?.buffType === 'resource') out.push(buff)
    }
  }
  return out
}

/** 沒有設定變身指令的機師回 `null`（89 位），呼叫端據此整塊不畫。 */
export function formCommandView(
  pilot: Pick<Pilot, 'talents' | 'skills' | 'neuralDrive' | 'formCommandIds'>,
  src: FormCommandSources,
): FormCommandView | null {
  if (!pilot.formCommandIds?.length) return null
  const skillMap = buildSkillMap(src.pilotSkills)
  const commands = resolvePilotSkills(pilot.formCommandIds, skillMap)
  const resources = commandResources(commands, src.buffs)
  return { commands, resources, effects: resources.length ? resourceEffects(pilot, src, skillMap, resources) : [] }
}

function resourceEffects(
  pilot: Pick<Pilot, 'talents' | 'skills' | 'neuralDrive' | 'formCommandIds'>,
  src: FormCommandSources,
  skillMap: Map<string, PilotSkillDoc>,
  resources: readonly GameBuff[],
): FormCommandEffect[] {
  const ids = new Set(resources.map((b) => b.id))
  const out: FormCommandEffect[] = []
  const add = (
    key: string, source: string, name: string, text: string | undefined, refs: DescriptionRefs | undefined,
    baseText?: string,
  ) => {
    const tokens = tokensOf(refs, ids)
    if (!tokens.length) return
    const base = baseText === undefined ? null : new Set(splitSentences(baseText))
    const lines = splitSentences(text)
      .filter((s) => tokens.some((t) => s.includes(t)))
      .map((s): FormCommandEffectLine => (base && !base.has(s) ? { text: s, strengthenedOnly: true } : { text: s }))
    if (lines.length) out.push({ key, source, name, lines, refs })
  }

  for (const t of pilot.talents ?? []) {
    add(`talent:${t.name}`, '天賦', t.name, t.descriptionMax || t.description, t.descriptionRefs,
      t.descriptionMax ? t.description : undefined)
  }

  // 技能：持有技能，加上它們正文引用到的子技能（虛冕／落穹寫在〈虛冕落穹〉底下、不在持有清單裡）。
  // 指令自己不列——它們就在這一區的正上方，再列一次只是重複「消耗2點」。
  const seen = new Set<string>(pilot.formCommandIds)
  const walk = (skill: PilotSkillDoc, source: string) => {
    if (skill.id) {
      if (seen.has(skill.id)) return
      seen.add(skill.id)
    }
    add(`skill:${skill.id || skill.name}`, source, skill.name, skill.description, skill.descriptionRefs)
    for (const r of Object.values(skill.descriptionRefs ?? {})) {
      const child = r?.refType === 'skill' ? skillMap.get(r.refId) : undefined
      if (child) walk(child, source)
    }
  }
  for (const s of resolvePilotSkills(pilot.skills, skillMap)) walk(s, '技能')
  for (const w of src.exclusiveWeapons ?? []) {
    for (const s of resolveWeaponSkills(w.skills, skillMap)) {
      add(`weapon:${w.id}:${s.name}`, '專武', s.name, s.description, s.descriptionRefs)
    }
  }

  const abilities = buildNdAbilityMap(src.neuralDriveAbilities)
  for (const zone of pilot.neuralDrive ?? []) {
    for (const lv of zone.levels ?? []) {
      const a = resolveNeuralDriveLevel(lv, abilities)
      add(`nd:${zone.name}:${lv.level}`, `${zone.name}・算力 ${lv.minSum}`, a.name, a.description,
        a.descriptionRefs ?? lv.descriptionRefs)
    }
  }

  // 模組沒有「屬於哪位機師」的欄位，引用到這個資源的就是（觀星者單元）
  for (const m of src.modules) add(`module:${m.id}`, '機甲模組', m.name, m.description, m.descriptionRefs)
  return out
}
