// ── mecharashi-worker：公開遊戲資料代理（PLAN-029 Phase 2）─────────────────────
// 前端不再直連 Firestore 讀公開資料，改打本 Worker 的 /api/data/:collection。
// Worker 用 service account（Admin 憑證）走 Firestore REST 代讀 → 繞過安全規則，
// 因此 Phase 3 可把 Firestore 遊戲資料收成 read:if false、鎖死前端直連白嫖。
//
// 回應格式刻意對齊前端 fetchCollection 的 `{ ...doc.data(), id }`，前端接線零轉換。

import { parseServiceAccount, getAccessToken, type ServiceAccount } from './gcpAuth'
import { listCollection, listCreateTimes, getDocument, commitIncrements, runQuery, findByIdPrefix, batchGetDocuments } from './firestoreRest'
import { getDataVersions, effectiveVersion } from './versions'
import {
  isSocialCrawler,
  parseEntityPath,
  buildOgMeta,
  rewriteHtmlWithOg,
  isDerivedPreviewImage,
  DEFAULT_OG_IMAGE,
  SITE_ORIGIN,
  type OgCollection,
  type OgMeta,
} from './socialPreview'
import {
  backpackDocId,
  buildLoadoutOgMeta,
  docIdPrefix,
  isDocOfShareId,
  moduleDocId,
  parseLoadoutUrl,
  readLoadoutRefs,
} from './loadoutPreview'
import { shareIdAliases } from '../../src/utils/loadoutCode/shareIdRegistry'
import {
  RECENT_COLLECTIONS,
  RECENT_FIELDS,
  pickRecent,
  type RecentAddition,
  type RecentAdditions,
  type RecentCollection,
} from '../../src/lib/recentAdditions'
import {
  buildTruncatedMark,
  buildWrites,
  countryBucket,
  deviceBucket,
  monthKey,
  parseCollectBody,
  todayKey,
} from './collect'
import { budgetLimit, needsTruncatedMark, noteWrites, shouldWrite } from './collectBudget'
import { isAllowedSource } from './origin'

export interface Env {
  /** service account JSON 字串（CF Secret；本機走 workers/.dev.vars）。 */
  FIREBASE_SA_KEY: string
  /** 允許的前端來源（逗號分隔）；未設時退回預設清單。 */
  ALLOWED_ORIGINS?: string
  /**
   * 使用統計 kill switch（PLAN-046）。設為 'false' 即整條 /api/collect 停止寫入。
   * 用環境變數而非程式碼旗標：出事時改一個 secret 就好，**不需要 deploy、不需要 rollback**。
   */
  COLLECT_ENABLED?: string
  /** 統計的每日寫入預算（預設 50000，見 collectBudget.ts 的取向說明）。 */
  COLLECT_DAILY_BUDGET?: string
}

/**
 * 標準陣列集合：listCollection → `{ ...data, id }[]`（對應前端 fetchCollection）
 *
 * ⚠ **必須與 `src/contexts/GameDataContext.tsx` 的 `ALL_COLLECTION_KEYS` 同步。**
 * 漏一個 key 的症狀是該集合在**正式站**回 404、整個分頁「載入失敗」，
 * 而本機開發完全正常——因為 dev 沒開 Worker 代理，走的是 Firestore 直連。
 * PLAN-043 就是這樣漏掉 backpackSkills 的（本機、模擬器、build、測試全綠，上線才炸）。
 */
const ARRAY_COLLECTIONS = new Set<string>([
  'pilots', 'mechs', 'modules', 'weapons', 'backpacks', 'components',
  'buffs', 'pilotSkills', 'neuralDriveAbilities', 'glossaryTerms',
  // PLAN-043：背包技能庫
  'backpackSkills',
  // PLAN-041：機師形態
  'forms',
  // PLAN-042-A：機師故事館逸聞
  'pilotLore',
  // PLAN-042-F：陣營徽章註記（選圖器與卷宗的徽章名稱）
  'factionEmblems',
  // PLAN-042-B：機甲故事館與機甲廠商
  'mechLore', 'mechMakers',
  // PLAN-064：武裝討伐（後台限定的 raidDrafts／raidTerms 刻意不代理）
  'raidSeasons', 'stages', 'bosses',
  // PLAN-029 Phase 3-1：原本前台仍直讀的公開集合，一併代理以便 Phase 3-2 收緊。
  'patchVersions',
])

// 白名單同時服務 CORS 與反爬守門（antiScrapeBlock）。除正式站外要納入：
//   · PR preview（GH Pages 子目錄，origin 為 github.io 網域）—— 否則 preview 頁資料全空
//   · 本機 dev / vite preview —— Phase 3-2 收緊後本機直連已讀不到資料，只能走 Worker
const DEFAULT_ALLOWED = [
  'https://mecharashi.wiki', 'https://www.mecharashi.wiki',
  'https://gitfenix1113.github.io',
  'http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173',
]

