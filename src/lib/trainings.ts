// 科研特訓（機師／機甲／武器各三埠）—— PLAN-066 Phase C
//
// 與 EX 技能相同：隨網站發布的靜態檔，一直都在，用的地方不必帶 loading（壓縮後約 6 KB）。
// 裝配規則在 src/utils/trainingRules.ts，那一支不碰 JSON，可以單測。

import type { Training } from '../types'
import trainingsJson from '../data/research/trainings.json'

export const TRAININGS = trainingsJson.trainings as unknown as readonly Training[]
