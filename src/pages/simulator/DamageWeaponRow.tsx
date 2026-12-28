import { SEG_OFF, SEG_ON } from '../../components/sim/segmentTone'
import { HUD } from '../../components/loadout/loadoutTheme'
import { figuresOf, fullResult, whyNoDamage, whyNoDamageShort } from '../../lib/sim/damageResult'
import type { DamageCalc, DamageWeapon } from './useDamageCalc'

const amount = (n: number): string => n.toLocaleString('zh-TW')

/**
 * 接在武器正下方的一條：這把的「開場」（填過戰況就是「目前」）與「疊滿」（PLAN-065-D C-4）。
 * 點它＝上方結果列改看這一把；要換武器仍然點武器本身。
 * 高度固定，重算時整張槽位圖才不會跳動。`narrow`＝這一格很窄，兩個數字改成上下排。
 */
export function DamageWeaponRow({ weapon, calc, narrow }: { weapon: DamageWeapon; calc: DamageCalc; narrow?: boolean }) {
  const { entries, focus, busy, pickWeapon } = calc
  const { damage, old = false } = entries.get(weapon.key) ?? {}
  const on = focus?.weaponKey === weapon.key
  const opening = figuresOf(damage?.opening)
  const full = figuresOf(damage && fullResult(damage))
  const none = damage && !damage.opening.L0 ? damage.opening : undefined
  const waiting = busy ? '…' : '—'
  const first = calc.situation.custom ? '目前' : '開場'
  const label = none ? `算不了，${whyNoDamage(none)}`
    : opening ? `${old ? '換之前的數字，' : ''}${first}約 ${amount(opening.total)}${full ? `，疊滿約 ${amount(full.total)}` : ''}`
    : busy ? '計算中' : '還沒有數字'
  const figure = (name: string, value: number | undefined, tone: string) => (
    <span className="flex items-center justify-between gap-1 whitespace-nowrap leading-[18px]">
      <span className="text-[11px] leading-[18px] text-text-dim">{name}</span>
      <span className={`${HUD.numSm} leading-[18px] ${value === undefined ? 'text-text-dim' : tone}`}>{value === undefined ? waiting : amount(value)}</span>
    </span>
  )
  return (
    <button
      type="button" aria-pressed={on} aria-label={`看${weapon.name}（${weapon.where}）的傷害：${label}`} title={label}
      onClick={() => pickWeapon(weapon.key)}
      className={`hud-cut-sm w-full border text-left leading-[18px] transition-colors cursor-pointer focus-visible:border-accent-orange ${on ? SEG_ON : SEG_OFF} ${narrow ? 'h-[44px] px-1.5' : 'h-[28px] px-2'}`}
    >
      {none ? <span className="block text-[12px] leading-[18px] text-text-dim">{whyNoDamageShort(none)}</span> : (
        <span className={`${narrow ? 'flex flex-col' : 'grid grid-cols-2 gap-x-3'} ${old ? 'opacity-60' : ''}`}>
          {figure(first, opening?.total, 'text-text-primary')}
          {figure('疊滿', full?.total, 'text-accent-orange')}
        </span>
      )}
    </button>
  )
}
