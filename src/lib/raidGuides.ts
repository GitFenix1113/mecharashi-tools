// 武裝討伐通關重播：型別與純函式 —— PLAN-069 A-4
//
// 資料是**隨網站發布的靜態檔**（src/data/raidGuides/），不讀 Firestore、不需要 Worker。
// `<期>.json` 由站長本機的 scripts/temp_scripts/build-raid-guide.mjs 產生，**不要手改**，下次重新產生會蓋掉；
// 站長的註解寫在 `<期>.notes.json`，腳本不會動它。
//
// 載入在 raidGuideData.ts：那邊用 import.meta.glob，node --test 跑不動，所以分開。

import type { RaidDifficulty } from '../types/enums'
import type { LoadoutTrainings } from '../types/loadout'
import type { MechPartPosition } from '../types/enums'

/** 0 軀幹、1 左臂、2 右臂、3 腿部。設施只有一條耐久，記在 0 */
export type ReplayPart = 0 | 1 | 2 | 3
export const REPLAY_PARTS = ['軀幹', '左臂', '右臂', '腿部'] as const

/** x, y, 軀幹, 左臂, 右臂, 腿部, AP。開場盤面不知道 AP，記 null */
export type UnitState = [number, number, number, number, number, number, number | null]
export type Frame = Record<string, UnitState>
export type PartHp = [number, number, number, number]

export interface ReplayUnit {
  name: string
  side: 'ally' | 'enemy'
  /** 開場的四部位耐久上限 */
  hp: PartHp
  ap: number
  /** 機師 doc id */
  pilot?: string
  /** 頭像（相對 /images/game/，不含 _head.webp） */
  face?: string
  boss?: boolean
  /** 設施：只有一條耐久，不分部位 */
  whole?: boolean
}

export interface ReplayStep {
  turn: number
  unit: string
  /** 沒有 ⇒ 移動或待機 */
  skill?: string
  /** 技能在站上的 doc id（查得到才有） */
  ref?: string
  /** 指定的格子；放在自己腳下的不記 */
  at?: [number, number]
  /** 出手前走的路線（起點、轉折點、終點）。紀錄只有起點與終點，中間是依地形推算的 */
  path?: [number, number][]
  /** 出手者、目標、部位、擊數、傷害。出手者 `fx` ＝ 效果造成的傷害，紀錄不分是誰觸發的 */
  hits?: [string, string, ReplayPart, number, number][]
  /** 來源、目標、部位、實際回復量 */
  heals?: [string, string, ReplayPart, number][]
  /** 這一步之後**有變動**的單位 */
  state: Record<string, UnitState>
  /** 耐久上限有變的單位（海莉絲切換形態時會變，目前耐久跟著等比例調整） */
  max?: Record<string, PartHp>
  /** 單位、BUFF doc id、層數增減 */
  buffs?: [string, string, number][]
}

/** 一套武裝。只有形態各自配裝的機師（海莉絲）會有多套 */
export interface ReplayEquipSet {
  /** 形態 doc id */
  form?: string
  /** 出戰時的形態 */
  used?: true
  /** slot 是顯示名（左手、右肩…）；fixed ＝ 機甲或形態固定的武裝 */
  weapons: { id: string; slot: string; components?: string[]; fixed?: true }[]
  backpack?: string
}

/** 出戰時的完整配置。只存 doc id，名稱與說明由頁面從站上資料查。 */
export interface ReplayBuild {
  mech: string
  /** 部件混搭：與機甲不同的部位 */
  parts?: Partial<Record<MechPartPosition, string>>
  sets: ReplayEquipSet[]
  /** 同一顆裝在多個部位只列一次；level 是含機甲天生份的同族合計 */
  modules: { id: string; parts: MechPartPosition[]; level?: number; cap?: number }[]
  skills: string[]
  /** EX 技能 */
  ex?: string
  /** 神經驅動各區的算力，順序同 `Pilot.neuralDrive` */
  nd: number[]
  /** 算力裡含哪一顆模組的加成 */
  ndBonus?: string
  /** 晶片屬性合計 */
  chips: [string, number][]
  trainings?: LoadoutTrainings
}

