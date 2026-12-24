import { Navigate, useParams, useSearchParams } from 'react-router-dom'
import { raidGuideEntry } from '../../lib/raidGuideData'
import { raidGuidePath } from '../../lib/raidGuides'

/**
 * /raids/:seasonId/guide 只做轉址：重播已移進單期頁的關卡區塊（PLAN-069 Phase E）。
 * 這個網址 2026-12-24 公開過，留著讓已分享的連結不會壞。
 */
export default function RaidGuidePage() {
  const { seasonId = '' } = useParams<{ seasonId: string }>()
  const [params] = useSearchParams()
  const entry = raidGuideEntry(seasonId)
  return <Navigate replace to={entry ? raidGuidePath(entry, Number(params.get('g')) || undefined) : `/raids/${seasonId}`} />
}
