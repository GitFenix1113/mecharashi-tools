import facesJson from '../data/raidBossFaces.json'
import { assetUrl } from './assets'

// ─── 武裝討伐首領 → 官方圖庫的立繪（PLAN-064 E-4）────────────────────────────────
//
// 對照檔由 scripts/import-raid-dungeons.mjs 產生（--write 或 --faces），不要手改。
// 放靜態檔、不進 bosses 文件：文件多一欄的話，已發布的每一期都得重新發布才看得到圖。

const FACES: Record<string, string> = facesJson

/** 首領文件 id（例 'raid-19-g1-b1'）→ 圖片網址；沒有收錄回 undefined，由呼叫端顯示名字首字 */
export function bossFaceUrl(bossId: string | undefined, kind: 'half' | 'head'): string | undefined {
  const face = bossId ? FACES[bossId] : undefined
  return face && assetUrl(`/images/game/${face}_${kind}.webp`)
}
