import { useState } from 'react'
import { BUFF_TONE_BG } from '../../../utils/buffGlyph'
import { buffTotals, turnsText, type ActiveBuffs, type BuffTurns, type ReplayBuff } from '../../../lib/raidGuides'
import { StatusGlyph } from '../../icons/StatusGlyph'

// ─── 戰鬥中的效果（PLAN-069 G）──────────────────────────────────────────────
//
// 層數與剩餘回合都是「這一步做完之後」的狀態。會倒數的才有回合數，每一層可能各自倒數，所以寫成範圍。
// 圖示＋名稱一起列：遊戲裡「傷害提升」一類的效果共用同一張圖，只放圖示分不出是哪一個。
// 說明點了才在下方展開，不用浮窗——手機上也看得到，播放時換步會自動收起。

type Dict = Record<string, ReplayBuff>
/** delta：這一步增減的層數；沒有 ⇒ 只是列出目前有的 */
export interface BuffItem { id: string; count: number; delta?: true }
/** 一個單位在這一步之後的效果狀態 */
export interface HeldBuffs {
  /** 沒有 ＝ 還沒有紀錄 */
  active?: ActiveBuffs
  turns?: BuffTurns
  /** 疊層上限被別的效果提高的 */
  caps?: Record<string, number>
}

const TONE_ORDER = { buff: 0, heal: 1, special: 2, debuff: 3 } as const
const orderOf = (b: ReplayBuff) => TONE_ORDER[b.tone ?? 'special']

