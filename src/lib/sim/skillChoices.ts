// ─── 出手方式清單（PLAN-065-D C-4）──────────────────────────────────────────────
//
// 一般攻擊、配裝帶著的指令技能與 EX 技能、天賦或神經驅動給的指令、協力攻擊與反擊，排成一份。
// 效果給的指令後端只回編號，查不到名稱的先不列（名稱見 sourceNames.ts），不把編號寫給玩家看。
//
// 純函式，可單測（npm test）。

import type { GameId } from './contract.ts'
import { REACTIONS, STAGE_TEXT } from './damageResult.ts'
import type { CommandSkillEntry } from './requestBuilder.ts'
import type { WeaponAction } from './weaponDamage.ts'

export interface DamageSkill {
  id: WeaponAction['skill']
  name: string
  /** 已經知道拿哪把武器都不能用時的原因代碼 */
  blocked?: string
}

export interface SkillChoiceInput {
  /** 配裝帶著的 */
  carried: readonly CommandSkillEntry[]
  /** 效果給的 */
  granted: readonly GameId[]
  nameOf: (id: GameId) => string | undefined
  blocked: ReadonlyMap<WeaponAction['skill'], string>
  /** 後端會不會算協力與反擊 */
  reactions: boolean
}

export function skillChoices({ carried, granted, nameOf, blocked, reactions }: SkillChoiceInput): DamageSkill[] {
  const all = [...carried, ...granted.flatMap((id) => { const name = nameOf(id); return name === undefined ? [] : [{ id, name }] })]
  // 站上一個技能可能對到兩個官方編號，其中只有一個是這位機師的；先用第一個，後端說不是他的就換下一個
  return [{ id: 'default', name: '一般攻擊' }, ...[...new Set(all.map((s) => s.name))].map((name): DamageSkill => {
    const same = all.filter((s) => s.name === name)
    const { id } = same.find((s) => blocked.get(s.id) !== 'skillNotOwned') ?? same[0]
    return { id, name, blocked: blocked.get(id) }
  }), ...(reactions ? REACTIONS.map((id): DamageSkill => ({ id, name: STAGE_TEXT[id] })) : [])]
}

/** 選過的現在是清單裡的哪一個：同名的換了編號也算同一個；已經不在清單裡就回到一般攻擊。 */
export function chosenSkill(choices: readonly DamageSkill[], picked: WeaponAction['skill'], { carried, nameOf }: Pick<SkillChoiceInput, 'carried' | 'nameOf'>): WeaponAction['skill'] {
  const name = typeof picked === 'number' ? carried.find((s) => s.id === picked)?.name ?? nameOf(picked) : undefined
  return choices.find((s) => (name === undefined ? s.id === picked : s.name === name))?.id ?? 'default'
}
