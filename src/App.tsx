import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { GameDataProvider } from './contexts/GameDataContext'
import { ReferenceProvider } from './contexts/ReferenceContext'
import { PageTitleProvider } from './contexts/PageTitleContext'
import Layout from './components/layout/Layout'
import { ScrollManager } from './components/layout/ScrollManager'
import { GameDataVisitTracker } from './components/layout/GameDataVisitTracker'
import AdminRoute from './components/auth/AdminRoute'
import HomePage from './pages/home/HomePage'
import PilotsPage from './pages/pilots/PilotsPage'
import PilotDetailPage from './pages/pilots/PilotDetailPage'
import MechsPage from './pages/mechs/MechsPage'
import MechDetailPage from './pages/mechs/MechDetailPage'
import WeaponsPage from './pages/weapons/WeaponsPage'
import BackpacksPage from './pages/backpacks/BackpacksPage'
import ModulesPage from './pages/modules/ModulesPage'
import LoadoutPage from './pages/simulator/LoadoutPage'
import NewsPage from './pages/news/NewsPage'
import GuidesPage from './pages/guides/GuidesPage'
import ToolsPage from './pages/tools/ToolsPage'
import DocumentsPage from './pages/documents/DocumentsPage'
import ProfilePage from './pages/user/ProfilePage'
import AdminPage from './pages/user/AdminPage'
import ComponentsPage from './pages/components/ComponentsPage'
import VersionsLayout from './pages/versions/VersionsLayout'
import VersionQuickPage from './pages/versions/VersionQuickPage'
import VersionGrayOpsPage from './pages/versions/VersionGrayOpsPage'
// 機師故事館的外殼（PLAN-042-A）。它是 <Route element>，不在 Suspense 之內，
// 因此**必須靜態 import**（比照 VersionsLayout）；它本身刻意零依賴，體積可忽略。
import LoreLayout from './pages/lore/LoreLayout'
import NotFoundPage from './pages/NotFoundPage'
const WeaponDetailPage         = lazy(() => import('./pages/weapons/WeaponDetailPage'))
// 時間線是最重的檢視（src/components/timeline/ 共 9 檔 1853 行）。路由化之前它無條件
// 進首頁 bundle，現在只有真的走到 /versions/timeline 才載入（PLAN-050 A-5）。
const VersionTimelinePage      = lazy(() => import('./pages/versions/VersionTimelinePage'))
// 故事館三頁一律 lazy：館首頁要載 89 張縮圖的卡片牆、扉頁要載立繪三層合成，
// 兩者對「從沒走進故事館的訪客」都是純負擔。從第一天就切出去，之後不必回頭補。
const LoreHomePage             = lazy(() => import('./pages/lore/LoreHomePage'))
const PilotLorePage            = lazy(() => import('./pages/lore/PilotLorePage'))
const MechLorePage             = lazy(() => import('./pages/lore/MechLorePage'))
// 劇情故事館（2026-11-22 試作）：館首頁只讀靜態目錄，書頁的全文再各自 lazy（src/data/story/）
const StoryHomePage            = lazy(() => import('./pages/lore/StoryHomePage'))
const StoryBookPage            = lazy(() => import('./pages/lore/StoryBookPage'))
const AdminLorePage            = lazy(() => import('./pages/admin/AdminLorePage'))
const AdminVersionListPage     = lazy(() => import('./pages/admin/AdminVersionListPage'))
const AdminVersionEditorPage   = lazy(() => import('./pages/admin/AdminVersionEditorPage'))
const AdminHistoryPage         = lazy(() => import('./pages/admin/AdminHistoryPage'))
const AdminSystemLogPage       = lazy(() => import('./pages/admin/AdminSystemLogPage'))
const AdminAnalyticsPage       = lazy(() => import('./pages/admin/AdminAnalyticsPage'))
const AdminAnnouncementsPage   = lazy(() => import('./pages/admin/AdminAnnouncementsPage'))
const AdminRaidsPage           = lazy(() => import('./pages/admin/AdminRaidsPage'))
const AdminSimVerifyPage       = lazy(() => import('./pages/admin/AdminSimVerifyPage'))
const RaidsPage                = lazy(() => import('./pages/raids/RaidsPage'))
const RaidSeasonPage           = lazy(() => import('./pages/raids/RaidSeasonPage'))
const RaidGuidePage            = lazy(() => import('./pages/raids/RaidGuidePage'))
const RainbowMechPlannerPage   = lazy(() => import('./pages/guides/tools/RainbowMechPlannerPage'))
const AutoChessPage            = lazy(() => import('./pages/tools/AutoChessPage'))
const ComponentDropsPage       = lazy(() => import('./pages/guides/tools/ComponentDropsPage'))
const StorageDebugPage         = lazy(() => import('./pages/debug/StorageDebugPage'))
const ConnectivityPage         = lazy(() => import('./pages/debug/ConnectivityPage'))