export interface ReplaySquadMember {
  unit: string
  potential: number
  /** 遊戲顯示的戰力，讓讀者衡量練度 */
  power: number
  /** 模擬器分享碼 */
  code: string
  build: ReplayBuild
}

export interface ReplayStage {
  group: number
  name: string
  win: string
  clearedAt: string
  turns: number
  /** 全員、機甲、武器與改裝都練滿 */
  maxed?: true
  /** cells 每格一個字元，由左下角開始、先往右再往上。x 往右、y 往上（已用遊戲畫面比對過） */
  board: { cols: number; rows: number; cells: string }
  units: Record<string, ReplayUnit>
  /** 開場站位 */
  start: Record<string, [number, number]>
  squad: ReplaySquadMember[]
  steps: ReplayStep[]
}

export interface RaidGuide {
  season: string
  seq: number
  name: string
  difficulty: RaidDifficulty
  /** 台版難度名，例：煉獄 */
  difficultyName: string
  updatedAt: string
  buffs: Record<string, string>
  stages: ReplayStage[]
}

/** 站長註解。鍵是關卡組編號；steps 的鍵是頁面上看到的步驟編號（從 1 開始） */
export type RaidGuideNotes = Record<string, { summary?: string; steps?: Record<string, string> }>

export interface RaidGuideEntry {
  season: string
  seq: number
  name: string
  difficulty: RaidDifficulty
  difficultyName: string
  stages: RaidGuideEntryStage[]
}

/** 目錄裡的一關。陣容頭像放在目錄，關卡清單不必先下載整份重播就能畫 */
export interface RaidGuideEntryStage {
  group: number
  name: string
  win: string
  turns: number
  bosses: { name: string; face?: string }[]
  squad: { unit: string; name: string; face: string; potential: number }[]
}

/** 有通關紀錄的關卡分成三頁：關卡情報、出戰配置、戰鬥重播 */
export type RaidStageTab = 'info' | 'squad' | 'replay'
export interface RaidStageView { group: number; tab: Exclude<RaidStageTab, 'info'> }

/** 單期頁上那一關的出戰配置或重播。沒收錄的關卡退回第一個有收錄的，連結才不會落空。 */
export const raidGuidePath = (entry: RaidGuideEntry, group?: number, tab: RaidStageView['tab'] = 'replay') => {
  const stage = entry.stages.find((s) => s.group === group) ?? entry.stages[0]
  return `/raids/${entry.season}?d=${entry.difficulty}&${tab}=${stage.group}`
}

/** 網址上的 ?squad=2 或 ?replay=2 */
export function raidStageView(params: URLSearchParams): RaidStageView | undefined {
  for (const tab of ['squad', 'replay'] as const) {
    const group = Number(params.get(tab))
    if (Number.isInteger(group) && group > 0) return { group, tab }
  }
  return undefined
}

/** 逐步的完整盤面。[0] 是開場站位，[n] 是第 n 步做完之後；還沒登場的單位不在裡面。 */
export function buildFrames(stage: ReplayStage): Frame[] {
  let cur: Frame = Object.fromEntries(
    Object.entries(stage.start).map(([id, [x, y]]) => [id, [x, y, ...stage.units[id].hp, null] as UnitState]),
  )
  const frames = [cur]
  for (const s of stage.steps) {
    cur = { ...cur, ...s.state }
    frames.push(cur)
  }
  return frames
}

/** 逐步的耐久上限，與 buildFrames 同一套索引 */
export function buildMaxHp(stage: ReplayStage): Record<string, PartHp>[] {
  let cur = Object.fromEntries(Object.entries(stage.units).map(([id, u]) => [id, u.hp]))
  const out = [cur]
  for (const s of stage.steps) {
    if (s.max) cur = { ...cur, ...s.max }
    out.push(cur)
  }
  return out
}

