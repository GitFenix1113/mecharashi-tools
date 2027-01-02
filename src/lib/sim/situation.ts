// ─── 戰況輸入：回應列出的開關 → 畫面欄位 → 下一次請求（PLAN-065-E E-1）─────────────
//
// 引擎算完會在 results[].switches 列出「這套配裝×這個目標」還想知道的戰況（層數、距離、有沒有某個狀態…），
// 畫面照單顯示欄位，填好後原樣放回 scenario.switches 再算一次。耐久百分比不在開關裡，走契約既有的 numeric。
//
// 鍵一律原樣送回。只有顯示名稱會看鍵的寫法（switchLabel）：認不得就改用效果來源當名稱，不影響計算。
// 沒填＝不送，由引擎採預設（見 ScenarioSwitch.default）。
// 隊友給的效果引擎列不出來，由使用者從常用清單選（allyEffects.ts），走 scenario.declared。
//
// 純函式，可單測（npm test）。

import type { GameBuff } from '../../types/index.ts'
import { allyLabel, declaredOf, type AllyPick } from './allyEffects.ts'
import type { GameId, ScenarioSwitch, SimNumericInputsV1, SimResultV1, SimScenarioV1, SourceRef, SimWarningV1 } from './contract.ts'
import type { SourceEffect } from './sourceNames.ts'

/** 引擎問過的一個開關；jobs＝最近一次計算裡哪幾個動作用得到（空的＝這次沒問到，但還留著填過的值）。 */
export interface AskedSwitch extends ScenarioSwitch {
  jobs: number[]
}

export interface SituationInput {
  /** 目標與自己剩餘的耐久（0–100），空字串＝沒填 */
  targetHp: string
  selfHp: string
  /** 開關鍵 → 填的內容；是非題存 'yes'／'no' */
  values: Record<string, string>
  asked: AskedSwitch[]
  /** 選了哪些隊友效果；和配裝無關，換機師也保留 */
  allies: AllyPick[]
  /** 填的時候是哪位機師；換機師後只留數字類（層數與狀態是那位機師的配裝才有的） */
  pilotId?: string
}

export const EMPTY_SITUATION: SituationInput = { targetHp: '', selfHp: '', values: {}, asked: [], allies: [] }

const isFilled = (v: string | undefined): v is string => v !== undefined && v.trim() !== ''

/**
 * 要人填的開關。選了隊友效果之後，引擎會把它也列成一格；來源只有「請求自己指定的」就是這種，填了也以隊友效果為準，不列。
 */
export const openSwitches = (r: SimResultV1): ScenarioSwitch[] =>
  r.switches.filter((s) => s.sources.length === 0 || s.sources.some((x) => x.kind !== 'override'))

/**
 * 一次計算之後更新要問的清單：這次問到的全部列出，之前問過、已經填值的也留著（否則會變成看不見卻仍送出）。
 * 同一個鍵在不同動作的範圍可能不同，取最寬的。之前就列過的照原本的順序，正在填的那一格才不會跳走。
 */
export function mergeAsked(prev: SituationInput, results: readonly SimResultV1[]): AskedSwitch[] {
  const out = new Map<string, AskedSwitch>()
  for (const r of results) {
    for (const s of openSwitches(r)) {
      const had = out.get(s.id)
      if (!had) { out.set(s.id, { ...s, jobs: [r.job] }); continue }
      if (!had.jobs.includes(r.job)) had.jobs.push(r.job)
      if (s.min !== undefined && had.min !== undefined) had.min = Math.min(had.min, s.min)
      if (s.max !== undefined && had.max !== undefined) had.max = Math.max(had.max, s.max)
      const more = s.sources.filter((x) => !had.sources.some((y) => sameSource(x, y)))
      if (more.length > 0) had.sources = [...had.sources, ...more]
    }
  }
  for (const s of prev.asked) {
    if (!out.has(s.id) && isFilled(prev.values[s.id])) out.set(s.id, { ...s, jobs: [] })
  }
  const before = new Map(prev.asked.map((s, i) => [s.id, i]))
  const place = (s: AskedSwitch) => before.get(s.id) ?? before.size
  return [...out.values()].sort((a, b) => place(a) - place(b))
}