export function BuffChips({ items, dict, held }: { items: BuffItem[]; dict: Dict; held: HeldBuffs }) {
  const [open, setOpen] = useState<string | null>(null)
  const shown = items.filter((x) => dict[x.id] && !dict[x.id].hidden)
  const picked = shown.find((x) => `${x.id}${Math.sign(x.count)}` === open)
  const b = picked && dict[picked.id]
  const now = (id: string) => ({ total: held.active?.[id] ?? 0, turns: held.active?.[id] ? held.turns?.[id] : undefined })
  return (
    <>
      <span className="flex flex-wrap gap-1">
        {shown.map(({ id, count, delta }) => {
          const x = dict[id], key = `${id}${Math.sign(count)}`, lost = !!delta && count < 0, n = Math.abs(count), { total, turns } = now(id)
          return (
            <button
              key={key} type="button" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded border px-1.5 py-0.5 text-left text-[12.5px] leading-tight transition-colors cursor-pointer sm:min-h-7 ${
                open === key ? 'border-accent-orange bg-accent-orange/10 text-text-primary' : 'border-border bg-bg-card text-text-primary hover:border-text-secondary'
              }`}
            >
              {delta && <span className={`font-bold ${lost ? 'text-accent-red' : 'text-accent-green'}`}>{lost ? '失去' : '獲得'}</span>}
              <StatusGlyph icon={x.icon} name="" title={x.name} backgroundClass={BUFF_TONE_BG[x.tone ?? 'special']} size="sm" className={lost ? 'opacity-55' : ''} />
              <span className={lost ? 'text-text-secondary line-through decoration-text-dim' : ''}>{x.name}</span>
              {n > 1 && <b className="tabular-nums">×{n}</b>}
              {/* 這一步只加減其中幾層時，補上做完之後共有幾層 */}
              {delta && total > 0 && total !== count && <span className="text-[11.5px] text-text-secondary tabular-nums">共 {total} 層</span>}
              {turns && !lost && <span className="text-[11.5px] text-text-secondary tabular-nums">{turnsText(turns)}</span>}
              {!delta && x.cond && <span className="text-[11.5px] text-text-secondary">條件</span>}
            </button>
          )
        })}
      </span>
      {b && (
        <span className="mt-1.5 block rounded border border-border bg-bg-card px-2.5 py-2 text-[13px] leading-relaxed text-text-primary whitespace-pre-line">
          <b className="mr-2">{b.name}</b>{b.desc || '遊戲裡沒有說明'}
          <BuffNow buff={b} cap={held.caps?.[picked.id]} {...now(picked.id)} />
        </span>
      )}
    </>
  )
}

/** 展開說明的最後一行：現在幾層、最多幾層、還剩幾回合 */
function BuffNow({ buff, total, turns, cap }: { buff: ReplayBuff; total: number; turns?: [number, number]; cap?: number }) {
  const max = cap ?? buff.max ?? 1
  const text = [
    buff.pile ? `最多 ${max} 層，紀錄沒有寫目前幾層` : max > 1 && total > 0 && `目前 ${total} 層，最多 ${max} 層${cap ? '（上限有被其他效果提高）' : ''}`,
    turns && turnsText(turns) + (turns[0] === turns[1] ? '' : '（每一層各自倒數）'),
  ].filter(Boolean)
  return text.length > 0 && <span className="mt-0.5 block text-[12px] text-text-secondary">{text.join('。')}</span>
}

/** 一個單位目前的加成合計與效果清單 */
export function UnitBuffs({ held, dict }: { held: HeldBuffs; dict: Dict }) {
  const [open, setOpen] = useState<string | null>(null)
  const { active } = held
  if (!active) return <p className="mt-3 border-t border-border pt-2.5 text-[12.5px] text-text-secondary">第 1 步之後才有效果的紀錄。</p>
  const totals = buffTotals(active, dict), picked = totals.find((t) => t.key === open)
  const items = Object.entries(active).map(([id, count]) => ({ id, count })).filter((x) => dict[x.id] && !dict[x.id].hidden)
    .sort((a, b) => orderOf(dict[a.id]) - orderOf(dict[b.id]))
  const partial = totals.some((t) => t.ranged), cond = items.some((x) => dict[x.id].cond)
  return (
    <div className="mt-3 space-y-2.5 border-t border-border pt-2.5">
      <div>
        <p className="mb-1.5 text-[12.5px] text-text-secondary">加成合計</p>
        {totals.length === 0 ? <p className="text-[13px] text-text-secondary">目前沒有</p> : (
          <div className="grid grid-cols-2 gap-1">
            {totals.map((t) => (
              <button
                key={t.key} type="button" aria-expanded={open === t.key} onClick={() => setOpen(open === t.key ? null : t.key)}
                className={`flex min-h-8 items-center justify-between gap-2 rounded border px-2 py-0.5 text-[12.5px] transition-colors cursor-pointer sm:min-h-7 ${
                  open === t.key ? 'border-accent-orange bg-accent-orange/10' : 'border-border bg-bg-card hover:border-text-secondary'
                }`}
              >
                <span className="text-left leading-tight text-text-secondary">{t.label}</span>
                <b className={`shrink-0 font-[JetBrains_Mono,monospace] tabular-nums ${t.good ? 'text-accent-green' : 'text-accent-red'}`}>{t.text}</b>
              </button>
            ))}
          </div>
        )}
        {picked && (
          <ul className="mt-1.5 space-y-0.5 rounded border border-border bg-bg-card px-2.5 py-2 text-[12.5px]">
            {picked.from.map((f, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span className={f.name ? 'text-text-primary' : 'text-text-secondary'}>{f.name ?? '常駐加成（遊戲裡不顯示）'}</span>
                <span className="shrink-0 font-[JetBrains_Mono,monospace] tabular-nums text-text-primary">{f.text}</span>
              </li>
            ))}
          </ul>
        )}
        {(partial || cond) && (
          <p className="mt-1.5 text-[12px] leading-relaxed text-text-secondary">
            {partial && '寫成範圍的，是有效果還原不出層數：從 1 層算到疊滿。'}{cond && '標「條件」的要符合說明才生效，沒有算進合計。'}
          </p>
        )}
      </div>
      <div>
        <p className="mb-1.5 text-[12.5px] text-text-secondary">身上的效果{items.length > 0 && `（${items.length}）`}</p>
        {items.length ? <BuffChips items={items} dict={dict} held={held} /> : <p className="text-[13px] text-text-secondary">目前沒有</p>}
      </div>
    </div>
  )
}
