import { Outlet, Link, NavLink, useNavigate, useLocation, useMatch } from 'react-router-dom'
import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { usePageTracking } from '../../hooks/usePageTracking'
import { useSimulatorEntryVisible } from '../../hooks/useSimulatorEntry'
import { useRecentAdditions } from '../../hooks/useRecentAdditions'
import { recentCollectionOfPath } from '../../lib/recentAdditions'
import SignedOutBanner from './SignedOutBanner'
import AvatarDisplay from '../profile/AvatarDisplay'
import NavExpandBar, { NavGroupTrigger, type ContentNavItem, type NavGroup } from './NavExpandBar'
import SubNavTabs from './SubNavTabs'
import NavIcon from '../icons/NavIcon'
import { NewBadge, NewDot } from '../badges/NewBadge'
import EmulatorBadge from './EmulatorBadge'
import { VERSION_VIEWS } from '../versions/VersionViewTabs'
import { SITE_NAME, SITE_TITLE } from '../../lib/siteMeta'
import { canEditLore, isAdminRole } from '../../utils/userRole'
// 故事館 header 的 BGM 開關（PLAN-042-C E-2）。很小，且 <audio preload="none"> 關著時不下載任何東西。
import LoreBgmToggle from '../lore/LoreBgmToggle'
// 「離館」走出館過場（PLAN-042-G）。同樣很小：一個 <Link> 包裝＋一支不帶依賴的過場函式。
import LoreExitLink from '../lore/LoreExitLink'

// 友站：英文版 Mecharashi Wiki（對稱其站內指回本站的連結）
const FRIEND_SITE_URL = 'https://mecharashi-wiki.cc/'

type FontSize = 'sm' | 'md' | 'lg'
const FONT_SIZE_MAP: Record<FontSize, string> = { sm: '17px', md: '19px', lg: '21px' }
const FONT_SIZE_LABELS: Record<FontSize, string> = { sm: '小', md: '中', lg: '大' }

// 桌機頂層項目共用的 class（首頁／版本三檢視／配裝模擬器）
const topNavClass = ({ isActive }: { isActive: boolean }) =>
  `px-3 py-2 rounded-lg text-sm no-underline transition-colors whitespace-nowrap ${
    isActive
      ? 'bg-accent-orange/10 text-accent-orange'
      : 'text-text-secondary hover:text-text-primary hover:bg-bg-card'
  }`

// 桌面版直接平鋪的頂層項目（首頁）。桌機頂層只顯示文字，icon 供行動版共用。
const navItems: ContentNavItem[] = [
  { to: '/', label: '首頁', icon: 'home' },
]

// 「資料圖鑑」的子項：桌面版由 header 下緣的橫向展開條呈現，行動版攤平進 More 面板
const catalogNavItems: ContentNavItem[] = [
  { to: '/pilots', label: '機師', icon: 'pilot' },
  { to: '/mechs', label: '機甲', icon: 'mech' },
  { to: '/weapons', label: '武器', icon: 'weapon' },
  { to: '/backpacks', label: '背包', icon: 'backpack' },
  { to: '/modules', label: '模組', icon: 'module' },
  { to: '/components', label: '元件', icon: 'component' },
  { to: '/raids', label: '武裝討伐', icon: 'target' },
]

// 「版本情報」的子項（PLAN-050 A-3）。
// 為什麼是獨立群組而不是塞進「攻略/工具/文件 ▾」：版本情報是本站主打內容之一，
// 藏在攻略底下與它的實際份量不對稱；而三個檢視是一組，做成三個頂層項會讓導覽列 +3。
//
// 由 VERSION_VIEWS 推導而不是自己再寫一份：頁內分頁列隱藏之後，這個下拉是三個檢視的
// **唯一**導覽入口（首頁的入口按鈕也讀同一份），三處各寫一份遲早會有一處漏掉。
const versionNavItems: ContentNavItem[] = VERSION_VIEWS.map((v) => ({
  to: v.to,
  label: v.zhLabel,
  icon: v.icon,
  desc: v.desc,
}))

// 配裝模擬器：頂層平鋪項。
// PLAN-052-B E-2 曾全面公開（未登入也能用），但 052 的 MVP 在未經內部測試前就被推上正式站，
// 2026-08-26 起改以 useSimulatorEntryVisible() 把「入口」收回內部：路由完全不動，測試者用
// 直接網址進得去；一般訪客在導覽列、More 面板、個人頁、404 頁都看不到入口。
// 這次是四處一起收的——舊版 gate 只擋導覽、漏掉 ProfilePage 三處，等於形同虛設。
const simulatorItem: ContentNavItem = { to: '/simulator', label: '配裝模擬器', icon: 'simulator' }