const sameSource = (a: ScenarioSwitch['sources'][number], b: ScenarioSwitch['sources'][number]) =>
  a.kind === b.kind && a.id === b.id && a.level === b.level && a.slot === b.slot && a.owner === b.owner

/** 換了機師時只留位置與數量（層數、狀態、彈藥是那位機師的配裝才有的）；同一位機師換裝備不動，方便比較。 */
export function situationFor(input: SituationInput, pilotId: string | undefined): SituationInput {
  if (input.pilotId === pilotId || pilotId === undefined) return input
  const asked = input.asked.filter((s) => switchGroup(s) === 'num' && s.tier === 'num')
  const keep = new Set(asked.map((s) => s.id))
  return { ...input, pilotId, asked, values: Object.fromEntries(Object.entries(input.values).filter(([k]) => keep.has(k))) }
}

/** 拿掉後端不再問的欄位（排程的 gone）；沒有要拿掉的就原樣交回。 */
export function withoutGone(input: SituationInput, gone: ReadonlySet<string>): SituationInput {
  if (!input.asked.some((s) => gone.has(s.id))) return input
  return { ...input, asked: input.asked.filter((s) => !gone.has(s.id)), values: Object.fromEntries(Object.entries(input.values).filter(([id]) => !gone.has(id))) }
}

/** 0–100 的百分比；空的回 null，填錯回 undefined。 */
export function parsePct(text: string): number | null | undefined {
  if (!isFilled(text)) return null
  const n = Number(text)
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : undefined
}

/**
 * 一個開關填的內容 → 要送的值；空的回 null，填錯（不是整數、超出範圍）回 undefined。
 * 層數超過上限不算填錯，照原樣送：上限會隨裝備變，由引擎夾回（畫面見 overMax）。
 */
export function parseSwitch(spec: ScenarioSwitch, text: string | undefined): boolean | number | string | null | undefined {
  if (!isFilled(text)) return null
  if (spec.kind === 'bool') return text === 'yes' ? true : text === 'no' ? false : undefined
  if (spec.kind === 'enum') return spec.options?.includes(text) ? text : undefined
  const n = Number(text)
  if (!Number.isFinite(n) || (spec.kind !== 'percent' && !Number.isInteger(n))) return undefined
  return n >= (spec.min ?? 0) && (spec.kind === 'stacks' || n <= (spec.max ?? Infinity)) ? n : undefined
}

/** 層數填得比上限多：會以上限計。 */
export function overMax(spec: ScenarioSwitch, text: string | undefined): boolean {
  const v = parseSwitch(spec, text)
  return spec.kind === 'stacks' && spec.max !== undefined && typeof v === 'number' && v > spec.max
}

/** 畫面輸入 → 情境裡的 switches、declared 與 numeric。填錯的不送（畫面會標紅）。 */
export function situationScenario(input: SituationInput): Pick<SimScenarioV1, 'switches' | 'declared' | 'numeric'> {
  const switches: SimScenarioV1['switches'] = {}
  for (const s of input.asked) {
    const v = parseSwitch(s, input.values[s.id])
    if (v !== null && v !== undefined) switches[s.id] = v
  }
  const numeric: SimNumericInputsV1 = {}
  const [target, self] = [parsePct(input.targetHp), parsePct(input.selfHp)]
  if (typeof target === 'number') numeric.targetHpPct = target
  if (typeof self === 'number') numeric.selfHpPct = self
  return { switches, declared: declaredOf(input.allies), numeric }
}

/** 填了幾項戰況（不含隊友效果），填錯沒送的不算。 */
export function filledCount(input: SituationInput): number {
  const { switches, numeric } = situationScenario(input)
  return Object.keys(switches).length + Object.keys(numeric).length
}

