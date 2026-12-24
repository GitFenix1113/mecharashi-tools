// EX 技能庫（技能列第 4 格的「·改」技能）—— PLAN-066
//
// 資料是隨網站發布的靜態檔，**一直都在**：不像 pilotSkills 有「還沒載入」這種狀態，
// 用的地方不必帶 loading。只有 18 筆（壓縮後 1.5 KB），直接打包、不另外請求。
// 規則（誰能帶、換機師要不要清掉）在 src/utils/exSkillRules.ts，那一支不碰 JSON，可以單測。

import type { ExSkill } from '../types'
import exSkillsJson from '../data/research/exSkills.json'

export const EX_SKILLS = exSkillsJson as unknown as readonly ExSkill[]
