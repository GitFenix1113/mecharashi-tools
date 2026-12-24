import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useGameData } from '../../../contexts/GameDataContext'
import { trackAction } from '../../../lib/analytics/track'
import { EX_SKILLS } from '../../../lib/exSkills'
import { damageByUnit, type ReplayBuild, type ReplayEquipSet, type ReplaySquadMember, type ReplayStage } from '../../../lib/raidGuides'
import { TRAININGS } from '../../../lib/trainings'
import { mechPortraitPath } from '../../../utils/assets'
import { backpackIconCandidates } from '../../../utils/gameIcons'
import { SHARE_PARAM } from '../../../utils/loadoutCode/shareLink'
import { partLabel } from '../../../utils/moduleSlots'
import { buildNdAbilityMap, resolveNeuralDriveLevel } from '../../../utils/neuralDriveAbilities'
import { trainingGroups, trainingShortName } from '../../../utils/trainingRules'
import { FallbackImage } from '../../common/FallbackImage'
import { ClassIcon } from '../../icons/ClassIcon'
import { ComponentIcon } from '../../icons/ComponentIcon'
import { ModuleIcon } from '../../icons/ModuleIcon'
import { SkillIcon } from '../../icons/SkillIcon'
import { WeaponIcon } from '../../icons/WeaponIcon'
import { RefTile } from '../../refs/RefTile'
import { ReplayFace } from './ReplayFace'

// ─── 出戰配置（PLAN-069 Phase F）─────────────────────────────────────────────
//
// 進場前要照著準備的東西，所以逐項列全：武器與元件、背包、模組、技能、神經驅動、特訓、晶片。
// 五個人一次攤開太長，改成點頭像換人。名稱直接寫出來，只有元件與神經驅動能力縮成圖示，點了看說明。

const NEEDS = ['pilots', 'mechs', 'weapons', 'modules', 'backpacks', 'components', 'pilotSkills', 'neuralDriveAbilities'] as const
const fmt = (n: number) => n.toLocaleString('en-US')

export function ReplaySquad({ stage }: { stage: ReplayStage }) {
  const { ensureLoaded } = useGameData()
  const hasForms = stage.squad.some((m) => m.build.sets.some((s) => s.form))
  useEffect(() => { ensureLoaded(hasForms ? [...NEEDS, 'forms'] : [...NEEDS]) }, [ensureLoaded, hasForms])

  const [selected, setSelected] = useState(stage.squad[0].unit)
  const member = stage.squad.find((m) => m.unit === selected) ?? stage.squad[0]
  const damage = damageByUnit(stage)
  const total = Object.values(damage).reduce((a, b) => a + b, 0)
  const share = (unit: string) => (total ? Math.round(((damage[unit] ?? 0) / total) * 100) : 0)

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="出戰機師" className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {stage.squad.map((m) => {
          const u = stage.units[m.unit], active = m === member
          return (
            <button
              key={m.unit} type="button" role="tab" aria-selected={active} onClick={() => setSelected(m.unit)}
              className={`flex min-w-0 flex-col items-center gap-1 rounded-lg border px-0.5 py-2 text-center transition-colors cursor-pointer sm:flex-row sm:gap-2.5 sm:px-2.5 sm:text-left ${
                active ? 'border-accent-orange bg-accent-orange/10' : 'border-border bg-bg-card hover:border-text-secondary'
              }`}
            >
              <ReplayFace unit={u} tag="" className="w-9 h-9 sm:w-11 sm:h-11" />
              <span className="w-full min-w-0">
                <b className="block text-[11.5px] leading-tight text-text-primary sm:truncate sm:text-[14px]">{u.name}</b>
                <span className="block text-[11.5px] text-text-secondary tabular-nums sm:text-[12.5px]">潛能 {m.potential}<span className="hidden whitespace-nowrap sm:inline-block">・傷害 {share(m.unit)}%</span></span>
              </span>
            </button>
          )
        })}
      </div>
      <MemberDetail key={member.unit} member={member} stage={stage} damage={damage[member.unit] ?? 0} share={share(member.unit)} />
    </div>
  )
}