/** 會疊的層數、狀態有沒有在身上，全部填成上限（看「疊滿」時是多少）。距離、地形、耐久、靠運氣的、隨機抽到才有的不動。 */
export function fillStacks(input: SituationInput): Record<string, string> {
  const values = { ...input.values }
  for (const s of input.asked) {
    if (s.tier === 'T2b') values[s.id] = 'yes'
    else if (s.tier === 'T2c' && s.max !== undefined) values[s.id] = String(s.max)
  }
  return values
}

// ─── 顯示 ────────────────────────────────────────────────────────────────────

const PARTS = ['軀幹', '左臂', '右臂', '腿部']

/** 寫著「部位被…」的效果，遊戲裡一個部位一個編號、依軀幹、左臂、右臂、腿部連號，站上收在同一級。不是這種就回空的。 */
function partsOf(ids: readonly number[], description: string | undefined): ReadonlyMap<GameId, string> {
  const sorted = [...ids].sort((a, b) => a - b)
  const inFours = sorted.length > 0 && sorted.length % 4 === 0 && sorted.every((id, i) => i % 4 === 0 || id === sorted[i - 1] + 1)
  return new Map(inFours && description?.startsWith('部位被') ? sorted.map((id, i) => [id, PARTS[i % 4]]) : [])
}
/** 名稱後面的部位 */
export const PART_TAIL = new RegExp(`（(${PARTS.join('|')})）$`)

/** 官方 BUFF 編號 → 站上名稱（分級的用那一級的名稱，一個部位一個編號的附上部位）。 */
export function buildBuffNames(buffs: Iterable<GameBuff>): ReadonlyMap<GameId, string> {
  const out = new Map<GameId, string>()
  const add = (ids: readonly number[] = [], name: string, description?: string) => {
    const parts = partsOf(ids, description)
    for (const id of ids) if (!out.has(id)) out.set(id, parts.has(id) ? `${name}（${parts.get(id)}）` : name)
  }
  for (const b of buffs) {
    // 好幾級共用同一個編號時分不出是哪一級，用總名
    const all = (b.levels ?? []).flatMap((l) => l.gameRef?.bufIds ?? [])
    add(all.filter((id, i) => all.indexOf(id) !== i), b.name)
    for (const l of b.levels ?? []) add(l.gameRef?.bufIds, l.name ?? `${b.name} Lv.${l.level}`, l.description)
    add(b.gameRef?.bufIds, b.name, b.description)
  }
  return out
}

