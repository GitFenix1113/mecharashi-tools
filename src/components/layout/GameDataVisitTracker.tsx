import { useLayoutEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useGameData } from '../../contexts/GameDataContext'

/**
 * 換頁時通知 GameDataContext：先前重試次數用完的集合可以再試一輪（規則見 src/lib/loadRetry.ts）。
 *
 * 放在 Router 裡、獨立成一個不渲染任何東西的元件：GameDataProvider 在 Router 外層、拿不到路由；
 * 讓 Provider 自己訂閱路由的話，每次換頁都會重新渲染全站的消費者。
 *
 * 必須是 layout effect：它早於同一次換頁裡所有頁面的 useEffect，新頁呼叫 ensureLoaded 時才已經放行。
 * 只看 pathname：配裝模擬器每改一步都會改網址參數，那不算換頁。
 */
export function GameDataVisitTracker() {
  const { pathname } = useLocation()
  const { markPageVisit } = useGameData()
  useLayoutEffect(() => { markPageVisit() }, [pathname, markPageVisit])
  return null
}
