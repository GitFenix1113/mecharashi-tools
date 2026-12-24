// ─── 型別 barrel ─────────────────────────────────────────────────────────────
// 對外維持單一進入點：`import { Pilot, formatWeaponReq } from '@/types'` 不變。
// 實際型別已按領域拆分至同目錄下各檔；新增領域時在此補一行 re-export。
// 注意：enums.ts 與 mechUpgrade.ts 不在此 barrel 內，沿用各自的獨立 import 路徑。

export * from './common'      // 實體引用層：RefType / EntityRef / DescriptionRefs / GlossaryTerm
export * from './gameRef'     // 遊戲身分鍵：PilotGameRef / WeaponGameRef …（PLAN-065-A，傷害模擬引擎的輸入）
export * from './buff'        // 技能/Buff 共用：WeaponRequirement / formatWeaponReq / SkillEffect / GameBuff
export * from './pilot'       // 機師：Pilot / PilotSkill(Doc) / PilotTalent / NeuralDrive …
export * from './module'      // 模組：Module / ModuleLevel / ConditionalEffect
export * from './mech'        // 機甲：Mech / MechPart / MechPartsLegacy
export * from './weapon'      // 武器：Weapon / WeaponSkill / *ModEffect
export * from './backpack'    // 背包：Backpack
export * from './backpackSkill' // 背包技能：BackpackSkillDoc / BackpackSkillLevel（PLAN-043）
export * from './form'        // 機師形態：MechForm / FormRestrict（PLAN-041）
export * from './lore'        // 故事館：LoreDocBase / PilotLoreDoc(=LoreDoc) / MechLoreDoc / LoreChapter（PLAN-042，兩館共用）
export * from './factionEmblem' // 陣營徽章註記：FactionEmblem（PLAN-042-F）
export * from './mechMaker'   // 機甲廠商：MechMaker（PLAN-042-B）
export * from './slots'       // 槽位模型：ArmamentMount / SlotBank / WeaponSlotRef / SlotKey / SlotCapacity（PLAN-052-A）
export * from './loadout'     // 配裝草稿：LoadoutDraft / EquipSet / LoadoutMount / MountSetup（PLAN-052-B）
export * from './component'   // 元件：Component / Condition|FunctionComponent …
export * from './research'    // 科研：GlobalResearch / PilotResearch / *ResearchBonus / UserResearchLevels
export * from './researchData' // 科研靜態資料：ExSkill / Training / ResearchNode / ResearchBonuses（PLAN-066，src/data/research）
export * from './user'        // 用戶：UserProfile / UserProfileInput（配裝存檔看 ./loadout 的 CloudBuildDoc）
export * from './grayOps'     // 灰燼行動：GrayOpsRoster / GrayOpsMechEntry
export * from './boss'        // BOSS/關卡：Boss / BossSkill / Stage / StageDropEntry
export * from './changeHistory' // PLAN-030 變更歷史：ChangeHistoryEntry / DeleteSnapshot / ReversePatch
