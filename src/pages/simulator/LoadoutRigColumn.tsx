import type { ReactNode, Ref } from 'react'
import type { LayoutBreakpoint } from '../../hooks/useLayoutBreakpoint'
import { slotKey, type WeaponSlotRef } from '../../types/slots'
import { slotOccupant } from '../../utils/loadoutRules'
import { mechWeightClassOf, mechWeightShort } from '../../data/mechWeightClasses'
import { MechTypeIcon } from '../../components/icons/MechTypeIcon'
import { LoadoutRig } from '../../components/loadout/LoadoutRig'
import { FormTabs } from '../../components/loadout/FormTabs'
import { LockedFormCard } from '../../components/loadout/LockedFormCard'
import { PilotIdentityCard } from '../../components/loadout/PilotIdentityCard'
import { PilotTalentStrip } from '../../components/loadout/PilotTalentStrip'
import { TrainingGrid } from '../../components/loadout/TrainingGrid'
import { CarriedSkillRow } from '../../components/loadout/CarriedSkillRow'
import { EquippedEffects, ModuleThumbStrip } from '../../components/loadout/EquippedEffects'
import { SiteLoadouts } from '../../components/loadout/SiteLoadouts'
import { WeaponSkillPanel, WeaponSkillStrip } from '../../components/loadout/WeaponSkillPanel'
import { HUD } from '../../components/loadout/loadoutTheme'
import { LoadoutNameField, LoadoutNoteField, Panel } from './LoadoutWidgets'
import { NdPanel } from './LoadoutPilotColumn'
import { PasteCodeButton, ShelfButton } from './LoadoutToolbar'
import { DamageWeaponRow } from './DamageWeaponRow'
import type { DamageCalc } from './useDamageCalc'
import type { LoadoutController } from './useLoadoutController'

/**
 * 中欄：槽位圖，兩個模式共用。兩欄／單欄版把機師卡疊在它上面，傷害模式換成 `lead`（同 `LoadoutPilotColumn`）。
 * `calc`：傷害模式才傳，每把武器下方會多一條自己的傷害。`rigRef`＝「裝備與模組」那一塊，手機從傷害模式回來換裝備時捲到這裡。
 */
