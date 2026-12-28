import { AFFIX_SLOTS, affixEntries, affixOptions, affixValue, type AffixInput, type AffixKey, type AffixPick } from '../../lib/sim/weaponAffixes'
import { FIELD, fieldBorder } from './fieldTone'

// ─── 武器隨機詞條的輸入（PLAN-065-E）────────────────────────────────────────────
//
// 進階改裝抽到的詞條每個人不一樣，遊戲的武器卡面數字也不含它，所以預設不計、由玩家照遊戲畫面填。
// 依武器記住：同一把武器換到別套配裝還在。

export interface AffixWeapon {
  /** 記在哪一把底下（WeaponKeyEntry.affixKey） */
  key: string
  name: string
  kind: string
}

interface Props {
  weapons: readonly AffixWeapon[]
  /** 進階改裝幾階；決定詞條等級與抽值範圍 */
  advanced: number
  value: Readonly<Record<string, AffixInput>>
  onChange: (next: Record<string, AffixInput>) => void
}

export function SimAffixEditor({ weapons, advanced, value, onChange }: Props) {
  if (weapons.length === 0) return null
  const count = weapons.reduce((n, w) => n + affixEntries(w.kind, advanced, value[w.key]).length, 0)

  const set = (weapon: string, next: AffixPick[]) => {
    const others = Object.entries(value).filter(([k]) => k !== weapon)
    onChange(Object.fromEntries(next.length > 0 ? [...others, [weapon, next]] : others))
  }

  return (
    <details>
      <summary className="cursor-pointer text-[12px] text-text-secondary">
        武器隨機詞條（留空＝不計）
        {count > 0 ? <span className="text-accent-cyan ml-2">已填 {count} 條</span> : <span className="text-accent-yellow ml-2">未填</span>}
      </summary>
      <div className="mt-2 space-y-2.5 text-[12px] text-text-secondary">
        {advanced === 0
          ? <p className="text-text-dim">進階改裝 0 階時沒有隨機詞條。</p>
          : <p className="text-text-dim">進階改裝時抽到的兩條，照遊戲「武器改裝」頁填。武器卡面的攻擊力不含它們。</p>}
        {advanced > 0 && weapons.map((w) => {
          const options = affixOptions(w.kind, advanced)
          const picks = value[w.key] ?? []
          return (
            <div key={w.key} className="space-y-1.5">
              <span className="block text-text-dim">{w.name}</span>
              {Array.from({ length: Math.min(AFFIX_SLOTS, picks.length + 1) }, (_, i) => {
                const pick = picks[i] as AffixPick | undefined
                const option = options.find((o) => o.key === pick?.key)
                const bad = !!pick && !!option && affixValue(pick.value, option) === undefined
                const taken = (key: AffixKey) => picks.some((p, j) => j !== i && p.key === key)
                return (
                  <div key={i}>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={pick?.key ?? ''} aria-label={`${w.name}的第 ${i + 1} 條詞條`}
                        className={`${FIELD} border-border min-w-0 flex-1`}
                        onChange={(e) => {
                          const key = e.target.value as AffixKey | ''
                          // 換一條詞條時範圍不同，舊的數值不能留
                          set(w.key, key === '' ? picks.filter((_, j) => j !== i) : [...picks.slice(0, i), { key, value: '' }, ...picks.slice(i + 1)])
                        }}
                      >
                        <option value="">沒有填</option>
                        {options.filter((o) => !taken(o.key)).map((o) => <option key={o.key} value={o.key}>{o.name}</option>)}
                      </select>
                      {pick && option && (
                        <input
                          inputMode="numeric" value={pick.value} aria-invalid={bad} aria-label={`${option.name}抽到的數值`}
                          placeholder={`${option.min}～${option.max}`}
                          onChange={(e) => set(w.key, picks.map((p, j) => (j === i ? { ...p, value: e.target.value.slice(0, 6) } : p)))}
                          className={`${FIELD} w-20 shrink-0 ${fieldBorder(bad)}`}
                        />
                      )}
                    </div>
                    {pick && option && (
                      <p className={`mt-0.5 text-[11px] ${bad ? 'text-accent-red' : 'text-text-dim'}`}>
                        {bad ? `要填 ${option.min}～${option.max} 的整數，這一條沒有算進去` : `${option.effect}${pick.value.trim() === '' ? '；填了數值才會算' : ''}`}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </details>
  )
}
