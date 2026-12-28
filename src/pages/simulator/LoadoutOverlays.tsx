import { ShelfDialog } from '../../components/loadout/ShelfDialog'
import { PasteCodeDialog } from '../../components/loadout/PasteCodeDialog'
import { LoadoutExportRunner } from '../../components/loadout/LoadoutExportCard'
import { CascadeToast } from '../../components/loadout/CascadeToast'
import type { LoadoutController } from './useLoadoutController'

/**
 * 蓋在頁面上的東西：書架、貼碼、各種提示、匯出圖的離屏版面。
 * `raisedBottom` 只有單欄版面給值 —— 提示要讓開底部固定列，否則等於沒有回饋。
 */
export function LoadoutOverlays({ c, raisedBottom }: { c: LoadoutController; raisedBottom?: string }) {
  const {
    ctx, world, loading, state, send, setKeys, budget, ndLevelsEffective, ndBonus, ndAbilityMap, ndZones,
    carriedSkillDocs, trainingGroupsNow, shareIndexes, encodeCurrent, copyLinkFor, copied, checkStale, reloadGameData,
    shelfOpen, setShelfOpen, setShelfCount, pasteOpen, setPasteOpen, shareNotice, setShareNotice,
    exporting, exportError, setExportError, exportShareCode, exportShareUrl, finishExport,
  } = c
  return (
    <>
      {shelfOpen && <ShelfDialog
        onClose={() => setShelfOpen(false)}
        indexes={shareIndexes}
        world={world}
        currentCode={ctx.mech && !loading ? encodeCurrent() : null}
        pilotId={state.draft.pilotId ?? null}
        onApply={(draft) => send({ type: 'loadDraft', draft })}
        onCopyLink={copyLinkFor}
        onShelfChange={setShelfCount}
        loading={loading}
      />}

      {pasteOpen && <PasteCodeDialog
        onClose={() => setPasteOpen(false)}
        loading={loading}
        indexes={shareIndexes}
        world={world}
        onApply={(draft) => send({ type: 'loadDraft', draft })}
        onCheckStale={checkStale}
        onReload={reloadGameData}
      />}

      {/* 從分享連結進來、但有東西解不開時的說明。**不是錯誤**——配裝已經套用了，
          這只是在交代「為什麼有幾格是空的」，所以用黃字而不是紅字。 */}
      {shareNotice && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-50 max-w-[min(34rem,calc(100vw-2rem))] hud-cut-sm border border-accent-yellow/50 bg-bg-tooltip px-3.5 py-2 text-[12px] text-text-secondary leading-relaxed"
          style={{ bottom: raisedBottom ?? '1rem' }}
        >
          {shareNotice}
          <button
            type="button"
            onClick={() => setShareNotice(null)}
            className="ml-3 text-text-dim hover:text-text-primary cursor-pointer whitespace-nowrap"
          >
            知道了
          </button>
        </div>
      )}

      {/* 複製失敗要說出來：非安全來源（http）與部分行動瀏覽器會直接拒絕剪貼簿，
          而按鈕文字不變等於「按了沒反應」 */}
      {copied === 'fail' && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-50 hud-cut-sm border border-accent-red/50 bg-bg-tooltip px-3.5 py-2 text-[12px] text-accent-red"
          style={{ bottom: raisedBottom ?? '1rem' }}
        >
          複製失敗，你的瀏覽器不允許本站寫入剪貼簿。
        </div>
      )}
      {/* ⚠ 匯出失敗一定要說出來：這顆按鈕的成功回饋是「瀏覽器開始下載」，
          失敗時若什麼都不做，使用者只會看到按鈕跳回原狀，以為自己沒按到 */}
      {exportError && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-50 hud-cut-sm border border-accent-red/50 bg-bg-tooltip px-3.5 py-2 text-[12px] text-accent-red"
          // 窄版要讓開底部兩層固定列，否則訊息會被蓋在後面（等同沒有回饋）
          style={{ bottom: raisedBottom ?? '1rem' }}
        >
          匯出配裝圖失敗：{exportError}
          <button
            type="button"
            onClick={() => setExportError(null)}
            className="ml-3 text-text-dim hover:text-text-primary cursor-pointer"
          >
            關閉
          </button>
        </div>
      )}

      {exporting && ctx.mech && (
        <LoadoutExportRunner
          ctx={ctx}
          // 圖印**當前這一套**（ctx 就是 activeKey 那一份），分享碼帶的是整份配裝 ——
          // 兩者語意不同，所以圖上要講出分頁總數（D-2）。
          setCount={setKeys.length}
          budget={budget}
          // 圖上印的是**生效**算力（含模組加成），來源另外用一行交代 —— 見 `NeuralDriveBand`
          ndLevels={ndLevelsEffective}
          ndBonus={ndBonus}
          ndAbilityMap={ndAbilityMap}
          ndZones={ndZones}
          name={state.draft.name}
          note={state.draft.note}
          skills={carriedSkillDocs}
          trainings={trainingGroupsNow}
          potential={state.draft.potential}
          shareCode={exportShareCode}
          shareUrl={exportShareUrl}
          onDone={finishExport}
        />
      )}

      <CascadeToast
        notice={state.notice}
        raisedBottom={raisedBottom}
        onUndo={() => send({ type: 'undo' })}
        onDismiss={() => send({ type: 'dismissNotice' })}
      />
    </>
  )
}