// ── PLAN-029 Phase 3-4（路線 A）：反爬守門 ────────────────────────────────────
// 資料現在只能經本 Worker 讀（Firestore 已 read:if isAdmin 鎖死），故反爬目標＝本端點。
// CORS 只是回應 header、擋不了 server 端請求（裸 curl 照拿），因此在此「硬擋」：
//   ① 無合法 Origin/Referer 的裸打 → 403（瀏覽器跨源 fetch 一定帶 Origin，裸 curl 沒有）
//   ② 來自雲端機房 ASN 的請求 → 403（真人不會從機房 IP 來；擋掉 server 爬蟲即使偽造 Origin）
// 定位：提高爬取成本，非 100% 防死（住宅代理 + 偽造 header 仍可繞）。per-IP 限流與同源
// 隱藏 origin 留待 Phase 5 路線 B（把 /api 掛到 mecharashi.wiki + zone WAF/Rate Limiting）。
const DATACENTER_ASNS = new Set<number>([
  45102, 37963, 45103, 134963, 59055, // 阿里雲 Alibaba/Aliyun
  45090, 132203, 132591,              // 騰訊雲 Tencent
  55990, 136907,                      // 華為雲 Huawei
  16509, 14618, 8987,                 // AWS
  396982, 19527,                      // GCP（不含 15169 Google 主 ASN/Googlebot，避免誤傷）
  8075,                               // Azure/Microsoft
  14061, 16276, 24940, 63949, 20473,  // DigitalOcean / OVH / Hetzner / Linode / Vultr
])

function getAllowedOrigins(env: Env): string[] {
  // 過濾空字串：變數設成 "" 或尾巴多一個逗號（"a,b,"）時清單會混進 ''，
  // 而 origin === '' 對沒帶 Origin 的請求成立、referer.startsWith('') 恆真 → 來源檢查整個失效。
  const list = env.ALLOWED_ORIGINS?.split(',').map(s => s.trim()).filter(Boolean)
  return list && list.length ? list : DEFAULT_ALLOWED
}

/**
 * 反爬守門：回傳 403 Response 表示擋下，null 表示放行。
 *
 * ⚠ **只可套用在 /api/* 上**。頁面 HTML（PLAN-038 Phase B 的 route）必須繞過這裡：
 *   Discordbot／LineBot 不帶 Origin／Referer／Sec-Fetch-Site，走進來會被判成爬蟲而 403，
 *   等於擋掉整個社群預覽功能——連帶真人若拿到 403，看到的是整站壞掉。
 */
