// ─── 傷害模式開放給誰（PLAN-065-D B-3）─────────────────────────────────────────
//
// 開放分三步：管理者 → 指定的測試員 → 所有人（計畫書決策六）。要往下一步只改 DAMAGE_STAGE 一個字。
// 看不到的人即使網址帶著 mode=damage，頁面也照配裝模式走（見 pages/simulator/useDamageMode.ts）。
//
// 純函式，可單測（npm test）。

import type { ProfileRole } from '../../types/user.ts'
import { isAdminRole } from '../../utils/userRole.ts'

export type DamageStage = 'admin' | 'tester' | 'all'

/** 目前開放到哪一步。 */
export const DAMAGE_STAGE: DamageStage = 'admin'

export interface DamageViewer {
  role?: ProfileRole | null
  /** 站長指定的測試員（身分標記在 E-2 才有） */
  tester?: boolean
}

export function canUseDamage(viewer: DamageViewer, stage: DamageStage = DAMAGE_STAGE): boolean {
  if (stage === 'all' || isAdminRole(viewer.role)) return true
  return stage === 'tester' && viewer.tester === true
}
