import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useLayoutBreakpoint } from '../../hooks/useLayoutBreakpoint'
import { hasIndependentLoadouts } from '../../utils/forms'
import { HUD } from '../../components/loadout/loadoutTheme'
import type { SimulatorMode } from '../../lib/sim/damageParams'
import { useLoadoutController } from './useLoadoutController'
import { useDamageMode } from './useDamageMode'
import { useDamageCalc } from './useDamageCalc'
import { DamageModeSwitch } from './DamageModeSwitch'
import { DamageTargetBar } from './DamageTargetBar'
import { DamageSetupPanel } from './DamageSetupPanel'
import { DamageDetailPanel } from './DamageDetailPanel'
import { DamagePhone, DamagePhoneActions, type DamageSheet } from './DamagePhone'
import { LoadoutHud } from './LoadoutHud'
import { ActionButtons } from './LoadoutToolbar'
import { LoadoutPilotColumn } from './LoadoutPilotColumn'
import { LoadoutRigColumn } from './LoadoutRigColumn'
import { LoadoutContextColumn } from './LoadoutContextColumn'
import { LoadoutPickers } from './LoadoutPickers'
import { LoadoutOverlays } from './LoadoutOverlays'

// ─── 配裝模擬器（PLAN-052-B）─────────────────────────────────────────────────
//
// 取代 8 步驟精靈的整頁改版。舊頁的病根不是哪一步做得不好，而是互動模型錯了：
// 配裝是「反覆試」的動作，每試一次走 8 步，沒有人會用第二次。
//
// 這一頁只有一個模型：**一眼看到全部槽位 → 點槽位換裝備 → 即時看重量／出力**。
//
// ⚠ 兩個正交的響應式軸（決策一），不要合併：
//     版面欄數  ← `useLayoutBreakpoint()`（視窗寬）
//     互動方式  ← `useIsMobile()`（粗指標）—— 決定就地面板 vs BottomSheet、有無 hover 預覽
//
// 這一支**只負責排版**：狀態、還原與動作都在 `useLoadoutController()`，各欄的內容在同夾的元件（PLAN-065-D B-1）；
// 「配裝｜傷害」的模式、目標與養成假設在 `useDamageMode()`（B-3），算傷害在 `useDamageCalc()`（B-4）。
//
// ⚠ 兩個模式**共用同一棵畫面**（C-1）：傷害模式只多一列目標與結果，並換掉左欄的機師卡、右欄沒開面板時的內容。
//   不要拆成兩份版面來切換 —— 那會把開著的挑選器、打到一半的搜尋字、展開的面板一起洗掉。
//   單欄版面的傷害模式另有精簡版（D-1，DamagePhone）；這時槽位圖那棵只是不顯示，沒有拆掉。