function antiScrapeBlock(request: Request, env: Env, cors: Record<string, string>): Response | null {
  const allowed = getAllowedOrigins(env)
  const origin = request.headers.get('origin') ?? ''
  const referer = request.headers.get('referer') ?? ''
  // ⚠ 同源請求（Phase 5 路線 B：/api 掛在 mecharashi.wiki 之下）**不會帶 Origin header**，
  // 只靠 origin 比對會把正常訪客全部判成爬蟲 → 全站資料 403。故同時接受：
  //   · Sec-Fetch-Site: same-origin（瀏覽器自動帶，同源 fetch 的正字標記）
  //   · Referer 的 origin 落在白名單（同源預設 referrer policy 會送完整 URL；取 origin 後完全比對，見 origin.ts）
  // 兩者與 Origin 一樣可偽造，安全強度不變；限流交由 zone Rate Limiting 承擔。
  const sameOrigin = request.headers.get('sec-fetch-site') === 'same-origin'
  const okRef = sameOrigin || isAllowedSource(allowed, origin, referer)
  const asn = (request.cf as { asn?: number } | undefined)?.asn
  const fromDatacenter = asn !== undefined && DATACENTER_ASNS.has(asn)
  return (!okRef || fromDatacenter) ? json({ error: 'forbidden' }, 403, cors) : null
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)

    // ── 頁面 HTML（PLAN-038 Phase B）────────────────────────────────────────
    // wrangler.jsonc 的 route 讓 /pilots/* · /mechs/* · /weapons/* · /lore/*（PLAN-042-A）
    // 與 /simulator*（PLAN-052-H Phase E）也走進本 Worker。
    // 這些請求**不是 API**，因此必須在反爬守門之前分流出去：守門要求 Origin／Referer／
    // Sec-Fetch-Site，而社群爬蟲三者都沒有 —— 沿用同一條路等於親手 403 掉要服務的對象。
    //
    // ⚠ 只有正式站主機名才做。workers.dev 上沒有這些 route，放進來只會白跑一趟。
    //
    // ⚠⚠ 前提：這幾條路徑必須被排除在 PLAN-029 的 SPA fallback Transform Rule 之外
    //     （或該規則對社群爬蟲 UA 不生效），否則路徑在進 Worker 之前就已被改寫成
    //     /index.html，route 根本匹配不到 —— 2026-08-22 首次部署就是這樣，Worker 零事件。
    if (!url.pathname.startsWith('/api/')) {
      if (url.hostname === 'mecharashi.wiki' || url.hostname === 'www.mecharashi.wiki') {
        return handleSocialPreview(request, env, ctx)
      }
      return json({ error: 'not found' }, 404, corsHeaders(request, env))
    }

    const cors = corsHeaders(request, env)

    if (request.method === 'OPTIONS') return new Response(null, { headers: cors })

    // 反爬守門（PLAN-029 Phase 3-4 路線 A）：preflight 之後、實際處理之前硬擋。
    // 作用域＝ /api/*（頁面 HTML 已在上方分流），見 antiScrapeBlock 的註解。
    const blocked = antiScrapeBlock(request, env, cors)
    if (blocked) return blocked

    // 路由：POST /api/collect → 使用統計上報（PLAN-046）
    //
    // 三個刻意的設計：
    //   · **一律回 204，不回任何資料**：探測者得不到任何訊息（連「有沒有寫成功」都沒有），
    //     而 sendBeacon 本來就讀不到回應，對正常客戶端零損失。
    //   · **寫入放進 waitUntil**：立刻回應、背景完成，避免瀏覽器在關頁時中斷請求。
    //   · **所有例外靜默吞掉**：統計是輔助設施，絕不可因為自己失敗而讓使用者感受到異常
    //     （沿用 PLAN-045 logSystemEvent 的既有慣例）。
    if (url.pathname === '/api/collect') {
      if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405, cors)
      if (env.COLLECT_ENABLED === 'false') return noContent(cors) // kill switch
      const raw = await request.text() // 必須在回應前讀完 body
      const country = countryBucket((request.cf as { country?: string } | undefined)?.country)
      const device = deviceBucket(request.headers.get('user-agent') ?? '')
      ctx.waitUntil(handleCollect(raw, env, country, device))
      return noContent(cors)
    }

    // 路由：GET /api/versions → 回 { global, byKey }（對應前端 meta/gameData 版本 gate）。
    // 前端據此決定 localStorage 三層快取命中；Phase 3 收緊 meta 後前端改由此代讀版本。
    if (url.pathname === '/api/versions') {
      if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405, cors)
      try {
        const sa = parseServiceAccount(env.FIREBASE_SA_KEY)
        const token = await getAccessToken(sa)
        const versions = await getDataVersions(sa, token)
        // 不邊緣快取：版本本身即快取失效訊號，須夠新（versions.ts 已有 60s isolate 級快取）。
        return json(versions, 200, { ...cors, 'cache-control': 'no-store' })
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : String(e) }, 500, cors)
      }
    }

    // 路由：GET /api/site-team → 首頁維護團隊名單（PLAN-051）
    //
    // 存在的理由是**欄位過濾**：Firestore 沒有欄位級讀取授權，一旦規則允許匿名讀
    // profile，回去的就是整份文件（含 email）。故規則收回 isAdmin()，公開所需的
    // 那幾個欄位改由本端點以 Admin 憑證代讀後過濾供應——profile 仍然只有一份。
    if (url.pathname === '/api/site-team') {
      if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405, cors)
      try {
        const members = await loadSiteTeam(env, ctx, url.origin)
        return new Response(JSON.stringify(members), {
          status: 200,
          headers: { ...cors, 'content-type': 'application/json; charset=utf-8' },
        })
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : String(e) }, 500, cors)
      }
    }

    // 路由：GET /api/recent → 圖鑑 NEW 標記：各集合最近 14 天新增的文件 ID 與建立時間
    //
    // 為什麼不把 createTime 併進 /api/data：那會改動每個集合的回應內容，所有訪客的 localStorage
    // 快取都要作廢重抓；而導覽列在每一頁都要知道「有沒有新的」，不可能為此先載整包機師資料。
    // 這支平常只有幾百 bytes。讓瀏覽器自己快取 5 分鐘，連續重新整理不必每次都進 Worker。
    if (url.pathname === '/api/recent') {
      if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405, cors)
      try {
        const recent = await loadRecentAdditions(env, ctx, url.origin)
        return json(recent, 200, { ...cors, 'cache-control': 'private, max-age=300' })
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : String(e) }, 500, cors)
      }
    }

    // 路由：GET /api/data/:collection
    const m = url.pathname.match(/^\/api\/data\/([a-zA-Z]+)$/)
    if (!m) return json({ error: 'not found' }, 404, cors)
    if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405, cors)

    const key = m[1]
    const isValid = ARRAY_COLLECTIONS.has(key) || key === 'grayOpsRoster'
    if (!isValid) return json({ error: `unknown collection: ${key}` }, 404, cors)

    try {
      const sa = parseServiceAccount(env.FIREBASE_SA_KEY)
      const token = await getAccessToken(sa)

      // 版本號 → 邊緣快取 key（後台 bumpDataVersion 改版本號 → key 改變 → 舊快取自然失效）
      const versions = await getDataVersions(sa, token)
      const version = effectiveVersion(key, versions)
      const cache = caches.default
      const cacheKey = new Request(`${url.origin}/__cache/data/${key}?v=${encodeURIComponent(version)}`)

      // 命中邊緣快取 → 0 Firestore read
      const hit = await cache.match(cacheKey)
      if (hit) {
        return new Response(await hit.text(), {
          status: 200,
          headers: { ...cors, 'content-type': 'application/json; charset=utf-8', 'x-cache': 'HIT' },
        })
      }

      // miss → 讀 Firestore
      let data: unknown
      if (ARRAY_COLLECTIONS.has(key)) data = await listCollection(sa, token, key)
      else data = await assembleGrayOpsRoster(sa, token) // grayOpsRoster

      const body = JSON.stringify(data)
      // 寫入邊緣快取：純資料、不含隨請求變動的 CORS；版本號已在 key 裡，故可長 max-age
      const toCache = new Response(body, {
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=86400' },
      })
      ctx.waitUntil(cache.put(cacheKey, toCache))

      return new Response(body, {
        status: 200,
        headers: { ...cors, 'content-type': 'application/json; charset=utf-8', 'x-cache': 'MISS' },
      })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      return json({ error: msg }, 500, cors)
    }
  },
} satisfies ExportedHandler<Env>

