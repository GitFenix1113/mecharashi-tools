import { useState } from 'react'
import LoadoutIcon from '../../components/icons/LoadoutIcon'
import { HUD, HUD_BTN, HUD_INPUT, HUD_PANEL } from '../../components/loadout/loadoutTheme'
import {
  sanitizeLoadoutName, LOADOUT_NAME_MAX,
  sanitizeLoadoutNote, LOADOUT_NOTE_MAX, LOADOUT_NOTE_MAX_LINES,
} from '../../utils/loadoutName'

// ─── 配裝頁自己的小元件：面板框、抬頭卡、名稱與備註欄 ─────────────────────────

export function Panel({
  title, titleExtra, action, preview, expanded, ref, children,
}: {
  title: string
  /** 標題右側的補充（機甲名、裝甲徽章…） */
  titleExtra?: React.ReactNode
  /** 標題列最右邊的一顆動作鍵 */
  action?: { label: string; onClick: () => void; disabled?: boolean }
  /**
   * 收合態的內容（縮圖條）。**給了才變成可收合面板**，且預設是收合的。
   *
   * ⚠ 收合態刻意**不是空的**（使用者要求 2026-08-27）：一個收起來什麼都看不到的面板，
   *   等於把資訊藏進一顆要按的按鈕，玩家配裝時每換一把武器就得再按一次。
   *   收合＝縮圖（一眼知道「裝了什麼」），展開＝細節（讀得到「加多少、怎麼生效」）。
   *
   * ⚠ 預設收合而不是預設展開：這兩區加起來比槽位圖還長，展開態當預設會把
   *   四部位卡推出首屏 —— 而那是配裝的主操作區。
   */
  preview?: React.ReactNode
  /** 展開與否由外面記住：給會被整塊拆掉的面板用（換模式再回來要維持原樣）；省略＝自己記 */
  expanded?: [open: boolean, setOpen: (open: boolean) => void]
  ref?: React.Ref<HTMLElement>
  children: React.ReactNode
}) {
  const collapsible = preview !== undefined
  const own = useState(false)
  const [open, setOpen] = expanded ?? own

  return (
    <section ref={ref} className={`${HUD_PANEL} p-3.5 space-y-2`}>
      {/* ⚠ `flex-wrap`：`titleExtra` 自 PLAN-052-F 起可能帶著形態分頁列（3 顆按鈕 ＋ 1 個唯讀標記），
          不換行的話 360px 上會把「彌造者」壓成一個字再加省略號。換行讓分頁自己掉到第二列，
          `action` 的 `ml-auto` 在第一列照舊靠右。 */}
      <div className="flex items-center gap-2 flex-wrap min-w-0">
        <h2 className={`${HUD.cardTitle} text-text-primary shrink-0`}>{title}</h2>
        {titleExtra}
        {action && (
          <button
            type="button"
            onClick={action.onClick}
            disabled={action.disabled}
            className={`${HUD_BTN} ml-auto shrink-0 px-3 py-1 text-[12px] inline-flex items-center gap-1.5`}
          >
            <LoadoutIcon name="swap" className="w-3.5 h-3.5 shrink-0" />
            {action.label}
          </button>
        )}
        {collapsible && (
          // 互動語彙沿用「目前生效」那顆（NdActiveAbilities）——同一頁裡的兩顆收合鍵
          // 長得不一樣，會讓人以為它們做的是不同的事
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            className={`hud-cut-sm ml-auto shrink-0 px-2 py-0.5 text-[11px] border transition-colors cursor-pointer ${
              open
                ? 'border-accent-orange/50 text-accent-orange bg-accent-orange/10'
                : 'border-border text-text-secondary hover:border-border-accent'
            }`}
          >
            {open ? '▼ 收合' : '▶ 展開'}
          </button>
        )}
      </div>
      {collapsible && !open ? preview : children}
    </section>
  )
}

export function HudCard({
  label, children, active, disabled, onClick,
}: {
  label: string
  children: React.ReactNode
  active?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      // ⚠ 這兩顆（機師／機甲）長得像唯讀資訊欄 —— 它們**是按鈕**，點下去開挑選器。
      //   右側補一顆 `swap` 圖示：標籤不會有圖示，那是最短的一句「這裡按得下去」
      //   （使用者回報 2026-08-27：看不出哪裡可以按）。
      className={`hud-cut-sm flex-1 min-w-[9rem] max-w-[16rem] text-left px-2.5 py-1.5 border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed group ${
        active ? 'border-accent-orange bg-accent-orange/10' : 'border-border bg-bg-card hover:border-accent-orange/60'
      }`}
    >
      <div className={`${HUD.labelCjk} text-text-dim leading-tight`}>{label}</div>
      <div className="flex items-center gap-1.5 mt-0.5">
        <span className={`${HUD.bodyStrong} text-text-primary min-w-0 truncate`}>{children}</span>
        <LoadoutIcon
          name="swap"
          className="w-3.5 h-3.5 ml-auto shrink-0 text-text-dim group-hover:text-accent-orange transition-colors"
        />
      </div>
    </button>
  )
}

/**
 * 方案名稱輸入框（PLAN-052-I E-1）。
 *
 * ⚠ **顯示的是本地未清洗的原字，落盤的是清洗過的**，兩者刻意分離：
 *   `sanitizeLoadoutName()` 會 trim 尾端空白，若直接把清洗結果餵回 input，
 *   使用者打「星芒 」的那個空白會在放開按鍵的瞬間被吃掉，於是永遠打不出
 *   「星芒 雙持」——中間那個空白鍵按下去就消失。
 *
 * 外部改動（載入草稿／未來的分享碼）仍要能覆蓋本地字：用「render 期間調整 state」比對
 * `seen`（上一次我們自己送出去的清洗結果），只有真的來自外部的變動才重設。
 * 這是 React 官方的 derived-state 模式，站上 `FallbackImage` 用的是同一招。
 *
 * ⚠ `maxLength` 是 UTF-16 長度、`LOADOUT_NAME_MAX` 是碼點數，兩者對中英文一致、
 *   對 emoji 會提早擋住。這是刻意取保守側：真正的上限由 `sanitizeLoadoutName()` 決定，
 *   input 只是別讓人打了一長串才發現被截。
 */
