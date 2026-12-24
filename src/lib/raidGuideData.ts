// 武裝討伐通關重播的資料入口（PLAN-069）：目錄同步可得、每一期 lazy 載入。
//
// 目錄（index.json）很小，列表頁與攻略頁靠它畫入口；一整期的重播打開頁面才下載。
// 新增一期＝站長本機重跑 build-raid-guide.mjs，這裡不用改。

import indexJson from '../data/raidGuides/index.json'
import type { RaidGuide, RaidGuideEntry, RaidGuideNotes } from './raidGuides'

export const RAID_GUIDES = indexJson as RaidGuideEntry[]

export const raidGuideEntry = (season: string | undefined): RaidGuideEntry | undefined =>
  RAID_GUIDES.find((g) => g.season === season)

const guides = import.meta.glob<RaidGuide>(['../data/raidGuides/raid-*.json', '!**/*.notes.json'], { import: 'default' })
const notes = import.meta.glob<RaidGuideNotes>('../data/raidGuides/*.notes.json', { import: 'default' })

export async function loadRaidGuide(season: string): Promise<{ guide: RaidGuide; notes: RaidGuideNotes }> {
  const load = guides[`../data/raidGuides/${season}.json`]
  if (!load) throw new Error(`沒有 ${season} 的通關重播`)
  const [guide, note] = await Promise.all([load(), notes[`../data/raidGuides/${season}.notes.json`]?.() ?? {}])
  return { guide, notes: note }
}
