// 傷害模擬輸入框與按鈕共用的樣式。切角＝可以操作，和配裝頁同一套語彙（loadoutTheme.ts）。
// 獨立一檔的理由同 segmentTone.ts。
// 觸控裝置用 16px：iPhone 點進小於 16px 的輸入框會自己放大整頁，放大後不會縮回來。
export const FIELD = 'hud-cut-sm px-1.5 py-1 border bg-bg-dark text-text-primary text-[12px] pointer-coarse:text-[16px] focus:outline-none focus:border-accent-orange/60'
export const FIELD_BTN = 'hud-cut-sm px-2.5 py-1 text-[12px] border border-border text-text-secondary hover:border-accent-orange/60 hover:text-text-primary transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed'
export const fieldBorder = (bad: boolean): string => (bad ? 'border-accent-red' : 'border-border')
