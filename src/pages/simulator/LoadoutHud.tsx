import type { LayoutBreakpoint } from '../../hooks/useLayoutBreakpoint'
import { equipSetLabel } from '../../utils/forms'
import { mechWeightShort } from '../../data/mechWeightClasses'
import { PilotIcon } from '../../components/icons/PilotIcon'
import { MechTypeIcon } from '../../components/icons/MechTypeIcon'
import { OutputBar } from '../../components/loadout/OutputBar'
import { HudCard, LoadoutNameField } from './LoadoutWidgets'
import { ActionButtons, PasteCodeButton, ShelfButton } from './LoadoutToolbar'
import type { LoadoutController } from './useLoadoutController'

/** 機師／機甲／動作／重量條。sticky top-12 讓開 Layout 的 h-12 sticky header。`hidden`＝手機版傷害模式用不到，先不顯示 */
export function LoadoutHud({ c, bp, hidden }: { c: LoadoutController; bp: LayoutBreakpoint; hidden?: boolean }) {
  const { ctx, data, state, send, effectivePicker, setPicker, setKeys, activeKey, budget, previewBudget, setHoverSegment } = c
  return (
    <div hidden={hidden} className="sticky top-12 z-30 -mx-3 sm:-mx-4 px-3 sm:px-4 py-2.5 mb-3 bg-bg-dark/95 backdrop-blur border-b border-border">
      <div className="flex flex-wrap items-stretch gap-2">
        <HudCard
          label="機師"
          active={effectivePicker?.kind === 'pilot'}
          onClick={() => setPicker({ kind: 'pilot' })}
        >
          {ctx.pilot ? (
            <span className="flex items-center gap-1.5 min-w-0">
              <PilotIcon pilot={ctx.pilot} size="xs" />
              <span className="truncate">{ctx.pilot.name}</span>
              <span className="inline-flex items-center gap-0.5 text-[10px] text-text-dim shrink-0">
                <MechTypeIcon type={ctx.pilot.license} decorative />
                {ctx.pilot.license}駕照
              </span>
            </span>
          ) : '選擇機師'}
        </HudCard>

        <HudCard
          label="機甲"
          active={effectivePicker?.kind === 'mech'}
          disabled={!ctx.pilot}
          onClick={() => setPicker({ kind: 'mech' })}
        >
          {ctx.mech ? (
            <span className="flex items-center gap-1.5 min-w-0">
              {/* ⚠ 印的是**軀幹那台**（`identityMech`），與面板抬頭、中央立繪、匯出圖同一個判準
                  （使用者回報 2026-08-29：「左上的替換機甲沒有跟著變動」）。
                  這一格與那三處講的是同一件事「這是哪一台」，各自答一次就會不一致。 */}
              <span className="truncate">{(ctx.identityMech ?? ctx.mech).name}</span>
              <span className="inline-flex items-center gap-0.5 text-[10px] text-text-dim shrink-0">
                <MechTypeIcon type={ctx.mech.armorType} decorative />
                {mechWeightShort(ctx.mech.armorType)}
              </span>
              {/* ⚠ **這顆卡片按下去換的是基底**，不是上面印的那台 —— 不講的話它會變成
                  「我按了帕斯卡，結果換掉的是整台」。面板抬頭寫「軀幹來源 · 基底 X」，
                  這裡欄位窄，只留後半段。 */}
              {ctx.identityMech && ctx.identityMech.id !== ctx.mech.id && (
                <span className="text-[10px] text-text-dim shrink-0 whitespace-nowrap">
                  基底 {ctx.mech.name}
                </span>
              )}
            </span>
          ) : '選擇機甲'}
        </HudCard>

        {/* 方案名稱：這一列是「這套是誰的、叫什麼」，名稱理當與機師／機甲並排（E-1）。
            它也是匯出圖上最大的一行，所以放在按下匯出之前看得到的位置。
            ⚠ 單欄版面時**移出 sticky**（F-1）：它是設定一次的欄位，不是要一直盯著的即時回饋，
               常駐在抬頭裡等於在 390px 的畫面上長期佔掉一整列。 */}
        {bp !== 'narrow' && (
          <LoadoutNameField
            value={state.draft.name}
            disabled={!ctx.mech}
            onChange={(name) => send({ type: 'setName', name })}
          />
        )}

        {/* 貼碼是「一個 session 用一次」的動作，所以不進底部固定操作列（那裡是反覆會按的三顆）。
            放在名稱欄旁邊：兩者同屬「這一套的身分」——命名它，或者換成別人的那一套。 */}
        {bp !== 'narrow' && <PasteCodeButton c={c} bp={bp} />}
        {bp !== 'narrow' && <ShelfButton c={c} />}

        {/* 單欄版面時動作鍵移到底部固定列（拇指可及、且抬頭少一列） */}
        {bp !== 'narrow' && <div className="flex items-center gap-1.5 ml-auto"><ActionButtons c={c} bp={bp} /></div>}
      </div>

      {ctx.mech && (
        <div className="mt-2">
          <OutputBar
            budget={budget}
            previewBudget={previewBudget}
            onHoverSegment={setHoverSegment}
            // 分頁列已搬到「裝備與模組」面板抬頭（使用者回饋 2026-08-28：擺在 sticky 裡
            // 太不顯眼、找了一陣子才找到）。搬走之後這條 sticky 的數字就少了歸屬 ——
            // 捲到頁面下半部時，「3,675」看不出是哪一個形態的。這一行把形態名補回來：
            // 一個小標籤，不是第二排分頁（那會讓同一件事在畫面上出現兩次）。
            formName={setKeys.length > 1 ? equipSetLabel(activeKey, data.forms) : null}
            narrow={bp === 'narrow'}
          />
        </div>
      )}
    </div>
  )
}