function MemberDetail({ member, stage, damage, share }: { member: ReplaySquadMember; stage: ReplayStage; damage: number; share: number }) {
  const gd = useGameData()
  const unit = stage.units[member.unit], build = member.build
  const pilot = gd.pilots.find((p) => p.id === unit.pilot)
  const mech = gd.mechs.find((m) => m.id === build.mech)
  const portrait = mechPortraitPath(mech)
  const mixed = Object.entries(build.parts ?? {})
  return (
    <article className="rounded-xl border border-border bg-bg-card">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-border px-3 py-3 sm:px-4">
        <RefTile entity={{ refType: 'mech', refId: build.mech }} label={mech?.name ?? '機甲'} className="shrink-0">
          <FallbackImage
            candidates={portrait ? [portrait] : []} alt="" className="h-14 w-14 rounded-lg border border-border bg-bg-dark object-contain"
            fallback={<span className="block h-14 w-14 rounded-lg border border-border bg-bg-dark" />}
          />
        </RefTile>
        <div className="min-w-0 flex-1 basis-32">
          <p className="flex flex-wrap items-center gap-x-2 text-[16px] font-bold text-text-primary">
            <Link to={`/pilots/${encodeURIComponent(unit.pilot ?? '')}`} className="text-text-primary hover:text-accent-orange">{unit.name}</Link>
            {pilot && <span className="inline-flex items-center gap-1 text-[12.5px] font-normal text-text-secondary"><ClassIcon pilotClass={pilot.class} decorative />{pilot.class}</span>}
            <span className="text-[14px] text-text-secondary">駕駛 {mech?.name ?? '…'}</span>
          </p>
          <p className="text-[13px] text-text-secondary tabular-nums">
            潛能 {member.potential}・戰力 {fmt(member.power)}・這一場造成 {fmt(damage)} 傷害（{share}%）
          </p>
          {mixed.length > 0 && (
            <p className="text-[12.5px] text-text-secondary">混搭：{mixed.map(([pos, id]) => `${partLabel(pos)} ${gd.mechs.find((m) => m.id === id)?.name ?? '…'}`).join('、')}</p>
          )}
        </div>
        <Link
          to={`/simulator?${SHARE_PARAM}=${member.code}`} onClick={() => trackAction('act_loadout_apply_raid')}
          className="inline-flex min-h-11 items-center rounded-lg border border-accent-orange/60 px-4 text-[14px] font-bold text-accent-orange no-underline transition-colors hover:border-accent-orange hover:bg-accent-orange/10"
        >
          套用到模擬器
        </Link>
      </header>
      <div className="grid gap-x-6 gap-y-5 px-3 py-4 sm:px-4 md:grid-cols-2 lg:grid-cols-[1.15fr_1fr_1fr]">
        <div className="space-y-5">
          <Block title="武器與元件" hint="點圖示看說明">
            <div className="space-y-3">{build.sets.map((s) => <EquipSet key={s.form ?? ''} set={s} />)}</div>
          </Block>
        </div>
        <div className="grid grid-cols-2 gap-x-3 md:block md:space-y-5">
          <Modules build={build} />
          <Skills build={build} />
        </div>
        <div className="space-y-5 md:col-span-2 lg:col-span-1 md:grid md:grid-cols-2 md:gap-x-6 md:space-y-0 md:gap-y-5 lg:block lg:space-y-5">
          <NeuralDrives build={build} drives={pilot?.neuralDrive} />
          <Chips build={build} />
          <Trainings build={build} />
        </div>
      </div>
    </article>
  )
}

function Block({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      <h5 className="mb-2 flex items-baseline gap-2 text-[13.5px] font-bold text-text-primary">
        {title}{hint && <span className="text-[12px] font-normal text-text-secondary">{hint}</span>}
      </h5>
      {children}
    </section>
  )
}