export default function LoadoutPage() {
  const bp = useLayoutBreakpoint()
  const isMobile = useIsMobile()
  const damage = useDamageMode()
  const c = useLoadoutController({ shareExtra: damage.shareExtra })
  const calc = useDamageCalc(c, damage)
  const { ctx, data, loading, state } = c

  // ── 底部固定列的實際高度（PLAN-052-L）────────────────────────────────────
  //
  // 為什麼要量而不是寫死：這一列的按鈕數會變（超重時多一顆「自動卸至符合」），
  // 而字級是使用者設定（Layout 的 FONT_SIZE_MAP，root 19px 起跳）—— 兩者一疊加，
  // 390px 上就會換行、整列從一排變兩排。原本 toast 的 `bottom: 7rem` 與內容的
  // `paddingBottom: 3.25rem` 都是照「一排」寫死的常數，換行時 toast 會被壓在列底下，
  // 而 toast 上有 [復原] —— 清空之後唯一救得回來的那顆按鈕。
  // 量一次餵給兩邊，這條假設就不會再被下一顆按鈕弄壞。
  const barRef = useRef<HTMLDivElement | null>(null)
  const [barH, setBarH] = useState(0)
  useEffect(() => {
    const el = barRef.current
    if (!el) { setBarH(0); return }
    // offsetHeight 而不是 contentRect：這一列有 py-2 與上框線，contentRect 量不到
    const measure = () => setBarH(el.offsetHeight)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [bp])
  /** 首次 render（還沒量到）時的保底值：一排按鈕實測約 40px */
  const barPx = barH || 40
  /** 固定列上緣再留一點呼吸空間 —— toast 與內容都靠它讓開 */
  const raisedBottom = `calc(3.5rem + ${barPx}px + 0.75rem + env(safe-area-inset-bottom))`

  const showBanner = state.draft.pilotId ? hasIndependentLoadouts(state.draft.pilotId, data.forms) : false

  /** 單欄版面的傷害模式：用精簡版，抬頭與三欄先不顯示 */
  const phone = damage.active && bp === 'narrow'
  /** 三欄／兩欄版面的傷害模式 */
  const beside = damage.active && !phone
  const [sheet, setSheet] = useState<DamageSheet | null>(null)

  /** 傷害模式的戰況與養成：三欄版放左欄，兩欄版疊在槽位圖上方（先收合，不然槽位圖會被推得很下面）—— 都是原本放機師卡的位置 */
  const setup = beside ? <DamageSetupPanel damage={damage} calc={calc} pilotId={state.draft.pilotId} layout={bp === 'wide' ? 'panel' : 'collapsible'} /> : undefined

  // ── 單欄版面切換模式要自己決定捲到哪裡：兩邊長度差很多，瀏覽器留下的位置對不上 ──
  //    看傷害從最上面開始；回到配裝則回到離開時的地方，按「換裝備」的話至少捲到裝備那一塊
  const rigRef = useRef<HTMLElement>(null)
  const loadoutY = useRef(0)
  const arriving = useRef<'gear' | 'back' | null>(null)
  const switchMode = (next: SimulatorMode, how: 'gear' | 'back' = 'back') => {
    if (bp === 'narrow' && next !== damage.mode) {
      if (damage.mode === 'loadout') loadoutY.current = window.scrollY
      arriving.current = how
    }
    damage.setMode(next)
  }
  useLayoutEffect(() => {
    const how = arriving.current
    arriving.current = null
    if (!how) return
    /** 58px 是站上固定在頂端的抬頭，再留一點空隙 */
    const gear = how === 'gear' && rigRef.current ? rigRef.current.getBoundingClientRect().top + window.scrollY - 70 : 0
    window.scrollTo({ top: damage.mode === 'damage' ? 0 : Math.max(loadoutY.current, gear), behavior: 'instant' })
  }, [damage.mode])

  /** 這些傷害是怎麼來的、還有什麼沒算；放在最上面，手機版放最後面 */
  const damageNote = (
    <>
      傷害是依遊戲資料<strong className="text-text-primary">推算</strong>的，還沒有逐項實測。
      目前算一次主動攻擊，連同它帶出來的追擊、連續攻擊等；<strong className="text-text-primary">協力攻擊、反擊不會自動加進來，整場總傷害</strong>也還沒算。
    </>
  )

  // ── 版面：三欄／兩欄／單欄 ──
  //
  // ⚠ **彈性欄從挑選器換到槽位圖**（PLAN-052-I B-2）。槽位圖現在是
  //   「左節點 ／ 機甲 ／ 右節點」三個區塊橫排，原本的 400px 固定欄扣掉中央機甲之後
  //   每欄只剩 ~80px，武器名與重量全被截掉，整張圖退化成一排看不懂的圖示。
  //   挑選器反過來是一份清單，固定寬度就夠；把 1fr 讓給槽位圖，
  //   視窗越寬機甲 HUD 越舒展，而不是把空間浪費在一份清單的右側留白上。
  //   （槽位圖自己還會量容器寬度切換窄版與立繪級距，見 LoadoutRig 的
  //    DENSE_MAX_WIDTH / ROOMY_MIN_WIDTH。）
  //
  // ⚠ PLAN-052-I C-1 起是**三塊**：機師身分卡（左，320px，含配裝概況）／
  //   裝備與模組 HUD（中，1fr）／挑選器（右，420px）。順序刻意照設計畫布——
  //   機師在左、機甲在中，與玩家腦中的「誰開這台」一致。
  //   兩欄版把機師卡疊在槽位圖上方（同一欄）。
  //
  //   中欄實際寬度 ＝ min(視窗, 1920) − 804（外距 32 ＋ 320 ＋ 420 ＋ 兩道 gap 32）：
  //     1280 → 476 ／ 1440 → 636 ／ 1600 → 796 ／ 1760 → 956 ／ 1920 → 1116
  //   對照 LoadoutRig 的三道門檻（610 窄版 ／ 780、950 立繪放大），
  //   1440 起脫離窄版、1600 起立繪 210px、1760 起 240px。
  const gridClass =
    // ⚠ 右欄 380 → 420（使用者回饋 2026-08-27）：模組面板的清單列要同時放下
    //   模組名、＋N 級與兩顆徽章，380px 扣掉內距只剩約 330px，名字被壓成一個字。
    //   欄寬與那一列的排版是**一起**修的 —— 只放寬欄寬，換個更長的模組名還是會被壓掉。
    //   ⚠ 所以「放大中間」時**動的是左欄不是右欄**（使用者要求 2026-08-28）：
    //     右欄收回 400 就等於把上面那個修好的東西推回去一半。
    // ⚠ 左欄 360 → 320（2026-08-28）：中欄各斷點因此 +40px。320 扣掉內距約 296px，
    //   與兩欄版那一欄的寬度同級 —— 而左欄的內容（機師卡／天賦條／算力）本來就已經
    //   照著那個寬度做過截斷處理（見 `PilotTalentStrip` 的專武按鈕註解）。
    bp === 'wide' ? 'grid grid-cols-[320px_minmax(0,1fr)_420px] gap-4 items-start'
    : bp === 'medium' ? 'grid grid-cols-[minmax(0,1fr)_420px] gap-4 items-start'
    : 'flex flex-col gap-4'

  return (
    <div
      // ⚠ **本頁刻意比站上其他頁寬**（`max-w-7xl` ＝ 1280px）：三欄同時常駐是這一頁的
      //   整個設計前提（機師／槽位 HUD／情境欄），1280px 底下中欄只剩約 340px，
      //   槽位圖會被自己的 `DENSE_MAX_WIDTH` 逼進窄版。
      //   1600 → 1920（使用者回饋 2026-08-27：1920 螢幕上左右還有 320px 沒用到）。
      //   不做無上限：超寬螢幕上一列從左到右掃過去，眼睛要走的距離比多看到的東西值錢。
      className="max-w-[1920px] mx-auto px-3 sm:px-4 py-4"
      // 單欄版面底部有兩層固定列（本頁操作列 ＋ Layout 的手機 Tab Bar），
      // 內容要讓開，否則最後一個面板永遠被蓋住一半
      style={bp === 'narrow' ? { paddingBottom: `calc(${barPx}px + 1.25rem + env(safe-area-inset-bottom))` } : undefined}
    >
      <header className="mb-3 flex items-start justify-between gap-3">
        <div>
          <div className={`${HUD.label} text-accent-orange`}>Loadout Simulator</div>
          <h1 className={`${HUD.sectionTitle} text-text-primary`}>配裝模擬器</h1>
          <p hidden={phone} className={`${HUD.body} text-text-dim mt-0.5`}>
            {damage.active
              ? '選一個目標，看這套配裝的每把武器打多痛；換裝備會馬上重算。'
              : '選機師與機甲，在槽位上配武器與背包，即時看到與遊戲一致的重量／出力。'}
          </p>
        </div>
        {damage.allowed && <DamageModeSwitch mode={damage.mode} onSwitch={(next) => switchMode(next)} />}
      </header>

      {/* ⚠ 常駐橫幅，不是「暫時的公告」：這一版明確不做的東西必須講清楚，
          否則玩家會把「找不到」當成 bug（決策四）。 */}
      <div hidden={phone} className="hud-cut mb-3 border border-accent-cyan/25 bg-accent-cyan/5 px-3.5 py-2.5 text-[12px] text-text-secondary leading-relaxed">
        {damage.active ? damageNote : (
          <>
            本版提供<strong className="text-text-primary">槽位配裝、重量／出力計算、元件、模組槽、部件混搭、形態分頁、分享碼與雲端存檔</strong>。
            武器改裝<strong className="text-text-primary">尚在後續階段</strong>；
            傷害數字因官方公式未知，本站不提供猜測值
            （<strong className="text-text-primary">元件的觸發機率</strong>同理，面板只列出配對關係與 Lv）。
          </>
        )}
        {/* ⚠ 052-E E-4（2026-08-29）：拿掉「部件混搭、雲端存檔尚在後續階段」——
            部件混搭在 052-G Phase D 就出貨了（052-K E-3 記過，但當時歸屬 052-G 而它已歸檔，
            等於沒人認領），雲端存檔則由 052-E 出貨。兩者都改列進「本版提供」。
            ⚠ 「形態分頁開發中」那句黃字已於 PLAN-052-F D-3 移除 —— 這是**常駐橫幅**不是暫時公告
            （總綱決策四），留著就是站上自己說了一句不再成立的話。
            取而代之的是一句只在有分頁列時出現的說明：分頁列本身講得出「有幾套」，
            但講不出「切過去之後哪些東西會跟著換、哪些不會」，而那正是玩家第一次看到三個分頁時會問的。 */}
        {showBanner && (
          <>
            <br />
            <span className="text-accent-cyan/90">
              {ctx.pilot?.name ?? '這位機師'}的每個戰鬥形態<strong className="text-text-primary">各有一套獨立配裝</strong> ——
              武器、背包、元件與重量／出力<strong className="text-text-primary">逐頁分開</strong>；
              機甲、模組與神經驅動算力<strong className="text-text-primary">四套共用</strong>。
            </span>
          </>
        )}
      </div>

      <LoadoutHud c={c} bp={bp} hidden={phone} />

      {beside && <DamageTargetBar damage={damage} calc={calc} />}

      {loading && (
        <p className="text-[13px] text-text-dim py-8 text-center">載入遊戲資料中…</p>
      )}

      {phone && (
        <>
          <DamagePhone c={c} damage={damage} calc={calc} sheet={sheet} setSheet={setSheet} onEdit={() => switchMode('loadout', 'gear')} />
          <p className="mt-3 px-1 text-[11.5px] text-text-dim leading-relaxed">{damageNote}</p>
        </>
      )}

      <div hidden={phone} className={gridClass}>
        {bp === 'wide' && <LoadoutPilotColumn c={c} lead={setup} />}
        <LoadoutRigColumn c={c} bp={bp} isMobile={isMobile} lead={setup} calc={beside ? calc : undefined} rigRef={rigRef} />
        <LoadoutContextColumn c={c} isMobile={isMobile} detail={beside ? <DamageDetailPanel calc={calc} damage={damage} /> : undefined} />
      </div>

      {isMobile && <LoadoutPickers c={c} useSheet />}

      {/* ── 底部固定操作列（F-1）──
          ⚠ **不可貼底**：Layout 已經有一條 `fixed bottom-0` 的手機 Tab Bar
            （h-14 ＝ 3.5rem ＋ safe-area），貼底會把站上的主導覽整條蓋掉。
          ⚠ 底色用不透明的 `bg-bg-tooltip`：`bg-bg-card` 帶 0.65 alpha，捲動的內容會從底下透出來（A-1 已記）。
          ⚠ z-40：要壓在內容之上，但要低於 BottomSheet 與 Tab Bar 的 z-50。 */}
      {bp === 'narrow' && (
        <div
          ref={barRef}
          className="fixed inset-x-0 z-40 border-t border-border-accent bg-bg-tooltip px-3 py-2"
          style={{ bottom: 'calc(3.5rem + env(safe-area-inset-bottom))' }}
        >
          {/* ⚠ `flex-wrap`：390px ＋「大」字級下，超重時的六顆（複製連結／摘要／匯出圖／
              卸至符合／清裝備／全清空）排不進一列。不換行的代價不是難看，是最右邊那顆
              **整顆看不見也按不到**（本列沒有橫向捲軸）。換行造成的高度變化由上面的
              `barH` 量測吸收 —— 這是那個寫死常數退場的原因。 */}
          {phone ? <DamagePhoneActions c={c} calc={calc} setSheet={setSheet} onEdit={() => switchMode('loadout', 'gear')} /> : (
            // 看得到傷害模式的人多一顆「看傷害」：換完裝備不用捲回最上面切換。內距收窄，六顆才排得進一列
            <div className={`flex flex-wrap items-center gap-1.5${damage.allowed ? ' [&>button]:px-1.5' : ''}`}>
              {damage.allowed && (
                <button type="button" onClick={() => switchMode('damage')} className="hud-cut-sm border border-accent-orange bg-accent-orange/15 py-1.5 text-[12px] font-bold text-accent-orange whitespace-nowrap cursor-pointer">
                  看傷害
                </button>
              )}
              <ActionButtons c={c} bp={bp} />
            </div>
          )}
        </div>
      )}

      <LoadoutOverlays c={c} raisedBottom={bp === 'narrow' ? raisedBottom : undefined} />
    </div>
  )
}
