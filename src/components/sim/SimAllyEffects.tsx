import {
  ALLY_EFFECTS, declaredKey, findPick, newPick, pickLayers, withLevel,
  type AllyPick,
} from '../../lib/sim/allyEffects'
import type { AskedSwitch } from '../../lib/sim/situation'
import { FIELD, fieldBorder } from './fieldTone'

// ─── 隊友效果（PLAN-065-E E-1；065-D B-2 起共用）────────────────────────────────────
//
// 引擎只知道這套配裝，不知道隊友是誰，所以隊友給的要自己選。只列常用的（allyEffects.ts），後端也只收這些。
// 同一種只能加一次；選了就是「出手前已經在身上」。

interface Props {
  picks: readonly AllyPick[]
  onChange: (next: AllyPick[]) => void
  /** 引擎這次問到的開關：同一個效果自己也掛得上時，提醒以這裡為準 */
  asked: readonly AskedSwitch[]
  buffTexts: ReadonlyMap<number, string>
  /** 加了之後要去哪裡看有沒有作用 */
  hint?: string
}

const SIDES = [
  { side: 'atk', title: '隊友給自己的' },
  { side: 'def', title: '隊友掛在目標身上的' },
] as const

export function SimAllyEffects({
  picks, onChange, asked, buffTexts,
  hint = '加了之後在效果去處找不到，就是對那個動作沒有作用；自己也掛得上的，會列在原本那件裝備底下。',
}: Props) {
  const replace = (next: AllyPick) => onChange(picks.map((p) => (p.key === next.key ? next : p)))

  const row = (p: AllyPick) => {
    const found = findPick(p)
    if (!found) return null
    const { effect, level } = found
    const bad = pickLayers(p) === undefined
    const text = buffTexts.get(level.id)
    return (
      <div key={p.key} className="flex items-start gap-2">
        <div className="min-w-0 flex-1 leading-snug">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-text-primary">{effect.name}</span>
            {effect.levels.length > 1 && (
              <select value={level.id} aria-label={`${effect.name}的等級`} onChange={(e) => replace(withLevel(p, Number(e.target.value)))} className={`${FIELD} ${fieldBorder(false)}`}>
                {effect.levels.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            )}
            {level.max !== undefined && (
              <label className="flex items-center gap-1">
                <input
                  inputMode="numeric" value={p.layers} aria-label={`${effect.name}的層數`} aria-invalid={bad}
                  onChange={(e) => replace({ ...p, layers: e.target.value })}
                  className={`${FIELD} w-12 ${fieldBorder(bad)}`}
                />層<span className="text-text-dim">1–{level.max}</span>
              </label>
            )}
          </div>
          {bad && <div className="text-[11px] text-accent-red">要填 1–{level.max} 的整數，這一項沒有算進去</div>}
          {text && <div className="text-[11px] text-text-secondary">{text}</div>}
          <div className="text-[11px] text-text-dim">常見來源：{effect.from}</div>
          {asked.some((s) => s.id === declaredKey(effect.side, level.id)) && (
            <div className="text-[11px] text-accent-yellow">這套配裝自己也掛得上：兩邊都有時以這裡為準。</div>
          )}
        </div>
        <button type="button" aria-label={`移除${effect.name}`} onClick={() => onChange(picks.filter((x) => x.key !== p.key))} className="px-2 py-1 text-text-dim hover:text-accent-red cursor-pointer">✕</button>
      </div>
    )
  }

  const free = ALLY_EFFECTS.filter((e) => !picks.some((p) => p.key === e.key))
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-text-dim">隊友效果</span>
        <select
          value="" aria-label="加入隊友效果" disabled={free.length === 0}
          onChange={(e) => {
            const effect = free.find((x) => x.key === e.target.value)
            if (effect) onChange([...picks, newPick(effect)])
          }}
          className={`${FIELD} ${fieldBorder(false)}`}
        >
          <option value="">＋ 加入…</option>
          {SIDES.map(({ side, title }) => (
            <optgroup key={side} label={title}>
              {free.filter((e) => e.side === side).map((e) => <option key={e.key} value={e.key}>{e.name}</option>)}
            </optgroup>
          ))}
        </select>
        <span className="text-[11px] text-text-dim">只列常用的。{hint}</span>
      </div>
      <div className="grid gap-x-6 gap-y-3 @min-[760px]:grid-cols-2">
        {SIDES.map(({ side, title }) => {
          const list = picks.filter((p) => findPick(p)?.effect.side === side)
          return list.length > 0 && (
            <div key={side} className="space-y-1.5 min-w-0">
              <div className="text-text-dim">{title}</div>
              {list.map(row)}
            </div>
          )
        })}
      </div>
    </div>
  )
}
