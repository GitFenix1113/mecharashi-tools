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
// ⚠ 還沒確認：混搭不同尺寸的部件時，機甲特訓看哪個部位。呼叫端先傳軀幹（底盤）那台的類型。

import type { Training, TrainingKind } from '../types'
import type { ArmorType, PilotClass } from '../types/enums'

export const TRAINING_PORTS = [1, 2, 3] as const

export interface TrainingContext {
  /** null ＝ 還沒選機師／機甲，那一種就先不判斷 */
  pilotClass: PilotClass | null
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