const FIXED: Readonly<Record<string, string>> = {
  distance: '與目標的距離（格）',
  'distance:center': '與目標中心的距離（格）',
  moved: '這次行動已移動幾格',
  targets: '這次打到幾個目標',
  ap: '出手前的 AP',
  'ap:spent': '這次花掉的 AP',
  ammo: '出手前彈倉剩幾發',
  extra: '這次是再攻擊',
  'extra:same': '這次〔再攻擊〕放的是剛才觸發它的那一招',
  'link:no': '沒有隊友協力這次攻擊',
  'cooling:12': '冷卻中的強襲與指令技能數（不含這一招）',
  broke: '這次主攻擊打壞了目標的部位',
  kill: '這次主攻擊擊毀了目標',
  sameTarget: '和上次攻擊同一個目標',
  spend: '這次要消耗幾層',
  'counter:yes': '目標可以反擊',
  'counter:no': '目標無法反擊',
  'line:0': '目標在斜格方向',
  'line:1': '目標在同一直線上',
  'line:2': '目標在同一直線上',
  'squad:otherJobs': '不同職業的隊友數',
  'squad:hurt': '耐久不滿的我方數（含自己）',
  'squad:acted': '這一回合已經行動完的其他隊友數',
  'hp:target:body': '目標軀幹剩餘耐久（%）',
  'hp:target:larm': '目標左臂剩餘耐久（%）',
  'hp:target:rarm': '目標右臂剩餘耐久（%）',
  'hp:target:leg': '目標腿部剩餘耐久（%）',
}
const WHO: Readonly<Record<string, string>> = { ally: '友軍', enemy: '敵機', all: '機體', f52: '親衛' }
const SLOT: Readonly<Record<string, string>> = { 0: '左手', 1: '右手', 2: '左肩', 3: '右肩', 4: '背部' }
const TERRAIN: Readonly<Record<string, string>> = { 0: '地形效果', 4: '燃燒地形', 5: '領域', 7: '煙幕' }
const COUNTED: Readonly<Record<string, string>> = { 1: '增益效果', 2: '減益效果', 3: '增益與減益效果' }
/** 和 COUNTED 同一種編號，問的是某一個標記 */
const COUNTED_MARK: Readonly<Record<string, string>> = { 59: '〔戰損〕' }
/** marks、marked 用的是另一種編號，不能和 COUNTED 共用。perUnit＝要填的是有幾台 */
const MARKS: Readonly<Record<string, { name: string; perUnit?: true }>> = {
  1: { name: '增益效果' }, 2: { name: '減益效果' },
  26: { name: '〔膽怯〕' }, 72: { name: '〔戰損〕' }, 73: { name: '〔任命〕', perUnit: true }, 75: { name: '〔磁能鎖定〕' }, 85: { name: '〔仇楔〕', perUnit: true },
}
const TERRAIN_EFFECT: Readonly<Record<string, string>> = { 4003081: '燃燒地形' }
/** 站上沒有建成 BUFF、照來源取名又會和別的同名的效果；名稱照官方文字。 */
const EFFECT_NAMES: ReadonlyMap<GameId, string> = new Map([
  [7000101, '援護防禦'], [200342, '撕裂框架·迴避率提升'], [200344, '撕裂框架·暴擊率提升'],
  [206505, '格鬥武器標記'], [206506, '突擊武器標記'], [206507, '射擊武器標記'], [206508, '戰術武器標記'], [206509, '空武器標記'],
  [7101504, '移動阻礙 Ⅰ'],
])

/** 要不要把查不到名稱的東西寫成遊戲編號。預設不寫，玩家看不懂；驗證台對帳要用，才打開。 */
export interface CodeOption { showCodes?: boolean }
export interface LabelOption extends CodeOption {
  /** 站上沒對到編號的效果，從來源的說明找名稱（見 sourceNames.ts） */
  sourceEffect?: SourceEffect
}

/** 範圍編號 → 說明。 */
function areaText(n: number, showCodes: boolean): string {
  if (n === -1) return '武器射程內'
  if (n >= 3 && n <= 7) return `周圍 ${n - 2} 格內`
  if (n === 30 || n === 31) return `周圍 ${n - 29} 圈內`
  if (n === 64) return '場上'
  return showCodes ? `範圍 ${n} 內` : '特定範圍內'
}

/**
 * 數場上有幾台、幾個、幾格的開關：名稱與單位；不是這一類就回 undefined。
 * 鍵寫了數誰、在哪個範圍、數哪一種，照著組字；認不得是哪一種時寫是誰的條件（fit）。
 */
function tally(id: string, fit = '', showCodes = false): { name: string; unit: string } | undefined {
  const [, how, who, shape, kind] = /^(marks|marked):(\w+):(-?\d+):(\d+)$/.exec(id) ?? []
  if (how) {
    const [area, on, mark] = [areaText(Number(shape), showCodes), who === 'us' ? '友軍' : WHO[who] ?? '機體', MARKS[kind]]
    if (how === 'marked' || mark?.perUnit) return { name: `${area}攜帶${mark?.name ?? `${fit}效果`}的${on}數`, unit: '台' }
    return { name: `${area}${on}${mark ? `的${mark.name}` : `身上${fit}效果`}總數`, unit: '個' }
  }
  const [, terrain, side] = /^terrain:count:(\d+):(\d)$/.exec(id) ?? []
  if (terrain) return { name: `場上${side === '1' ? '友方' : side === '2' ? '敵方' : ''}${TERRAIN_EFFECT[terrain] ?? `${fit}地形`}數`, unit: '格' }
  const [, target, set] = /^count:(target:)?(\d+)$/.exec(id) ?? []
  return COUNTED_MARK[set] ? { name: `${target ? '目標' : '自己'}身上的${COUNTED_MARK[set]}數`, unit: '個' } : undefined
}

