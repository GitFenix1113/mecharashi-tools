import { Link } from 'react-router-dom'
import LatestDebuts from '../../components/home/LatestDebuts'
import SiteChangelog from '../../components/home/SiteChangelog'
import SiteTeamSection from '../../components/home/SiteTeamSection'
import NavIcon from '../../components/icons/NavIcon'
import { VERSION_VIEWS } from '../../components/versions/VersionViewTabs'
import { SITE_NAME_EN } from '../../lib/siteMeta'

/**
 * 首頁（PLAN-050 Phase B ＋ 2026-08-19 站長調整）。
 *
 * 演變順序：
 * ① PLAN-015：scroll-snap 兩頁 —— 第一頁 Hero、第二頁資料面板，靠捲動換頁。
 * ② PLAN-050 Phase A/B：三個版本檢視獨立成 `/versions/*`，snap 架構刪除，
 *    首頁留下「站務頂帶 ＋ 版本速覽面板」。
 * ③ 站長定案（現況）：**首頁不再放資料**。版本情報已經是完整的一區，速覽表在首頁
 *    永遠只能拿到 48vw、擠成一團；把它留在這裡等於兩邊都做不好。
 *    首頁回歸單一職責 —— 站務履歷與維護團隊，資料由導覽列的「版本情報」進入。
 * ④ 2026-12-28（使用者反饋、站長同意）：③ 放寬一格，加上「最新登場」——
 *    當初拿掉的是十一欄的速覽表，這裡只有四張圖與連結，不會再擠成一團。
 *    為了讓 1920×1080 仍然一頁放完，站名從左上移到右下（見下方站名區塊的說明）。
 *
 * 因此這裡不再需要視窗高度外殼、也不需要可收合頂帶（收合是為了跟資料面板搶空間，
 * 現在沒有東西要搶），改回一般文件流版面，footer 由 Layout 統一渲染。
 */
export default function HomePage() {
  return (
    // xl 的最小高度＝視窗扣掉 header（3rem＋1px）與 footer（5.75rem＋1px）：
    // 站名落款貼在這個容器的右下角，內容較短時也要貼齊畫面底部，而不是浮在半空中。
    <div className="relative xl:min-h-[calc(100dvh-8.75rem-2px)]">
      {/* 左濃右淡的遮罩：左側保證文字可讀，右側把背景立繪讓出來 */}
      <div className="absolute inset-0 bg-gradient-to-r from-bg-dark/85 via-bg-dark/50 lg:via-bg-dark/30 to-transparent pointer-events-none" />

      {/*
        站名。xl 以上移到右下角當「海報落款」，把左欄最值錢的高度讓給內容 ——
        導覽列左上已經有站名，這裡不再擔負識別，只是裝飾。
        不到 xl（1280px）時右側放不下（會壓到左欄的團隊名單），留在最上面、縮成兩行。
        xl～2xl 之間再小一號：字級開「大」時，1280 寬放原尺寸會壓到更新履歷。

        高度取「容器」與「第一屏看得到的範圍」較小者，站名沉在底部：
        大螢幕一頁放完時貼在頁尾上方；筆電要捲動時貼在第一屏底部，不會被切成一半。

        `pointer-events-none`：它疊在頁面上，不該擋住任何點擊或選字。
        陰影用 drop-shadow 濾鏡而不是 text-shadow：文字是漸層裁切（字本身透明），
        text-shadow 會從透明的字後面透出來變成一團黑。
      */}
      <div
        className="relative z-10 px-6 lg:px-12 pt-6
                   xl:absolute xl:top-0 xl:right-10 xl:h-[min(100%,calc(100dvh-3rem-1px))] xl:p-0 xl:pb-6
                   xl:flex xl:flex-col xl:justify-end xl:text-right
                   pointer-events-none xl:drop-shadow-[0_2px_14px_rgba(0,0,0,0.75)]"
      >
        <h1 className="font-[Orbitron,sans-serif] text-3xl xl:text-4xl 2xl:text-5xl font-black tracking-wider leading-tight bg-gradient-to-br from-white to-accent-orange bg-clip-text text-transparent">
          MECHARASHI<br />
          <span className="text-base sm:text-lg xl:text-xl 2xl:text-2xl">
            {SITE_NAME_EN}
          </span>
        </h1>
        <p className="mt-1 text-text-secondary xl:text-text-primary text-sm font-semibold tracking-[0.2em]">
          獾迎你的到來！
        </p>
      </div>

      <div className="relative z-10 w-full max-w-[min(92vw,780px)] px-6 lg:px-12 pt-5 xl:pt-8 pb-8 flex flex-col gap-5">
        {/*
          版本情報的入口。導覽列已經有「版本情報 ▾」，這裡再放一次是因為首頁不再
          自帶任何資料 —— 沒有入口的話，第一次來的人會停在一個看不到內容的頁面。

          第一版做成一行以「·」分隔的橘色文字連結，使用者回報「看不出來是能按的」——
          可點性只靠顏色，而這站到處都是橘字。改成**膠囊按鈕**：可點性靠邊框與底色
          （形狀），顏色只是強調；icon 與導覽列下拉共用同一組，讓「這三個是同一組東西」
          在兩處視覺一致。同樣的判斷在 VersionGanttPanel 的收合鈕上寫過一次：
          可點性靠形狀與動詞，不能只靠一個符號。

          仍然不做圖示卡片格：那是這個首頁早年拆掉的東西，而且會把首頁重新變成導航頁。
          這裡的高度是一行（約 40px），首頁依舊是站務頁。
        */}
        <div className="flex flex-col gap-2">
          <span className="text-[15px] font-bold tracking-[2px] text-accent-orange font-[Orbitron,sans-serif]">
            版本情報
          </span>
          <div className="flex flex-wrap gap-2">
            {VERSION_VIEWS.map(view => (
              <Link
                key={view.id}
                to={view.to}
                className="group inline-flex items-center gap-2 rounded-xl border border-accent-orange/40 bg-accent-orange/10
                           px-3.5 py-2 text-sm font-medium text-text-primary no-underline transition-colors
                           hover:border-accent-orange hover:bg-accent-orange/20"
              >
                <NavIcon name={view.icon} className="w-4 h-4 shrink-0 text-accent-orange" />
                {view.zhLabel}
                <span className="text-accent-orange/70 transition-transform group-hover:translate-x-0.5">→</span>
              </Link>
            ))}
          </div>
        </div>

        {/* 台服／陸服目前最新登場的機師與機甲 */}
        <LatestDebuts />

        {/* 網站更新履歷 */}
        <SiteChangelog />

        {/* 維護團隊與社群 */}
        <SiteTeamSection />
      </div>
    </div>
  )
}
