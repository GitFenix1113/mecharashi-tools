import { useAuth } from '../contexts/AuthContext'
import { canUseDamage } from '../lib/sim/access'

/** 現在這個人看不看得到傷害模式（PLAN-065-D）。入口與頁面都用這支，開放階段在 lib/sim/access.ts */
export function useDamageAccess(): boolean {
  const { userProfile } = useAuth()
  return canUseDamage({ role: userProfile?.role })
}
