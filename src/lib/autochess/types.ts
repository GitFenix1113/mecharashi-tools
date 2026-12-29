// 爭鋒戰局推演（PLAN-071）的型別。資料檔 src/data/autochess/season<屆>.json 由本機腳本產生，欄位與這裡一一對應。

import type { BondEffect } from './bondEffects'

/** 0 不鎖定（只有亞瑟）、1 打最近、2 打最遠 */
export type AiMode = 0 | 1 | 2
/** ally＝玩家（棋盤下方）、enemy＝對手（上方） */
export type Side = 'ally' | 'enemy'
export type Star = 1 | 2 | 3
/** 耐久順序：軀幹、左臂、右臂、腿部 */
export type Hp = [number, number, number, number]

export interface ChessStar {
  hp: Hp
  atk: number
  /** [槽位, 普攻技能, 是否雙手, 武器種類位元] */
  weapons: [slot: number, skill: number, twoHanded: 0 | 1, type: number][]
  /** [技能, 需要的武器種類位元（0＝不限）, AP, 沒有合用武器時是否不能放] */
  mains: [skill: number, type: number, cost: number, needsWeapon: 0 | 1][]
}

export interface ChessPilot {
  /** 官方編號，也是陣型碼的鍵 */
  id: number
  name: string
  ai: AiMode
  speed: number
  cost: number
  move: number
  /** AP 上限 */
  ap: number
  stars: [ChessStar, ChessStar, ChessStar]
}

export interface ChessSkill {
  name: string
  /** 1 單體攻擊、2 單體修理、3 範圍修理、4 範圍攻擊、5／8／13 其他攻擊、9 拉拽 */
  cat: number
  /** 優先度，大的先考慮 */
  pri: number
  ap: number
  /** 可以指定的範圍／以指定格為中心的作用範圍 */
  sel: string
  eff: string
  /** 1 敵方、2 我方、其他不限（指定的格子／作用的對象） */
  selFor: number
  effFor: number
  grp: number
}

export interface BondLevel {
  /** 湊滿幾位不同的成員 */
  need: number
  /** 到這一級的完整效果（高等級取代低等級） */
  text: string
}

export interface ChessBond {
  id: number
  name: string
  /** 人數由少到多 */
  levels: BondLevel[]
  /** 異能者：每位成員上場各自帶來的效果 */
  solo?: { pilot: number; text: string }[]
  /** 遊戲圖鑑裡的順序 */
  members: number[]
}

export interface ChessData {
  units: ChessPilot[]
  skills: Record<string, ChessSkill>
  bonds: ChessBond[]
}

/** 玩家排的一台機體。同陣營裡的先後＝陣列順序（同速時先放的先動）。 */
export interface Placement {
  key: string
  side: Side
  pilot: number
  star: Star
  /** 格子編號 x + y × 8；x 0 在左、y 0 在最下面 */
  cell: number
}

/** 推演中的一台機體 */
export interface Unit {
  key: string
  side: Side
  pilot: number
  star: Star
  cell: number
  /** 同陣營裡的先後 */
  order: number
  hp: Hp
  maxHp: Hp
  ap: number
  /** 鎖定的目標 */
  lock: string | null
  done: boolean
  hidden: boolean
  /** 遠火：射程 +1 */
  far: boolean
  /** 集結者 6 人：技能少耗 1 AP */
  cheap: boolean
  /** 先機模組：速度加成 */
  haste: number
  /** 羈絆對耐久與傷害的影響；沒有 ⇒ 不計 */
  bond?: BondEffect
  /** 覆盾：各部位剩下的護盾 */
  shield?: Hp
  /** 以下只有核對實戰紀錄時會用到 */
  moveLeft?: number
  vehicle?: boolean
  rooted?: boolean
  weaponBlocked?: boolean
  commandBlocked?: boolean
}

export type DecisionKind = 'lock' | 'near' | 'far' | 'weak' | 'aoe' | 'heal' | 'single' | 'walk' | 'wait'

export interface Decision {
  kind: DecisionKind
  /** 行動後站的格子 */
  move: number
  skill?: number
  slot?: number
  cost?: number
  grid?: number
  target?: Unit
  /** 會打到（或修到）的機體 */
  affected: Unit[]
  /** 原本的鎖定目標倒下或打不到了 */
  lost?: boolean
  /** 打得到的敵人與距離 */
  pool?: { unit: Unit; distance: number }[]
  /** 同樣最近（最遠）的有幾台 */
  tie?: number
}