export const isDown = (u: UnitState) => u[2] <= 0

/**
 * 單位的顯示名與棋子上的短標。同名敵機加編號（「黑曜石執行者 2」），否則讀者分不出步驟說的是哪一台。
 * 物件的數字鍵一律由小到大，所以編號就是登場順序。
 * 短標取「別的單位名字裡沒有的第一個字」：黑曜石衛兵／黑曜石執行者 → 衛1、執1，只取首字會撞在一起。
 */
export function unitLabels(units: Record<string, ReplayUnit>): Record<string, { name: string; tag: string }> {
  const total = new Map<string, number>(), seen = new Map<string, number>()
  for (const u of Object.values(units)) total.set(u.name, (total.get(u.name) ?? 0) + 1)
  const names = [...total.keys()]
  const initial = (name: string) => [...name].find((c) => !names.some((x) => x !== name && x.includes(c))) ?? name.slice(0, 1)
  return Object.fromEntries(Object.entries(units).map(([id, u]) => {
    if (total.get(u.name) === 1) return [id, { name: u.name, tag: initial(u.name) }]
    const n = (seen.get(u.name) ?? 0) + 1
    seen.set(u.name, n)
    return [id, { name: `${u.name} ${n}`, tag: `${initial(u.name)}${n}` }]
  }))
}

/** 效果造成的傷害沒有出手者 */
export const EFFECT_SOURCE = 'fx'

/** self 本人出手；link 隊友聯動；counter 對方回擊；effect 效果造成 */
export type DamageRelation = 'self' | 'link' | 'counter' | 'effect'
export interface DamageSource { from: string; relation: DamageRelation; damage: number; hits: number }

export interface Impact {
  to: string
  damage: number
  heal: number
  sources: DamageSource[]
  /** 有變動的部位，由軀幹排到腿部。設施只有 0 */
  parts: { part: ReplayPart; damage: number; heal: number; before: number; after: number; max: number; broken: boolean }[]
  /** 這一步被擊破 */
  down: boolean
}

function relationOf(from: string, step: ReplayStep, units: Record<string, ReplayUnit>): DamageRelation {
  if (from === EFFECT_SOURCE) return 'effect'
  if (from === step.unit) return 'self'
  return units[from].side === units[step.unit].side ? 'link' : 'counter'
}

/**
 * 一步裡「每個目標受了什麼」：合計、來源、各部位前後耐久。對方在前、傷害高的在前。
 * before／after 是這一步前後的盤面，caps 是這一步之後的耐久上限。
 */
export function stepImpacts(step: ReplayStep, units: Record<string, ReplayUnit>, before: Frame, after: Frame, caps: Record<string, PartHp>): Impact[] {
  const out = new Map<string, Impact>()
  const of = (to: string, part: ReplayPart) => {
    let t = out.get(to)
    if (!t) {
      t = { to, damage: 0, heal: 0, sources: [], parts: [], down: !!after[to] && isDown(after[to]) && !(before[to] && isDown(before[to])) }
      out.set(to, t)
    }
    let p = t.parts.find((x) => x.part === part)
    if (!p) {
      const hp = (f: Frame) => (f[to]?.[2 + part] ?? caps[to][part]) as number
      p = { part, damage: 0, heal: 0, before: hp(before), after: hp(after), max: caps[to][part], broken: hp(after) <= 0 && hp(before) > 0 }
      t.parts.push(p)
    }
    return { t, p }
  }
  for (const [from, to, part, hits, damage] of step.hits ?? []) {
    const { t, p } = of(to, part)
    t.damage += damage
    p.damage += damage
    let src = t.sources.find((x) => x.from === from)
    if (!src) t.sources.push(src = { from, relation: relationOf(from, step, units), damage: 0, hits: 0 })
    src.damage += damage
    src.hits += hits
  }
  for (const [, to, part, amount] of step.heals ?? []) {
    const { t, p } = of(to, part)
    t.heal += amount
    p.heal += amount
  }
  const foe = (id: string) => Number(units[id].side !== units[step.unit].side)
  for (const t of out.values()) t.parts.sort((x, y) => x.part - y.part)
  return [...out.values()].sort((x, y) => foe(y.to) - foe(x.to) || y.damage - x.damage)
}