function App() {
  return (
    <AuthProvider>
      <GameDataProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        {/* 換頁捲動：進新頁回到頂端、上一頁回到原位（元件式路由用不了 <ScrollRestoration>，見元件檔頭） */}
        <ScrollManager />
        {/* 換頁後，先前重試次數用完的遊戲資料可以再試一輪 */}
        <GameDataVisitTracker />
        <ReferenceProvider>
        {/* 分頁標題（PLAN-061）：依路由給預設頁名，詳情頁再以 usePageTitle 換成實體名稱 */}
        <PageTitleProvider>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<HomePage />} />
            <Route path="pilots" element={<PilotsPage />} />
            <Route path="pilots/:id" element={<PilotDetailPage />} />
            <Route path="mechs" element={<MechsPage />} />
            <Route path="mechs/:id" element={<MechDetailPage />} />
            <Route path="weapons" element={<WeaponsPage />} />
            <Route path="weapons/:id" element={<Suspense fallback={null}><WeaponDetailPage /></Suspense>} />
            <Route path="backpacks" element={<BackpacksPage />} />
            <Route path="modules" element={<ModulesPage />} />
            <Route path="components" element={<ComponentsPage />} />
            {/* 武裝討伐（PLAN-064）。新頂層路徑：上線前要到 Cloudflare 把 /raids 加進 SPA fallback 白名單（CLAUDE.md §3、PLAN-064 F-3） */}
            <Route path="raids" element={<Suspense fallback={null}><RaidsPage /></Suspense>} />
            <Route path="raids/:seasonId" element={<Suspense fallback={null}><RaidSeasonPage /></Suspense>} />
            {/* 舊的通關重播網址（PLAN-069）。重播已移進單期頁，留著轉址 */}
            <Route path="raids/:seasonId/guide" element={<Suspense fallback={null}><RaidGuidePage /></Suspense>} />

            {/* 版本情報三分頁（PLAN-050 A-1）。共用一個 layout route：tab bar 放在
                VersionsLayout 裡，切換檢視時不重新掛載，Timeline 走 lazy 也只有內容區進 Suspense。
                首頁 / 維持可用、不做破壞性轉址 —— Hero 的退場是 Phase B 的事。 */}
            <Route path="versions" element={<VersionsLayout />}>
              <Route index element={<Navigate to="quick" replace />} />
              <Route path="quick" element={<VersionQuickPage />} />
              <Route path="grayops" element={<VersionGrayOpsPage />} />
              <Route path="timeline" element={<VersionTimelinePage />} />
              {/* 單一版本深連結：可分享、可開兩個分頁比較兩個版本 */}
              <Route path="timeline/:version" element={<VersionTimelinePage />} />
            </Route>
            {/* 機師故事館（PLAN-042-A）。LoreLayout 是共用外殼：它掛 html.lore-mode、
                開全館唯一的 scrollport、負責跨路由捲頂，因此**三個子頁共用同一個 layout route**，
                切換機師時外殼不卸載（進場遮罩不會每次重播）。
                扉頁與章節頁刻意是同一個元件 PilotLorePage —— 版面骨架只寫一份，不會漂移。
                參數一律命名 :id 與 :part（analytics/routeKeys.ts 的 entityHits 寫死讀 params.id／params.part，
                改名會讓故事館熱度與章節統計一筆不記；routeKeys.test.ts 有一條斷言會擋下，PLAN-062）。 */}
            <Route path="lore" element={<LoreLayout />}>
              <Route index element={<Suspense fallback={null}><LoreHomePage /></Suspense>} />
              <Route path="pilots/:id" element={<Suspense fallback={null}><PilotLorePage /></Suspense>} />
              <Route path="pilots/:id/:part" element={<Suspense fallback={null}><PilotLorePage /></Suspense>} />
              {/* 機甲故事館（PLAN-042-B）：同一個 layout route，/lore 前綴已在 CF 白名單，不必動 Dashboard。
                  館首頁 /lore/mechs 與機師廳 /lore 是同一個元件（E-1），hall 決定畫哪一館 */}
              <Route path="mechs" element={<Suspense fallback={null}><LoreHomePage hall="mechs" /></Suspense>} />
              <Route path="mechs/:id" element={<Suspense fallback={null}><MechLorePage /></Suspense>} />
              <Route path="mechs/:id/:part" element={<Suspense fallback={null}><MechLorePage /></Suspense>} />
              {/* 劇情故事館：同樣掛在 /lore 底下，不必動 CF 白名單。:id 是 main-3／event-8／memory-14 這種書 ID
                  （遊戲設定表 ID，改版不變）；不進 analyticsEntity（ENTITY_ROUTES 沒登記），只計頁面熱度 */}
              <Route path="story" element={<Suspense fallback={null}><StoryHomePage /></Suspense>} />
              <Route path="story/:id" element={<Suspense fallback={null}><StoryBookPage /></Suspense>} />
              {/* 一關一頁（PLAN-042-I）：:part 是關卡 key（w108／l…／m…，遊戲設定 ID）。第一關就是書根，不會出現在這條路由上 */}
              <Route path="story/:id/:part" element={<Suspense fallback={null}><StoryBookPage /></Suspense>} />
              {/* 館內的兜底轉址是**必要的**（地雷 M-28）：Layout 的 chromeMode 是純路徑推導，
                  /lore/xyz 一律判成 immersive，但 React Router 不做部分匹配、會落到全站的
                  path="*" NotFoundPage ⇒ 一頁深色 404 配紙色館頭，footer／subnav／手機 Tab Bar
                  全被藏掉，使用者手上只剩「離館」。順帶解掉 /lore/pilots 這種裸路徑。 */}
              <Route path="*" element={<Navigate to="/lore" replace />} />
            </Route>
            {/* 路徑保留 /simulator（PLAN-052-B E-2）：052-C 的分享碼要用它，
                而且不碰 Cloudflare 的 Transform Rule——新開頂層路由等於新增一個只存在於
                CF Dashboard 的例外條件（PLAN-038 踩過）。 */}
            <Route path="simulator" element={<LoadoutPage />} />
            {/* 舊「研究所」頁已退場（PLAN-066 D-1）。留著轉址，舊連結不會壞、Cloudflare 白名單也不必改 */}
            <Route path="research" element={<Navigate to="/simulator" replace />} />
            <Route path="news" element={<NewsPage />} />
            <Route path="guides" element={<GuidesPage />} />
            <Route path="tools" element={<ToolsPage />} />
            <Route path="documents" element={<DocumentsPage />} />
            <Route path="tools/rainbow-planner" element={<Suspense fallback={null}><RainbowMechPlannerPage /></Suspense>} />
            <Route path="tools/autochess" element={<Suspense fallback={null}><AutoChessPage /></Suspense>} />
            <Route path="guides/component-drops" element={<Suspense fallback={null}><ComponentDropsPage /></Suspense>} />
            <Route path="debug/storage" element={<Suspense fallback={null}><StorageDebugPage /></Suspense>} />
            {/* 頂層短路徑（非 /debug/ 之下）：要發給中國測試者，網址越好念好打越好 */}
            <Route path="connectivity" element={<Suspense fallback={null}><ConnectivityPage /></Suspense>} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="admin" element={<AdminPage />} />
            <Route
              path="admin/versions"
              element={<AdminRoute><Suspense fallback={null}><AdminVersionListPage /></Suspense></AdminRoute>}
            />
            <Route
              path="admin/versions/:versionId"
              element={<AdminRoute><Suspense fallback={null}><AdminVersionEditorPage /></Suspense></AdminRoute>}
            />
            <Route
              path="admin/history"
              element={<AdminRoute><Suspense fallback={null}><AdminHistoryPage /></Suspense></AdminRoute>}
            />
            {/* 系統日誌僅 OWNER 可看：內含維護者的 UA、儲存用量等裝置指紋（PLAN-045） */}
            <Route
              path="admin/system-log"
              element={<AdminRoute ownerOnly><Suspense fallback={null}><AdminSystemLogPage /></Suspense></AdminRoute>}
            />
            {/* 台版公告審核工作檯（PLAN-048 Phase 2）。ADMIN 即可用——它只操作 staging 與版本活動 */}
            <Route
              path="admin/announcements"
              element={<AdminRoute><Suspense fallback={null}><AdminAnnouncementsPage /></Suspense></AdminRoute>}
            />
            {/* 使用統計（PLAN-046）。ADMIN 即可看——內容是站務彙總數字，不含個人行為資料 */}
            {/* 武裝討伐草稿審核（PLAN-064 Phase D）：只開 ADMIN，不放行 LORE_EDITOR */}
            <Route
              path="admin/raids"
              element={<AdminRoute><Suspense fallback={null}><AdminRaidsPage /></Suspense></AdminRoute>}
            />
            {/* 傷害模擬驗證台（PLAN-065-C）：只開 ADMIN。完整拆解另由 /sim Worker 依允許名單判斷，頁面權限只是第一道 */}
            <Route
              path="admin/sim"
              element={<AdminRoute><Suspense fallback={null}><AdminSimVerifyPage /></Suspense></AdminRoute>}
            />
            <Route
              path="admin/analytics"
              element={<AdminRoute><Suspense fallback={null}><AdminAnalyticsPage /></Suspense></AdminRoute>}
            />
            {/* 機師故事館編輯台（PLAN-042-A E-1）。ADMIN 即可用——它只寫故事館的集合。
                PLAN-042-H 起另外放行故事館協作編輯（LORE_EDITOR）：路徑刻意留在 /admin 底下，
                不另開 /lore-editor —— 新的頂層路徑要補 Cloudflare 白名單（CLAUDE.md §3）。
                AdminRoute 在外、Suspense 在內（與上面五條後台路由一致）：反過來的話
                未授權者會先付一次 chunk 下載才被導走。 */}
            <Route
              path="admin/lore"
              element={<AdminRoute lore><Suspense fallback={null}><AdminLorePage /></Suspense></AdminRoute>}
            />
            {/* catch-all：未匹配路徑顯示 404 引導頁（放最後，只在所有 route 都沒中時生效）。
                置於 Layout 之下，故仍有導覽列可用；先前缺此條時只會渲染空白內容區。 */}
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
        </PageTitleProvider>
        </ReferenceProvider>
      </BrowserRouter>
      </GameDataProvider>
    </AuthProvider>
  )
}

export default App