function EquipSet({ set }: { set: ReplayEquipSet }) {
  const gd = useGameData()
  const backpack = gd.backpacks.find((b) => b.id === set.backpack)
  return (
    <div className={set.form ? 'rounded-lg border border-border p-2.5' : ''}>
      {set.form && (
        <p className="mb-2 text-[13px] font-bold text-text-primary">
          {gd.forms.find((f) => f.id === set.form)?.name ?? '…'}
          {set.used && <span className="ml-2 rounded bg-accent-orange/20 px-1.5 py-0.5 text-[11.5px] text-accent-orange">出戰形態</span>}
        </p>
      )}
      <ul className="space-y-2.5">
        {set.weapons.map((w, i) => {
          const weapon = gd.weapons.find((x) => x.id === w.id)
          return (
            <li key={i} className="flex items-start gap-2.5">
              <RefTile entity={{ refType: 'weapon', refId: w.id }} label={weapon?.name ?? '武器'} className="shrink-0">
                <WeaponIcon gameId={weapon?.gameId} sideGameIds={weapon?.sideGameIds} side={w.slot.startsWith('右') ? 'right' : 'left'} icon={weapon?.icon} name="" />
              </RefTile>
              <div className="min-w-0">
                <p className="text-[13.5px] leading-snug text-text-primary">
                  <span className="mr-1.5 text-[12px] text-text-secondary">{w.slot}</span>{weapon?.name ?? '…'}
                  {w.fixed && <span className="ml-1.5 text-[12px] text-text-secondary">固定武裝</span>}
                </p>
                {w.components && (
                  <div className="-ml-1 flex flex-wrap">
                    {w.components.map((id, j) => {
                      const c = gd.components.find((x) => x.id === id)
                      return (
                        <RefTile key={j} entity={{ refType: 'component', refId: id }} label={c?.name ?? '元件'} className="p-1">
                          {c ? <ComponentIcon comp={c} size={32} /> : <span className="block h-8 w-8" />}
                        </RefTile>
                      )
                    })}
                  </div>
                )}
              </div>
            </li>
          )
        })}
        {set.backpack && (
          <li className="flex items-center gap-2.5">
            <RefTile entity={{ refType: 'backpack', refId: set.backpack }} label={backpack?.name ?? '背包'} className="shrink-0">
              <FallbackImage
                candidates={backpackIconCandidates(backpack)} alt="" className="h-10 w-10 rounded-lg border border-border bg-bg-dark object-contain"
                fallback={<span className="block h-10 w-10 rounded-lg border border-border bg-bg-dark" />}
              />
            </RefTile>
            <p className="text-[13.5px] text-text-primary"><span className="mr-1.5 text-[12px] text-text-secondary">背包</span>{backpack?.name ?? '…'}</p>
          </li>
        )}
      </ul>
    </div>
  )
}

const ROW = 'flex w-full items-center gap-2.5 py-1 pr-2'

function Modules({ build }: { build: ReplayBuild }) {
  const gd = useGameData()
  return (
    <Block title="模組">
      <ul>
        {build.modules.map((m) => {
          const mod = gd.modules.find((x) => x.id === m.id)
          return (
            <li key={m.id}>
              <RefTile entity={{ refType: 'module', refId: m.id, level: m.level }} label={mod?.name ?? '模組'} className={ROW}>
                <ModuleIcon mod={mod} size={34} />
                <span className="min-w-0 text-[13.5px] leading-snug text-text-primary">
                  {mod?.name ?? '…'}
                  <span className="block text-[12.5px] text-text-secondary">
                    {m.level != null && <span className="mr-1.5 text-accent-green tabular-nums">Lv {m.level}{m.level < m.cap! && `／${m.cap}`}</span>}
                    {m.parts.length === 4 ? '四部位' : m.parts.map((p) => partLabel(p)).join('、')}
                  </span>
                </span>
              </RefTile>
            </li>
          )
        })}
      </ul>
    </Block>
  )
}

function Skills({ build }: { build: ReplayBuild }) {
  const gd = useGameData()
  const ex = EX_SKILLS.find((s) => s.id === build.ex)
  return (
    <Block title="技能">
      <ul>
        {build.skills.map((id) => {
          const s = gd.pilotSkills.find((x) => x.id === id)
          return (
            <li key={id}>
              <RefTile entity={{ refType: 'skill', refId: id }} label={s?.name ?? '技能'} className={ROW}>
                <SkillIcon icon={s?.icon} name="" size="compact" />
                <span className="text-[13.5px] text-text-primary">{s?.name ?? '…'}</span>
              </RefTile>
            </li>
          )
        })}
      </ul>
      {ex && (
        <Notes
          items={[{ key: ex.id, text: ex.description, label: <><SkillIcon icon={ex.icon} name="" size="sm" /><span className="py-1 text-left leading-tight">{ex.name}<span className="block text-[11.5px] text-text-secondary">EX 技能</span></span></> }]}
        />
      )}
    </Block>
  )
}