/** 這一步對敵方造成的傷害；敵方的步驟則是對我方造成的 */
export function stepDamage(step: ReplayStep, units: Record<string, ReplayUnit>): number {
  const foe = units[step.unit].side === 'ally' ? 'enemy' : 'ally'
  return (step.hits ?? []).reduce((n, h) => n + (units[h[1]].side === foe ? h[4] : 0), 0)
}

/** 每個我方單位整場對敵方造成的傷害（含聯動與回擊；效果傷害分不出是誰的，不計） */
export function damageByUnit(stage: ReplayStage): Record<string, number> {
  const out: Record<string, number> = {}
  for (const s of stage.steps) for (const [from, to, , , damage] of s.hits ?? []) {
    if (stage.units[from]?.side === 'ally' && stage.units[to].side === 'enemy') out[from] = (out[from] ?? 0) + damage
  }
  return out
}

/** 路線的格數。相鄰兩點之間一定是直線 */
export const pathLength = (path: [number, number][]) =>
  path.slice(1).reduce((n, [x, y], i) => n + Math.abs(x - path[i][0]) + Math.abs(y - path[i][1]), 0)

/** 走完這段路線要播多久：近的不會一閃而過，遠的不會拖太久 */
export const walkMs = (path: [number, number][] | undefined) => (path ? Math.min(1100, 250 + pathLength(path) * 110) : 0)

/** 自動播放時這一步停留多久：先走完，再留時間看傷害 */
export const stepMs = (step: ReplayStep | undefined) => 1300 + walkMs(step?.path) + (step?.hits?.length ? 700 : 0)

/** 棋盤上的傷害數字：格子小，破萬就縮成「2.7萬」，完整數字在旁邊的說明裡 */
export const shortNumber = (n: number) => (n >= 1e4 ? `${(n / 1e4).toFixed(n >= 1e5 ? 0 : 1).replace(/\.0$/, '')}萬` : String(n))

/** 步驟的動作文字 */
export function stepAction(step: ReplayStep, before: Frame): string {
  if (step.skill) return step.skill
  const a = before[step.unit], b = step.state[step.unit]
  return a && b && (a[0] !== b[0] || a[1] !== b[1]) ? '移動後待機' : '待機'
}

export type CellKind = 'floor' | 'water' | 'pit' | 'low' | 'high'
const CELL: Record<string, CellKind> = { 4: 'water', 5: 'water', 6: 'pit', 7: 'low', 8: 'high', a: 'low', b: 'pit' }
export const cellKind = (c: string): CellKind => CELL[c] ?? 'floor'
export const CELL_LABEL: Record<CellKind, string> = { floor: '可通行', water: '水域', pit: '坑', low: '低建築', high: '高建築' }

export interface Bounds { x0: number; y0: number; x1: number; y1: number }

/** 整場真正用到的範圍，外加一格。戰場常有大片沒人走的邊緣，全畫的話手機上每格只剩十幾像素。 */
export function usedBounds(stage: ReplayStage, frames: Frame[]): Bounds {
  const xs: number[] = [], ys: number[] = []
  const add = (x: number, y: number) => { xs.push(x); ys.push(y) }
  for (const f of frames) for (const u of Object.values(f)) add(u[0], u[1])
  for (const s of stage.steps) {
    if (s.at) add(...s.at)
    for (const p of s.path ?? []) add(...p)
  }
  return {
    x0: Math.max(0, Math.min(...xs) - 1),
    y0: Math.max(0, Math.min(...ys) - 1),
    x1: Math.min(stage.board.cols - 1, Math.max(...xs) + 1),
    y1: Math.min(stage.board.rows - 1, Math.max(...ys) + 1),
  }
}
