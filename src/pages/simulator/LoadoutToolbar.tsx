import type { LayoutBreakpoint } from '../../hooks/useLayoutBreakpoint'
import { HUD_BTN, HUD_BTN_DANGER } from '../../components/loadout/loadoutTheme'
import { SHELF_LIMIT } from '../../lib/localBuilds'
import type { LoadoutController } from './useLoadoutController'

interface Props {
  c: LoadoutController
  bp: LayoutBreakpoint
}

export function PasteCodeButton({ c: { setPasteOpen }, bp }: Props) {
  return (
    <button
      type="button"
      onClick={() => setPasteOpen(true)}
      className={`${HUD_BTN} text-[12px] px-2.5 py-1.5 whitespace-nowrap`}
    >
      {/* ⚠ 窄版用短標籤：這一列在 390px 上是「名稱欄 ＋ 貼碼 ＋ 書架」三件，
          長標籤會把輸入框壓到只剩幾十像素（同 C-1 對底部固定列的量測） */}
      {bp === 'narrow' ? '貼碼' : '貼上分享碼'}
    </button>
  )
}

export function ShelfButton({ c: { setShelfOpen, shelfCount } }: Pick<Props, 'c'>) {
  return (
    <button
      type="button"
      onClick={() => setShelfOpen(true)}
      className={`${HUD_BTN} text-[12px] px-2.5 py-1.5 whitespace-nowrap`}
    >
      書架
      <span className="ml-1.5 font-[JetBrains_Mono,monospace] tabular-nums text-text-dim">
        {shelfCount}/{SHELF_LIMIT}
      </span>
    </button>
  )
}

/** 動作鍵。單欄版面時整組搬到底部固定列，其餘版面留在 sticky 抬頭右側（F-1） */
export function ActionButtons({ c, bp }: Props) {
  const { ctx, loading, send, budget, draftEmpty, skillsNotReady, copied, copyShareLink, copySummary, exporting, startExport } = c
  return (
    <>
      <button
        type="button"
        onClick={copyShareLink}
        disabled={!ctx.mech || loading}
        className="hud-cut-sm text-[12px] px-2.5 py-1.5 border border-accent-cyan/50 bg-accent-cyan/10 text-accent-cyan hover:bg-accent-cyan/20 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
      >
        {/* ⚠ 窄版用短標籤：底部固定列在超重時會有四顆（＋「自動卸至符合」），
            實測 390px ＋「大」字級下四顆只剩 8px 餘裕，換成短標籤後有 32px。
            「複製連結」仍然講得出重點——這顆給的是連結不是裸碼。 */}
        {copied === 'link' ? '已複製連結' : bp === 'narrow' ? '複製連結' : '複製分享連結'}
      </button>
      {/* ── 複製配裝摘要（PLAN-052-L E-1）──
          團隊說本站的優勢是「資料詳細、可引用」，而 PNG 不可引用、不可搜尋、
          不可貼進 wiki。這顆給的是可 Ctrl+F 的那一份。
          ⚠ 與匯出圖吃**同一道** `skillsNotReady` 閘門：摘要裡也有攜帶技能那一段，
            而「沒帶技能」與「還沒載入」在純文字裡同樣分不出來。
          ⚠ 樣式刻意與左邊的連結鍵同一支青色：兩顆都是「把這一套交出去」，
            用不同顏色會讓人以為其中一顆會改到配裝。 */}
      <button
        type="button"
        onClick={copySummary}
        disabled={!ctx.mech || loading || skillsNotReady}
        className="hud-cut-sm text-[12px] px-2.5 py-1.5 border border-accent-cyan/50 bg-accent-cyan/10 text-accent-cyan hover:bg-accent-cyan/20 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
      >
        {copied === 'summary' ? '已複製摘要' : bp === 'narrow' ? '摘要' : '複製摘要'}
      </button>
      <button
        type="button"
        onClick={startExport}
        disabled={!ctx.mech || exporting || loading || skillsNotReady}
        className="hud-cut-sm text-[12px] px-2.5 py-1.5 border border-accent-orange/50 bg-accent-orange/10 text-accent-orange hover:bg-accent-orange/20 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
      >
        {/* ⚠ 窄版縮成「匯出圖」（E-1）：底部固定列多了一顆「摘要」，
            而改版前四顆在 390px ＋「大」字級下只剩 32px 餘裕。 */}
        {exporting ? '產生中…' : bp === 'narrow' ? '匯出圖' : '匯出配裝圖'}
      </button>
      {budget.over && (
        <button
          type="button"
          onClick={() => send({ type: 'autoUnloadToFit' })}
          className="hud-cut-sm text-[12px] px-2.5 py-1.5 border border-accent-red/40 text-accent-red hover:bg-accent-red/10 transition-colors cursor-pointer whitespace-nowrap"
        >
          {/* ⚠ 窄版縮成「卸至符合」（E-1，390px ＋「大」字級實測）：多了「摘要」那顆之後，
              長標籤會被 flex 壓到換行。
              （換行本身在 052-L 之後**不再是災難**：固定列改成量高度餵給 toast 與內容
              留白，見上方 `barH`。但擠成一列仍然比較好讀，短標籤照留。） */}
          {bp === 'narrow' ? '卸至符合' : '自動卸至符合'}
        </button>
      )}
      {/* ── 兩顆清空鍵（使用者回饋 2026-08-30）──
          原本只有一顆「清空」，做的是「這一套的裝備」；但畫面上另外三顆按鈕都是
          「把整份配裝交出去」，於是那顆孤零零的「清空」讀起來像「全部重來」——
          想換一位機師從頭配的人按下去，機師與機甲卻還在原位。
          拆成兩顆之後**兩件事都講得出範圍**，而不是靠使用者按一次來發現。

          ⚠ 兩顆刻意用不同顏色（灰／紅框）：它們相鄰、標籤只差兩個字，
            同色的話按錯只是機率問題，而右邊那顆會把機師與機甲一起帶走。
          ⚠ 兩顆都不做二次確認，改為事後可 [復原]（見 simReducer 的 commitClear）。 */}
      <button
        type="button"
        onClick={() => send({ type: 'clearSet' })}
        disabled={!ctx.mech}
        className={`${HUD_BTN} text-[12px] px-2.5 py-1.5 whitespace-nowrap`}
      >
        {/* 窄版縮一個字（同列其餘四顆的量測見上面幾則 ⚠） */}
        {bp === 'narrow' ? '清裝備' : '清空裝備'}
      </button>
      <button
        type="button"
        onClick={() => send({ type: 'clearAll' })}
        // ⚠ 這顆的 disabled **不看 ctx.mech**：只選了機師還沒選機甲的人，
        //   要的正是這顆（清掉重挑）。判準是「草稿裡還有沒有東西」。
        disabled={draftEmpty}
        className={`${HUD_BTN_DANGER} text-[12px] px-2.5 py-1.5 whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-border-accent disabled:hover:text-text-secondary`}
      >
        {bp === 'narrow' ? '全清空' : '全部清空'}
      </button>
    </>
  )
}
