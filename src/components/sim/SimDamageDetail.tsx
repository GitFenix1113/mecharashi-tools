import { useMemo } from 'react'
import { HUD } from '../loadout/loadoutTheme'
import type { SimResultV1, SourceRef } from '../../lib/sim/contract'
import { damageDetail, rowCount, subtotals, type DetailTab } from '../../lib/sim/damageDetail'
import type { Stacks } from '../../lib/sim/weaponDamage'
import { Segments } from './Segments'

// ─── 給玩家看的傷害明細（PLAN-065-D C-6）───────────────────────────────────────────
//
// 和驗證台的 SimEffectLedger 是同一份資料、兩種看法：那邊一列看完一個來源的三種去處，要寬；
// 這裡放得進右欄與手機，一次看一種去處，原因用白話寫。

/** 各組小計；每個欄位一個結果，還沒算好的寫「…」。 */
export function SimSubtotals({ columns }: { columns: ReadonlyArray<{ label: string; result: SimResultV1 | undefined }> }) {
  const rows = subtotals(columns.map((c) => c.result))
  if (rows.length === 0) return null
  return (
    <table className="w-full text-[12px] leading-[22px]">
      <thead>
        <tr className="text-text-dim">
          <th scope="col" className="font-normal text-left">各組小計</th>
          {columns.map((c) => <th key={c.label} scope="col" className="pl-2 font-normal text-right whitespace-nowrap">{c.label}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className="border-t border-border/40">
            <th scope="row" className="font-normal text-left text-text-secondary">{r.label}</th>
            {r.cells.map((text, i) => (
              <td key={columns[i].label} className={`pl-2 text-right whitespace-nowrap ${text && /\d/.test(text) ? `${HUD.numSm} text-text-primary` : 'text-text-dim'}`}>{text ?? '…'}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const TABS: ReadonlyArray<{ key: DetailTab; label: string; tone: string; empty: string }> = [
  { key: 'counted', label: '已計入', tone: 'text-text-secondary', empty: '這次沒有算進任何效果。' },
  { key: 'asked', label: '看戰況', tone: 'text-accent-cyan', empty: '這次沒有要看戰況的效果。' },
  { key: 'missing', label: '未計入', tone: 'text-accent-yellow', empty: '會影響這次攻擊的效果都算進去了。' },
]

interface ListProps {
  result: SimResultV1
  /** 算這個結果時送出的戰況 */
  given: Stacks
  buffNames: ReadonlyMap<number, string>
  sourceText: (src: SourceRef) => string
  tab: DetailTab
  onTab: (tab: DetailTab) => void
}

/** 每件裝備、每個技能有沒有算進去，沒算的寫原因。 */
export function SimDetailList({ result, given, buffNames, sourceText, tab, onTab }: ListProps) {
  const detail = useMemo(() => damageDetail(result, given, { buffNames, sourceText }), [result, given, buffNames, sourceText])
  const { tone, empty } = TABS.find((t) => t.key === tab)!
  return (
    <div className="space-y-2">
      <Segments
        label="效果有沒有算進去"
        choices={TABS.map((t) => ({
          key: t.key, on: t.key === tab, onSelect: () => onTab(t.key),
          label: <>{t.label} <span className={HUD.numSm}>{rowCount(detail[t.key])}</span></>,
        }))}
      />
      {detail[tab].length === 0 && <p className="text-[12px] text-text-dim">{empty}</p>}
      {detail[tab].map((g) => (
        <section key={g.title}>
          <h3 className="text-[11px] leading-[20px] text-text-dim">{g.title}</h3>
          <ul className="text-[12px] leading-[18px]">
            {g.rows.map((r) => (
              <li key={r.name} className="border-t border-border/40 py-1 break-words">
                <div className="text-text-primary">{r.name}</div>
                {r.lines.map((l) => (
                  <div key={l.text} className={tone}>
                    {l.text}{l.effects && <span className="text-text-dim">（{l.effects}）</span>}
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
