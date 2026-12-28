import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { assumptionText } from '../../lib/sim/damageResult'
import { createDamageScheduler, type DamagePlan } from '../../lib/sim/damageScheduler'
import { growthAssumptions } from '../../lib/sim/growthMemory'
import { buildSimLoadout, defaultScenario } from '../../lib/sim/requestBuilder'
import { runSim } from '../../lib/sim/simClient'
import type { WeaponAction } from '../../lib/sim/weaponDamage'
import { slotKey, type SlotKey, type WeaponSlotRef } from '../../types/slots'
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
  slot: SlotKey
  /** 形態自帶的武裝才有：形態名。它們不在槽位圖上，另外列在槽位圖下方 */
  form?: string
}

/** 出手方式：一般攻擊，或配裝帶著的指令技能、EX 技能 */
export interface DamageSkill {
  id: WeaponAction['skill']
  name: string
  /** 已經知道拿哪把武器都不能用時的原因代碼 */
  blocked?: string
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
      slot: slotKey(w),
      ...(w.set?.fixed && { form: w.set.name }),
    })),
    [built, world],
  )

  // ── 出手方式：同一個技能套到每一把武器，不能用的那幾把會自己標出來 ──
  const [pickedSkill, setPickedSkill] = useState<WeaponAction['skill']>('default')
  const { entries, blocked } = snapshot
  const skills = useMemo<DamageSkill[]>(() => {
    // 站上一個技能可能對到兩個官方編號，其中只有一個是這位機師的；先用第一個，後端說不是他的就換下一個
    const all = built?.commandSkills ?? []
    return [{ id: 'default', name: '一般攻擊' }, ...[...new Set(all.map((s) => s.name))].map((name): DamageSkill => {
      const same = all.filter((s) => s.name === name)
      const { id } = same.find((s) => blocked.get(s.id) !== 'skillNotOwned') ?? same[0]
      return { id, name, blocked: blocked.get(id) }
    })]
  }, [built, blocked])
  /** 選過的技能後來沒帶了，就回到一般攻擊；同名的換了編號也算同一個 */
  const pickedName = built?.commandSkills.find((s) => s.id === pickedSkill)?.name
  const skill = skills.find((s) => s.name === pickedName)?.id ?? 'default'

  // ── 目前看哪一把：沒選過、或那一格已經沒有武器時用第一把 ──
  // exact＝玩家自己點的那一把，就算不能用也照樣顯示原因；只換出手方式時則自動改看第一把能用的
  const [picked, setPicked] = useState<{ weaponKey: string; exact: boolean } | null>(null)
  const lead = weapons.find((w) => w.key === picked?.weaponKey)?.key ?? weapons[0]?.key
  const hasNumber = (key: string) => !!entries.get(key)?.damage?.opening.L0
  const stuck = lead !== undefined && !picked?.exact && !!entries.get(lead)?.damage && !hasNumber(lead)
  const focusKey = (stuck ? weapons.find((w) => hasNumber(w.key))?.key : undefined) ?? lead
  const focus = focusKey === undefined ? null : { weaponKey: focusKey, skill }

  const pickWeapon = useCallback((weaponKey: string) => setPicked({ weaponKey, exact: true }), [])
  const pickSkill = useCallback((id: WeaponAction['skill']) => {
    setPickedSkill(id)
    setPicked((p) => p && { ...p, exact: false })
  }, [])
  /** 槽位圖或形態卡上的這一格是哪一把；沒有送去算的（背包、部件自帶的武裝）找不到 */
  const weaponAt = useCallback(
    (ref: WeaponSlotRef, form?: string) => weapons.find((w) => w.slot === slotKey(ref) && w.form === form),
    [weapons],
  )

  const loadout = built?.loadout
  /** 資料還有沒載入的就先不送：少一塊的配裝算出來是錯的，而且看不出來 */
  const partial = built?.unmapped.some((u) => u.reason === 'notLoaded') ?? false
  const plan = useMemo<DamagePlan | null>(() => {
    if (!loadout || partial || !target.target || !lead) return null
    // 選的那一把排第一。順序看 lead 不看 focus：focus 會跟著結果變，拿來排就會邊算邊改順序
    const keys = [lead, ...weapons.map((w) => w.key).filter((k) => k !== lead)]
    return { loadout, target: target.target, scenario: defaultScenario(), actions: keys.map((weaponKey): WeaponAction => ({ weaponKey, skill })) }
  }, [loadout, partial, target.target, lead, skill, weapons])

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

  return { ...snapshot, retry: scheduler.retry, weapons, weaponAt, pickWeapon, skills, skill, pickSkill, focus, problem, assumptions }
}

export type DamageCalc = ReturnType<typeof useDamageCalc>
