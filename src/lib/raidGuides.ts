// 武裝討伐通關重播：型別與純函式 —— PLAN-069 A-4
//
// 資料是**隨網站發布的靜態檔**（src/data/raidGuides/），不讀 Firestore、不需要 Worker。
// `<期>.json` 由站長本機的 scripts/temp_scripts/build-raid-guide.mjs 產生，**不要手改**，下次重新產生會蓋掉；
// 站長的註解寫在 `<期>.notes.json`，腳本不會動它。
//
// 載入在 raidGuideData.ts：那邊用 import.meta.glob，node --test 跑不動，所以分開。

import type { RaidDifficulty } from '../types/enums'
import type { SiteLoadout } from './siteLoadouts'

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
  /** 出手者、目標、部位、擊數、傷害 */
  hits?: [string, string, ReplayPart, number, number][]
  /** 這一步之後**有變動**的單位 */
  state: Record<string, UnitState>
  /** 耐久上限有變的單位（海莉絲切換形態時會變，目前耐久跟著等比例調整） */
  max?: Record<string, PartHp>
  /** 單位、BUFF doc id、層數增減 */
  buffs?: [string, string, number][]
}

export interface ReplaySquadMember {
  unit: string
  potential: number
  /** 遊戲顯示的戰力，讓讀者衡量練度 */
  power: number
  loadout: SiteLoadout
  /** 實際出戰有帶、但模擬器的規則不允許的裝備 */
  missing?: string[]
}

export interface ReplayStage {
  group: number
  name: string
  win: string
  clearedAt: string
  turns: number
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
  stages: { group: number; name: string; win: string; turns: number }[]
}

/** 單期頁上那一關的重播。沒收錄的關卡退回第一個有收錄的，連結才不會落空。 */
export const raidGuidePath = (entry: RaidGuideEntry, group?: number) => {
  const stage = entry.stages.find((s) => s.group === group) ?? entry.stages[0]
  return `/raids/${entry.season}?d=${entry.difficulty}&replay=${stage.group}`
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

export interface DamageLine {
  from: string
  to: string
  total: number
  parts: { part: ReplayPart; damage: number }[]
  /** self 本人出手；link 隊友聯動；counter 對方回擊 */
  relation: 'self' | 'link' | 'counter'
}

/** 一步裡「誰打了誰多少」。照發生順序，同一組出手者與目標合併。 */
export function damageLines(step: ReplayStep, units: Record<string, ReplayUnit>): DamageLine[] {
  const out: DamageLine[] = []
  for (const [from, to, part, , damage] of step.hits ?? []) {
    let line = out.find((l) => l.from === from && l.to === to)
    if (!line) {
      const relation = from === step.unit ? 'self' : units[from].side === units[step.unit].side ? 'link' : 'counter'
      line = { from, to, total: 0, parts: [], relation }
      out.push(line)
    }
    line.total += damage
    const p = line.parts.find((x) => x.part === part)
    if (p) p.damage += damage
    else line.parts.push({ part, damage })
  }
  return out
}

/** 這一步對敵方造成的傷害；敵方的步驟則是對我方造成的 */
export function stepDamage(step: ReplayStep, units: Record<string, ReplayUnit>): number {
  const foe = units[step.unit].side === 'ally' ? 'enemy' : 'ally'
  return (step.hits ?? []).reduce((n, h) => n + (units[h[1]].side === foe ? h[4] : 0), 0)
}

/** 每個我方單位整場對敵方造成的傷害（含聯動與回擊） */
export function damageByUnit(stage: ReplayStage): Record<string, number> {
  const out: Record<string, number> = {}
  for (const s of stage.steps) for (const [from, to, , , damage] of s.hits ?? []) {
    if (stage.units[from].side === 'ally' && stage.units[to].side === 'enemy') out[from] = (out[from] ?? 0) + damage
  }
  return out
}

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
  for (const s of stage.steps) if (s.at) add(...s.at)
  return {
    x0: Math.max(0, Math.min(...xs) - 1),
    y0: Math.max(0, Math.min(...ys) - 1),
    x1: Math.min(stage.board.cols - 1, Math.max(...xs) + 1),
    y1: Math.min(stage.board.rows - 1, Math.max(...ys) + 1),
  }
}
