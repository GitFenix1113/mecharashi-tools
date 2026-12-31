import type { ReactNode } from 'react'
import type { DamageEntry } from '../../lib/sim/damageScheduler'
import { changeOf, figuresOf, fullResult, mainOnly, whyNoDamage, type DamageChange, type DamageFigures } from '../../lib/sim/damageResult'
import { HUD, HUD_READONLY } from '../../components/loadout/loadoutTheme'

// 傷害模式的結果列（PLAN-065-D C-3）：目前選的武器，「開場」與「疊滿」各一欄。
// ⚠ 每一列都固定在、高度也固定，算的時候只換內容：這塊在三欄上方，高度一變，正在點的挑選器就會跳走。
// ⚠ 疊滿不一定比開場高，文字與顏色都不要這樣假設。

const whole = (n: number): string => n.toLocaleString('zh-TW')
const percent = (rate: number): string => `${Math.round(rate * 100)}%`

/** 「約」留在等寬字型外面：那個字型沒有中文，會退成點陣字 */
const About = ({ children }: { children: ReactNode }) => <span className="whitespace-nowrap"><span className="text-[12px] text-text-dim">約</span> {children}</span>

function Change({ change }: { change: DamageChange | null }) {
  if (!change) return <span className="text-text-dim">—</span>
  const { diff, ratio } = change
  if (diff === 0) return <span className="text-text-dim">一樣</span>
  return (
    <span className={diff > 0 ? 'text-accent-green' : 'text-accent-red'}>
      {diff > 0 ? '多' : '少'} <span className={HUD.num}>{whole(Math.abs(diff))}</span>
      {ratio !== undefined && <span className={`${HUD.num} max-sm:block`}> ({diff > 0 ? '+' : '−'}{Math.abs(ratio * 100).toFixed(1)}%)</span>}
    </span>
  )
}

/** assumptions＝這些數字是在什麼假設下算的；note＝協力攻擊、反擊才有，什麼時候會打出這一下；usualText＝一般出手時的 assumptions；custom＝填過戰況，左邊那欄就不是剛開場了 */
export function DamageResult({ entry, busy, assumptions, usualText, note, custom }: { entry: DamageEntry | undefined; busy: boolean; assumptions: string; usualText: string; note?: string; custom: boolean }) {
  const d = entry?.damage
  const none = d && !d.opening.L0 ? whyNoDamage(d.opening) : undefined
  const { old = false, previous } = entry ?? {}
  const full = d && fullResult(d)
  const columns: Array<{ key: string; figures: DamageFigures | null; change: DamageChange | null; accent: string }> = [
    { key: 'opening', figures: figuresOf(d?.opening), change: changeOf(d?.opening, previous?.opening), accent: 'text-text-primary' },
    { key: 'full', figures: figuresOf(full), change: changeOf(full, previous && fullResult(previous)), accent: 'text-accent-orange' },
  ]
  const waiting = busy ? '計算中…' : '—'
  /** 後端還不會算追擊那些：不能寫成「沒有」 */
  const unknown = d !== undefined && mainOnly([d.opening])
  const row = (label: string, cell: (f: DamageFigures, c: (typeof columns)[number]) => ReactNode, height = 'h-[22px]') => (
    <tr className={height}>
      <th scope="row" className="pr-2 sm:pr-3 font-normal text-left text-text-dim whitespace-nowrap">{label}</th>
      {columns.map((c) => <td key={c.key} className="pr-2 sm:pr-3 text-text-secondary">{c.figures ? cell(c.figures, c) : waiting}</td>)}
    </tr>
  )
  // 算不了時表格留著佔位、不顯示：換出手方式常會在兩種之間切換，下面的槽位圖不能跟著跳
  return (
    <div className="grid">
      {none && <p className="col-start-1 row-start-1 text-[12px] text-text-secondary">算不了：{none}</p>}
      <div className={`col-start-1 row-start-1 w-fit max-w-full rounded border px-2 sm:px-3 py-2 ${HUD_READONLY} ${none ? 'invisible' : ''}`}>
        <table className={`text-[12px] leading-relaxed ${old ? 'opacity-60' : ''}`}>
          <thead>
            <tr className="h-[22px] text-left text-text-dim">
              <td className="pr-2 sm:pr-3">{old && <span className="px-1 rounded border border-border text-[11px]">換之前的</span>}</td>
              <th scope="col" className="pr-2 sm:pr-3 font-normal">{custom ? '目前戰況' : '開場'}</th>
              <th scope="col" className="pr-2 sm:pr-3 font-normal">疊滿（上限）</th>
            </tr>
          </thead>
          <tbody>
            {/* 標記不分寬度都自己一行、壓在 30px 裡：接在數字後面的話，版面窄或數字長就會折行，把下面推開 */}
            {row('一次行動', (f, c) => <><About><span className={`${HUD.numMd} ${c.accent}`}>{whole(f.total)}</span></About>{f.fixed && <span className="block -mt-[2px] text-[11px] leading-[10px] text-text-dim whitespace-nowrap">另扣固定傷害</span>}</>, 'h-[30px]')}
            {row('和上一次比', (_, c) => (old ? waiting : <Change change={c.change} />), 'h-[22px] max-sm:h-[42px]')}
            {row('其中追加', (f) => (unknown ? '還不會算' : f.follow ? <>{f.follow.name} <About><span className={HUD.num}>{whole(f.follow.mean)}</span></About></> : '沒有'))}
            {row('再攻擊', (f) => (unknown ? '還不會算' : !f.again ? '沒有' : f.again.prob === 0 || f.again.mean === undefined ? '條件還沒成立' : (
              <span className="whitespace-nowrap">{f.again.prob < 1 && <><span className={HUD.num}>{percent(f.again.prob)}</span> 可再打 </>}<About><span className={HUD.num}>{whole(f.again.mean)}</span></About></span>
            )))}
            {row(note ? '單擊' : '主攻擊單擊', (f) => <><About><span className={HUD.num}>{whole(f.perHit)}</span></About>{f.hits > 1 && <>，<span className="whitespace-nowrap">{Number.isInteger(f.hits) ? '共' : '平均'} <span className={HUD.num}>{f.hits}</span> 下</span></>}{f.splash && <span className="whitespace-nowrap">，另有附帶傷害</span>}</>)}
            {row('命中率', (f) => <span className={HUD.num}>{percent(f.hitRate)}</span>)}
            {row('暴擊率', (f) => <span className={HUD.num}>{percent(f.critRate)}</span>)}
          </tbody>
        </table>
        {/* 至少留兩行：換改裝、填晶片會讓這段變長，下面的東西不能跟著跳。協力攻擊、反擊的說明比較短，把一般出手那段疊在底下（看不見）留高度 */}
        <p className="mt-1 min-h-[2lh] grid text-[11px] text-text-dim leading-relaxed">
          <span className={`col-start-1 row-start-1 ${note ? 'invisible' : ''}`} aria-hidden={!!note}>{note ? usualText : assumptions}單擊是打中時每一下的平均，命中率與暴擊率也只看主攻擊。</span>
          {note && <span className="col-start-1 row-start-1">{note}{assumptions}單擊是打中時每一下的平均。</span>}
        </p>
      </div>
    </div>
  )
}
