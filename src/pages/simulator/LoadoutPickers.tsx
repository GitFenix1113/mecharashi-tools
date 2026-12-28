import { slotKey } from '../../types/slots'
import { WeaponEquipSlot } from '../../types/enums'
import { equipSetLabel } from '../../utils/forms'
import { slotLabel } from '../../utils/mechSlots'
import { loadoutBudget, mountRefFor } from '../../utils/loadoutRules'
import { OutputBar } from '../../components/loadout/OutputBar'
import { PickerShell } from '../../components/loadout/PickerShell'
import { SiteLoadouts } from '../../components/loadout/SiteLoadouts'
import {
  BACKPACK_FILTERS, MECH_FILTERS, PILOT_FILTERS, WEAPON_FILTERS,
  backAlt, backWeaponAlt, backpackRow, blockedReason, formWeaponHint, mechRow, pilotRow, pilotSwapNote, pilotWallHint, replaceNote, weaponRow,
} from './pickerConfig'
import type { LoadoutController } from './useLoadoutController'

/**
 * 四種挑選器（機師／機甲／武器／背包）。桌機放在右欄，手機一律走 BottomSheet
 * （`useSheet`，底部常駐預算列是必須不是加分）；兩邊只差有沒有 hover 預覽與機甲選單的現成配裝。
 */
export function LoadoutPickers({ c, useSheet }: { c: LoadoutController; useSheet: boolean }) {
  const {
    ctx, data, loading, send, resolve, effectivePicker, setPicker, closePicker, setHovered, setHoverSegment, applyCode,
    pilotEntries, mechEntries, weaponEntries, backpackEntries, budget, previewBudget, setKeys, activeKey,
  } = c

  // 挑選器底部的帳本列。⚠ 也要帶形態名：挑選器一開，面板抬頭那排分頁就被蓋掉了，
  // 而挑選器本身正是「這一格要裝什麼」的地方 —— 玩家最需要確定自己在配哪一套的時刻。
  const budgetLine = (
    <OutputBar
      budget={previewBudget ?? budget}
      compact
      onHoverSegment={setHoverSegment}
      formName={setKeys.length > 1 ? equipSetLabel(activeKey, data.forms) : null}
    />
  )

  return (
    <>
      {effectivePicker?.kind === 'pilot' && (
        <PickerShell
          open
          title="選擇機師"
          variant="pilotGrid"
          filters={PILOT_FILTERS}
          selectedId={ctx.pilot?.id}
          hint={pilotWallHint(ctx)}
          entries={pilotEntries}
          toRow={pilotRow}
          replaceNote={(p) => pilotSwapNote(ctx, p)}
          budgetLine={budgetLine}
          loading={loading}
          useSheet={useSheet}
          onPick={(p) => { send({ type: 'selectPilot', pilotId: p.id }); setPicker(null) }}
          onResolve={resolve}
          onClose={closePicker}
        />
      )}
      {effectivePicker?.kind === 'mech' && (
        <PickerShell
          open
          title="選擇機甲"
          variant="mechCard"
          filters={MECH_FILTERS}
          selectedId={ctx.mech?.id}
          entries={mechEntries}
          toRow={mechRow}
          budgetLine={budgetLine}
          loading={loading}
          useSheet={useSheet}
          // 手機的機甲選單會自動蓋住整頁，「從現成配裝開始」放頁面上看不到，所以放在選單最上方
          lead={useSheet ? ctx.pilot && !ctx.mech && (
            <SiteLoadouts
              pilotId={ctx.pilot.id}
              title={<span className="text-[14px] font-bold">從現成配裝開始</span>}
              onApply={applyCode}
              collapsible
            />
          ) : undefined}
          onPick={(m) => { send({ type: 'selectMech', mechId: m.id }); setPicker(null) }}
          onResolve={resolve}
          onClose={closePicker}
        />
      )}
      {effectivePicker?.kind === 'weapon' && (
        <PickerShell
          open
          title={`選擇 ${slotLabel(effectivePicker.ref)} 的武器`}
          filters={WEAPON_FILTERS}
          hint={formWeaponHint(ctx)}
          blockedReason={blockedReason(ctx, effectivePicker.ref)}
          entries={weaponEntries}
          toRow={weaponRow}
          remainingAfter={(w) => loadoutBudget(ctx, { add: { ref: mountRefFor(w, effectivePicker.ref), weight: w.weight, weaponId: w.id } }).remaining}
          replaceNote={(w) => replaceNote(ctx, effectivePicker.ref, w)}
          budgetLine={budgetLine}
          loading={loading}
          altAction={backAlt(effectivePicker.ref, () => setPicker({ kind: 'backpack' }))}
          useSheet={useSheet}
          onPick={(w) => send({ type: 'equipWeapon', ref: mountRefFor(w, effectivePicker.ref), weaponId: w.id })}
          onResolve={resolve}
          onHoverItem={useSheet ? undefined : (w) => setHovered(w ? { slot: slotKey(mountRefFor(w, effectivePicker.ref)), weight: w.weight, name: w.name, gameId: w.gameId, icon: w.icon, id: w.id } : null)}
          onClose={closePicker}
        />
      )}
      {effectivePicker?.kind === 'backpack' && (
        <PickerShell
          open
          title="選擇背包"
          filters={BACKPACK_FILTERS}
          blockedReason={blockedReason(ctx, { bank: 'main', slot: WeaponEquipSlot.BACK })}
          entries={backpackEntries}
          toRow={backpackRow}
          remainingAfter={(b) => loadoutBudget(ctx, { add: { ref: { bank: 'main', slot: WeaponEquipSlot.BACK }, weight: b.weight, backpackId: b.id } }).remaining}
          budgetLine={budgetLine}
          loading={loading}
          altAction={backWeaponAlt(() => setPicker({ kind: 'weapon', ref: { bank: 'main', slot: WeaponEquipSlot.BACK } }))}
          useSheet={useSheet}
          onPick={(b) => send({ type: 'equipBackpack', backpackId: b.id })}
          onResolve={resolve}
          onHoverItem={useSheet ? undefined : (b) => setHovered(b ? { slot: slotKey({ bank: 'main', slot: WeaponEquipSlot.BACK }), weight: b.weight, name: b.name, gameId: b.gameId, icon: b.icon, id: b.id, isBackpack: true } : null)}
          onClose={closePicker}
        />
      )}
    </>
  )
}
