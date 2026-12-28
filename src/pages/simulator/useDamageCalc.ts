import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { assumptionText } from '../../lib/sim/damageResult'
import { createDamageScheduler, type DamagePlan } from '../../lib/sim/damageScheduler'
import { growthAssumptions } from '../../lib/sim/growthMemory'
import { buildSimLoadout, defaultScenario } from '../../lib/sim/requestBuilder'
import { runSim } from '../../lib/sim/simClient'
import type { WeaponAction } from '../../lib/sim/weaponDamage'
import { slotLabel } from '../../utils/mechSlots'
import type { DamageMode } from './useDamageMode'
import type { LoadoutController } from './useLoadoutController'

// ─── 傷害模式：這套配裝打這個目標多痛（PLAN-065-D B-4）─────────────────────────
//
// 把配裝、目標、養成假設合成一份「要算什麼」交給排程（lib/sim/damageScheduler.ts），再把結果接回畫面。
//
// ⚠ 送不送只看 `damage.active`（已含開放對象）；沒開、資料沒載齊、還沒選好都交 null，就一個請求都不會送。
// ⚠ 用一般身分送（不帶 admin）：管理者試用時看到的數字與限制，要和之後的玩家一樣。
//
// 戰況欄（C-5）接上時，把 situationScenario() 併進下面的 scenario 就好。
// 但別把回應列出的開關範圍自動寫回「拿來組請求的那一份」：範圍會跟著填的值變，會變成一直重算停不下來。
// 只在玩家動手填的時候更新。

export interface DamageWeapon {
  key: string
  name: string
  /** 哪一格；有好幾套裝備的機師另外寫是哪一套 */
  where: string
}

export function useDamageCalc(c: LoadoutController, damage: DamageMode) {
  const { active, growth, target } = damage
  const { state, activeKey, world, ndAbilityMap, loading, skillsLoading } = c
  const { draft } = state

  const [scheduler] = useState(() => createDamageScheduler({ send: (req, signal) => runSim(req, { signal }) }))
  const snapshot = useSyncExternalStore(scheduler.subscribe, scheduler.getSnapshot)

  const built = useMemo(() => {
    if (!active || loading || skillsLoading) return null
    return buildSimLoadout({
      draft: { ...draft, activeSetKey: activeKey },
      world,
      growth: growthAssumptions(growth, draft.pilotId),
      ndAbilityOf: (id) => ndAbilityMap.get(id),
    })
  }, [active, loading, skillsLoading, draft, activeKey, world, growth, ndAbilityMap])

  /** 要算的武器：目前這一套，加上形態自帶的；其他套切過去再算 */
  const weapons = useMemo<DamageWeapon[]>(
    () => (built?.weaponKeys ?? []).filter((w) => !w.set || w.set.current || w.set.fixed).map((w) => ({
      key: w.key,
      name: world.weapons.get(w.weaponDocId)?.name ?? w.weaponDocId,
      where: `${w.set ? `${w.set.name}・` : ''}${slotLabel(w)}`,
    })),
    [built, world],
  )

  // ── 目前選的武器與技能：沒選過、或那一格已經沒有武器時用第一把 ──
  const [picked, setPicked] = useState<WeaponAction | null>(null)
  const focus = useMemo<WeaponAction | null>(() => {
    if (picked && weapons.some((w) => w.key === picked.weaponKey)) {
      const known = typeof picked.skill !== 'number' || built?.commandSkills.some((s) => s.id === picked.skill)
      return known ? picked : { ...picked, skill: 'default' }
    }
    return weapons[0] ? { weaponKey: weapons[0].key, skill: 'default' } : null
  }, [picked, weapons, built])
  const setFocus = useCallback((weaponKey: string, skill: WeaponAction['skill'] = 'default') => setPicked({ weaponKey, skill }), [])

  const loadout = built?.loadout
  /** 資料還有沒載入的就先不送：少一塊的配裝算出來是錯的，而且看不出來 */
  const partial = built?.unmapped.some((u) => u.reason === 'notLoaded') ?? false
  const plan = useMemo<DamagePlan | null>(() => {
    if (!loadout || partial || !target.target || !focus) return null
    const others = weapons.filter((w) => w.key !== focus.weaponKey).map((w): WeaponAction => ({ weaponKey: w.key, skill: 'default' }))
    return { loadout, target: target.target, scenario: defaultScenario(), actions: [focus, ...others] }
  }, [loadout, partial, target.target, focus, weapons])

  useEffect(() => { scheduler.update(plan) }, [scheduler, plan])
  useEffect(() => () => scheduler.update(null), [scheduler])

  /** 還不能算的原因；能算、或還在載入時是 null */
  const problem = !built || partial ? null
    : !draft.pilotId ? '選好機師就會開始算傷害。'
    : !draft.mechId ? '選好機甲就會開始算傷害。'
    : built.weaponKeys.length === 0 ? '裝上武器就會開始算傷害。'
    : !loadout ? '這位機師或機甲還沒連結遊戲資料，暫時算不了傷害。'
    : null

  /** 這些數字是在什麼養成假設下算的，固定寫在結果旁邊 */
  const assumptions = assumptionText(growth, Object.keys(loadout?.growth.chips ?? {}).length)

  return { ...snapshot, retry: scheduler.retry, weapons, focus, setFocus, commandSkills: built?.commandSkills ?? [], problem, assumptions }
}

export type DamageCalc = ReturnType<typeof useDamageCalc>
