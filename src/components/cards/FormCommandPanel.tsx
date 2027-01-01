import type { Pilot } from '../../types'
import type { FormCommandView } from '../../utils/formCommands'
import { RefChip } from '../refs/RefChip'
import { RefText } from '../refs/RefText'
import { SkillIcon } from '../icons/SkillIcon'

/**
 * 變身指令（2027-01-01）：機師頁「形態」分頁最上面那一塊。
 *
 * 曜的變構、海莉絲的粒子爆發都是**行動中才跳出來的選單**，出擊前遊戲沒有任何畫面講它花多少資源、
 * 有哪些選項。這裡把三件事並列，來源各自標清楚：
 *   · 指令本身 ＝ 官方文字（技能庫）
 *   · 站方補充 ＝ 官方沒寫、實機才看得到的規則（後台填，可留空）
 *   · 與資源有關的效果 ＝ 從既有正文反查，不落盤（見 utils/formCommands.ts）
 */
export function FormCommandPanel({ view, pilot }: {
  view: FormCommandView
  pilot: Pick<Pilot, 'formCommandNote' | 'formCommandNoteRefs'>
}) {
  const { commands, resources, effects } = view
  if (!commands.length) return null
  const resourceNames = resources.map((b) => b.name).join('、')

  return (
    <section className="rounded-xl border border-accent-cyan/35 bg-bg-dark p-3.5 mb-3">
      <div className="flex items-center gap-x-3 gap-y-1 flex-wrap mb-2.5">
        <h3 className="font-bold text-[15px] text-text-primary">變身指令</h3>
        {resources.map((b) => (
          <span key={b.id} className="text-[12px] text-text-dim">
            <RefChip inner={b.name} entity={{ refType: 'buff', refId: b.id }} />
            {b.maxStack != null && <span className="ml-1.5">上限 {b.maxStack} 點</span>}
          </span>
        ))}
      </div>

      <div className={`grid grid-cols-1 gap-2.5 ${commands.length > 1 ? 'md:grid-cols-3' : ''}`}>
        {commands.map((c) => (
          <div key={c.id} className="rounded-lg border border-border/60 bg-bg-card/60 p-2.5">
            <div className="flex items-center gap-2.5 mb-1.5">
              <SkillIcon icon={c.icon} name={c.name} size="compact" />
              <span className="font-bold text-sm text-text-primary">{c.name}</span>
              {c.ap && <span className="ml-auto shrink-0 text-[12px] text-accent-yellow">{c.ap} AP</span>}
            </div>
            <p className="text-[13px] text-text-secondary leading-relaxed">
              <RefText text={c.description} refs={c.descriptionRefs} />
            </p>
          </div>
        ))}
      </div>

      {pilot.formCommandNote && (
        <div className="mt-2.5 rounded-lg border border-accent-orange/30 bg-accent-orange/5 px-2.5 py-2 text-[13px] text-text-secondary leading-relaxed">
          <span className="mr-2 inline-block rounded border border-accent-orange/40 px-1.5 text-[11px] font-bold text-accent-orange">站方補充</span>
          <RefText text={pilot.formCommandNote} refs={pilot.formCommandNoteRefs} />
        </div>
      )}

      {effects.length > 0 && (
        <div className="mt-3 border-t border-border pt-2.5">
          <h4 className="mb-1.5 text-[12px] font-bold text-accent-cyan">與{resourceNames}有關的效果</h4>
          <ul className="divide-y divide-border/50">
            {effects.map((e) => (
              <li key={e.key} className="grid grid-cols-1 gap-x-3 gap-y-0.5 py-1.5 text-[13px] leading-relaxed sm:grid-cols-[13rem_minmax(0,1fr)]">
                <div className="flex items-baseline gap-2">
                  <span className="shrink-0 whitespace-nowrap text-[11px] text-text-dim">{e.source}</span>
                  <span className="font-medium text-text-primary">{e.name}</span>
                </div>
                <div className="min-w-0 space-y-0.5 text-text-secondary">
                  {e.lines.map((l) => (
                    <p key={l.text}>
                      <RefText text={l.text} refs={e.refs} />
                      {l.strengthenedOnly && (
                        <span className="ml-1.5 whitespace-nowrap text-[11px] text-accent-cyan" title="潛能第 3 階起的強化後天賦才有">最大強化</span>
                      )}
                    </p>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
