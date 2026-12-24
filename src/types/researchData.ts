// 科研靜態資料的形狀 —— PLAN-066
//
// 資料在 src/data/research/*.json，由 scripts/import-research.mjs 從遊戲參數產生，**不要手改**。
// 不進 Firestore：科研以年為單位才變一次，沒有後台編輯的需要。
// 各筆以官方編號互相引用（譯名改了關聯也不會斷），斷鏈由 src/lib/researchData.test.ts 把關。
//
// ⚠ 舊的 `GlobalResearch`／`PilotResearch`（./research.ts、存在 Firestore）數值大多是佔位或錯位，
//   要全滿加成請用這裡的 `ResearchBonuses`。

import type { DescriptionRefs } from './common'
import type { ArmorType, PilotClass, WeaponKind } from './enums'

/**
 * 陸版先行內容的標記。文字是機器轉的繁中；台版更新後重跑匯入，標記會消失、文字換成官方的。
 * 節點帶這個標記＝台版已有這個節點，但陸版在上面多加了東西（例：浮游刃的加成）。
 */
interface CnAhead { cn?: true }

/** EX 技能：技能列第 4 格的「·改」技能，由科研節點解鎖，依機師職業開放 */
export interface ExSkill extends CnAhead {
  /** `ex_` ＋ 官方編號。**已經進分享碼，發出去就不能改** */
  id: string
  gameId: number
  name: string
  type: '主動技能' | '指令技能'
  ap: number
  /** 冷卻回合；0 ＝ 沒有冷卻 */
  cd: number
  /** 官方圖示檔名 key */
  icon: string
  /** 要帶哪幾種武器才用得出來（其中一種即可）。沒有這欄＝不看武器（護衛、制式修理） */
  weaponKinds?: WeaponKind[]
  /** 官方寫的裝備條件原文（含「修理背包」這種不是武器的） */
  requires?: string
  description: string
  descriptionRefs?: DescriptionRefs
  /** 原版技能的官方編號；沒有通用原版的（斬擊、火焰噴射…）不填 */
  baseGameId?: number
  /** 哪些職業的機師能帶 */
  classes: PilotClass[]
  /** 解鎖它的科研節點 */
  nodes: number[]
}

export type TrainingKind = 'pilot' | 'mech' | 'weapon'
/** 機師＝職業、機甲＝裝甲類型、武器＝武器大類（格鬥武器／突擊武器…／通用武器） */
export type ResearchScope = PilotClass | ArmorType | WeaponTreeScope
export type WeaponTreeScope = '通用武器' | '格鬥武器' | '突擊武器' | '射擊武器' | '戰術武器' | '盾牌武器'

/** 特訓：機師、機甲、武器各三個埠，每套配裝一組 */
export interface Training extends CnAhead {
  id: number
  kind: TrainingKind
  scope: ResearchScope
  /** 機甲特訓不限尺寸（全庫 3 個） */
  anyScope?: true
  name: string
  description: string
  icon: string
  /** 裝得進哪幾號埠（1–3） */
  ports: number[]
  /** 互斥組：同組的不能同時裝，Ⅰ／Ⅱ 階也算同組 */
  group: number
  tier: 1 | 2
  /** 要先解鎖哪一個特訓（Ⅱ 階 → Ⅰ 階） */
  requires?: number
}

export interface TrainingPort { id: number; kind: TrainingKind; scope: ResearchScope; port: number }

export interface ResearchTree { id: number; kind: TrainingKind; scope: ResearchScope }

/** 矩陣：樹上的一圈節點。調構師那棵樹沒有矩陣 */
export interface ResearchMatrix {
  id: number
  tree: number
  name: string
  core: number
  layer: number
  deg: number
  icon: string
  requires?: number[]
}

export type ResearchStatKey =
  | 'melee' | 'assault' | 'shooting' | 'tactics' | 'engineering' | 'defense'
  | 'torsoHP' | 'leftArmHP' | 'rightArmHP' | 'legsHP'
  | 'torsoArmor' | 'leftArmArmor' | 'rightArmArmor' | 'legsArmor'
  | 'firepower' | 'accuracy' | 'evasion' | 'antiCrit'
/** `xxxPct` ＝ 百分比加成，0.2 ＝ 20% */
export type ResearchStats = Partial<Record<ResearchStatKey | `${ResearchStatKey}Pct`, number>>
export type WeaponResearchStats = Partial<Record<'attack' | 'accuracy' | 'crit' | 'durability', number>>

export interface ResearchNode extends CnAhead {
  id: number
  /** stat 加成｜port 開埠｜training 解鎖特訓｜exSkill 解鎖 EX 技能｜upgradePlan／advancePlan 改進與進階方案 */
  type: 'stat' | 'port' | 'training' | 'exSkill' | 'upgradePlan' | 'advancePlan'
  tree: number
  matrix?: number
  layer: number
  deg: number
  icon: string
  requires?: number[]
  /** 材料編號 → 數量 */
  cost?: Record<string, number>
  credits?: number
  stats?: ResearchStats
  weaponStats?: Partial<Record<WeaponKind, WeaponResearchStats>>
  /** 只對 SS 品質的機甲生效 */
  ssOnly?: true
  /** 解鎖的東西：port → 埠、training → 特訓、exSkill → EX 技能的 gameId */
  unlocks?: number[]
  /** 調構師：整體科研進度到幾 % 自動點亮，不花材料 */
  progress?: number
  plans?: string[]
}

export interface ResearchMaterial { id: number; name: string; description: string; icon: string }

/** 全部點滿的加成，由節點加總而來 */
export interface ResearchBonuses {
  pilotByClass: Record<PilotClass, ResearchStats>
  mechByArmor: Record<ArmorType, ResearchStats>
  /** SS 機甲另外再加的 */
  mechByArmorSS: Record<ArmorType, ResearchStats>
  weaponByKind: Partial<Record<WeaponKind, WeaponResearchStats>>
}

export interface ResearchMeta {
  tw: { build: string; buildTime: string }
  /** 陸版先行內容取自哪一天（YYYYMMDD）；null ＝ 目前沒有 */
  cnDate: string | null
}
