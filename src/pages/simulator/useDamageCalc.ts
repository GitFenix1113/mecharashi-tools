import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { assumptionText, FOLLOW_UP_TIMING, knowsCasts, knowsReactions, luckUsed, mainOnly, REACTIONS, reactionOf, STAGE_TEXT } from '../../lib/sim/damageResult'
import { createDamageScheduler, type DamagePlan } from '../../lib/sim/damageScheduler'
import { growthAssumptions } from '../../lib/sim/growthMemory'
import { panelOverridesOf, type PanelInput } from '../../lib/sim/panelInput'
import { buildSimLoadout, defaultScenario } from '../../lib/sim/requestBuilder'
import { runSim } from '../../lib/sim/simClient'
import { filledCount, fillStacks, mergeAsked, situationFor, situationScenario, type AskedSwitch, type SituationInput } from '../../lib/sim/situation'
import type { WeaponAction } from '../../lib/sim/weaponDamage'
import { slotKey, type SlotKey, type WeaponSlotRef } from '../../types/slots'
import { slotLabel } from '../../utils/mechSlots'
import type { DamageMode } from './useDamageMode'
import type { LoadoutController } from './useLoadoutController'
import { useSimNames } from './useSimNames'

// ─── 傷害模式：這套配裝打這個目標多痛（PLAN-065-D B-4）─────────────────────────
//
// 把配裝、目標、養成假設合成一份「要算什麼」交給排程（lib/sim/damageScheduler.ts），再把結果接回畫面。
//
// ⚠ 送不送只看 `damage.active`（已含開放對象）；沒開、資料沒載齊、還沒選好都交 null，就一個請求都不會送。
// ⚠ 用一般身分送（不帶 admin）：管理者試用時看到的數字與限制，要和之後的玩家一樣。
//
// ⚠ 戰況（C-5）有兩份，別合成一份：拿來組請求的 `situation` 只在玩家動手填的時候更新，
//   畫面上的 `view` 才加上這次回應問的。回應的範圍會跟著填的值變，自動寫回請求會一直重算停不下來。

export interface DamageWeapon {
  key: string
  name: string
  /** 哪一格；有好幾套裝備的機師另外寫是哪一套 */
  where: string
  slot: SlotKey
  /** 形態自帶的武裝才有：形態名。它們不在槽位圖上，另外列在槽位圖下方 */
  form?: string
  /** 有隨機詞條可以填的才有：記在哪一把底下、武器種類 */
  affix?: { key: string; kind: string }
}

/** 出手方式：一般攻擊、配裝帶著的指令技能與 EX 技能，以及不是自己主動出手的協力攻擊、反擊 */
export interface DamageSkill {
  id: WeaponAction['skill']
  name: string
  /** 已經知道拿哪把武器都不能用時的原因代碼 */
  blocked?: string
}

