import { Segments } from '../../components/sim/Segments'
import { SimDetailList, SimStrikes, SimSubtotals } from '../../components/sim/SimDamageDetail'
import { fullResult, whyNoDamage } from '../../lib/sim/damageResult'
import { Panel } from './LoadoutWidgets'
import type { DamageCalc } from './useDamageCalc'
import type { DamageMode } from './useDamageMode'

/**
 * 傷害模式右欄沒開挑選器或裝備面板時的內容（PLAN-065-D C-1、C-6），取代配裝模式的武器清單與部位表。
 * 說明上方結果列那兩個數字是怎麼來的：目前看的那把武器、目前的出手方式。
 * `bare`＝不要外框與標題（手機的底部面板自己有）。
 */
export function DamageDetailPanel({ calc, damage: mode, bare }: { calc: DamageCalc; damage: DamageMode; bare?: boolean }) {
  const { weapons, entries, focus, busy, skills, skill, names, situation } = calc
  const { detailTab, setDetailTab, detailFull, setDetailFull } = mode
  const weapon = weapons.find((w) => w.key === focus?.weaponKey)
  /** 兩把同名的要寫出位置才分得出來 */
  const nameOf = (key: string) => {
    const w = weapons.find((x) => x.key === key)
    return w && weapons.some((x) => x !== w && x.name === w.name) ? `${w.name}・${w.where}` : w?.name
  }
  const { damage, old = false } = (weapon && entries.get(weapon.key)) ?? {}
  const none = damage && !damage.opening.L0 ? whyNoDamage(damage.opening) : undefined
  const full = damage && fullResult(damage)
  const first = situation.custom ? '目前' : '開場'
  const shown = detailFull ? full : damage?.opening
  const body = (
    <>
      {!weapon && <p className="text-[12px] text-text-dim">還沒有可以算的武器。</p>}
      {weapon && (
        <p className="text-[12px] text-text-secondary">
          {weapon.name}（{weapon.where}）・{skills.find((s) => s.id === skill)?.name}
          {old && <span className="ml-1.5 px-1 rounded border border-border text-[11px] text-text-dim">換之前的</span>}
        </p>
      )}
      {weapon?.skipped && <p className="text-[12px] text-accent-red/85 leading-relaxed">{weapon.skipped.join('、')}在遊戲裡裝不上這把武器，沒有算進去。</p>}
      {!bare && weapons.length > 1 && <p className="text-[11px] text-text-dim">點武器下方的傷害數字，就會改看那一把。</p>}
      {weapon && !damage && <p className="text-[12px] text-text-dim">{busy ? '計算中…' : '選好目標，算出傷害後會列在這裡。'}</p>}
      {none && <p className="text-[12px] text-text-secondary">算不了：{none}</p>}
      {damage && !none && (
        <div className={`space-y-3 ${old ? 'opacity-60' : ''}`}>
          <div>
            <SimSubtotals columns={[{ label: first, result: damage.opening }, { label: '疊滿', result: full }]} />
            <p className="mt-1 text-[11px] text-text-dim leading-relaxed">同一類效果合起來有多少，看得出疊滿多在哪裡；只列主攻擊，不是完整算式。</p>
          </div>
          <div className="space-y-2">
            <Segments
              label="看哪一種戰況的效果"
              choices={[
                { key: 'opening', label: first, on: !detailFull, onSelect: () => setDetailFull(false) },
                { key: 'full', label: '疊滿', on: detailFull, onSelect: () => setDetailFull(true) },
              ]}
            />
            {shown && <SimStrikes result={shown} sourceText={names.sourceText} weaponName={nameOf} />}
            {shown
              ? <SimDetailList result={shown} given={(detailFull && damage.given.stacked) || damage.given.opening} {...names} tab={detailTab} onTab={setDetailTab} />
              : <p className="text-[12px] text-text-dim">{busy ? '疊滿還在計算…' : '疊滿還沒有算好。'}</p>}
            <p className="text-[11px] text-text-dim leading-relaxed">和這次攻擊無關的效果（防禦、移動、別種武器的…）不會列出來。</p>
          </div>
        </div>
      )}
    </>
  )
  return bare ? <div className="space-y-2">{body}</div> : <Panel title="傷害明細">{body}</Panel>
}