// 「攻略專區」下拉的子項
const contentNavItems: ContentNavItem[] = [
  { to: '/guides', label: '攻略', icon: 'guide', desc: '元件掉落等資料型攻略' },
  { to: '/tools', label: '工具', icon: 'tool', desc: '彩甲規劃器等計算工具' },
  { to: '/documents', label: '文件', icon: 'doc', desc: '開發與資料庫設計文件' },
]

// 桌面版導覽列的三個群組。`hint` 由項目數推導而不是手寫，免得日後加減子項時忘了改。
const versionGroup: NavGroup = {
  key: 'versions', label: '版本情報',
  hint: `${versionNavItems.length} 個檢視`, items: versionNavItems,
}
const catalogGroup: NavGroup = {
  key: 'catalog', label: '資料圖鑑',
  hint: `${catalogNavItems.length} 個集合`, items: catalogNavItems,
}
const guidesGroup: NavGroup = {
  key: 'guides', label: '攻略/工具/文件',
  hint: `${contentNavItems.length} 個入口`, items: contentNavItems,
}

// 「故事館」的子項（站長 2026-10-17：比照資料圖鑑，機師／機甲分成兩個入口）。
// ⚠ 只進 NAV_GROUPS（展開條），**不進 SUB_NAV_GROUPS**：館內是 immersive，不掛常駐分頁列；
//    館內換館的入口在紙色細帶的館名旁（見下方 immersive header），等於故事館版的常駐分頁列。
const loreNavItems: ContentNavItem[] = [
  { to: '/lore', label: '機師故事館', icon: 'pilot', desc: '人物檔案、逸聞章節與外觀' },
  { to: '/lore/mechs', label: '機甲故事館', icon: 'mech', desc: '技術檔案、系譜、塗裝與卡池' },
  // 劇情故事館（2026-11-22 試作）：主線／活動／機師回憶的關卡對白，靜態資料（src/data/story/）
  { to: '/lore/story', label: '劇情故事館', icon: 'lore', desc: '主線、活動與機師回憶的關卡對白' },
]
const loreGroup: NavGroup = {
  key: 'lore', label: '故事館',
  hint: `${loreNavItems.length} 館`, items: loreNavItems,
}
const NAV_GROUPS = [versionGroup, catalogGroup, loreGroup, guidesGroup]

// 常駐分頁列（SubNavTabs）的候選群組：人在哪一群裡，那一群的成員就固定列在 header 下方。
// 首頁與配裝模擬器不屬於任何群組，自然不會長出這條列。
const SUB_NAV_GROUPS: ContentNavItem[][] = [versionNavItems, catalogNavItems, contentNavItems]

// 外殼形態三態（PLAN-042-A C-4）。原本是 isFullHeightPage 這個布林，
// 故事館要的「連 header 都換掉」是第三種狀態，硬塞進布林會讓兩種需求互相污染。
type ChromeMode = 'default' | 'viewport' | 'immersive'

// 比對用 `=== to` 或 `to + '/'`：直接 startsWith('/lore') 會誤配未來的 /lorem，
// 與下方 subNavItems 的比對法同一個理由。
const isUnder = (pathname: string, to: string) =>
  pathname === to || pathname.startsWith(`${to}/`)

/**
 * 外殼形態由網址推導（與舊 isFullHeightPage 同一個資料來源，布林升成三態）。
 * - `default`   一般頁面：footer、底部佔位、分頁列、手機 Tab Bar 全上
 * - `viewport`  版本情報三分頁：頁面自帶捲動容器，不掛 footer 與底部佔位
 * - `immersive` 機師故事館：紙色細帶 header，導覽全收，只留館名／離館／字級
 */
function chromeModeFor(pathname: string): ChromeMode {
  if (isUnder(pathname, '/lore')) return 'immersive'
  if (pathname.startsWith('/versions')) return 'viewport'
  return 'default'
}