/** 這個開關問的是哪個效果：站上的 BUFF → 隊友效果清單 → 來源說明裡提到的。都沒有就回 undefined。 */
function effectName(s: ScenarioSwitch, buffNames: ReadonlyMap<GameId, string>, sourceEffect?: SourceEffect): string | undefined {
  const [, kind, id] = /^(stack|layers|layers:target):(\d+)$/.exec(s.id) ?? []
  if (!kind) return undefined
  // stack 後面是「組別」編號，常常剛好等於第 1 級的效果編號：等級不是它的，拿掉
  if (kind === 'stack') return buffNames.get(Number(id))?.replace(/ Lv\.\d+$/, '') ?? sourceEffect?.(s.sources, 'stack')
  return buffNames.get(Number(id)) ?? EFFECT_NAMES.get(Number(id)) ?? allyLabel(Number(id)) ?? (s.kind === 'bool' ? sourceEffect?.(s.sources, kind === 'layers' ? 'self' : 'target') : undefined)
}

/**
 * 開關的顯示名稱。認不得的鍵、查不到名稱的效果都改用來源當名稱。
 * @param sourceText 這個開關的來源（已轉成站上名稱）
 */
export function switchLabel(
  s: ScenarioSwitch, buffNames: ReadonlyMap<GameId, string>, sourceText: string, { showCodes = false, sourceEffect }: LabelOption = {},
): string {
  const fixed = FIXED[s.id]
  if (fixed) return fixed
  /** 要符合什麼條件只有那個來源知道：寫出是誰的條件，玩家才查得到 */
  const fit = `符合${sourceText}條件的`
  const tallied = tally(s.id, fit, showCodes)
  if (tallied) return `${tallied.name}（${tallied.unit}）`
  const near = /^near:(\w+):(-?\d+)$/.exec(s.id)
  if (near) {
    const area = areaText(Number(near[2]), showCodes)
    return WHO[near[1]] ? `${area}的${WHO[near[1]]}數` : `${area}${fit}機體數`
  }
  const besideTarget = /^near:target:(ally|foe):(\d+)$/.exec(s.id)
  if (besideTarget) return `目標${areaText(Number(besideTarget[2]), showCodes)}的其他${besideTarget[1] === 'foe' ? '敵機' : '友軍'}數`
  const reloading = /^reloading:(\d+)$/.exec(s.id)
  if (reloading) return `${SLOT[reloading[1]] ?? ''}武器正在裝填`
  if (/^tempHp:\d+$/.test(s.id)) return '身上有臨時耐久'
  const terrain = /^terrain:(self|target):(\d+):(\d+)(:own)?$/.exec(s.id)
  if (terrain) {
    const [, who, type, side, own] = terrain
    return `${who === 'self' ? '自己' : '目標'}站在${own ? '自己製造的' : side === '1' ? '友方' : side === '2' ? '敵方' : ''}${TERRAIN[type] ?? '特定地形效果'}上`
  }
  const count = /^count:(target:)?(\d+)$/.exec(s.id)
  if (count) {
    const who = count[1] ? '目標' : '自己'
    const one = COUNTED[count[2]] ? undefined : sourceEffect?.(s.sources, 'stack')
    return one ? `${who}身上〈${one}〉共幾層` : `${who}身上${COUNTED[count[2]] ? `的${COUNTED[count[2]]}` : `${fit}效果`}數`
  }
  const beside = /^layers:beside:(\d+)$/.exec(s.id)
  if (beside) return `一起被打到的其他敵人身上〈${buffNames.get(Number(beside[1])) ?? '標記'}〉共幾層`
  return effectName(s, buffNames, sourceEffect) ?? `${sourceText}${s.tier === 'T1b' ? '（靠運氣）' : s.kind === 'stacks' ? ' 的層數' : ' 的效果'}`
}

