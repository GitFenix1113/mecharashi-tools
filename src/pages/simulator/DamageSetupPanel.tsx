import type { ReactNode } from 'react'
import { FIELD, FIELD_BTN } from '../../components/sim/fieldTone'
import { SimAffixEditor } from '../../components/sim/SimAffixEditor'
import { SimChipEditor } from '../../components/sim/SimChipEditor'
import { SimPanelEditor } from '../../components/sim/SimPanelEditor'
import { SimSituationEditor } from '../../components/sim/SimSituationEditor'
import { SimSwitchList } from '../../components/sim/SimSwitchList'
import { chipTotals } from '../../lib/sim/chips'
import { DEFAULT_LUCK, LUCK_TEXT, type Luck } from '../../lib/sim/damageResult'
import { REFIT_MAX, type ChipInput } from '../../lib/sim/growthMemory'
import { parseSwitch, switchGroup } from '../../lib/sim/situation'
import { Panel } from './LoadoutWidgets'
import type { DamageCalc } from './useDamageCalc'
import type { DamageMode } from './useDamageMode'

// 傷害模式左欄最上面、原本放機師卡的位置（PLAN-065-D C-1、C-5）：養成假設，以及出手前的戰況。
// 戰況只列引擎對這套配裝問到的；不常動的（靠運氣、晶片、面板覆寫）收在「進階」。
// 填了什麼、引擎問了什麼怎麼對照，在 useDamageCalc。

const SELECT = `${FIELD} border-border`

/** 0…max 的階數選單，滿階在最前面 */
const steps = (max: number) => Array.from({ length: max + 1 }, (_, i) => max - i)

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return <label className="flex items-center justify-between gap-2 text-[13px] text-text-secondary">{label}{children}</label>
}

interface Props {
  damage: DamageMode
  calc: DamageCalc
  pilotId: string | undefined
  /** panel＝一直展開；collapsible＝先收合，只留一行摘要；bare＝不要外框與標題（手機的底部面板自己有） */
  layout: 'panel' | 'collapsible' | 'bare'
}