/** 轉發回 origin 時蓋的標記，見 handleSocialPreview 的防迴圈保險絲。 */
const OG_PASSTHROUGH_HEADER = 'x-og-passthrough'

/**
 * 社群連結預覽 Tier 2（PLAN-038 Phase B）。
 *
 * 只做一件事：**判定為社群爬蟲、且路徑是三種詳情頁時**，把 origin 回來的 index.html
 * 裡的 og:* 換成該實體的名稱與立繪。其餘所有情況原樣轉發，行為與沒有這段程式碼一致。
 *
 * 為什麼每個分支都是 passthrough() 而不是錯誤：這條路徑上跑的是**整站的頁面請求**，
 * 任何一個沒想到的狀況都不該讓訪客看不到網站。最壞結果只能是「退回 Tier 1 站名卡」。
 */
async function handleSocialPreview(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  // 防迴圈保險絲。同 zone 的 fetch 照理不會再次觸發本 Worker（CF 自己會防迴圈），
  // 但這條路徑上的迴圈代價是「整站頁面請求爆掉」，值得一個兩行的保險：
  // 轉發時蓋一個標記，帶著標記進來的請求一律直接放行、不再進入改寫邏輯。
  if (request.headers.get(OG_PASSTHROUGH_HEADER)) return fetch(request)

  // ⚠ **不能** fetch(request)。GitHub Pages 上沒有 /pilots/xxx 這種檔案，深層路徑
  //   之所以會回 200，是靠 PLAN-029 Phase 5-1 那條 Transform Rule 改寫成 /index.html。
  //   而 Transform Rules 在 Cloudflare 的處理順序中**跑在 Workers 之前** —— 能走到這裡的
  //   請求，代表它的路徑「沒有」被那條規則改寫過，直接轉發只會拿到 origin 的 404。
  //   所以骨架一律自己抓 /index.html（＝在 Worker 內自行完成 SPA fallback）。
  const passthrough = () =>
    fetch(`${SITE_ORIGIN}/index.html`, { headers: { [OG_PASSTHROUGH_HEADER]: '1' } })

  if (request.method !== 'GET' && request.method !== 'HEAD') return passthrough()
  if (!isSocialCrawler(request.headers.get('user-agent'))) return passthrough()

  const url = new URL(request.url)

  // 配裝分享連結（PLAN-052-H Phase E）。
  // ⚠ og:url 一定要帶 `?b=`：Facebook 系以 og:url 當這個頁面的身分，只給 /simulator 的話
  //   所有配裝連結會被當成同一頁，每個人貼出來都是第一張卡。
  const code = parseLoadoutUrl(url)
  if (code) {
    try {
      const meta = await loadLoadoutMeta(code, env, ctx)
      if (!meta) return passthrough() // 解不開、或查無機師與機甲
      return await renderOgCard(meta, `${SITE_ORIGIN}/simulator?b=${code}`, passthrough)
    } catch (e) {
      console.warn('[og] 配裝卡片產生失敗，退回原始 HTML:', e)
      return passthrough()
    }
  }

  const target = parseEntityPath(url.pathname)
  if (!target) return passthrough() // 爬蟲抓的是列表頁／功能頁 → 吃 Tier 1 預設卡

  try {
    const doc = await loadEntityDoc(target.collection, target.id, env, ctx)
    if (!doc) return passthrough() // 查無此實體（舊連結／改過 ID）
    // 故事館的分享卡：簡介住 pilotLore／mechLore（PLAN-042-E／042-B），多讀一份同 ID 的文件。標題、立繪仍取實體集合。
    // 讀失敗不擋卡片——描述退回「某某｜機師（機甲）故事館」，總比整張退回站名卡好。
    const loreColl = target.collection === 'mechs' ? 'mechLore' : 'pilotLore'
    const loreDoc = target.lore
      ? await loadEntityDoc(loreColl, target.id, env, ctx).catch((e) => {
          console.warn(`[og] ${loreColl} 讀取失敗，故事館卡片的描述退回預設值:`, e)
          return null
        })
      : null
    // ⚠ `{ lore: target.lore }` 必須傳：故事館分享卡的「靜默失敗」是 Worker 一樣回 200、
    //   一樣有 og:image，只有標題退回圖鑑文案 —— 不會有任何錯誤訊號。loreDoc 漏傳同理（描述退回預設值）。
    const meta = buildOgMeta(target.collection, doc, { lore: target.lore, loreDoc })
    if (!meta) return passthrough()
    return await renderOgCard(meta, `${SITE_ORIGIN}${url.pathname}`, passthrough)
  } catch (e) {
    console.warn('[og] 動態改寫失敗，退回原始 HTML:', e)
    return passthrough()
  }
}