// 故事館的兩館入口不得塞進既有三群的 items：SUB_NAV_GROUPS 與各 group 的 items 是**同一個陣列物件**
// （下方 pinned 靠參照相等），塞進去會讓 subNavItems 在 /lore 命中，館內長出圖鑑式分頁列、沉浸破功。
// 所以自成 loreGroup（見上方），也不列進 SUB_NAV_GROUPS。

const tabBarItems: ContentNavItem[] = [
  { to: '/', label: '首頁', icon: 'home' },
  { to: '/pilots', label: '機師', icon: 'pilot' },
  { to: '/mechs', label: '機甲', icon: 'mech' },
  { to: '/weapons', label: '武器', icon: 'weapon' },
  { to: '/modules', label: '模組', icon: 'module' },
]

const tabBarPaths = new Set(tabBarItems.map((i) => i.to))
// 行動版 More 面板：所有不在底部 Tab Bar 的項目（圖鑑剩餘 + 模擬器 + 攻略專區）。
// 模擬器在內部測試期間不列入，故清單改由元件內依權限組裝（見 useSimulatorEntry.ts）。
const moreNavItemsHead = [
  ...versionNavItems,
  ...catalogNavItems.filter((item) => !tabBarPaths.has(item.to)),
]
// ⚠ 新建陣列而不是往 contentNavItems 本體 push：那個陣列物件同時是 guidesGroup.items
//    與 SUB_NAV_GROUPS 的成員，改到它就等於把故事館塞進「攻略/工具/文件」那一群。
const moreNavItemsTail = [...contentNavItems, ...loreNavItems]

