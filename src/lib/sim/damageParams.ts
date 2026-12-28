// ─── 傷害模式的網址參數（PLAN-065-D B-3）───────────────────────────────────────
//
//   /simulator?mode=damage&season=raid-18&stage=raid-18-g1&d=d4&boss=raid-18-g1-b1&aim=body
//   /simulator?mode=damage&dummy=400902
//
// 模式與目標放網址、不進分享碼（計畫書決策十），和分享碼的 `b` 並存：這裡只動自己的鍵，其他參數原樣留著。
// 難度的鍵名 `d` 與武裝討伐頁相同。沒寫的欄位＝用預設（最高難度、第一位首領、自動瞄準），所以預設值不寫進網址。
//
// 鍵名不能以 b 結尾：貼上整段連結時，分享碼是找最後一個「b=」（codec.ts 的 cleanCodeInput）。
// 網址是別人給的，讀進來一律檢查；認不得的值當作沒寫。編號查不查得到由 resolveTarget 判斷並附原因。
//
// 純函式，可單測（npm test）。

import type { Boss } from '../../types/boss.ts'
import { RAID_DIFFICULTY_ORDER, type RaidDifficulty } from '../../types/enums.ts'
import type { AimPart } from './contract.ts'
import { DAMAGE_DIFFICULTIES, TRAINING_DUMMIES, type TargetSelection } from './target.ts'

export type SimulatorMode = 'loadout' | 'damage'

const MODE = 'mode'
const TARGET_KEYS = ['season', 'stage', 'd', 'boss', 'dummy', 'aim'] as const
type TargetKey = typeof TARGET_KEYS[number]

const AIM_PARTS: readonly AimPart[] = ['body', 'larm', 'rarm', 'leg']

/** 沒開放給這個人（access.ts）時一律是配裝，不管網址寫什麼。 */
export const readMode = (p: URLSearchParams, allowed: boolean): SimulatorMode => (allowed && p.get(MODE) === 'damage' ? 'damage' : 'loadout')

const docId = (v: string | null): string | undefined => (v && /^[\w-]{1,64}$/.test(v) ? v : undefined)

export function readTarget(p: URLSearchParams): TargetSelection {
  const part = AIM_PARTS.find((x) => x === p.get('aim'))
  if (p.has('dummy')) {
    const dummy = TRAINING_DUMMIES.find((x) => String(x.templateId) === p.get('dummy')) ?? TRAINING_DUMMIES[0]
    return { mode: 'training', dummyId: dummy.templateId, ...(part && { part }) }
  }
  const seasonId = docId(p.get('season'))
  const stageId = seasonId && docId(p.get('stage'))
  const bossId = stageId && docId(p.get('boss'))
  const difficulty = RAID_DIFFICULTY_ORDER.find((x) => x === p.get('d')) as RaidDifficulty | undefined
  return {
    mode: 'raid',
    ...(seasonId && { seasonId }), ...(stageId && { stageId }), ...(seasonId && difficulty && { difficulty }),
    ...(bossId && { bossId }), ...(part && { part }),
  }
}

/** 換模式：目標留在網址上，切回來還是同一個首領。 */
export function withMode(p: URLSearchParams, mode: SimulatorMode): URLSearchParams {
  const out = new URLSearchParams(p)
  if (mode === 'damage') out.set(MODE, mode)
  else out.delete(MODE)
  return out
}

export function withTarget(p: URLSearchParams, t: TargetSelection): URLSearchParams {
  const values: Partial<Record<TargetKey, string>> = t.mode === 'training'
    ? { dummy: String(t.dummyId ?? TRAINING_DUMMIES[0].templateId) }
    : { season: t.seasonId, stage: t.stageId, d: t.difficulty, boss: t.bossId }
  if (t.part && t.part !== 'auto') values.aim = t.part
  const out = new URLSearchParams(p)
  for (const key of TARGET_KEYS) {
    const v = values[key]
    if (v) out.set(key, v)
    else out.delete(key)
  }
  return out
}

/** 接在分享連結後面的那一段：對方打開就是同一個首領的傷害畫面。 */
export const damageQuery = (t: TargetSelection): string => withTarget(withMode(new URLSearchParams(), 'damage'), t).toString()

/** 帶著這位首領打開傷害模式（武裝討伐頁的入口）；只算得出部分難度，連過去的是哪個難度一併回傳。還算不了時是 null。 */
export function bossDamageLink(boss: Pick<Boss, 'id' | 'seasonId' | 'stageId' | 'variants'>): { to: string; difficulty: RaidDifficulty } | null {
  const { seasonId, stageId } = boss
  const difficulty = DAMAGE_DIFFICULTIES.find((d) => boss.variants?.[d])
  if (!seasonId || !stageId || !difficulty) return null
  return { to: `/simulator?${damageQuery({ mode: 'raid', seasonId, stageId, difficulty, bossId: boss.id })}`, difficulty }
}
