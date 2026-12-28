import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BottomSheet } from '../../components/common/BottomSheet'
import { FormTabs } from '../../components/loadout/FormTabs'
import { HUD, HUD_ACTIONABLE, HUD_BTN, HUD_PANEL } from '../../components/loadout/loadoutTheme'
import { BossPortrait } from '../../components/raids/RaidBossCard'
import { AIM_PARTS } from '../../lib/sim/target'
import { DamageDetailPanel } from './DamageDetailPanel'
import { DamageSetupPanel } from './DamageSetupPanel'
import { DamageReadout, DamageTargetFields } from './DamageTargetBar'
import { DamageLine, DamageWeaponRow } from './DamageWeaponRow'
import type { DamageCalc } from './useDamageCalc'
import type { DamageMode } from './useDamageMode'
import type { LoadoutController } from './useLoadoutController'

// ─── 傷害模式的手機精簡版（PLAN-065-D D-1）──────────────────────────────────────
//
// 單欄版面用：第一個畫面就看得到目標、結果與每把武器，選目標、填戰況、看明細各開一張底部面板。
// 這裡不能換裝備，要換就切回「配裝」。
// ⚠ 這時配裝模式的畫面仍然掛著，只是不顯示（LoadoutPage）：拆掉的話，切回去時展開的面板與打到一半的字都會不見。
// ⚠ 捲下去才出現的那一行用 fixed：Layout 的 main 是 overflow-hidden，裡面的 sticky 不會固定住。

export type DamageSheet = 'target' | 'setup' | 'detail'

interface Props {
  c: LoadoutController
  damage: DamageMode
  calc: DamageCalc
  sheet: DamageSheet | null
  setSheet: (sheet: DamageSheet | null) => void
  onEdit: () => void
}

export function DamagePhone({ c, damage, calc, sheet, setSheet, onEdit }: Props) {
  const { ctx, state, data, send, setKeys, activeKey, lockedForms } = c
  const { target, selection, catalogLoading } = damage
  const { weapons, problem } = calc

  // 主要數字捲出畫面後，用一行頂在上面。看的是結果區中間那個點，不是整塊：
  // 頁面不夠長時表格的尾巴會一直露著，等整塊都捲掉的話，數字看不到了那一行也不出來
  const markRef = useRef<HTMLSpanElement>(null)
  const [away, setAway] = useState(false)
  useEffect(() => {
    const el = markRef.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting && e.boundingClientRect.top < 96), { rootMargin: '-96px 0px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const part = selection.part && selection.part !== 'auto' ? AIM_PARTS.find((p) => p.value === selection.part)?.label : undefined
  const aim = part ? `・瞄準${part}` : ''
  const close = () => setSheet(null)
  /** 底部面板會蓋住結果，所以面板底下也放一行 */
  const panel = (key: DamageSheet, title: string, children: ReactNode) => (
    <BottomSheet
      open={sheet === key} onClose={close} title={title}
      footer={(
        <div className="flex items-center gap-3" aria-busy={calc.busy}>
          <div className="min-w-0 flex-1"><DamageLine calc={calc} /></div>
          <button type="button" onClick={close} className={`${HUD_BTN} shrink-0 px-3 py-1.5 text-[12px]`}>完成</button>
        </div>
      )}
    >
      {children}
    </BottomSheet>
  )

  return (
    <div className="space-y-2">
      {away && weapons.length > 0 && !problem && (
        <button
          type="button" aria-label="回到最上面看完整結果" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed inset-x-0 top-12 z-30 border-b border-border-accent bg-bg-tooltip px-4 py-2.5 text-left cursor-pointer"
        >
          <DamageLine calc={calc} />
        </button>
      )}

      <button type="button" onClick={() => setSheet('target')} className={`hud-cut w-full border flex items-center gap-3 px-3 py-1.5 text-left ${HUD_ACTIONABLE}`}>
        {target.boss && <BossPortrait bossId={target.boss.id} name={target.boss.name} variant="head" />}
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${HUD.bodyStrong} text-text-primary`}>
            {catalogLoading ? '載入首領資料中…' : target.boss?.name ?? (target.label || '選擇目標')}
          </span>
          <span className="block text-[11.5px] leading-snug text-text-dim">
            {catalogLoading ? '' : target.reason ?? `${target.where ?? '訓練關卡'}${aim}`}
          </span>
        </span>
        <span className="shrink-0 text-[12px] text-accent-orange">{target.target ? '換目標' : '選目標'} ›</span>
      </button>

      <section className={`${HUD_PANEL} relative px-2.5 sm:px-3.5 py-2.5`}>
        <span ref={markRef} aria-hidden="true" className="absolute left-1/2 top-1/2 size-px" />
        <DamageReadout damage={damage} calc={calc} />
        {problem && <button type="button" onClick={onEdit} className={`${HUD_BTN} mt-2 px-3 py-1.5 text-[12px]`}>去配裝</button>}
      </section>

      {(weapons.length > 0 || setKeys.length > 1) && (
        <section className={`${HUD_PANEL} px-3.5 py-2.5 space-y-2`}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h2 className={`${HUD.labelCjk} text-text-dim`}>看哪一把武器</h2>
            <span className="min-w-0 truncate text-[12px] text-text-secondary">{[ctx.pilot?.name, (ctx.identityMech ?? ctx.mech)?.name].filter(Boolean).join('／')}</span>
            {setKeys.length > 1 && (
              <FormTabs
                setKeys={setKeys} activeKey={activeKey} forms={data.forms} sets={state.draft.sets} lockedForms={lockedForms}
                onSelect={(key) => send({ type: 'setActiveSet', key })}
              />
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
            {weapons.map((w) => <DamageWeaponRow key={w.key} weapon={w} calc={calc} named />)}
          </div>
        </section>
      )}

      {panel('target', '目標', <div className="space-y-2"><DamageTargetFields damage={damage} /></div>)}
      {panel('setup', '戰況與養成', <DamageSetupPanel damage={damage} calc={calc} pilotId={state.draft.pilotId} layout="bare" />)}
      {panel('detail', '傷害明細', <DamageDetailPanel damage={damage} calc={calc} bare />)}
    </div>
  )
}

/** 手機版傷害模式的底部操作列，取代配裝模式的那幾顆（清空之類的動作，看不到裝備時不該按得到） */
export function DamagePhoneActions({ c, calc, setSheet, onEdit }: Pick<Props, 'c' | 'calc' | 'setSheet' | 'onEdit'>) {
  const { view, filled } = calc.situation
  const count = filled + view.allies.length
  const action = (label: ReactNode, onClick: () => void, tone: string, disabled = false) => (
    <button type="button" onClick={onClick} disabled={disabled} className={`${tone} py-1.5 text-[12px] whitespace-nowrap`}>{label}</button>
  )
  const main = 'hud-cut-sm border border-accent-orange/50 bg-accent-orange/10 text-accent-orange cursor-pointer'
  return (
    <div className="mx-auto grid max-w-lg grid-cols-5 gap-1.5">
      {action('目標', () => setSheet('target'), main)}
      {action(count > 0 ? `戰況（${count}）` : '戰況', () => setSheet('setup'), main)}
      {action('明細', () => setSheet('detail'), main)}
      {action(c.copied === 'link' ? '已複製' : '複製連結', c.copyShareLink, `${HUD_BTN} disabled:opacity-40`, !c.ctx.mech || c.loading)}
      {action('換裝備', onEdit, HUD_BTN)}
    </div>
  )
}
