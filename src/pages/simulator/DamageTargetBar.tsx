import { reactionNote, skillBlockText } from '../../lib/sim/damageResult'
import { simErrorText } from '../../lib/sim/simClient'
import { DAMAGE_DIFFICULTIES } from '../../lib/sim/target'
import { Segments } from '../../components/sim/Segments'
import { SimTargetPicker } from '../../components/sim/SimTargetPicker'
import { HUD, HUD_BTN, HUD_PANEL } from '../../components/loadout/loadoutTheme'
import { DamageResult } from './DamageResult'
import type { DamageCalc } from './useDamageCalc'
import type { DamageMode } from './useDamageMode'

// 傷害模式抬頭下方的一整列（PLAN-065-D C-1）：左邊打誰，右邊目前選的武器打多痛。
// 放在三欄外面：右欄開著挑選器換裝備時，數字也要看得到。
// 右邊的數字在 DamageResult（C-3）；各武器自己的數字在槽位圖的武器下方，見 DamageWeaponRow（C-4）。

export function DamageTargetBar({ damage, calc }: { damage: DamageMode; calc: DamageCalc }) {
  return (
    <section className={`${HUD_PANEL} mb-3 px-3.5 py-3 grid gap-x-6 gap-y-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]`}>
      <div className="min-w-0 space-y-1.5">
        <h2 className={`${HUD.labelCjk} text-text-dim`}>目標</h2>
        <DamageTargetFields damage={damage} />
      </div>
      <DamageReadout damage={damage} calc={calc} />
    </section>
  )
}

/** 選目標；手機版放在底部面板裡 */
export function DamageTargetFields({ damage: { selection, setSelection, catalog, catalogLoading, catalogError, target } }: { damage: DamageMode }) {
  return (
    <>
      <SimTargetPicker
        catalog={catalog}
        value={selection}
        onChange={setSelection}
        difficulties={DAMAGE_DIFFICULTIES}
        reason={catalogLoading || catalogError ? undefined : target.reason}
      />
      {catalogLoading && <p className="text-[12px] text-text-dim">載入首領資料中…</p>}
      {catalogError && <p className="text-[12px] text-accent-red">首領資料載入失敗：{catalogError.message}</p>}
    </>
  )
}

const estimated = <span className="px-1 rounded border border-border text-[11px] font-normal text-text-dim">推算</span>

/** 目前看的那把武器打多痛，以及用哪一招；手機版放在最上面，標題併進武器名那一行省一點高度 */
export function DamageReadout({ damage: { catalogLoading, target }, calc }: { damage: DamageMode; calc: DamageCalc }) {
  const { weapons, skills, pickSkill, entries, focus, busy, error, retry, problem, assumptions, usualText } = calc
  const weapon = weapons.find((w) => w.key === focus?.weaponKey)
  return (
    <div className="min-w-0 space-y-1.5" aria-busy={busy}>
      <h2 className={`${HUD.labelCjk} text-text-dim max-lg:sr-only`}>傷害 {estimated}</h2>
      {problem && <p className="text-[12px] text-text-dim">{problem}</p>}
      {!problem && !target.target && !catalogLoading && <p className="text-[12px] text-text-dim">還沒有選好目標。</p>}
      {!problem && target.target && weapon && (
        <>
          {/* 已知不能用的照樣可以點：手機看不到提示文字，點了才看得到原因。
              用刪除線標，不加字：按鈕一變寬，這一排在某些寬度會折成兩行，下面整個往下跳 */}
          {skills.length > 1 && (
            <Segments
              label="出手方式"
              choices={skills.map((s) => ({
                key: String(s.id),
                label: s.blocked ? <span className="opacity-60 line-through">{s.name}<span className="sr-only">（算不了）</span></span> : s.name,
                title: s.blocked && skillBlockText(s.blocked),
                on: s.id === focus?.skill,
                onSelect: () => pickSkill(s.id),
              }))}
            />
          )}
          <p className={`${HUD.bodyStrong} text-text-primary`}>
            {weapon.name}<span className="text-[12px] font-normal text-text-dim">（{weapon.where}）</span>
            <span className="ml-1 lg:hidden">{estimated}</span>
          </p>
          <DamageResult entry={entries.get(weapon.key)} busy={busy} assumptions={assumptions} usualText={usualText} note={reactionNote(focus?.skill, entries.get(weapon.key)?.damage?.opening)} custom={calc.situation.custom} />
        </>
      )}
      {error != null && (
        <p className="text-[12px] text-accent-red">
          {simErrorText(error)}
          <button type="button" onClick={retry} disabled={busy} className={`${HUD_BTN} ml-2 px-2 py-0.5 text-[12px]`}>再試一次</button>
        </p>
      )}
    </div>
  )
}
