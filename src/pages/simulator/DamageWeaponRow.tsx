import { SEG_OFF, SEG_ON } from '../../components/sim/segmentTone'
import { HUD } from '../../components/loadout/loadoutTheme'
import { figuresOf, fullResult, whyNoDamage, whyNoDamageShort } from '../../lib/sim/damageResult'
import type { DamageCalc, DamageWeapon } from './useDamageCalc'

const amount = (n: number): string => n.toLocaleString('zh-TW')

/** 一把武器的「開場」（填過戰況就是「目前」）與「疊滿」，加上給提示與螢幕閱讀器的整句說明 */
function weaponNumbers(weapon: DamageWeapon, { entries, busy, situation }: DamageCalc) {
  const { damage, old = false } = entries.get(weapon.key) ?? {}
  const opening = figuresOf(damage?.opening)?.total
  const full = figuresOf(damage && fullResult(damage))?.total
  const none = damage && !damage.opening.L0 ? damage.opening : undefined
  const first = situation.custom ? '目前' : '開場'
  const label = none ? `算不了，${whyNoDamage(none)}`
    : opening !== undefined ? `${old ? '換之前的數字，' : ''}${first}約 ${amount(opening)}${full !== undefined ? `，疊滿約 ${amount(full)}` : ''}`
    : busy ? '計算中' : '還沒有數字'
  return { opening, full, none, old, first, label, waiting: busy ? '…' : '—' }
}

/** 兩個數字並排；`className` 決定怎麼排 */
function Numbers({ of: { opening, full, none, old, first, waiting }, className }: { of: ReturnType<typeof weaponNumbers>; className: string }) {
  if (none) return <span className="block text-[12px] leading-[18px] text-text-dim">{whyNoDamageShort(none)}</span>
  const figure = (name: string, value: number | undefined, tone: string) => (
    <span className="flex items-center justify-between gap-1 whitespace-nowrap leading-[18px]">
      <span className="text-[11px] leading-[18px] text-text-dim">{name}</span>
      <span className={`${HUD.numSm} leading-[18px] ${value === undefined ? 'text-text-dim' : tone}`}>{value === undefined ? waiting : amount(value)}</span>
    </span>
  )
  return (
    <span className={`${className} ${old ? 'opacity-60' : ''}`}>
      {figure(first, opening, 'text-text-primary')}
      {figure('疊滿', full, 'text-accent-orange')}
    </span>
  )
}

/**
 * 接在武器正下方的一條：這把的「開場」與「疊滿」（PLAN-065-D C-4）。
 * 點它＝上方結果列改看這一把；要換武器仍然點武器本身。
 * 高度固定，重算時整張槽位圖才不會跳動。`narrow`＝這一格很窄，兩個數字改成上下排。
 * `named`＝沒有接在武器下面（手機版的武器清單），自己寫出是哪一把。
 */
export function DamageWeaponRow({ weapon, calc, narrow, named }: { weapon: DamageWeapon; calc: DamageCalc; narrow?: boolean; named?: boolean }) {
  const { focus, pickWeapon } = calc
  const on = focus?.weaponKey === weapon.key
  const numbers = weaponNumbers(weapon, calc)
  return (
    <button
      type="button" aria-pressed={on} aria-label={`看${weapon.name}（${weapon.where}）的傷害：${numbers.label}`} title={numbers.label}
      onClick={() => pickWeapon(weapon.key)}
      className={`hud-cut-sm w-full border text-left leading-[18px] transition-colors cursor-pointer focus-visible:border-accent-orange ${on ? SEG_ON : SEG_OFF} ${
        named ? 'h-[84px] px-2.5' : narrow ? 'h-[44px] px-1.5' : 'h-[28px] px-2'}`}
    >
      {named && (
        <>
          <span className={`block truncate text-[13px] font-bold ${on ? 'text-accent-orange' : 'text-text-primary'}`}>{weapon.name}</span>
          <span className="block truncate text-[11px] text-text-dim">{weapon.where}</span>
        </>
      )}
      <Numbers of={numbers} className={narrow || named ? 'flex flex-col' : 'grid grid-cols-2 gap-x-3'} />
    </button>
  )
}

/** 收成一行的結果：目前看的那把與兩個數字。手機版捲下去、或開著底部面板時用 */
export function DamageLine({ calc }: { calc: DamageCalc }) {
  const weapon = calc.weapons.find((w) => w.key === calc.focus?.weaponKey)
  if (!weapon) return <span className="text-[12px] text-text-dim">{calc.problem ?? '還沒有可以算的武器。'}</span>
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-text-primary">{weapon.name}</span>
      <Numbers of={weaponNumbers(weapon, calc)} className="flex shrink-0 gap-3" />
    </span>
  )
}