function NeuralDrives({ build, drives }: { build: ReplayBuild; drives?: { name: string; levels: Parameters<typeof resolveNeuralDriveLevel>[0][] }[] }) {
  const gd = useGameData()
  const abilities = useMemo(() => buildNdAbilityMap(gd.neuralDriveAbilities), [gd.neuralDriveAbilities])
  const bonus = gd.modules.find((m) => m.id === build.ndBonus)
  return (
    <Block title="神經驅動" hint="數字是算力">
      <ul className="space-y-1">
        {build.nd.map((power, i) => {
          const zone = drives?.[i]
          return (
            <li key={i} className="flex items-center gap-2 text-[13px]">
              <span className="w-6 shrink-0 font-bold text-accent-purple">{zone?.name ?? ''}</span>
              <span className="w-5 shrink-0 text-right font-[JetBrains_Mono,monospace] text-text-primary tabular-nums">{power}</span>
              <span className="flex min-w-0 flex-wrap">
                {zone?.levels.filter((l) => l.minSum <= power).map((l) => {
                  const a = resolveNeuralDriveLevel(l, abilities)
                  return (
                    <RefTile key={l.level} entity={{ refType: 'neuralDrive', refId: a.id }} label={a.name} className="p-0.5">
                      <SkillIcon icon={a.icon} name="" size="sm" />
                    </RefTile>
                  )
                })}
              </span>
            </li>
          )
        })}
      </ul>
      {build.ndBonus && <p className="mt-1 text-[12px] text-text-secondary">含「{bonus?.name ?? '…'}」模組增加的算力</p>}
    </Block>
  )
}

function Chips({ build }: { build: ReplayBuild }) {
  return (
    <Block title="晶片屬性" hint="全部晶片合計">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-[13px]">
        {build.chips.map(([name, value]) => (
          <div key={name} className="flex items-baseline justify-between gap-2">
            <dt className="min-w-0 text-text-secondary">{name}</dt>
            <dd className="font-[JetBrains_Mono,monospace] text-text-primary tabular-nums">{fmt(value)}</dd>
          </div>
        ))}
      </dl>
    </Block>
  )
}

const TRAINING_MAP = new Map(TRAININGS.map((t) => [t.id, t]))

function Trainings({ build }: { build: ReplayBuild }) {
  const groups = trainingGroups(build.trainings, TRAINING_MAP)
  if (!groups.length) return null
  return (
    <Block title="科研特訓">
      <div className="space-y-2">
        {groups.map((g) => (
          <div key={g.kind}>
            <p className="text-[12px] text-text-secondary">{g.label}</p>
            <Notes items={g.items.map((t) => ({ key: String(t.id), label: trainingShortName(t), text: t.description }))} />
          </div>
        ))}
      </div>
    </Block>
  )
}

/** EX 技能與特訓沒有引用浮窗：點名稱，說明就在下面展開 */
function Notes({ items }: { items: { key: string; label: ReactNode; text: string }[] }) {
  const [open, setOpen] = useState<string | null>(null)
  const current = items.find((i) => i.key === open)
  return (
    <div>
      <div className="flex flex-wrap gap-1.5 py-0.5">
        {items.map((i) => (
          <button
            key={i.key} type="button" aria-expanded={open === i.key} onClick={() => setOpen(open === i.key ? null : i.key)}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded border px-2 text-[13px] text-text-primary transition-colors cursor-pointer ${open === i.key ? 'border-accent-cyan bg-accent-cyan/10' : 'border-border bg-bg-dark/40 hover:border-text-secondary'}`}
          >
            {i.label}
          </button>
        ))}
      </div>
      {current && <p className="mt-1 rounded bg-bg-dark/50 px-2.5 py-1.5 text-[12.5px] leading-relaxed text-text-secondary">{current.text}</p>}
    </div>
  )
}
