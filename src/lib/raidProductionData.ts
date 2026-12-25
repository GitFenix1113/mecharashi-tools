// 武裝討伐生產清單的資料入口（PLAN-070）。
// 檔案由 scripts/import-raid-dungeons.mjs 產生（--write 或 --static），不要手改。

import productionJson from '../data/raidProduction.json'
import { raidSourceIndex, type RaidProduction, type RaidProductionData } from '../utils/raidProduction'

const DATA = productionJson as unknown as RaidProductionData
const SOURCES = raidSourceIndex(DATA)

/** 一期的生產清單；第 1 期沒有 */
export const raidProductionOf = (seq: number): RaidProduction | undefined => DATA.seasons[seq]

/** 武器或背包（raidGearKey 的鍵）出自哪一期 */
export const raidSourceOf = (key: string | undefined) => (key ? SOURCES.get(key) : undefined)

export const raidMaterialName = (id: number) => DATA.materials[id] ?? '材料'