/** 挑一張確定存在的圖，再把卡片內容寫進 index.html。實體卡與配裝卡共用。 */
async function renderOgCard(
  meta: OgMeta,
  canonicalUrl: string,
  passthrough: () => Promise<Response>,
): Promise<Response> {
  // 立繪的 JPEG 版本是 build 時產生的（見 socialPreview.ts 的 toPreviewSafeImage）。
  // 資料層若哪天把 portrait 指到別的 webp 檔名，推導出來的路徑就會不存在 ——
  // 那是**靜默**失敗（卡片變破圖，沒有任何錯誤），所以這裡花一次 HEAD 確認。
  // 爬蟲請求量是每日幾十次量級，且 CF 邊緣快取會命中，成本可忽略。
  // PLAN-054：候選不只一張（官方原檔 JPEG → 舊立繪 JPEG），依序探測、第一張存在的勝出；
  // 非推導路徑（外部網址、武器 png）不探測，直接採用。全滅才退回站名預設圖。
  const exists = (u: string) => fetch(u, { method: 'HEAD' }).then(r => r.ok).catch(() => false)
  let image = DEFAULT_OG_IMAGE
  for (const u of [meta.image, ...(meta.fallbackImages ?? [])]) {
    if (!isDerivedPreviewImage(u) || await exists(u)) { image = u; break }
  }

  const res = await passthrough()
  const contentType = res.headers.get('content-type') ?? ''
  // 只改寫真的 HTML。CF 的 SPA 改寫若哪天變了行為（回 404 或非 HTML），原樣放行。
  if (!res.ok || !contentType.includes('text/html')) return res

  return rewriteHtmlWithOg(res, { ...meta, image }, canonicalUrl)
}

/** 卡片內容會用到的集合。任何一個改版，已快取的卡片就要重做。 */
const LOADOUT_CARD_COLLECTIONS = ['pilots', 'mechs', 'weapons', 'modules', 'backpacks']

/**
 * 分享碼 → 卡片內容（PLAN-052-H Phase E）。
 *
 * 一套配裝約讀 5～10 份文件，整張卡片以「分享碼＋五個集合的版本」快取在邊緣一天。
 * 子請求數：查詢最多 10 次＋batchGet 1 次，加上版本、權杖、快取與圖片探測約 20 次，
 * 離免費方案每請求 50 次的上限還有一半（武器數的上限在 loadoutPreview.ts）。
 */