export function LoadoutNameField({
  value, disabled, full, onChange,
}: {
  value: string | undefined
  disabled?: boolean
  /** 單欄版面：吃滿整列（此時它不在 HUD 那一排裡，沒有要跟誰並排） */
  full?: boolean
  onChange: (raw: string) => void
}) {
  const [raw, setRaw] = useState(value ?? '')
  const [seen, setSeen] = useState(value ?? '')
  if (seen !== (value ?? '')) {
    setSeen(value ?? '')
    setRaw(value ?? '')
  }

  const handle = (next: string) => {
    setRaw(next)
    setSeen(sanitizeLoadoutName(next) ?? '')
    onChange(next)
  }

  return (
    <label
      // ⚠ 用 `HUD_INPUT`（切角 ＋ 2px 底線）：沒有底線時它看起來就是一顆長按鈕，
      //   玩家不會想到可以在裡面打字（使用者回報 2026-08-27）
      className={`${HUD_INPUT} block px-2.5 py-1.5 ${
        full ? 'w-full min-w-0' : 'flex-1 min-w-[10rem] max-w-[20rem]'
      } ${disabled ? 'opacity-40' : 'focus-within:border-accent-orange/60 focus-within:border-b-accent-orange'}`}
    >
      <span className={`${HUD.labelCjk} text-text-dim leading-tight block`}>方案名稱</span>
      <input
        type="text"
        value={raw}
        disabled={disabled}
        maxLength={LOADOUT_NAME_MAX}
        // 清洗會吃掉尾端空白，所以離開焦點時把畫面對回真正存下來的字
        onBlur={() => setRaw(value ?? '')}
        onChange={(e) => handle(e.target.value)}
        placeholder="未命名（會印在匯出圖上）"
        className={`${HUD.bodyStrong} w-full mt-0.5 bg-transparent text-text-primary placeholder:text-text-dim placeholder:font-normal focus:outline-none disabled:cursor-not-allowed`}
      />
    </label>
  )
}


/**
 * 方案備註輸入框（PLAN-052-L C-4，團隊回饋 2）。
 *
 * ⚠ `raw` / `seen` 的 derived-state 模式**與 `LoadoutNameField` 逐字相同**，理由也相同：
 *   清洗會 trim 尾端空白與空行，直接把清洗結果餵回 textarea 的話，使用者按下 Enter
 *   的那一刻換行就被吃掉 —— 於是永遠打不出第二行。
 *
 * ⚠ **有字數計數器**（名稱那顆沒有）：名稱的上限靠 `maxLength` 就擋得住，
 *   而備註同時受「100 碼點」與「6 行」兩條限制，後者 `maxLength` 表達不了。
 *   不給計數器的話，第七行會在送出的那一刻無聲消失。
 *
 * ⚠ 提示文字要講出**它會被印在公開圖上**：這是全站唯一一個「使用者寫的字會出現在
 *   別人看到的圖上」的欄位，而匯出圖那一側也標了「由分享者填寫」。兩邊都講一次。
 */
export function LoadoutNoteField({
  value, disabled, onChange,
}: {
  value: string | undefined
  disabled?: boolean
  onChange: (raw: string) => void
}) {
  const [raw, setRaw] = useState(value ?? '')
  const [seen, setSeen] = useState(value ?? '')
  if (seen !== (value ?? '')) {
    setSeen(value ?? '')
    setRaw(value ?? '')
  }

  const handle = (next: string) => {
    setRaw(next)
    setSeen(sanitizeLoadoutNote(next) ?? '')
    onChange(next)
  }

  // 碼點數，不是 `raw.length`（UTF-16）—— 上限本身就是用碼點算的
  const used = [...raw].length
  const over = used > LOADOUT_NOTE_MAX

  return (
    <label
      className={`${HUD_INPUT} block px-2.5 py-1.5 w-full min-w-0 ${
        disabled ? 'opacity-40' : 'focus-within:border-accent-orange/60 focus-within:border-b-accent-orange'
      }`}
    >
      <span className="flex items-baseline gap-2">
        <span className={`${HUD.labelCjk} text-text-dim leading-tight`}>方案備註</span>
        <span className="text-[11px] text-text-dim leading-tight">會印在匯出圖與分享碼上</span>
        <span className={`${HUD.numSm} ml-auto ${over ? 'text-accent-orange' : 'text-text-dim'}`}>
          {used} / {LOADOUT_NOTE_MAX}
        </span>
      </span>
      <textarea
        value={raw}
        disabled={disabled}
        rows={2}
        // ⚠ 這個 `maxLength` 是 UTF-16 長度、且**含換行**，只是別讓人打了一大段才發現被截。
        //   真正的上限（碼點數 ＋ 行數）由 `sanitizeLoadoutNote()` 決定。
        maxLength={LOADOUT_NOTE_MAX * 2}
        onBlur={() => setRaw(value ?? '')}
        onChange={(e) => handle(e.target.value)}
        placeholder={`為什麼這樣配？（最多 ${LOADOUT_NOTE_MAX_LINES} 行）`}
        className={`${HUD.body} w-full mt-0.5 bg-transparent text-text-primary placeholder:text-text-dim resize-y min-h-[2.6rem] focus:outline-none disabled:cursor-not-allowed`}
      />
    </label>
  )
}
