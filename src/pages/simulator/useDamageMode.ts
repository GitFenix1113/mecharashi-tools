import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { useGameData } from '../../contexts/GameDataContext'
import type { CollectionKey } from '../../lib/collectionKeys'
import { canUseDamage } from '../../lib/sim/access'
import { damageQuery, readMode, readTarget, withMode, withTarget, type SimulatorMode } from '../../lib/sim/damageParams'
import { readGrowth, writeGrowth, type GrowthMemory } from '../../lib/sim/growthMemory'
import { publishedCatalog, resolveTarget, type TargetSelection } from '../../lib/sim/target'

// ─── 傷害模式：模式、目標、養成假設（PLAN-065-D B-3）───────────────────────────
//
// 模式與目標的正本在網址，養成假設的正本在本機（lib/sim/growthMemory.ts）；配裝本身仍由 useLoadoutController 管。
//
// ⚠ 能不能用只看 `active`：它已經含「有沒有開放給這個人」。送計算請求、載入首領資料、
//   傷害模式才有的畫面，一律以它為準，不要自己讀網址上的 mode。
// ⚠ 沒開放時不清掉網址參數：登入狀態要等一下才知道，管理者重新整理時才接得回來。

const RAID_KEYS: CollectionKey[] = ['raidSeasons', 'stages', 'bosses']

export function useDamageMode() {
  const { userProfile } = useAuth()
  const allowed = canUseDamage({ role: userProfile?.role })

  // ── 模式與目標（網址）──
  const [params, setParams] = useSearchParams()
  const mode = readMode(params, allowed)
  const active = mode === 'damage'
  const selection = useMemo(() => readTarget(params), [params])

  // 都用 replace：這是頁內狀態，按上一頁應該離開模擬器，而不是一格一格退回去
  const setMode = useCallback((next: SimulatorMode) => {
    setParams((p) => withMode(p, next), { replace: true, preventScrollReset: true })
  }, [setParams])
  const setSelection = useCallback((next: Partial<TargetSelection>) => {
    setParams((p) => withTarget(p, { ...readTarget(p), ...next }), { replace: true, preventScrollReset: true })
  }, [setParams])

  // ── 首領目錄：進了傷害模式才載入 ──
  const { raidSeasons, stages, bosses, loadedKeys, errorMap, ensureLoaded, reloadTick } = useGameData()
  useEffect(() => { if (active) ensureLoaded(RAID_KEYS) }, [active, ensureLoaded, reloadTick])
  const catalogError = active ? RAID_KEYS.map((k) => errorMap[k]).find(Boolean) ?? null : null
  const catalogLoading = active && !catalogError && !RAID_KEYS.every((k) => loadedKeys.has(k))
  const catalog = useMemo(() => (active ? publishedCatalog(raidSeasons, stages, bosses) : []), [active, raidSeasons, stages, bosses])
  const target = useMemo(() => resolveTarget(catalog, selection), [catalog, selection])

  // ── 養成假設（本機）──
  const [growth, setGrowth] = useState(readGrowth)
  const updateGrowth = useCallback((next: Partial<GrowthMemory>) => setGrowth((g) => ({ ...g, ...next })), [])
  // 有改過才寫，沒用過傷害模式的人不會多一筆資料
  const loadedGrowth = useRef(growth)
  useEffect(() => { if (growth !== loadedGrowth.current) writeGrowth(growth) }, [growth])

  return {
    allowed, mode, active, setMode,
    selection, setSelection, catalog, catalogLoading, catalogError, target,
    growth, updateGrowth,
    /** 接在「複製分享連結」後面的參數；配裝模式是空字串 */
    shareExtra: active ? damageQuery(selection) : '',
  }
}

export type DamageMode = ReturnType<typeof useDamageMode>