async function loadLoadoutMeta(code: string, env: Env, ctx: ExecutionContext): Promise<OgMeta | null> {
  const refs = readLoadoutRefs(code)
  if (!refs) return null // 先解碼再碰網路：亂打的分享碼不花任何讀取

  const sa = parseServiceAccount(env.FIREBASE_SA_KEY)
  const token = await getAccessToken(sa)
  const versions = await getDataVersions(sa, token)
  const v = LOADOUT_CARD_COLLECTIONS.map((k) => effectiveVersion(k, versions)).join('.')

  const cache = caches.default
  const cacheKey = new Request(`${SITE_ORIGIN}/__cache/og/loadout/${code}?v=${encodeURIComponent(v)}`)
  const hit = await cache.match(cacheKey)
  if (hit) return (await hit.json()) as OgMeta

  const find = async (kind: 'pilot' | 'mech' | 'weapon', shareId: number | undefined, fields: string[]) => {
    if (!shareId) return null
    const docs = await findByIdPrefix(sa, token, `${kind}s`, docIdPrefix(kind, shareId), fields)
    return docs.find((d) => isDocOfShareId(kind, String(d.id), shareId)) ?? null
  }

  const aliases = shareIdAliases('module')
  const modulePaths = new Map<number, string>()
  for (const { shareId } of refs.modules) {
    const id = moduleDocId(shareId, aliases)
    if (id) modulePaths.set(shareId, `modules/${id}`)
  }
  const backpackPath = refs.backpack ? `backpacks/${backpackDocId(refs.backpack)}` : null

  const [pilot, mech, weaponDocs, named] = await Promise.all([
    find('pilot', refs.pilot, ['name', 'gameId', 'artKey', 'portrait']),
    find('mech', refs.mech, ['name', 'gameId', 'portrait']),
    Promise.all(refs.weapons.map(async (w) => [w.shareId, await find('weapon', w.shareId, ['name'])] as const)),
    batchGetDocuments(sa, token, [...modulePaths.values(), ...(backpackPath ? [backpackPath] : [])], ['name']),
  ])

  const nameOf = (doc: Record<string, unknown> | null | undefined) =>
    typeof doc?.name === 'string' ? doc.name.trim() : ''
  const toNames = (rows: Iterable<readonly [number, string]>) => new Map([...rows].filter(([, n]) => n))

  const meta = buildLoadoutOgMeta(refs, {
    pilot,
    mech,
    weapons: toNames(weaponDocs.map(([n, d]) => [n, nameOf(d)] as const)),
    modules: toNames([...modulePaths].map(([n, p]) => [n, nameOf(named.get(p))] as const)),
    backpack: (backpackPath && nameOf(named.get(backpackPath))) || null,
  })
  if (!meta) return null

  ctx.waitUntil(cache.put(cacheKey, new Response(JSON.stringify(meta), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=86400' },
  })))
  return meta
}

/**
 * 讀單一實體文件（含邊緣快取）。
 *
 * 刻意**不重用 /api/data/:collection 的整包快取**：那包是 1.3 MB JSON（pilots），
 * 為了一筆資料 parse 整包，在免費方案 10 ms CPU 的預算下不划算。改成單文件 +
 * 自己的 cache entry：命中時 0 Firestore read，未命中也只有 1 read。
 *
 * cache key 帶該集合的版本號 —— 後台 bumpDataVersion 之後 key 就變了，
 * 舊卡片內容自然失效，與 /api/data 的做法同源。
 */
async function loadEntityDoc(
  collection: OgCollection | 'pilotLore' | 'mechLore',
  id: string,
  env: Env,
  ctx: ExecutionContext,
): Promise<Record<string, unknown> | null> {
  const sa = parseServiceAccount(env.FIREBASE_SA_KEY)
  const token = await getAccessToken(sa)
  const versions = await getDataVersions(sa, token)
  const version = effectiveVersion(collection, versions)

  const cache = caches.default
  const cacheKey = new Request(
    `${SITE_ORIGIN}/__cache/og/${collection}/${encodeURIComponent(id)}?v=${encodeURIComponent(version)}`,
  )

  const hit = await cache.match(cacheKey)
  if (hit) return (await hit.json()) as Record<string, unknown>

  const doc = await getDocument(sa, token, collection, id)
  if (!doc) return null

  const body = JSON.stringify(doc)
  ctx.waitUntil(
    cache.put(
      cacheKey,
      new Response(body, {
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'public, max-age=86400',
        },
      }),
    ),
  )
  return doc
}

/**
 * 使用統計寫入（背景執行，PLAN-046）。
 *
 * 流程：清洗 payload → 熔斷器把關 → 組寫入 → commit。
 * 每一步失敗都只是「這一包統計沒記到」，不會有任何對外可見的後果。
 */
