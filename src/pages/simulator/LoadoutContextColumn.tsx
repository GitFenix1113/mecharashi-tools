import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CARRIED_SKILL_SLOTS } from '../../types/loadout'
import { EX_SKILLS } from '../../lib/exSkills'
import { TRAININGS } from '../../lib/trainings'
import { MechPartsTable } from '../../components/mechs/MechSlotPanel'
import { WeaponComponentList } from '../../components/loadout/WeaponComponentList'
import { ComponentPanel } from '../../components/loadout/ComponentPanel'
import { ModulePanel } from '../../components/loadout/ModulePanel'
import { SkillPanel } from '../../components/loadout/SkillPanel'
import { ExSkillPanel } from '../../components/loadout/ExSkillPanel'
import { TrainingPanel } from '../../components/loadout/TrainingPanel'
import { Panel } from './LoadoutWidgets'
import { LoadoutPickers } from './LoadoutPickers'
import type { LoadoutController } from './useLoadoutController'

/**
 * 右欄：挑選器；沒開挑選器時放元件／模組／技能／特訓面板，都沒開就放武器清單與機甲的唯讀資訊。
 * `detail`：傷害模式用傷害明細取代最後那一種；挑選器與各面板兩個模式共用，切換時開著的不會關掉。
 */
export function LoadoutContextColumn({ c, isMobile, detail }: { c: LoadoutController; isMobile: boolean; detail?: ReactNode }) {
  const {
    ctx, world, state, send, resolve, budget, effectivePicker, skillMap, skillsLoading, exSkillId, equippedKinds,
    openRow, openRowKey, setOpenRowKey, openModuleRef, setOpenModulePos, openSkillIndex, setOpenSkillIndex,
    openTraining, setOpenTraining, trainings, trainingCtx, weaponScopes,
  } = c
  /** 挑選器與各面板都沒開 */
  const idle = (isMobile || !effectivePicker) && !openRow && !openModuleRef && openSkillIndex === null && !openTraining
  return (
    <div className="min-w-0 space-y-3">
      {!isMobile && <LoadoutPickers c={c} useSheet={false} />}

      {/* ── 右欄＝情境欄（PLAN-052-I D-3）──
          一欄三種內容，依情境切換：**挑選器 ＞ 元件面板 ＞ 武器與元件列**。

          ⚠ 為什麼挑選器不做成覆蓋層：四塊（機師＋算力／機甲 HUD／武器元件／挑選器）
            同時常駐的話，中欄要讓出第四欄的寬度 —— 1440px 螢幕上只剩約 490px，
            低於 `LoadoutRig` 的 `DENSE_MAX_WIDTH`（570），機甲 HUD 會被逼進窄版，
            等於為了同時看見一份清單而把整頁的主視覺壓扁。
            （2026-08-27 放寬到 1920 之後，**滿版時**中欄約 640px 已經撐得住，
             但那只成立於最寬的那一檔；門檻本身沒有變。）
            切換內容則沿用這一欄本來就有的行為（沒開挑選器時放機甲唯讀資訊），
            不新增 z-index 層級、focus trap 與 Esc 這三份互動負債。 */}
      {(isMobile || !effectivePicker) && openRow && (
        <ComponentPanel
          ctx={ctx}
          row={openRow}
          onBack={() => setOpenRowKey(null)}
          onEquip={(component) => send({ type: 'equipComponent', ref: openRow.ref, componentId: component.id })}
          onResolve={resolve}
        />
      )}

      {/* 模組面板 —— 切換鏈的第四種內容（PLAN-052-G C-3）。入口是槽位圖下方的四部位卡 */}
      {(isMobile || !effectivePicker) && !openRow && openModuleRef && (
        <ModulePanel
          ctx={ctx}
          ref_={openModuleRef}
          onBack={() => setOpenModulePos(null)}
          onEquip={(m) => send({ type: 'equipModule', ref: openModuleRef, moduleId: m.id })}
          // 一鍵裝滿不指定格 —— 動哪幾格由 `planModuleFill()` 決定（使用者要求 2026-08-27）
          onFill={(m) => send({ type: 'fillModule', moduleId: m.id })}
          onResolve={resolve}
          // 部件混搭（Phase D）。換成基底機甲＝還原為選定機甲，由 reducer 收掉那個鍵 ——
          // 呼叫端不必自己判斷該派 swapPart 還是 resetPart
          onSwapPart={(src) => send({
            type: 'swapPart', position: openModuleRef.position, sourceMechId: src.id,
          })}
        />
      )}

      {/* 技能面板 —— 切換鏈的第五種內容（PLAN-052-L D-4）。入口是中欄的四格，第 4 格是 EX 技能（PLAN-066） */}
      {(isMobile || !effectivePicker) && !openRow && !openModuleRef && openSkillIndex === CARRIED_SKILL_SLOTS && (
        <ExSkillPanel
          pilot={ctx.pilot}
          all={EX_SKILLS}
          currentId={exSkillId}
          weaponKinds={equippedKinds}
          onBack={() => setOpenSkillIndex(null)}
          onPick={(skillId) => send({ type: 'setExSkill', skillId })}
          onClear={() => send({ type: 'setExSkill', skillId: null })}
        />
      )}
      {/* 特訓面板 —— 切換鏈的第六種內容（PLAN-066 Phase C）。入口是中欄的九格 */}
      {(isMobile || !effectivePicker) && !openRow && !openModuleRef && openTraining && (
        <TrainingPanel
          slot={openTraining}
          all={TRAININGS}
          map={world.trainings}
          trainings={trainings}
          ctx={trainingCtx}
          weaponScopes={weaponScopes}
          onBack={() => setOpenTraining(null)}
          onPick={(trainingId) => send({ type: 'setTraining', ...openTraining, trainingId })}
          onClear={() => send({ type: 'setTraining', ...openTraining, trainingId: null })}
        />
      )}
      {(isMobile || !effectivePicker) && !openRow && !openModuleRef && openSkillIndex !== null && openSkillIndex < CARRIED_SKILL_SLOTS && (
        <SkillPanel
          pilot={ctx.pilot}
          skillMap={skillMap}
          loading={skillsLoading}
          index={openSkillIndex}
          carried={state.draft.skills?.carried ?? []}
          onBack={() => setOpenSkillIndex(null)}
          onPick={(skillId) => send({ type: 'equipSkill', index: openSkillIndex, skillId })}
          onClear={(skillId) => send({ type: 'unequipSkill', skillId })}
        />
      )}

      {idle && detail}

      {idle && !detail && ctx.mech && (
        <Panel title="武器與元件">
          <WeaponComponentList
            ctx={ctx}
            budget={budget}
            activeRow={openRowKey}
            onOpen={(row) => setOpenRowKey(row.rowKey)}
          />
        </Panel>
      )}

      {/* ⏸ 「武器技能」與「模組效果」已於 2026-08-27 移到**中欄槽位圖下方**（使用者要求）。
             兩者原本掛在這一欄，但這一欄只有 380px，兩個逐列展開的清單疊起來是一根長條，
             而中欄下方（四部位卡以下）本來就是空的。搬過去後改成「收合＝縮圖／展開＝細節」，
             並且**不再受挑選器開合影響** —— 開著挑選器挑武器時仍看得到目前的技能與加成，
             那正是要比較的時候。 */}

      {idle && !detail && ctx.mech && (
        <>
          {/* 四部位表 —— PLAN-052-G Phase D 復原（下架的兩個理由現在都不成立了）。
              下架時的理由逐字是「四個部位現在 100% 固定來自本機甲，這裡列出來只是把
              機甲詳情頁的同一張表再抄一遍」。混搭開放後它才開始回答「這一套是怎麼拼出來的」——
              而那是槽位圖上的四張卡答不出來的：卡上只印得下一個來源名，
              這張表同時給得出四格的重量、火力與合計。
              ⚠ 一定要傳 `ctx.chassis`：這支元件自己 `resolveChassis(mech)` 會解出**選定機甲那台**，
                 於是表格印四行「彌造者」而上方總重是混搭後的數字，兩者當場打臉。
              ⚠ MechPartsTable 自帶卡片框與標題（052-A 共用元件），不要再包一層 Panel。 */}
          <MechPartsTable
            mech={ctx.mech}
            chassis={ctx.chassis}
            nameOf={(id) => ctx.world.mechs.get(id)?.name}
          />
          {/* ⚠ 連的是**軀幹那台**（`identityMech`）：這一句緊接在四部位表下方，
              而那張表逐格印的就是來源 —— 表上四行寫著帕斯卡、下面卻請人去看彌造者，
              讀起來像連錯了。混搭時另外把基底那台也給一條路，不然它就沒有入口了。 */}
          <p className="text-[11px] text-text-dim leading-relaxed px-1">
            想看完整資料？前往
            <Link to={`/mechs/${(ctx.identityMech ?? ctx.mech).id}`} className="text-accent-orange no-underline mx-1">
              {(ctx.identityMech ?? ctx.mech).name} 詳情頁
            </Link>
            {ctx.identityMech && ctx.identityMech.id !== ctx.mech.id && (
              <>
                ／基底
                <Link to={`/mechs/${ctx.mech.id}`} className="text-accent-orange no-underline mx-1">
                  {ctx.mech.name}
                </Link>
              </>
            )}
            。
          </p>
        </>
      )}
    </div>
  )
}
