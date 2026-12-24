// 特訓（機師／機甲／武器各三埠）的裝配規則 —— PLAN-066。純函式，資料由呼叫端傳入。
//
// ── 四條規則（以 186 套實際配裝、1,620 格驗證過，沒有違反）──
//   ① 互斥：同一種（機師／機甲／武器）的三個埠裡，同一個互斥組只能裝一個。
//      Ⅰ 階與 Ⅱ 階是同組，所以不能一起裝；同一個特訓裝兩次也由這條擋下。
//      ⚠ 武器最容易弄錯：「格鬥武器-命中改造」與「格鬥武器-暴擊改造」同組只能擇一，
//        但可以和別組的「攻堅改造-會心」並存。
//   ② 埠位：有些特訓只能放在指定的埠。
//   ③ 機師特訓看職業。
//   ④ 機甲特訓看裝甲類型，三個不限尺寸的例外（`anyScope`）。
//   武器特訓不看目前帶什麼武器：裝得上，只是沒有作用。
//
// 每套配裝一組，不隨機師形態變動。
// 部件混搭不能跨裝甲類型（PLAN-052-G），四個部位必定同型 ⇒ 機甲特訓看選定機甲的類型即可。

import type { Training, TrainingKind } from '../types'
import type { ArmorType, PilotClass } from '../types/enums'
import type { LoadoutTrainings, TrainingPortNo } from '../types/loadout'

export const TRAINING_PORTS: readonly TrainingPortNo[] = [1, 2, 3]
export const TRAINING_KINDS: readonly TrainingKind[] = ['pilot', 'mech', 'weapon']
export const TRAINING_KIND_LABEL: Record<TrainingKind, string> = { pilot: '機師', mech: '機甲', weapon: '武器' }

/** 官方編號 → 特訓。空 Map ＝ 呼叫端沒給資料，這時一律不檢查、不改動 */
export type TrainingMap = ReadonlyMap<number, Training>

export interface TrainingContext {
  /** null ＝ 還沒選機師／機甲，那一種就先不判斷。`Pilot.class` 的型別是字串，這裡跟著放寬 */
  pilotClass: PilotClass | string | null
  armorType: ArmorType | null
}

/** 某一種的三個埠：埠號 → 裝了什麼 */
export type EquippedTrainings = Partial<Record<number, Training>>

export type TrainingRejection =
  | { reason: 'kind' }
  | { reason: 'port'; ports: number[] }
  | { reason: 'class' | 'armor'; needs: string }
  /** 和 `with` 同一個互斥組，它在第 `port` 埠 */
  | { reason: 'exclusive'; with: Training; port: number }

/** 這個特訓能不能放進第 `port` 埠；可以回 null。那一埠目前裝的東西視為會被換掉，不列入互斥 */
export function rejectTraining(
  t: Training, slot: { kind: TrainingKind; port: number }, equipped: EquippedTrainings, ctx: TrainingContext,
): TrainingRejection | null {
  if (t.kind !== slot.kind) return { reason: 'kind' }
  if (!t.ports.includes(slot.port)) return { reason: 'port', ports: t.ports }
  if (t.kind === 'pilot' && ctx.pilotClass && t.scope !== ctx.pilotClass) return { reason: 'class', needs: t.scope }
  if (t.kind === 'mech' && ctx.armorType && !t.anyScope && t.scope !== ctx.armorType) return { reason: 'armor', needs: t.scope }
  for (const port of TRAINING_PORTS) {
    const other = equipped[port]
    if (port !== slot.port && other && other.group === t.group) return { reason: 'exclusive', with: other, port }
  }
  return null
}

/** 檢查整組三埠，回傳每一個不合規的埠（給分享碼、匯入這種一次進來一整組的路徑用） */
export function findTrainingConflicts(
  kind: TrainingKind, equipped: EquippedTrainings, ctx: TrainingContext,
): { port: number; training: Training; rejection: TrainingRejection }[] {
  return TRAINING_PORTS.flatMap((port) => {
    const training = equipped[port]
    const rejection = training && rejectTraining(training, { kind, port }, equipped, ctx)
    return rejection ? [{ port, training, rejection }] : []
  })
}

// ─── 整組配裝（`LoadoutDraft.trainings`）的操作 ──────────────────────────────

/** 某一種的三個埠查成特訓；查不到的編號不列入（不會參與互斥判斷） */
export function equippedOf(trainings: LoadoutTrainings | undefined, kind: TrainingKind, map: TrainingMap): EquippedTrainings {
  const out: EquippedTrainings = {}
  for (const port of TRAINING_PORTS) {
    const t = map.get(trainings?.[kind]?.[port] ?? 0)
    if (t) out[port] = t
  }
  return out
}

/** 改一個埠；`id` 給 null ＝ 卸下。全空時回 `undefined`（呼叫端把整個欄位拿掉） */
export function setTraining(
  trainings: LoadoutTrainings | undefined, kind: TrainingKind, port: TrainingPortNo, id: number | null,
): LoadoutTrainings | undefined {
  const ports = { ...trainings?.[kind] }
  if (id === null) delete ports[port]
  else ports[port] = id
  const next: LoadoutTrainings = { ...trainings, [kind]: ports }
  if (Object.keys(ports).length === 0) delete next[kind]
  return Object.keys(next).length ? next : undefined
}

