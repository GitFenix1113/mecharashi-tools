import { useEffect } from 'react'
import { useGameData } from '../contexts/GameDataContext'
import { raidProductionOf, raidSourceOf } from '../lib/raidProductionData'
import type { RaidSeason } from '../types/boss'
import type { RaidProduct, RaidProduction } from '../utils/raidProduction'

export interface RaidSource { season: RaidSeason; production: RaidProduction; product: RaidProduct }

/**
 * 這件武器或背包出自哪一期武裝討伐（PLAN-070）。`key` 用 raidGearKey() 組。
 * 不在生產清單、或該期還沒發布 → null（不下「無法取得」的結論）。
 * 期數資料只在真的出自討伐時才載入：全站的浮窗都會呼叫這支，多數武器與背包不該為此多一次讀取。
 */
export function useRaidSource(key: string | undefined): RaidSource | null {
  const { raidSeasons, ensureLoaded } = useGameData()
  const found = raidSourceOf(key)
  const needed = !!found
  useEffect(() => { if (needed) void ensureLoaded(['raidSeasons']) }, [needed, ensureLoaded])
  const season = found && raidSeasons.find((s) => s.seq === found.seq && s.published)
  const production = found && raidProductionOf(found.seq)
  return season && production ? { season, production, product: found.product } : null
}
