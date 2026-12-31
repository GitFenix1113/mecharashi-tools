import { useMemo, useState } from 'react'
import type { SimResultV1, SourceRef } from '../../lib/sim/contract'
import { buildLedger, byReason, effectNames, type LedgerRow } from '../../lib/sim/ledger'
import { currentText, switchLabels, type LabelOption } from '../../lib/sim/situation'
import { reasonText } from '../../lib/sim/sourceNames'

// ─── 效果去處（PLAN-065-E E-2；065-D B-2 起共用）────────────────────────────────────
//
// 每個來源一列：已計入、看戰況、未計入。改戰況在上面的「戰況」區，這裡只顯示目前採用的值，
// 而且是**算這次結果時**的值，不是改到一半的輸入。

interface Props extends LabelOption {
  result: SimResultV1
  /** 算這次結果時填的戰況 */
  values: Readonly<Record<string, string>>
  buffNames: ReadonlyMap<number, string>
  sourceText: (src: SourceRef) => string
}

export function SimEffectLedger({ result, values, buffNames, sourceText, sourceEffect, showCodes }: Props) {
  const groups = useMemo(() => buildLedger(result), [result])
  const labels = useMemo(() => switchLabels(result.switches, buffNames, sourceText, { showCodes, sourceEffect }), [result, buffNames, sourceText, showCodes, sourceEffect])
  const [onlyMissing, setOnlyMissing] = useState(false)
  const show = (r: LedgerRow) => !onlyMissing || r.notCounted.length > 0
  const names = (ids: readonly number[]) => effectNames(ids, buffNames, { showCodes })

  return (
    <div className="space-y-2">
      <label className="flex items-center gap-1 text-text-secondary">
        <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} />只看有未計入的
      </label>
      {groups.map((g) => {
        const rows = g.rows.filter(show)
        return rows.length > 0 && (
          <table key={g.title} className="w-full table-fixed">
            <thead className="text-text-dim">
              <tr>
                <th className="text-left font-normal w-[30%]">{g.title}</th><th className="text-left font-normal w-[18%]">已計入</th>
                <th className="text-left font-normal w-[24%]">看戰況</th><th className="text-left font-normal">未計入</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-border/40 align-top">
                  <td className="py-0.5 pr-2 text-text-primary break-words">{sourceText(r.src)}</td>
                  <td className="py-0.5 pr-2 text-accent-green break-words">{r.counted && (r.bufIds.length > 0 ? names(r.bufIds) : '✓')}</td>
                  <td className="py-0.5 pr-2 text-accent-cyan break-words">
                    {r.switches.map((s) => <div key={s.id}>{labels.get(s.id)}：{currentText(s, values[s.id])}</div>)}
                  </td>
                  <td className="py-0.5 text-accent-yellow break-words">
                    {byReason(r.notCounted).map((x) => (
                      <div key={x.reason}>{reasonText(x.reason, { showCodes })}{x.bufIds.length > 0 && <span className="text-text-dim ml-2">{names(x.bufIds)}</span>}</div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      })}
      <div className="text-text-dim">不影響這次攻擊的效果（防禦、移動、別種武器的…）引擎不會列出來。</div>
    </div>
  )
}
