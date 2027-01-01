// 機師管理 → 技能：變身指令與站方補充（2027-01-01）
//
// 變身指令（曜的巡航／機甲／恆態變構、海莉絲的粒子爆發）不在遊戲的技能頁上，也不佔技能格，
// 所以和上方的「持有技能」分開管。這裡只管「這位機師有哪些、怎麼排」；指令的名稱、說明、AP、圖示
// 在「技能管理」改。前台「與變構能有關的效果」由程式從現有引用列出，這裡沒有東西要填。
import type { ReactNode } from 'react'
import type { MechForm, Pilot, PilotSkillDoc } from '../../types'
import { RefPicker } from './RefPicker'

type Value = Pick<Pilot, 'formCommandIds' | 'formCommandNote' | 'formCommandNoteRefs'>

export function FormCommandsEditor({ value, onChange, skillMap, forms, rows, picker }: {
  value: Value
  onChange: (patch: Partial<Value>) => void
  skillMap: ReadonlyMap<string, PilotSkillDoc>
  /** 這位機師的形態；`null` ＝ 形態還沒載入，先不判斷 */
  forms: readonly MechForm[] | null
  /** 指令清單與挑選器由呼叫端畫：與「持有技能」共用同一組元件 */
  rows: ReactNode
  picker: ReactNode
}) {
  const ids = value.formCommandIds ?? []
  // 前台靠「指令正文引用到的資源型 BUFF」決定消耗什麼；一個引用都沒有時，整塊效果清單不會出現
  const noRefs = ids.length > 0 && !ids.some((id) =>
    Object.values(skillMap.get(id)?.descriptionRefs ?? {}).some((r) => r?.refType === 'buff'))

  return (
    <section className="mt-5 space-y-2.5 rounded-lg border border-accent-cyan/40 bg-accent-cyan/5 p-3">
      <div>
        <h4 className="text-sm font-bold text-accent-cyan">變身指令</h4>
        <p className="mt-1 text-[13px] leading-relaxed text-text-dim">
          戰鬥中切換形態用的指令，顯示在機師頁「形態」分頁最上面。沒有變身能力的機師留空。
          指令不算持有技能，不會進技能數量，也不會出現在模擬器的技能選單。
        </p>
      </div>

      {ids.length === 0 ? <p className="py-2 text-[13px] text-text-dim">尚未設定變身指令</p> : rows}
      {picker}

      {ids.length > 0 && forms?.length === 0 && (
        <p className="text-[13px] text-accent-yellow">
          ⚠ 這位機師還沒有形態，前台不會有「形態」分頁，指令也就看不到。請先到「機師形態」建立。
        </p>
      )}
      {noRefs && (
        <p className="text-[13px] text-accent-yellow">
          ⚠ 指令說明沒有連到任何 BUFF，前台列不出「與資源有關的效果」。請到「技能管理」替說明裡的 [變構能] 這類文字指定引用。
        </p>
      )}

      <label className="block">
        <span className="mb-1 block text-xs text-text-dim">站方補充（選填；官方文字沒寫、進遊戲才看得到的規則）</span>
        <textarea
          value={value.formCommandNote ?? ''}
          onChange={(e) => onChange({ formCommandNote: e.target.value || undefined })}
          className="input-field min-h-[80px] resize-y text-sm leading-relaxed"
          placeholder="例：行動結束時，[變構能]有 2 點以上才會跳出選單。"
        />
        <span className="mt-1 block text-[11px] text-text-dim">前台會標上「站方補充」，不會和官方文字混在一起。</span>
      </label>
      <RefPicker
        text={value.formCommandNote ?? ''}
        value={value.formCommandNoteRefs}
        onChange={(refs) => onChange({ formCommandNoteRefs: refs })}
        onCompileText={(tf, refs) => onChange({
          formCommandNote: tf(value.formCommandNote ?? '') || undefined,
          ...(refs ? { formCommandNoteRefs: refs } : {}),
        })}
      />
    </section>
  )
}