async function handleCollect(
  raw: string,
  env: Env,
  country: string,
  device: string,
): Promise<void> {
  try {
    const input = parseCollectBody(raw)
    if (!input) return // 畸形、過大、或空包

    const sa = parseServiceAccount(env.FIREBASE_SA_KEY)
    const token = await getAccessToken(sa)
    const day = todayKey() // 鐵律①：文件日期由伺服器算，payload 無從影響

    // 熔斷：超出當日寫入預算就停止計數，並標記 truncatedAt 讓後台知道資料不完整。
    if (!(await shouldWrite(sa, token, day, budgetLimit(env.COLLECT_DAILY_BUDGET)))) {
      if (needsTruncatedMark(day)) {
        await commitIncrements(sa, token, buildTruncatedMark(day))
        noteWrites(1)
      }
      return
    }

    const buildCtx = { dayKey: day, monthKey: monthKey(), device, country }
    const writes = buildWrites(input, buildCtx)
    if (writes.length === 0) return

    try {
      await commitIncrements(sa, token, writes)
      noteWrites(writes.length)
    } catch (e) {
      // entity 文件是唯一有可能讓 commit 失敗的部分（欄位路徑含中文、需反引號包裹）。
      // commit 是原子的，所以它一旦有問題會把路由級資料一起拖走 —— 那才是主要產出。
      // 因此退一步只寫日文件，用一次額外的寫入換取「主資料不受次要資料影響」。
      console.warn('[collect] commit 失敗，改為只寫日文件:', e)
      const dailyOnly = buildWrites({ ...input, entities: [] }, buildCtx)
      if (dailyOnly.length > 0) {
        await commitIncrements(sa, token, dailyOnly)
        noteWrites(dailyOnly.length)
      }
    }
  } catch (e) {
    console.warn('[collect] 上報處理失敗（不影響任何前台功能）:', e)
  }
}

// grayOpsRoster：讀 grayOps collection 組裝成 { companies }（對齊前端 getGrayOpsRoster）
async function assembleGrayOpsRoster(sa: ServiceAccount, token: string): Promise<unknown> {
  const docs = await listCollection(sa, token, 'grayOps')
  const companies: Record<string, unknown> = {}
  for (const d of docs) {
    if (d.id === 'roster') continue
    if (Array.isArray((d as { mechs?: unknown }).mechs)) companies[d.id as string] = (d as { mechs: unknown }).mechs
  }
  if (Object.keys(companies).length === 0) {
    // 舊格式 fallback：單一 grayOps/roster 文件
    return getDocument(sa, token, 'grayOps', 'roster')
  }
  return { companies }
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const allowed = getAllowedOrigins(env)
  const origin = request.headers.get('origin') ?? ''
  const allow = allowed.includes(origin) ? origin : allowed[0]
  return {
    'access-control-allow-origin': allow,
    // POST 是給 /api/collect（PLAN-046）。正式站 /api 同源、且 sendBeacon 送的是
    // text/plain 簡單請求，本來就不觸發 preflight；列出 POST 只為了讓跨源的回退路徑
    // （workers.dev）與本機測試也能運作。資料端點仍各自檢查 method，不受影響。
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'vary': 'origin',
  }
}

/** 204：給 /api/collect 用。刻意不帶任何內容 —— 探測者拿不到任何訊息。 */
function noContent(headers: Record<string, string>): Response {
  return new Response(null, { status: 204, headers })
}

function json(data: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...headers, 'content-type': 'application/json; charset=utf-8' },
  })
}

// ── 首頁維護團隊（PLAN-051）──────────────────────────────────────────────────

/**
 * 可公開的 profile 欄位白名單。
 *
 * 用白名單（列出要什麼）而不是黑名單（排除 email）：日後 UserProfile 新增欄位時，
 * 黑名單會**自動把新欄位外洩出去**，白名單則預設不給——這正是本計畫要修的那類問題。
 * email 一律不回。
 *
 * photoURL 有列入：AvatarDisplay 的頭像回退鏈在 avatarType 為 'google' 或未設定時吃它，
 * 少了它「沒自訂頭像的維護者」在首頁會退成字母圓圈。它是 googleusercontent 的圖片網址，
 * 不含 email，也早已是公開資訊。
 *
 * ⚠ 對應前端 `src/types/user.ts` 的 `SiteTeamMember`，兩邊要一起改。
 */
const SITE_TEAM_FIELDS = [
  'displayName', 'role', 'photoURL',
  'avatarType', 'avatarUrl', 'avatarPilotId',
  'gameNickname', 'gameServer', 'guild',
] as const