/** 當名稱用的來源。同一個效果裝在好幾把武器上時不寫是哪一把（這一格問的不只那一把），寫成一句話的那幾種也不寫。 */
function namedSource({ id, sources: [first, ...rest] }: ScenarioSwitch): SourceRef | undefined {
  if (!first || first.kind === 'ndEffect') return first // 神經驅動的槽位是分區，沒有它就認不出是哪一個
  const everywhere = rest.length > 0 && rest.every((x) => x.kind === first.kind && x.id === first.id && x.level === first.level)
  return everywhere || /^(near|count|marks|marked|terrain:count):/.test(id) ? { ...first, slot: undefined } : first
}

/** 同名的幾格各自從哪裡來：找只有自己才有的來源；最多一格沒有，那一格寫它的第一個來源。分不出來就回 undefined。 */
function tellApart(same: readonly ScenarioSwitch[], sourceText: (src: SourceRef) => string): string[] | undefined {
  const from = same.map((s) => s.sources.map(sourceText))
  const own = from.map((mine, i) => mine.find((t) => from.every((x, k) => k === i || !x.includes(t))))
  const out = own.map((t, i) => t ?? from[i][0])
  return own.filter((t) => t === undefined).length <= 1 && out.every((t) => t !== undefined) ? out : undefined
}

/**
 * 一整份清單的顯示名稱。同名的寫等級，或附上各自的來源；來源也一樣的（同一顆模組的好幾個狀態）附「（1）（2）」，才分得出誰是誰。
 * 序號依編號大小排，和清單的順序無關：戰況區與效果去處各自列一份，同一項要拿到同一個序號。
 */
export function switchLabels(
  list: readonly ScenarioSwitch[], buffNames: ReadonlyMap<GameId, string>, sourceText: (src: SourceRef) => string, option: LabelOption = {},
): ReadonlyMap<string, string> {
  const { showCodes = false } = option
  const plain = list.map((s) => {
    const src = namedSource(s)
    return switchLabel(s, buffNames, src ? sourceText(src) : showCodes ? s.id : '其他', option)
  })
  const code = (id: string) => /(\d+)$/.exec(id)?.[1] ?? id
  return new Map(list.map((s, i) => {
    const same = list.filter((_, k) => plain[k] === plain[i])
    if (same.length === 1) return [s.id, plain[i]]
    if (showCodes) return [s.id, `${plain[i]} #${code(s.id)}`]
    // 站上分得出等級的：一級一組各疊各的（「特種彈 Lv.1」「特種彈 Lv.2」），寫等級就好
    const levels = same.map((x) => buffNames.get(Number(/^stack:(\d+)$/.exec(x.id)?.[1])))
    if (!levels.includes(undefined) && new Set(levels).size === same.length) return [s.id, levels[same.indexOf(s)]!]
    const from = tellApart(same, sourceText)?.[same.indexOf(s)]
    if (from) return [s.id, plain[i].startsWith(from) ? plain[i] : `${plain[i]}（${from}）`]
    const order = same.map((x) => x.id).sort((a, b) => Number(code(a)) - Number(code(b)) || a.localeCompare(b))
    return [s.id, `${plain[i]}（${order.indexOf(s.id) + 1}）`]
  }))
}

/**
 * 戰況區與效果去處已經逐項寫出來、不必再列一次的附註：
 * 「沒送、以預設計」收成一行；「認不得的開關」只會是別的動作才用得到的（鍵都來自引擎自己列的清單，所有動作共用一份戰況），
 * 整套配裝都用不到時戰況區會標「這次沒用到」。
 */
const COVERED: ReadonlySet<string> = new Set(['stackAssumed', 'targetHpAssumed', 'selfHpAssumed', 'unknownSwitch'])

