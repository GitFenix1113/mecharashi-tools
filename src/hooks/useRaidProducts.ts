import { useMemo } from 'react'
import { useBackpacks, useWeapons } from './useFirestore'
import type { Backpack, EntityRef, Weapon } from '../types'
import type { RaidProduct } from '../utils/raidProduction'

/** 生產清單的一件對到站上哪份文件；站上沒有的只有名稱 */
export interface ResolvedRaidProduct { name: string; entity?: EntityRef; weapon?: Weapon; backpack?: Backpack }

/** 用官方編號找文件，不用名稱：官方「戕神者」站上是「弒神者(戕神者)」，用名稱會漏 */
export function useRaidProducts(): (product: RaidProduct) => ResolvedRaidProduct {
  const { data: weapons, loading: loadingWeapons } = useWeapons()
  const { data: backpacks, loading: loadingBackpacks } = useBackpacks()
  return useMemo(() => {
    const byWeapon = new Map(weapons.map((w) => [w.gameRef?.weaponInfoId, w]))
    const byBackpack = new Map(backpacks.map((b) => [b.gameRef?.backpackInfoId, b]))
    return (product) => {
      const weapon = product.weapon ? byWeapon.get(product.weapon) : undefined
      if (weapon) return { name: weapon.name, weapon, entity: { refType: 'weapon', refId: weapon.id } }
      const backpack = product.backpack ? byBackpack.get(product.backpack) : undefined
      if (backpack) return { name: backpack.name, backpack, entity: { refType: 'backpack', refId: backpack.id } }
      return { name: (product.weapon ? loadingWeapons : loadingBackpacks) ? '載入中…' : product.name ?? '尚未建檔' }
    }
  }, [weapons, backpacks, loadingWeapons, loadingBackpacks])
}