/** users/{uid}/profile/main → uid。document name 是權威來源，profile.uid 欄位只是冗餘。 */
function uidFromProfileName(name: string): string {
  return name.match(/\/users\/([^/]+)\/profile\//)?.[1] ?? ''
}

/**
 * 首頁名單收哪些角色、依序怎麼排。PLAN-042-H 加了故事館協作編輯（LORE_EDITOR）。
 * ⚠ 對應前端 `src/lib/userApi.ts` 的 SITE_TEAM_ROLES（Worker 未設定時的直連回退），兩邊要一起改。
 */
const SITE_TEAM_ROLES = ['OWNER', 'ADMIN', 'LORE_EDITOR'] as const
const ROLE_ORDER: Record<string, number> = Object.fromEntries(SITE_TEAM_ROLES.map((r, i) => [r, i]))

/**
 * 讀團隊名單（含邊緣快取）。
 *
 * 快取 1 小時而非比照 /api/data 的一天：/api/data 的 cache key 帶版本號，後台 bump 之後
 * 舊快取自然失效；profile 沒有這種失效訊號，只能靠 TTL 到期。維護者改暱稱／頭像後
 * 最多一小時才會反映在首頁——這是拿「幾乎零 Firestore read」換來的，於文件註明即可。
 */
async function loadSiteTeam(
  env: Env,
  ctx: ExecutionContext,
  origin: string,
): Promise<Array<Record<string, unknown>>> {
  const cache = caches.default
  // 鍵帶版本：名單的角色範圍一變（PLAN-042-H 加 LORE_EDITOR），舊鍵底下那份最多一小時的舊名單
  // 就不該再被讀到——不換鍵的話，部署完當下驗收會看到「名單沒變」而誤以為部署失敗。
  const cacheKey = new Request(`${origin}/__cache/site-team-v2`)
  const hit = await cache.match(cacheKey)
  if (hit) return (await hit.json()) as Array<Record<string, unknown>>

  const sa = parseServiceAccount(env.FIREBASE_SA_KEY)
  const token = await getAccessToken(sa)
  const docs = await runQuery(sa, token, {
    collectionId: 'profile',
    allDescendants: true, // ＝ collectionGroup('profile')
    where: { field: 'role', op: 'IN', value: [...SITE_TEAM_ROLES] },
  })

  const members = docs
    .map(({ name, data }) => {
      const out: Record<string, unknown> = { uid: uidFromProfileName(name) || data.uid }
      for (const f of SITE_TEAM_FIELDS) if (data[f] !== undefined) out[f] = data[f]
      return out
    })
    // 排序在伺服器做，讓「快取命中」與「回源」的順序一致，首頁不會因為快取到期而重排。
    .sort((a, b) => {
      const r = (ROLE_ORDER[String(a.role)] ?? 9) - (ROLE_ORDER[String(b.role)] ?? 9)
      return r !== 0 ? r : String(a.displayName ?? '').localeCompare(String(b.displayName ?? ''))
    })

  ctx.waitUntil(
    cache.put(
      cacheKey,
      new Response(JSON.stringify(members), {
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'public, max-age=3600',
        },
      }),
    ),
  )
  return members
}

/** /api/recent 邊緣快取的存活時間（7 天） */
const RECENT_CACHE_SECONDS = 604_800

/**
 * 各集合最近新增的文件（圖鑑 NEW 標記）。
 *
 * **逐集合快取、鍵帶該集合的版本號**：後台新增資料一定會 bump 版本 → 鍵改變 → 只重讀那一個集合，
 * 其餘五個照舊命中。六個集合約一千份文件，全綁同一個鍵的話，改一把武器就要整批重讀。
 *
 * 快取放得久也不會算錯：名單只會隨時間變少，不會變多，過期的由前台依目前時間再濾一次
 * （src/lib/recentAdditions.ts 的 buildRecentIndex）。
 */
async function loadRecentAdditions(
  env: Env,
  ctx: ExecutionContext,
  origin: string,
): Promise<RecentAdditions> {
  const sa = parseServiceAccount(env.FIREBASE_SA_KEY)
  const token = await getAccessToken(sa)
  const versions = await getDataVersions(sa, token)
  const cache = caches.default

  const loadOne = async (key: RecentCollection): Promise<RecentAddition[]> => {
    const version = effectiveVersion(key, versions)
    const cacheKey = new Request(`${origin}/__cache/recent/${key}?v=${encodeURIComponent(version)}`)
    const hit = await cache.match(cacheKey)
    if (hit) return (await hit.json()) as RecentAddition[]

    const list = pickRecent(key, await listCreateTimes(sa, token, key, RECENT_FIELDS), Date.now())
    ctx.waitUntil(
      cache.put(
        cacheKey,
        new Response(JSON.stringify(list), {
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': `public, max-age=${RECENT_CACHE_SECONDS}`,
          },
        }),
      ),
    )
    return list
  }

  const lists = await Promise.all(RECENT_COLLECTIONS.map(loadOne))
  const out: RecentAdditions = {}
  RECENT_COLLECTIONS.forEach((key, i) => { if (lists[i].length > 0) out[key] = lists[i] })
  return out
}