/**
 * 裝進某一埠，並把別埠互斥的那一個換掉（同一個特訓在別埠時＝移過來）。
 * 與技能格「已在第 N 格 · 點此對調」同一種語意：選單上先寫明會換掉誰，點了就生效。
 */
export function placeTraining(
  trainings: LoadoutTrainings | undefined, port: TrainingPortNo, t: Training, map: TrainingMap,
): LoadoutTrainings | undefined {
  let next = trainings
  for (const other of TRAINING_PORTS) {
    const cur = map.get(trainings?.[t.kind]?.[other] ?? 0)
    if (other !== port && cur && cur.group === t.group) next = setTraining(next, t.kind, other, null)
  }
  return setTraining(next, t.kind, port, t.id)
}

export interface DroppedTraining { kind: TrainingKind; port: TrainingPortNo; training: Training; why: string }

/**
 * 掃成合規的一組（換機師、換機甲、外來分享碼）。沒有變動時回原物件。
 * 不認得的編號原樣留著：分享碼可能來自比較新的版本，拿掉就救不回來了。
 */
export function reconcileTrainings(
  trainings: LoadoutTrainings | undefined, map: TrainingMap, ctx: TrainingContext,
): { trainings: LoadoutTrainings | undefined; dropped: DroppedTraining[] } {
  if (!trainings || map.size === 0) return { trainings, dropped: [] }
  const dropped: DroppedTraining[] = []
  let next: LoadoutTrainings | undefined = trainings
  for (const kind of TRAINING_KINDS) {
    const kept: EquippedTrainings = {}
    for (const port of TRAINING_PORTS) {
      const training = map.get(trainings[kind]?.[port] ?? 0)
      if (!training) continue
      const r = rejectTraining(training, { kind, port }, kept, ctx)
      if (!r) { kept[port] = training; continue }
      dropped.push({ kind, port, training, why: rejectionText(r) })
      next = setTraining(next, kind, port, null)
    }
  }
  return { trainings: next, dropped }
}

function rejectionText(r: TrainingRejection): string {
  switch (r.reason) {
    case 'kind': return '放錯種類'
    case 'port': return `只能放在第 ${r.ports.join('、')} 埠`
    case 'class': return `限${r.needs}`
    case 'armor': return `限${r.needs}機甲`
    case 'exclusive': return `與第 ${r.port} 埠的${r.with.name}互斥`
  }
}

// ─── 顯示 ────────────────────────────────────────────────────────────────────

/** 格子裡用的短名：職業與裝甲類型在這一欄是已知的，不重複寫 */
export function trainingShortName(t: Training): string {
  if (t.kind === 'pilot') return t.name.replace(`${t.scope}-`, '')
  if (t.kind === 'mech') return t.name.replace(/-[輕中重](?=Ⅱ?$)/, '')
  return t.name.replace(/^(..)武器-/, '$1-')
}

/** 裝著的特訓，依種類分組；沒裝的種類不出現（配裝圖與文字摘要共用） */
export function trainingGroups(trainings: LoadoutTrainings | undefined, map: TrainingMap): { kind: TrainingKind; label: string; items: Training[] }[] {
  return TRAINING_KINDS.flatMap((kind) => {
    const items = Object.values(equippedOf(trainings, kind, map)).filter((t): t is Training => !!t)
    return items.length ? [{ kind, label: TRAINING_KIND_LABEL[kind], items }] : []
  })
}

/** 武器對應到特訓的哪個大類（`Training.scope`）。盾牌另成一類 */
export function weaponScopeOf(w: { type: string; kind: string }): string {
  return w.kind.endsWith('盾') ? '盾牌武器' : `${w.type}武器`
}

export type TrainingGroup = ReturnType<typeof trainingGroups>[number]

export interface TrainingSection { title: string; items: Training[] }

/**
 * 某一埠的選單：放得進去的才列，互斥的照列（點了會換掉，見 `placeTraining`）。
 *   · 限定這一埠的排前面，已經有 Ⅱ 階的 Ⅰ 階另外收在最後
 *   · 武器依大類分段，這套有帶的大類（`weaponScopes`）排前面
 */
export function trainingSections(
  slot: { kind: TrainingKind; port: TrainingPortNo }, all: readonly Training[], ctx: TrainingContext, weaponScopes: ReadonlySet<string>,
): TrainingSection[] {
  const fits = all.filter((t) => rejectTraining(t, slot, {}, ctx) === null)
  const superseded = new Set(all.map((t) => t.requires))
  const order = (a: Training, b: Training) => a.ports.length - b.ports.length || a.id - b.id
  const top = fits.filter((t) => !superseded.has(t.id)).sort(order)
  const low = fits.filter((t) => superseded.has(t.id)).sort(order)
  const sections: TrainingSection[] = slot.kind !== 'weapon'
    ? [{ title: '', items: top }]
    : [...new Set(top.map((t) => t.scope as string))]
      .sort((a, b) => Number(weaponScopes.has(b)) - Number(weaponScopes.has(a)))
      .map((s) => ({ title: weaponScopes.has(s) ? s : `${s}（這套沒帶）`, items: top.filter((t) => t.scope === s) }))
  return [...sections, { title: 'Ⅰ 階（還沒研究出 Ⅱ 階時用）', items: low }].filter((x) => x.items.length > 0)
}
