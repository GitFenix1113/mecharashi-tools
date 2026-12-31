import { useMemo } from 'react'
import { HUD } from '../loadout/loadoutTheme'
import type { SimResultV1, SourceRef } from '../../lib/sim/contract'
import type { SourceEffect } from '../../lib/sim/sourceNames'
import { fixedRows, STAGE_TEXT, volleyRows } from '../../lib/sim/damageResult'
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

const percent = (n: number): string => `${Math.round(n * 100)}%`
const whole = (n: number): string => Math.round(n).toLocaleString('zh-TW')

/** 這次出手打了哪幾段：主攻擊（不只一份的再拆開）、連續攻擊、追擊，可不可以再攻擊，以及另外扣的固定傷害。只有一份主攻擊、沒有別的時不列。 */
export function SimStrikes({ result, sourceText, weaponName }: { result: SimResultV1; sourceText: (src: SourceRef) => string; weaponName: (key: string) => string | undefined }) {
  const { segments = [], again } = result.L0 ?? {}
  const fixed = fixedRows(result)
  if (segments.length < 2 && !again && fixed.length === 0 && (segments[0]?.volleys?.length ?? 0) < 2) return null
  const askable = result.switches.some((s) => s.id === 'broke' || s.id === 'kill')
  const line = 'border-t border-border/40 py-1 text-[12px] leading-[18px] break-words'
  return (
    <section aria-label="這次出手打了哪幾段">
      <h3 className="text-[12px] leading-[20px] text-text-dim">這次出手打了哪幾段</h3>
      <ul>
        {segments.map((s, i) => (
          <li key={i} className={line}>
            <div className="flex items-baseline justify-between gap-2 text-text-primary">
              <span>{STAGE_TEXT[s.stage] ?? s.stage}{s.weaponKey && <span className="text-text-dim">（{weaponName(s.weaponKey) ?? '另一把武器'}）</span>}</span>
              <span className={`${HUD.numSm} shrink-0`}>{whole(s.expected)}</span>
            </div>
            <div className="text-text-secondary">
              {s.occurProb < 1 && `${percent(s.occurProb)} 會發生・`}每下 {whole(s.perHitMean)} × {Math.round(s.hits * 10) / 10}・命中 {percent(s.hitRate)}・暴擊 {percent(s.critRate)}
            </div>
            {s.src && <div className="text-text-dim">來自{sourceText(s.src)}</div>}
            {volleyRows(s, weaponName).map((v, j) => (
              <div key={j} className="flex items-baseline justify-between gap-2 pl-3 text-text-dim">
                <span>{v.label}：{v.text}</span>
                <span className={`${HUD.numSm} shrink-0`}>{whole(v.expected)}</span>
              </div>
            ))}
          </li>
        ))}
        {again && (
          <li className={line}>
            <div className="flex items-baseline justify-between gap-2 text-text-primary">
              <span>再攻擊<span className="text-text-dim">（不在一次行動裡）</span></span>
              {again.mean !== undefined && <span className={`${HUD.numSm} shrink-0`}>{whole(again.mean)}</span>}
            </div>
            <div className="text-text-secondary">
              {again.occurProb === 0 ? `條件還沒成立${askable ? '；在戰況的「這次出手」填有沒有打壞部位、擊毀目標，成立時就會列出傷害' : ''}。` : `${again.occurProb < 1 ? `${percent(again.occurProb)} 會發生・` : ''}以同一招再打同一個目標計算`}
            </div>
            <div className="text-text-dim">來自{[...new Set(again.sources.map(sourceText))].join('、')}</div>
          </li>
        )}
        {fixed.map((f, i) => (
          <li key={`fixed${i}`} className={line}>
            <div className="flex items-baseline justify-between gap-2 text-text-primary">
              <span>固定傷害<span className="text-text-dim">（不含在上面的數字裡）</span></span>
              <span className={`${HUD.numSm} shrink-0`}>{whole(f.target)}</span>
            </div>
            <div className="text-text-secondary">{f.text}</div>
            {f.self !== undefined && (
              <div className="flex items-baseline justify-between gap-2 text-text-secondary">
                <span>自己也會扣</span>
                <span className={`${HUD.numSm} shrink-0`}>{whole(f.self)}</span>
              </div>
            )}
            <div className="text-text-dim">來自{sourceText(f.src)}</div>
          </li>
        ))}
      </ul>
    </section>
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
  sourceEffect: SourceEffect
  tab: DetailTab
  onTab: (tab: DetailTab) => void
}

/** 每件裝備、每個技能有沒有算進去，沒算的寫原因。 */
export function SimDetailList({ result, given, buffNames, sourceText, sourceEffect, tab, onTab }: ListProps) {
  const detail = useMemo(() => damageDetail(result, given, { buffNames, sourceText, sourceEffect }), [result, given, buffNames, sourceText, sourceEffect])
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
