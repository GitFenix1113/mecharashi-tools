import { useCallback, useEffect, useMemo } from 'react'
import { useGameData } from '../../contexts/GameDataContext'
import type { CollectionKey } from '../../lib/collectionKeys'
import { EX_SKILLS } from '../../lib/exSkills'
import { buildBuffTexts } from '../../lib/sim/allyEffects'
import type { SourceRef } from '../../lib/sim/contract'
import { buildBuffNames } from '../../lib/sim/situation'
import { buildSourceNameIndex, SOURCE_SLOT_LABEL, sourceLabel } from '../../lib/sim/sourceNames'
import type { RaidCatalogSeason } from '../../lib/sim/target'
import { TRAININGS } from '../../lib/trainings'
import type { LoadoutController } from './useLoadoutController'

const NAME_KEYS: CollectionKey[] = ['buffs']

/**
 * 回應裡只有遊戲編號，這裡換成站上的名稱與說明（PLAN-065-D C-5）。
 * BUFF 庫配裝模式用不到，進了傷害模式才載入；還沒載好時名稱會先用效果來源代替。
 */
export function useSimNames(active: boolean, c: LoadoutController, catalog: readonly RaidCatalogSeason[], weaponName: (key: string) => string | undefined) {
  const { data, ctx } = c
  const { buffs, pilotSkills, ensureLoaded, reloadTick } = useGameData()
  useEffect(() => { if (active) ensureLoaded(NAME_KEYS) }, [active, ensureLoaded, reloadTick])

  const buffNames = useMemo(() => buildBuffNames(active ? buffs : []), [active, buffs])
  const buffTexts = useMemo(() => buildBuffTexts(active ? buffs : []), [active, buffs])
  const index = useMemo(() => buildSourceNameIndex(active ? {
    pilots: data.pilots, mechs: data.mechs, weapons: data.weapons, modules: data.modules, components: data.components,
    backpacks: data.backpacks, pilotSkills, exSkills: EX_SKILLS, trainings: TRAININGS, forms: data.forms, bosses: catalog.flatMap((s) => s.bosses),
  } : {}), [active, data, pilotSkills, catalog])

  const drives = ctx.pilot?.neuralDrive
  const sourceText = useCallback((src: SourceRef) => sourceLabel(src, index, (slot) => {
    const zone = /^zone(\d+)$/.exec(slot)
    return zone ? drives?.[Number(zone[1])]?.name : SOURCE_SLOT_LABEL[slot] ?? weaponName(slot)
  }), [index, drives, weaponName])

  return { buffNames, buffTexts, sourceText }
}