export function LoadoutRigColumn({ c, bp, isMobile, lead, calc, rigRef }: { c: LoadoutController; bp: LayoutBreakpoint; isMobile: boolean; lead?: ReactNode; calc?: DamageCalc; rigRef?: Ref<HTMLElement> }) {
  const {
    ctx, data, world, state, send, setKeys, activeKey, budget, previewBudget, lockedForms, lockedCards,
    effectivePicker, setPicker, hovered, hoverSegment, openSlot, clearSlot, openComponents, openModule, openModulePos,
    skillMap, skillsLoading, exSkillId, exSkill, openSkillIndex, openSkillSlot, trainings, openTraining, openTrainingSlot, applyCode,
  } = c
  /** 這一格的傷害；`form`＝形態自帶武裝的形態名 */
  const damageRow = (ref: WeaponSlotRef, narrow: boolean, form?: string) => {
    const weapon = calc?.weaponAt(ref, form)
    return calc && weapon && <DamageWeaponRow weapon={weapon} calc={calc} narrow={narrow} />
  }
  /** 形態自帶、但那個形態沒有卡片的武裝（曜的巡航形態）：算得出傷害，槽位圖上卻沒有地方放 */
  const cardless = (calc?.weapons ?? []).filter((w) => w.form && !lockedCards.some(({ form }) => form.name === w.form))
  return (
    <div className="space-y-3 min-w-0">
      {/* 窄版的方案名稱：自 sticky 抬頭移下來，貼著機師卡 —— 「這套是誰的、叫什麼」是同一件事 */}
      {bp === 'narrow' && (
        <div className="flex items-stretch gap-1.5">
          <LoadoutNameField
            value={state.draft.name}
            disabled={!ctx.mech}
            onChange={(name) => send({ type: 'setName', name })}
            full
          />
          <PasteCodeButton c={c} bp={bp} />
          <ShelfButton c={c} />
        </div>
      )}
      {bp !== 'wide' && (lead ?? (
        <PilotIdentityCard
          pilot={ctx.pilot}
          onChange={() => setPicker({ kind: 'pilot' })}
          compact={bp === 'narrow'}
        />
      ))}
      {/* ⚠ 窄版的天賦條只留縮圖不留名稱（`compact`）：這一欄同時是槽位圖那一欄，
          四個天賦名一路排下來會把槽位圖推出首屏。 */}
      {bp !== 'wide' && (
        <PilotTalentStrip
          ctx={ctx}
          skillMap={skillMap}
          loading={skillsLoading}
          compact={bp === 'narrow'}
          potential={state.draft.potential}
          onPotentialChange={(potential) => send({ type: 'setPotential', potential })}
          onEquipWeapon={(ref, weaponId) => send({ type: 'equipWeapon', ref, weaponId })}
        />
      )}
      {/* ⚠ 抬頭與機師卡的「更換機師」對稱：兩個主要選擇都在**自己的區塊裡**
          各有一顆換裝鍵，而不是只有機師有、機甲得回頂上的 HUD 找（PLAN-052-I 驗收） */}
      <Panel
        ref={rigRef}
        // ⚠ 不叫「槽位」（使用者要求 2026-08-28）：這張面板從 052-G 起就同時裝著
        //   武器槽位圖與四部位模組卡，而「槽位」只講到了上半部 —— 找模組的人
        //   會略過這個抬頭。抬頭要蓋住裡面實際有的兩件事。
        title="裝備與模組"
        // ⚠ 分頁列掛在**這裡**，不在 sticky 抬頭裡（使用者回饋 2026-08-28：
        //   「這邊有點不顯眼，我找了一陣子才找到形態切換的操作」）。
        //   原本的擺法是為了讓分頁與正下方的重量／出力條一起 sticky，
        //   但那一排混在機師／機甲／方案名稱那幾顆同色卡片之間，看起來像又一個欄位。
        //   面板抬頭是「這一套裝了什麼」的標題列 —— 分頁換的正是那個「這一套」，
        //   而且它就在槽位圖正上方，切完之後眼睛不用移動。
        //   代價（sticky 的數字失去歸屬）由 OutputBar 的 formName 標籤補上。
        titleExtra={(ctx.mech || setKeys.length > 1) ? (
          <span className="flex items-center gap-2 flex-wrap min-w-0">
            {ctx.mech && (
              <>
                {/* ⚠ 印的是**軀幹那台**（`identityMech`，使用者要求 2026-08-29）：
                    混搭之後「這是哪一台」由軀幹決定，中間的立繪也跟著它換。 */}
                <span className={`${HUD.bodyStrong} text-text-primary truncate`}>
                  {(ctx.identityMech ?? ctx.mech).name}
                </span>
                {/* ⚠ 裝甲徽章一律取**基底**：混搭不能跨裝甲類型（總綱決策七）⇒ 兩者必然相同，
                    而這一格回答的是「這套配裝屬於哪個裝甲級距」，那是基底的屬性。 */}
                <span className={`hud-cut-sm inline-flex items-center gap-1 shrink-0 px-1.5 py-0.5 text-[11px] font-bold border border-current/40 bg-bg-dark/70 ${
                  mechWeightClassOf(ctx.mech.armorType)?.text ?? 'text-text-secondary'
                }`}>
                  <MechTypeIcon type={ctx.mech.armorType} decorative />
                  {mechWeightShort(ctx.mech.armorType)}
                </span>
                {/* ⚠ 兩者不同時**一定要把基底講出來**：右邊那顆「更換機甲」換的是基底，
                    不講的話它看起來像在換上面印的那台（＝軀幹來源）。 */}
                {ctx.identityMech && ctx.identityMech.id !== ctx.mech.id && (
                  <span className="text-[11px] text-text-dim shrink-0 whitespace-nowrap">
                    軀幹來源 · 基底 {ctx.mech.name}
                  </span>
                )}
              </>
            )}
            {setKeys.length > 1 && (
              <FormTabs
                setKeys={setKeys}
                activeKey={activeKey}
                forms={data.forms}
                sets={state.draft.sets}
                onSelect={(key) => send({ type: 'setActiveSet', key })}
                // 分頁列尾端的唯讀標記（C-1）。**不是分頁、不可點**——點進去什麼都不能改，
                // 那是一個假的互動。它只負責回答「官方形態頁上的第四格呢」，
                // 完整的說明在槽位圖下方那張 <LockedFormCard>。
                // 視覺上靠 052-I 已定的規則分辨：切角＝可互動，圓角＝唯讀。
                lockedForms={lockedForms}
              />
            )}
          </span>
        ) : undefined}
        action={{
          label: ctx.mech ? '更換機甲' : '選擇機甲',
          onClick: () => setPicker({ kind: 'mech' }),
          disabled: !ctx.pilot,
        }}
      >
        {ctx.mech ? (
          <LoadoutRig
            ctx={ctx}
            activeSlot={effectivePicker?.kind === 'weapon' ? slotKey(effectivePicker.ref) : null}
            preview={hovered
              ? { slot: hovered.slot, content: { ...hovered, remainingAfter: previewBudget?.remaining } }
              : null}
            flash={[...(state.notice?.flash ?? []), ...(hoverSegment ? [hoverSegment] : [])]}
            // 數值未公布的機甲（出力 0）不印「可用 N」——那個 N 是負的，
            // 印出來等於用一個算不出來的數字去嚇人
            available={budget.dataIncomplete ? undefined : budget.remaining}
            onOpenComponents={openComponents}
            // 升級走的就是 `equipWeapon`（同一格換一把）—— 取代、toast、[復原] 全部沿用既有那條
            onUpgrade={(ref, weaponId) => send({ type: 'equipWeapon', ref, weaponId })}
            onOpenModule={openModule}
            activeModule={openModulePos}
            compact={bp === 'narrow'}
            // 點武器一樣是開挑選器換裝；傷害模式同時改看這一把
            onOpenSlot={(ref) => {
              const occ = slotOccupant(ctx, ref)
              const weapon = occ.kind === 'weapon' ? calc?.weaponAt(occ.mount) : undefined
              if (weapon) calc?.pickWeapon(weapon.key)
              openSlot(ref)
            }}
            weaponFooter={calc && damageRow}
            onClearSlot={clearSlot}
            onApplyChassis={(sourceMechId) => send({ type: 'applyChassisOf', sourceMechId })}
          />
        ) : (
          <>
            <p className="text-[12px] text-text-dim leading-relaxed">
              選好機師與機甲之後，這裡會列出它全部的裝備槽位與模組接口。
            </p>
            {/* 走 `pending` 而不是直接 `loadDraft`：這個階段還沒載入武器與模組，
                reconcile 會把整套掃掉。`pending` 會先切到 equip 階段、資料齊了才套用，
                與開啟分享連結是同一條路。 */}
            {/* 手機不放這裡：還沒選機甲時，機甲選單會自動蓋住整頁（關掉也會再打開），
                放在頁面上永遠看不到 ⇒ 改放在選單最上方 */}
            {ctx.pilot && !isMobile && (
              <SiteLoadouts
                pilotId={ctx.pilot.id}
                title={<h3 className="text-[14px] font-bold text-text-primary">從現成配裝開始</h3>}
                onApply={applyCode}
                className="mt-4"
              />
            )}
          </>
        )}
        {/* ⏸ 「選擇背包」按鈕已移除（PLAN-052-G C-8，使用者裁決 2026-08-27）：
               它與槽位圖上的**背部**那一格是同一件事。背包在任何狀態下都是
               ≤2 次點擊可達 —— `openSlot()` 依現況決定開哪一邊（已裝背包 → 背包清單；
               否則 → 武器清單），而兩邊的挑選器抬頭都帶著「改選背包／改選背部武器」
               的切換鍵（`backAlt` / `BACK_WEAPON_ALT`）。
            ⚠ 代價是「背槽也能放背包」要點進去才發現。可接受的理由是那個發現點
               就在挑選器抬頭 —— 比一顆孤立在槽位圖外的按鈕更靠近使用情境。
               若日後要補回入口，該補的是**背部那一格的空態文案**，不是這顆按鈕。 */}
      </Panel>

      {/* ── 唯讀形態卡（PLAN-052-F C-1）──
          位置刻意在**槽位圖之後**：這一欄由上而下回答的是「這一套裝了什麼」，
          而這張卡回答的是同一個問題的第四個答案（那個玩家改不了的形態）。
          放在槽位圖之前會把主操作區推下去，而它是一張讀完就不會再看的參考卡。
          ⚠ gate 用 `lockedCards`（＝有分頁列才有卡），不是 `ctx.mech`：
            沒選機甲時它仍然該出現——「這個形態鎖哪三把」與機甲無關，
            而那正是玩家還在挑機甲時會想知道的事。 */}
      {lockedCards.map(({ form, ctx: lockedCtx }) => (
        <LockedFormCard key={form.id} form={form} ctx={lockedCtx} weaponFooter={calc && ((ref) => damageRow(ref, false, form.name))} />
      ))}

      {calc && cardless.length > 0 && (
        <Panel title={`${cardless[0].form}的武器`}>
          <ul className="space-y-1.5">
            {cardless.map((w) => (
              <li key={w.key} className="space-y-0.5">
                <p className={`${HUD.bodyStrong} text-text-primary`}>{w.name}</p>
                <DamageWeaponRow weapon={w} calc={calc} />
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {/* ── 攜帶技能（PLAN-052-L D-4，團隊回饋 3）──
          位置在**槽位圖之後、備註之前**。這一欄由上而下是「這一套裝了什麼」→
          「機師帶什麼上場」→「為什麼這樣配」→「它實際加了多少」。
          技能屬於第二個問題：它與武器一樣是「帶了什麼」，只是帶的是機師那一半。
          ⚠ 排在備註**之前**（備註是 C-4 定的「配完之後才問得出來的問題」），
            與匯出圖右欄的順序刻意不同 —— 圖上備註在最前面是因為那是分享者的話，
            而畫面上這一欄是操作區，操作在說明之前。
          ⚠ gate 用 `ctx.pilot` 而不是 `ctx.mech`：技能是**機師**的屬性，
            與 `ndLevels` 同一條（選機甲之前就該看得到、也該選得動）。 */}
      {ctx.pilot && (
        <Panel title="攜帶技能">
          <CarriedSkillRow
            pilot={ctx.pilot}
            skillMap={skillMap}
            loading={skillsLoading}
            carried={state.draft.skills?.carried ?? []}
            exId={exSkillId}
            exSkill={exSkill}
            activeIndex={openSkillIndex}
            onOpenSlot={openSkillSlot}
          />
        </Panel>
      )}

      {/* ── 科研特訓（PLAN-066 Phase C）── 機師特訓看職業、機甲特訓看裝甲類型，兩個都選了才開 */}
      {ctx.pilot && ctx.mech && (
        <Panel title="科研特訓">
          <TrainingGrid trainings={trainings} map={world.trainings} active={openTraining} onOpen={openTrainingSlot} />
        </Panel>
      )}

      {/* ── 方案備註（PLAN-052-L C-4）──
          位置在**槽位圖之後、效果兩欄之前**：這一欄由上而下是「這一套裝了什麼」→
          「為什麼這樣配」→「它實際加了多少」。備註屬於第二個問題，而那個問題
          只有在配完之後才問得出來。
          ⚠ 不放進 sticky 抬頭（方案名稱在那裡）：那是一條**兩行的輸入框**，
            常駐在抬頭等於長期佔掉一整列，而多數人不會填它。
          ⚠ gate 用 `ctx.mech`，與方案名稱同一條：沒選機甲時整套配裝還不存在，
            這時填備註只會在換機甲時變成一句對不上的話。 */}
      {ctx.mech && (
        <LoadoutNoteField
          value={state.draft.note}
          onChange={(note) => send({ type: 'setNote', note })}
        />
      )}

      {/* ── 效果兩欄（使用者要求 2026-08-27）──
          模組與武器各佔半邊，收合態是縮圖、展開態是細節（見 `Panel` 的 `preview`）。

          ⚠ 兩欄的高度**刻意不對齊**（`items-start`）：一邊展開一邊收合是常態，
            拉成等高會讓收合的那一欄長出一大塊空白。
          ⚠ 窄版改單欄：半個中欄在窄版只剩 ~170px，縮圖排不下一行。 */}
      {ctx.mech && (
        <div className={`grid gap-3 items-start ${bp === 'narrow' ? 'grid-cols-1' : 'grid-cols-2'}`}>
          <Panel title="模組效果" preview={<ModuleThumbStrip ctx={ctx} />}>
            <EquippedEffects ctx={ctx} />
          </Panel>
          <Panel
            title="武器技能"
            preview={<WeaponSkillStrip ctx={ctx} skillMap={skillMap} loading={skillsLoading} />}
          >
            <WeaponSkillPanel ctx={ctx} skillMap={skillMap} loading={skillsLoading} />
          </Panel>
        </div>
      )}

      {/* ⚠ 非三欄版時算力面板掛在槽位圖**下方**，不是機師卡下方（052-I D-1 驗收）：
          兩欄版的這一欄有 ~660px 寬，「目前生效」逐級列出來可以到十幾列，
          擺在上面等於要捲過一整螢幕的能力清單才看得到機甲。三欄版的左欄只有 340px、
          而且那一欄本來就沒有別的東西要爭位置，才維持設計畫布的「機師卡下方」。 */}
      {bp !== 'wide' && <NdPanel c={c} />}
    </div>
  )
}