export function DamageSetupPanel({ damage, calc: { situation, panel, names, weapons, assumptions }, pilotId, layout }: Props) {
  const { growth, updateGrowth, luck, setLuck, setupOpen, setSetupOpen, advancedOpen, setAdvancedOpen } = damage
  const { view, update } = situation
  const chips = (pilotId && growth.chips[pilotId]) || {}
  const setChips = (next: ChipInput) => {
    if (!pilotId) return
    const others = Object.entries(growth.chips).filter(([id]) => id !== pilotId)
    updateGrowth({ chips: Object.fromEntries(Object.keys(next).length > 0 ? [...others, [pilotId, next]] : others) })
  }

  const chances = view.asked.filter((s) => switchGroup(s) === 'luck')
  const advanced = [
    ...(luck !== DEFAULT_LUCK ? [`靠運氣的${LUCK_TEXT[luck]}`] : chances.some((s) => parseSwitch(s, view.values[s.id]) != null) ? ['有指定靠運氣的'] : []),
    ...(chipTotals(chips) ? ['晶片'] : []),
    ...(Object.values(panel.values).some((v) => v.trim() !== '') ? ['面板覆寫'] : []),
  ]
  const filled = [
    ...(situation.filled > 0 ? [`戰況 ${situation.filled} 項`] : []),
    ...(view.allies.length > 0 ? [`隊友效果 ${view.allies.length} 種`] : []),
  ]

  const body = (
    <>
      <Row label="科研">
        <select className={SELECT} value={growth.research} onChange={(e) => updateGrowth({ research: e.target.value === 'none' ? 'none' : 'full' })}>
          <option value="full">全滿</option>
          <option value="none">無</option>
        </select>
      </Row>
      <Row label="一般改裝">
        <select className={SELECT} value={growth.refit.normal} onChange={(e) => updateGrowth({ refit: { ...growth.refit, normal: Number(e.target.value) } })}>
          {steps(REFIT_MAX.normal).map((n) => <option key={n} value={n}>{n} 階</option>)}
        </select>
      </Row>
      <Row label="進階改裝">
        <select className={SELECT} value={growth.refit.advanced} onChange={(e) => updateGrowth({ refit: { ...growth.refit, advanced: Number(e.target.value) } })}>
          {steps(REFIT_MAX.advanced).map((n) => <option key={n} value={n}>{n} 階</option>)}
        </select>
      </Row>
      <SimAffixEditor
        weapons={weapons.flatMap((w) => (w.affix ? [{ ...w.affix, name: `${w.name}（${w.where}）` }] : []))}
        advanced={growth.refit.advanced} value={growth.affixes} onChange={(affixes) => updateGrowth({ affixes })}
      />

      <div className="border-t border-border-subtle pt-2 space-y-2">
        <p className="text-[12px] text-text-dim leading-relaxed">
          出手前的狀態，只列這套配裝用得到的。都不填就是「開場」；「疊滿」是能疊的層數與狀態全部到上限，不看你填幾層。
        </p>
        <SimSituationEditor
          value={view} onChange={update} onFill={situation.fillAll} hp={situation.hp} groups={['num', 'act', 'self', 'target']}
          {...names} note={situation.note}
          emptyText="選好目標、算過一次之後，這裡會列出要填的層數、距離與狀態。"
          allyHint="加了之後數字沒變，就是對目前這把武器沒有作用。"
        />
      </div>

      <details className="border-t border-border-subtle pt-2" open={advancedOpen} onToggle={(e) => setAdvancedOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer text-[13px] text-text-secondary">
          進階{advanced.length > 0 && <span className="ml-2 text-[12px] text-accent-cyan">{advanced.join('、')}</span>}
        </summary>
        <div className="@container mt-2 space-y-3 text-[12px] text-text-secondary">
          <div className="space-y-1.5">
            <Row label="靠運氣的效果">
              <select className={SELECT} value={luck} onChange={(e) => setLuck(e.target.value as Luck)}>
                {(Object.keys(LUCK_TEXT) as Luck[]).map((k) => <option key={k} value={k}>{LUCK_TEXT[k]}</option>)}
              </select>
            </Row>
            {chances.length > 0
              ? <><p className="text-[11px] text-text-dim">也可以逐項指定，有指定的以指定的為準：</p><SimSwitchList value={view} onChange={update} groups={['luck']} {...names} note={situation.note} /></>
              : <p className="text-[11px] text-text-dim">這套配裝目前沒有算得到的靠運氣效果。</p>}
          </div>
          {pilotId && <SimChipEditor key={pilotId} value={chips} onChange={setChips} />}
          <SimPanelEditor
            value={panel.values} onChange={panel.update} weapons={weapons.map((w) => ({ key: w.key, name: `${w.name}（${w.where}）` }))} engine={panel.engine}
            note={<>
              <p className="text-text-dim">只對目前這套配裝有效；換裝備或改養成之後會停用。</p>
              {panel.paused && (
                <p className="text-accent-yellow">
                  填的時候是另一套配裝，目前沒有算進去。
                  <button type="button" className={`${FIELD_BTN} ml-2`} onClick={() => panel.update(panel.values)}>照樣套用</button>
                </p>
              )}
              {panel.adjusted && <p className="text-accent-yellow">有數字和算出來的差太多，或不是整數，已經調整過再算。</p>}
            </>}
          />
        </div>
      </details>

      <p className="text-[11px] text-text-dim leading-relaxed">科研、改裝、隨機詞條與晶片只記在這個瀏覽器；戰況重新整理就會清掉。都不會跟著分享連結。</p>
    </>
  )
  if (layout === 'bare') return <div className="space-y-2.5">{body}</div>
  return (
    <Panel
      title="戰況與養成" expanded={[setupOpen, setSetupOpen]}
      preview={layout === 'collapsible' ? <p className="text-[12px] text-text-dim">{assumptions}{filled.length > 0 ? `已填${filled.join('、')}。` : '還沒有填戰況。'}</p> : undefined}
    >
      {body}
    </Panel>
  )
}