/** 附註分成「要逐條看的」與「戰況沒填」；unfilled＝沒填（或填錯）而以預設計的項目。 */
export function splitWarnings(result: SimResultV1, values: Readonly<Record<string, string>>): { warnings: SimWarningV1[]; unfilled: string[] } {
  const has = (code: string) => result.warnings.some((w) => w.code === code)
  const open = openSwitches(result).filter((s) => parseSwitch(s, values[s.id]) == null).length
  return {
    warnings: result.warnings.filter((w) => !COVERED.has(w.code)),
    unfilled: [
      ...(has('targetHpAssumed') ? ['目標剩餘耐久'] : []),
      ...(has('selfHpAssumed') ? ['自己剩餘耐久'] : []),
      ...(open > 0 ? [`${open} 項層數或狀態`] : []),
    ],
  }
}

/** 從好幾種裡隨機抽到才有的狀態：和其他狀態列在一起，但引擎把它歸在 num，「疊滿」才不會假設每一種都抽到了。 */
const isDrawn = (s: ScenarioSwitch): boolean => s.tier === 'num' && /^layers:(target:)?\d+$/.test(s.id)

/** 是非題的兩個答案怎麼寫：靠運氣的、出手時的情況、有沒有某個狀態，說法不同。 */
export const yesNo = (s: ScenarioSwitch): readonly [yes: string, no: string] =>
  s.tier === 'T1b' ? ['發生', '不發生'] : s.tier === 'num' && !isDrawn(s) ? ['是', '否'] : ['有', '沒有']

const AVERAGED = '照機率平均'

const amount = (s: ScenarioSwitch, n: unknown): string => `${n} ${tally(s.id)?.unit ?? '層'}`

/** 沒填時引擎採用什麼。 */
export function defaultText(s: ScenarioSwitch): string {
  if (s.kind === 'bool') return s.default === 'expected' ? AVERAGED : yesNo(s)[s.default ? 0 : 1]
  if (s.default === -1) return '不計入'
  return s.kind === 'percent' ? `${s.default}%` : s.kind === 'stacks' ? amount(s, s.default) : String(s.default)
}

/** 目前採用的值（填了就是填的，沒填寫「沒填，當作…」）。 */
export function currentText(s: ScenarioSwitch, text: string | undefined): string {
  const v = parseSwitch(s, text)
  return v === undefined ? '填錯，沒有送出' : givenText(s, v ?? undefined)
}

/** 請求裡實際送的值；沒送的寫「沒填，當作…」。 */
export function givenText(s: ScenarioSwitch, v: boolean | number | string | undefined): string {
  if (v === undefined) return s.default === -1 ? '沒填，不計入' : s.default === 'expected' ? `沒填，${AVERAGED}` : `沒填，當作${/^\d/.test(defaultText(s)) ? ' ' : ''}${defaultText(s)}`
  if (typeof v === 'boolean') return yesNo(s)[v ? 0 : 1]
  if (s.kind === 'percent') return `${v}%`
  return s.kind === 'stacks' ? amount(s, Math.min(Number(v), s.max ?? Infinity)) : String(v)
}

export type SwitchGroup = 'num' | 'act' | 'self' | 'target' | 'luck'
export const SWITCH_GROUPS: ReadonlyArray<{ key: SwitchGroup; title: string }> = [
  { key: 'num', title: '位置與數量' },
  { key: 'act', title: '這次出手' },
  { key: 'self', title: '自己身上' },
  { key: 'target', title: '目標身上' },
  { key: 'luck', title: '靠運氣' },
]
const ABOUT_ACT = /^(ammo|spend|extra|extra:same|link:no|broke|kill|sameTarget|counter:.*|reloading:.*)$/
/** 數場上別台身上的：就算會越疊越多，也不是「自己身上」 */
const ON_FIELD = /^(marks|marked):/
export const switchGroup = (s: ScenarioSwitch): SwitchGroup =>
  ABOUT_ACT.test(s.id) ? 'act' : ON_FIELD.test(s.id) ? 'num' : s.id.startsWith('tempHp:') ? 'self' : s.tier === 'num' && !isDrawn(s) ? 'num' : s.tier === 'T1b' ? 'luck' : s.side === 'def' ? 'target' : 'self'