export default function Layout() {
  const [moreOpen, setMoreOpen] = useState(false)
  // 桌面版導覽列展開條：同一時間只有一個群組能開，所以狀態在這裡而不在觸發鈕裡
  const [openGroup, setOpenGroup] = useState<string | null>(null)
  const closeTimer = useRef<number | null>(null)
  const [fontSize, setFontSize] = useState<FontSize>(
    () => (localStorage.getItem('fontSize') as FontSize) || 'md'
  )
  const { user, userProfile, loading, signOut, openAuthModal } = useAuth()
  const navigate = useNavigate()
  // 導覽列的後台入口（桌面與手機 More 面板共用）。故事館協作編輯（PLAN-042-H）進不了後台首頁，
  // 入口直接指向他唯一能用的那一頁；兩種角色共用同一顆紫色按鈕，只換目的地與字。
  const backstageEntry = isAdminRole(userProfile?.role)
    ? { to: '/admin', label: '後台管理' }
    : canEditLore(userProfile?.role)
      ? { to: '/admin/lore', label: '故事館編輯台' }
      : null
  // 配裝模擬器內部測試期間，四處入口（桌面導覽／More 面板／個人頁／404 頁）一起收
  const simulatorEntryVisible = useSimulatorEntryVisible()
  const moreNavItems = useMemo(
    () => [
      ...moreNavItemsHead,
      ...(simulatorEntryVisible ? [simulatorItem] : []),
      ...moreNavItemsTail,
    ],
    [simulatorEntryVisible]
  )
  const location = useLocation()

  // 圖鑑入口的 NEW 標記：該圖鑑最近 14 天有新增資料就亮（規則見 lib/recentAdditions.ts）
  const recent = useRecentAdditions()
  const hasNew = useCallback((to: string) => {
    const collection = recentCollectionOfPath(to)
    return collection !== undefined && recent.has(collection)
  }, [recent])

  // 使用統計埋點（PLAN-046）。掛在 Layout：它是所有前台頁面的共同外殼，
  // 一處呼叫即涵蓋全站，新增頁面不需要任何額外接線。
  usePageTracking()

  // 版本情報三分頁是「視窗高度外殼」（.viewport-shell）：頁面自己撐滿可用高度並
  // 自帶捲動容器，再掛 footer 與底部佔位只會硬擠出一條文件捲軸。
  // 首頁在 2026-08-19 站長定案後不再放資料面板，已改回一般文件流，故不在此列。
  // 機師故事館（/lore）再進一階：連 header 都換成紙色細帶，全部導覽附屬件收起（PLAN-042-A）。
  const chromeMode = chromeModeFor(location.pathname)
  const immersive = chromeMode === 'immersive'
  // 「離館」跟著網址走（PLAN-042-G B-1）：在某位機師的檔案／章節裡，落點是這位的圖鑑；館首頁才回列表。
  // 機甲廳（PLAN-042-B H-1）同理：館名換成「機甲故事館」、落點是這台的機甲圖鑑。
  // useMatch 拿到的 id 已解碼，組網址要再編回去。
  const lorePilotMatch = useMatch('/lore/pilots/:id/*')
  const loreMechMatch = useMatch('/lore/mechs/:id/*')
  // 機甲廳的館首頁（E-1）：館名與落點同展廳，只是落到機甲圖鑑的列表
  const loreMechHome = useMatch('/lore/mechs')
  const inMechHall = !!(loreMechMatch || loreMechHome)
  // 劇情故事館（2026-11-22）：館首頁與書頁都算；它沒有對應的圖鑑，離館回首頁
  const inStoryHall = !!useMatch('/lore/story/*')
  /** 目前在哪一館：決定館名、換館鈕亮哪一格（loreNavItems 的 to） */
  const loreHallTo = inStoryHall ? '/lore/story' : inMechHall ? '/lore/mechs' : '/lore'
  const loreHallName = loreNavItems.find((i) => i.to === loreHallTo)?.label ?? '機師故事館'
  const lorePilotId = lorePilotMatch?.params.id
  const loreMechId = loreMechMatch?.params.id
  const loreExitTo = lorePilotId ? `/pilots/${encodeURIComponent(lorePilotId)}`
    : loreMechId ? `/mechs/${encodeURIComponent(loreMechId)}`
    : inStoryHall ? '/' : inMechHall ? '/mechs' : '/pilots'
  const loreExitTitle = lorePilotId ? '離館，回到這位機師的圖鑑' : loreMechId ? '離館，回到這台機甲的圖鑑'
    : inStoryHall ? '離館，回到首頁' : inMechHall ? '離館，回到機甲圖鑑' : '離館，回到機師圖鑑'
  const showPageChrome = chromeMode === 'default'
  // 比對用 `=== to` 或 `to + '/'`：直接 startsWith(to) 會讓 /modules 誤配到未來的
  // /modulesomething，也讓詳情頁（/pilots/xxx）正確落在圖鑑那一群。
  const subNavItems = immersive
    ? undefined
    : SUB_NAV_GROUPS.find((items) =>
        items.some((i) => location.pathname === i.to || location.pathname.startsWith(`${i.to}/`))
      )
  const isMoreActive = moreNavItems.some((item) =>
    item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to)
  )

  useEffect(() => {
    document.documentElement.style.fontSize = FONT_SIZE_MAP[fontSize]
    localStorage.setItem('fontSize', fontSize)
  }, [fontSize])

  useEffect(() => {
    setMoreOpen(false)
    setOpenGroup(null)
  }, [location.pathname])

  // 展開條的滑鼠行為：進入任一觸發鈕就開，離開整個 header（含展開條本身）才關。
  // 延遲 150ms 是給「從按鈕斜著滑到下方卡片」的路徑留餘裕 —— 橫向條比原本的垂直
  // 浮層更遠，沒有這段寬容會一路關給你看。
  const cancelClose = useCallback(() => {
    if (closeTimer.current !== null) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }, [])
  const openNavGroup = useCallback((key: string) => {
    cancelClose()
    setOpenGroup(key)
  }, [cancelClose])
  const scheduleClose = useCallback(() => {
    cancelClose()
    closeTimer.current = window.setTimeout(() => setOpenGroup(null), 150)
  }, [cancelClose])
  const closeNavGroup = useCallback(() => {
    cancelClose()
    setOpenGroup(null)
  }, [cancelClose])

  useEffect(() => cancelClose, [cancelClose])

  // Esc 關閉：鍵盤使用者沒有「把滑鼠移開」這個動作
  useEffect(() => {
    if (!openGroup) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenGroup(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openGroup])

  const handleSignOut = async () => {
    await signOut()
    navigate('/')
  }

  const initial = (user?.displayName?.[0] ?? user?.email?.[0] ?? '?').toUpperCase()

  return (
    <div
      // immersive 是**取代** min-h-screen 而不是附加：兩者並存時 min-height 會贏，
      // main 就拿不到明確高度，.lore-shell 的 height:100% 解析成 auto、紙色只鋪到內容底部。
      // 高度是 .lore-viewport（100dvh）而不是 h-screen：iOS 的 100vh 比可見區高，理由見 index.css。
      className={immersive ? 'lore-viewport overflow-hidden flex flex-col' : 'min-h-screen flex flex-col'}
      // .viewport-shell 用 100vh 減固定外框算高度，多出來的這條列必須讓它知道
      style={{
        '--subnav-h': subNavItems ? '2.25rem' : '0px',
        // 語意＝ header 的「總佔位」（含 1px 下框線），故事館的紙色細帶用它對齊
        '--lore-header-h': immersive ? '2.5rem' : '0px',
      } as React.CSSProperties}
    >
      {/* 本地模擬器環境標示（非模擬器模式不渲染任何東西） */}
      <EmulatorBadge />

      {/* Header */}
      <header
        className={
          immersive
            ? 'lore-chrome lore-header sticky top-0 z-50 backdrop-blur'
            : 'sticky top-0 z-50 bg-bg-dark/95 backdrop-blur border-b border-border'
        }
        onMouseEnter={immersive ? undefined : cancelClose}
        onMouseLeave={immersive ? undefined : scheduleClose}
      >
        {immersive ? (
          /* 館內 header：只留館名、換館、離館、字級三顆。
             登入／頭像／EN Wiki 都不是閱讀動作，一鍵離館即可（決策 G）。
             換館（機師｜機甲）是故事館版的常駐分頁列（站長 2026-10-17：比照資料圖鑑把兩館分開）：
             在館內任何一頁都能換到另一館的館首頁。手機寬度收掉館名文字，由換館鈕亮起的那一格表示身在哪一館。
             ⚠ 手機寬度很擠：2026-11-22 加入第三館（劇情）後，375px 時「離館」被右側 BGM 鈕蓋住（實測重疊 28px）。
               所以 <sm 收窄外距、間距與換館鈕的左右內距、離館拿掉箭頭（360px 實測只剩 2px 餘裕）；再加第四館之前要先在 360px 量一次。
             這段與下方預設 header 的字級區塊是**刻意的重複**——為此把預設 header
             抽成元件只會把回歸面擴大到全站。 */
          <div className="max-w-7xl mx-auto px-3 sm:px-4 h-full flex items-center justify-between gap-2 sm:gap-4">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <Link to={loreHallTo} className="hidden sm:inline no-underline text-text-primary font-bold tracking-wider whitespace-nowrap">
                {loreHallName}
              </Link>
              <nav aria-label="切換館別" className="flex items-center bg-bg-card border border-border rounded-lg overflow-hidden shrink-0">
                {loreNavItems.map((item) => {
                  const current = item.to === loreHallTo
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      aria-current={current ? 'true' : undefined}
                      title={item.label}
                      className={`px-2 sm:px-2.5 py-1 text-xs no-underline transition-colors whitespace-nowrap ${
                        current ? 'bg-accent-orange/20 text-accent-orange font-bold' : 'text-text-dim hover:text-text-secondary'
                      }`}
                    >
                      {item.label.replace('故事館', '')}
                    </Link>
                  )
                })}
              </nav>
              <LoreExitLink
                to={loreExitTo}
                title={loreExitTitle}
                className="no-underline text-xs text-text-secondary hover:text-text-primary whitespace-nowrap"
              >
                離館<span className="hidden sm:inline"> ↗</span>
              </LoreExitLink>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {/* 背景音樂開關（PLAN-042-C E-2）：預設關、記偏好、離館即停 */}
              <LoreBgmToggle />
            {/* 字級三顆：館內正文用 rem，就是為了吃這個設定 */}
            <div className="flex items-center bg-bg-card border border-border rounded-lg overflow-hidden shrink-0">
              {(['sm', 'md', 'lg'] as const).map((size) => (
                <button
                  key={size}
                  onClick={() => setFontSize(size)}
                  className={`px-2 py-1 text-xs transition-colors cursor-pointer ${
                    fontSize === size
                      ? 'bg-accent-orange/20 text-accent-orange'
                      : 'text-text-dim hover:text-text-secondary'
                  }`}
                >
                  {FONT_SIZE_LABELS[size]}
                </button>
              ))}
            </div>
            </div>
          </div>
        ) : (
          <div className="max-w-7xl mx-auto px-4 h-12 flex items-center justify-between gap-2 sm:gap-4">
            {/* 手機上站名照剩下的寬度縮小（八個字，一個字 12.3cqw）：以前固定字級，
                字級設成「大」或 360px 的手機會把頁首撐得比螢幕寬，整頁就能左右晃 */}
            <Link to="/" className="flex items-center gap-2 no-underline sm:shrink-0 max-sm:@container max-sm:min-w-0 max-sm:flex-1">
              <span className="text-accent-orange font-bold text-xl tracking-wider whitespace-nowrap max-sm:text-[min(1.25rem,12.3cqw)] max-sm:tracking-normal font-[Orbitron,sans-serif]">
                {SITE_NAME}
              </span>
            </Link>

            {/* Desktop Nav */}
            <nav className="hidden lg:flex items-center gap-1 overflow-x-auto">
              {navItems.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.to === '/'} className={topNavClass}>
                  {item.label}
                </NavLink>
              ))}
              {[versionGroup, catalogGroup].map((group) => (
                <NavGroupTrigger
                  key={group.key}
                  group={group}
                  isOpen={openGroup === group.key}
                  pinned={subNavItems === group.items}
                  hasNew={group.items.some((item) => hasNew(item.to))}
                  onOpen={() => openNavGroup(group.key)}
                  onToggle={() => (openGroup === group.key ? closeNavGroup() : openNavGroup(group.key))}
                />
              ))}
              {simulatorEntryVisible && (
                <NavLink to={simulatorItem.to} className={topNavClass}>
                  {simulatorItem.label}
                </NavLink>
              )}
              {/* 故事館：機師館／機甲館兩個入口（比照資料圖鑑）。館內是 immersive、不掛常駐分頁列，所以永遠不 pinned */}
              <NavGroupTrigger
                group={loreGroup}
                isOpen={openGroup === loreGroup.key}
                onOpen={() => openNavGroup(loreGroup.key)}
                onToggle={() => (openGroup === loreGroup.key ? closeNavGroup() : openNavGroup(loreGroup.key))}
              />
              <NavGroupTrigger
                group={guidesGroup}
                isOpen={openGroup === guidesGroup.key}
                pinned={subNavItems === guidesGroup.items}
                onOpen={() => openNavGroup(guidesGroup.key)}
                onToggle={() => (openGroup === guidesGroup.key ? closeNavGroup() : openNavGroup(guidesGroup.key))}
              />
              {backstageEntry && (
                <NavLink
                  to={backstageEntry.to}
                  className={({ isActive }) =>
                    `px-3 py-2 rounded-lg text-sm no-underline transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-accent-purple/15 text-accent-purple'
                        : 'text-accent-purple/70 hover:text-accent-purple hover:bg-accent-purple/10'
                    }`
                  }
                >
                  {backstageEntry.label}
                </NavLink>
              )}
            </nav>

            {/* User area */}
            <div className="flex items-center gap-2 shrink-0">
              {/* 友站：英文版 Wiki（桌機顯示） */}
              <a
                href={FRIEND_SITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-text-secondary hover:text-accent-orange border border-border hover:border-accent-orange/40 rounded-lg transition-colors no-underline whitespace-nowrap"
                title="Mecharashi Wiki（英文版友站）"
              >
                EN Wiki ↗
              </a>

              {/* Font size toggle */}
              <div className="flex items-center bg-bg-card border border-border rounded-lg overflow-hidden">
                {(['sm', 'md', 'lg'] as const).map((size) => (
                  <button
                    key={size}
                    onClick={() => setFontSize(size)}
                    className={`px-2 py-1 text-xs transition-colors cursor-pointer ${
                      fontSize === size
                        ? 'bg-accent-orange/20 text-accent-orange'
                        : 'text-text-dim hover:text-text-secondary'
                    }`}
                  >
                    {FONT_SIZE_LABELS[size]}
                  </button>
                ))}
              </div>

              {/* Auth — loading 時用固定尺寸佔位，避免版面偏移 */}
              {loading ? (
                <div className="w-8 h-8 rounded-full bg-bg-card animate-pulse" />
              ) : user ? (
                <div className="flex items-center gap-2">
                  <NavLink
                    to="/profile"
                    className={({ isActive }) =>
                      `w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold border transition-colors no-underline ${
                        isActive
                          ? 'bg-accent-orange text-white border-accent-orange'
                          : 'bg-accent-orange/20 text-accent-orange border-accent-orange/40 hover:bg-accent-orange/30'
                      }`
                    }
                    title={user.displayName ?? user.email ?? '個人中心'}
                  >
                    {userProfile ? (
                      <AvatarDisplay profile={userProfile} size="sm" />
                    ) : (
                      initial
                    )}
                  </NavLink>
                  <button
                    onClick={handleSignOut}
                    className="hidden lg:block text-xs text-text-dim hover:text-text-secondary transition-colors cursor-pointer"
                  >
                    登出
                  </button>
                </div>
              ) : (
                <>
                  {/* Desktop: 完整按鈕 */}
                  <button
                    onClick={openAuthModal}
                    className="hidden lg:inline-flex px-3 py-1.5 text-xs bg-accent-orange/10 text-accent-orange border border-accent-orange/30 rounded-lg hover:bg-accent-orange/20 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    登入 / 註冊
                  </button>
                  {/* Mobile: 圖示按鈕，寬度固定不會跳動 */}
                  <button
                    onClick={openAuthModal}
                    className="lg:hidden w-8 h-8 rounded-full flex items-center justify-center bg-accent-orange/10 text-accent-orange border border-accent-orange/30 hover:bg-accent-orange/20 transition-colors cursor-pointer"
                    aria-label="登入 / 註冊"
                  >
                    <NavIcon name="key" className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* 群組內的常駐分頁列：人已經在這一群裡，換頁不必再 hover 展開條 */}
        {/* 詳情頁的返回鍵（← 機甲）只在圖鑑與攻略群開；版本情報的子路徑不是「清單 → 詳情」，見 SubNavTabs */}
        {!immersive && subNavItems && (
          <SubNavTabs items={subNavItems} hasNew={hasNew} backOnDetail={subNavItems !== versionNavItems} />
        )}

        {/* 群組展開條：absolute 掛在 header 下緣（含分頁列），header 高度不變。
            ⚠ 館內必須整個不渲染，不能指望它「收到 null 會 return null」——它用 useState
            記住最後一次開過的群組，先在圖鑑展開過再走進 /lore 會殘留一條空的橫條。 */}
        {!immersive && (
          <NavExpandBar
            group={NAV_GROUPS.find((g) => g.key === openGroup) ?? null}
            hasNew={hasNew}
            onClose={closeNavGroup}
          />
        )}
      </header>

      {/* 非預期登出橫幅（PLAN-045）。放在 header 與 main 之間、不進 main 的
          overflow-hidden 容器——首頁的 snap 捲動會把它藏起來。
          館內要多包一層 .lore-chrome：它在 .lore-shell 之外，只覆寫 shell 的 token
          會讓它的淺色字印在紙色上（約 1.1:1）。 */}
      {immersive ? (
        <div className="lore-chrome">
          <SignedOutBanner />
        </div>
      ) : (
        <SignedOutBanner />
      )}

      {/* Main Content */}
      <main className={immersive ? 'flex-1 min-h-0 overflow-hidden' : 'flex-1 overflow-hidden'}>
        <Outlet />
      </main>

      {/* Footer — 版本情報三分頁與故事館自帶版面高度，不掛 footer */}
      {showPageChrome && <footer className="border-t border-border py-6 text-center text-text-dim text-sm">
        <p>{SITE_TITLE}</p>
        <p className="mt-1">本站是氣吉敗壞的豹吉自己摸出來的，無營利，完全免費，與官方無關，但99%圖片資源都來源於官方WIKI</p>
      </footer>}

      {/* 手機底部 Tab Bar 佔位 — 防止 footer 被 fixed bar 遮住 */}
      {showPageChrome && (
        <div
          className="lg:hidden shrink-0"
          style={{ height: 'calc(3.5rem + env(safe-area-inset-bottom))' }}
          aria-hidden="true"
        />
      )}

      {/* More Panel 背景遮罩 */}
      {!immersive && moreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/50"
          onClick={() => setMoreOpen(false)}
        />
      )}

      {/* More Panel（從底部 Tab Bar 上方滑出） */}
      {!immersive && (
        <div
          className={`lg:hidden fixed inset-x-0 z-50 bg-bg-dark border-t border-border-accent rounded-t-2xl shadow-2xl transition-transform duration-300 ${
            moreOpen ? 'translate-y-0' : 'translate-y-full pointer-events-none'
          }`}
          style={{ bottom: 'calc(3.5rem + env(safe-area-inset-bottom))' }}
          aria-hidden={!moreOpen}
        >
          {/* 拖曳把手 */}
          <div className="flex justify-center pt-2 pb-1">
            <div className="w-10 h-1 rounded-full bg-border-accent" />
          </div>

          {/* 導航格線 */}
          <div className="grid grid-cols-3 gap-2 px-4 pb-2">
            {moreNavItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMoreOpen(false)}
                className={({ isActive }) =>
                  `flex flex-col items-center gap-1.5 py-3 rounded-xl text-center transition-colors no-underline ${
                    isActive
                      ? 'bg-accent-orange/10 text-accent-orange'
                      : 'text-text-secondary hover:text-text-primary hover:bg-bg-card'
                  }`
                }
              >
                <NavIcon name={item.icon} className="w-6 h-6" />
                <span className="text-xs">
                  {item.label}
                  {hasNew(item.to) && <NewBadge className="ml-1 align-[1px]" />}
                </span>
              </NavLink>
            ))}
          </div>

          {/* 友站：英文版 Wiki（手機版 More Panel） */}
          <div className="border-t border-border px-4 py-2">
            <a
              href={FRIEND_SITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMoreOpen(false)}
              className="flex items-center justify-center gap-2 w-full py-2 text-sm text-center rounded-lg transition-colors no-underline text-text-secondary hover:text-accent-orange hover:bg-bg-card"
            >
              <NavIcon name="globe" className="w-4 h-4" />
              EN Wiki（英文版友站）↗
            </a>
          </div>

          {/* Admin 入口（手機版 More Panel） */}
          {backstageEntry && (
            <div className="border-t border-border px-4 py-2">
              <NavLink
                to={backstageEntry.to}
                onClick={() => setMoreOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-center gap-2 w-full py-2 text-sm text-center rounded-lg transition-colors no-underline ${
                    isActive
                      ? 'bg-accent-purple/15 text-accent-purple'
                      : 'text-accent-purple/70 hover:text-accent-purple hover:bg-accent-purple/10'
                  }`
                }
              >
                <NavIcon name="admin" className="w-4 h-4" />
                {backstageEntry.label}
              </NavLink>
            </div>
          )}

          {/* 登入/登出區 */}
          <div className="border-t border-border px-4 py-3">
            {!loading && (
              user ? (
                <div className="flex items-center gap-3">
                  <span className="text-sm text-text-secondary truncate flex-1">
                    {user.displayName ?? user.email}
                  </span>
                  <button
                    onClick={() => { setMoreOpen(false); handleSignOut() }}
                    className="text-xs px-3 py-1.5 rounded-lg border border-border text-text-dim hover:text-text-secondary cursor-pointer"
                  >
                    登出
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => { setMoreOpen(false); openAuthModal() }}
                  className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl text-sm font-medium bg-accent-orange/10 text-accent-orange border border-accent-orange/30 hover:bg-accent-orange/20 transition-colors cursor-pointer"
                >
                  <NavIcon name="key" className="w-4 h-4" />
                  登入 / 註冊
                </button>
              )
            )}
          </div>
        </div>
      )}

      {/* 手機底部 Tab Bar。
          ⚠ 這段原本完全沒有條件、也不受舊的 isFullHeightPage 控制：桌機因為 lg:hidden
          永遠看不到它，館內沉浸破功只在 375px 才顯形。 */}
      {!immersive && (
        <nav
          className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-bg-dark/95 backdrop-blur border-t border-border"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="flex items-stretch h-14">
            {tabBarItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex-1 flex flex-col items-center justify-center gap-0.5 transition-colors no-underline ${
                    isActive ? 'text-accent-orange' : 'text-text-dim hover:text-text-primary'
                  }`
                }
              >
                <span className="relative">
                  <NavIcon name={item.icon} className="w-5 h-5" />
                  {hasNew(item.to) && <NewDot className="absolute -top-0.5 -right-1.5" />}
                </span>
                <span className="text-[10px] leading-none">{item.label}</span>
              </NavLink>
            ))}

            {/* 更多按鈕 */}
            <button
              onClick={() => setMoreOpen(!moreOpen)}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                moreOpen || isMoreActive ? 'text-accent-orange' : 'text-text-dim hover:text-text-primary'
              }`}
            >
              <span className="relative">
                <NavIcon name="menu" className="w-5 h-5" />
                {moreNavItems.some((item) => hasNew(item.to)) && <NewDot className="absolute -top-0.5 -right-1.5" />}
              </span>
              <span className="text-[10px] leading-none">更多</span>
            </button>
          </div>
        </nav>
      )}
    </div>
  )
}