export function useDamageCalc(c: LoadoutController, damage: DamageMode) {
  const { active, growth, target, situation, setSituation, luck, panel, setPanel, catalog } = damage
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
      ...(w.affixKey && { affix: { key: w.affixKey, kind: world.weapons.get(w.weaponDocId)?.kind ?? '' } }),
    })),
    [built, world],
  )

  // ── 出手方式：同一個技能套到每一把武器，不能用的那幾把會自己標出來 ──
  const [pickedSkill, setPickedSkill] = useState<WeaponAction['skill']>('default')
  const { entries, blocked, engine } = snapshot
  const reactions = knowsReactions(engine)
  const skills = useMemo<DamageSkill[]>(() => {
    // 站上一個技能可能對到兩個官方編號，其中只有一個是這位機師的；先用第一個，後端說不是他的就換下一個
    const all = built?.commandSkills ?? []
    return [{ id: 'default', name: '一般攻擊' }, ...[...new Set(all.map((s) => s.name))].map((name): DamageSkill => {
      const same = all.filter((s) => s.name === name)
      const { id } = same.find((s) => blocked.get(s.id) !== 'skillNotOwned') ?? same[0]
      return { id, name, blocked: blocked.get(id) }
    }), ...(reactions ? REACTIONS.map((id): DamageSkill => ({ id, name: STAGE_TEXT[id] })) : [])]
  }, [built, blocked, reactions])
  /** 選過的技能後來沒帶了，就回到一般攻擊；同名的換了編號也算同一個 */
  const pickedName = built?.commandSkills.find((s) => s.id === pickedSkill)?.name
  const skill = skills.find((s) => (pickedName === undefined ? s.id === pickedSkill : s.name === pickedName))?.id ?? 'default'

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

  // ── 面板覆寫：照遊戲畫面填的，只對填的那一套配裝有效；改了裝備或養成就先停用，改回來又算數 ──
  const loadoutBase = useMemo(() => JSON.stringify(built?.loadout ?? null), [built])
  const overrides = useMemo(() => panelOverridesOf(panel.values, (built?.weaponKeys ?? []).map((w) => w.key)), [panel.values, built])
  const overriding = overrides !== undefined && panel.base === loadoutBase
  const loadout = useMemo(
    () => built?.loadout && (overriding ? { ...built.loadout, panelOverrides: overrides } : built.loadout),
    [built, overriding, overrides],
  )

  // ── 戰況 ──
  const mine = useMemo(() => situationFor(situation, draft.pilotId), [situation, draft.pilotId])
  const scenario = useMemo(() => ({ ...defaultScenario(), attack: { timing: FOLLOW_UP_TIMING }, probability: luck, ...situationScenario(mine) }), [mine, luck])

  /** 資料還有沒載入的就先不送：少一塊的配裝算出來是錯的，而且看不出來 */
  const partial = built?.unmapped.some((u) => u.reason === 'notLoaded') ?? false
  const plan = useMemo<DamagePlan | null>(() => {
    if (!loadout || partial || !target.target || !lead) return null
    // 選的那一把排第一。順序看 lead 不看 focus：focus 會跟著結果變，拿來排就會邊算邊改順序
    const keys = [lead, ...weapons.map((w) => w.key).filter((k) => k !== lead)]
    return { loadout, target: target.target, scenario, actions: keys.map((weaponKey): WeaponAction => ({ weaponKey, skill })) }
  }, [loadout, partial, target.target, scenario, lead, skill, weapons])

  useEffect(() => { scheduler.update(plan) }, [scheduler, plan])
  useEffect(() => () => scheduler.update(null), [scheduler])

  // ── 戰況欄要列哪些：每把武器最近一次問的合起來，加上填過的 ──
  //    有些條件要疊滿之後才輪得到（例如靠運氣才觸發的），也要列，否則疊滿的數字就沒得調；
  //    疊滿時才出現的層數不用列，那一欄本來就全部到上限。
  const openings = weapons.flatMap((w, job) => {
    const result = entries.get(w.key)?.latest?.opening
    return result ? [{ ...result, job }] : []
  })
  const stacked = weapons.flatMap((w, job) => {
    const result = entries.get(w.key)?.latest?.stacked
    return result ? [{ ...result, job }] : []
  })
  const latest = [...openings, ...stacked.map((r) => ({ ...r, switches: r.switches.filter((s) => s.tier !== 'T2b' && s.tier !== 'T2c') }))]
  const warned = (code: string) => latest.some((r) => r.warnings.some((w) => w.code === code))
  /** 剛清掉的那一格，引擎要等重算完才會再問：同樣的條件下先留著，正在打字的欄位才不會消失 */
  const situationBase = JSON.stringify([loadoutBase, target.target, skill])
  const pending = weapons.some((w) => entries.get(w.key)?.old !== false || !entries.get(w.key)?.damage)
  const before = pending && situation.before?.base === situationBase ? situation.before : undefined
  const asked = mergeAsked(mine, latest)
  const waiting = before?.asked.filter((s) => !asked.some((x) => x.id === s.id)) ?? []
  const place = (id: string) => { const i = mine.asked.findIndex((s) => s.id === id); return i < 0 ? mine.asked.length : i }
  const view: SituationInput = { ...mine, asked: waiting.length === 0 ? asked : [...asked, ...waiting].sort((a, b) => place(a.id) - place(b.id)) }
  const hp = {
    target: warned('targetHpAssumed') || view.targetHp !== '' || !!before?.targetHp,
    self: warned('selfHpAssumed') || view.selfHp !== '' || !!before?.selfHp,
  }
  const updateSituation = (next: Partial<SituationInput>) => setSituation({
    ...view, ...next, pilotId: draft.pilotId,
    before: { base: situationBase, asked: view.asked, targetHp: hp.target, selfHp: hp.self },
  })
  /** 層數全部填滿：疊起來之後才會問到的也一起填，按一次就和「疊滿」相同 */
  const fillAll = () => {
    const all = { ...view, asked: mergeAsked(view, [...latest, ...stacked]) }
    updateSituation({ asked: all.asked, values: fillStacks(all) })
  }
  const focusIndex = weapons.findIndex((w) => w.key === focusKey)
  const note = (s: AskedSwitch) => {
    if (!s.jobs.includes(focusIndex)) return '目前看的這把用不到'
    return openings.find((r) => r.job === focusIndex)?.switches.some((x) => x.id === s.id) ? undefined : '疊滿時才用得到'
  }

  const weaponName = useCallback((key: string) => weapons.find((w) => w.key === key)?.name, [weapons])
  const names = useSimNames(active, c, catalog, weaponName)

  /** 還不能算的原因；能算、或還在載入時是 null */
  const problem = !built || partial ? null
    : !draft.pilotId ? '選好機師就會開始算傷害。'
    : !draft.mechId ? '選好機甲就會開始算傷害。'
    : built.weaponKeys.length === 0 ? '裝上武器就會開始算傷害。'
    : !loadout ? '這位機師或機甲還沒連結遊戲資料，暫時算不了傷害。'
    : null

  /** 這些數字是在什麼養成假設下算的，固定寫在結果旁邊 */
  const basis = {
    growth, affixes: loadout?.weapons.reduce((n, w) => n + (w.randomEntries?.length ?? 0), 0) ?? 0, luck: luckUsed(luck, latest), mainOnly: mainOnly(latest), reactions, casts: knowsCasts(engine), chips: Object.keys(loadout?.growth.chips ?? {}).length, panel: overriding ? Object.keys(overrides).length : 0,
  }
  const assumptions = assumptionText({ ...basis, reaction: reactionOf(skill) })
  /** 一般出手時的說明；看協力攻擊、反擊時用它留位置 */
  const usualText = assumptionText(basis)

  const conditions = filledCount(mine)
  return {
    ...snapshot, retry: scheduler.retry, weapons, weaponAt, pickWeapon, skills, skill, pickSkill, focus, problem, assumptions, usualText, names,
    situation: {
      view, update: updateSituation, fillAll, hp, note, filled: conditions,
      /** 有沒有填任何會影響「開場」那一欄的東西；有填就不再是剛開場 */
      custom: conditions > 0 || Object.keys(scenario.declared).length > 0,
    },
    panel: {
      values: panel.values,
      update: (values: PanelInput) => setPanel({ values, base: loadoutBase }),
      /** 填的時候是另一套配裝，目前沒有算進去 */
      paused: overrides !== undefined && !overriding,
      /** 填的數字太離譜或不是整數，後端調整過 */
      adjusted: overriding && latest.some((r) => r.warnings.some((w) => w.code === 'panelOverrideClamped')),
      engine: Object.assign({}, ...openings.map((r) => r.derived.panel)) as Record<string, number>,
    },
  }
}

export type DamageCalc = ReturnType<typeof useDamageCalc>
