import type { RaidSeason, Stage } from '../../types/boss'
import type { RaidDifficulty } from '../../types/enums'
import type { RaidGuideEntry } from '../../lib/raidGuides'
import { assetUrl } from '../../utils/assets'
import { Tx } from './RaidTx'

// ─── 通關陣容清單（PLAN-069 Phase F）─────────────────────────────────────────
//
// 仿遊戲的關卡選單：一列一關，左邊紅底是首領與通道名，右邊固定五格出戰機師，沒有紀錄的留空格。
// 它同時就是有重播的難度的關卡選單，不另外再放一排按鈕。

const SLOTS = 5
const COLS = 'grid-cols-[minmax(84px,1fr)_repeat(5,minmax(0,46px))] sm:grid-cols-[minmax(150px,1fr)_repeat(5,60px)]'

export function RaidStageRoster({ season, stages, difficulty, guide, activeGroup, onSelect }: {
  season: RaidSeason
  stages: Stage[]
  difficulty: RaidDifficulty
  guide: RaidGuideEntry
  activeGroup: number | null
  onSelect: (group: number) => void
}) {
  return (
    <nav aria-label={`${guide.difficultyName}通關陣容`}>
      <ul className="grid gap-2 lg:grid-cols-2">
        {stages.map((st) => {
          const raid = st.raid!, name = raid.variants[difficulty]?.name ?? st.name
          const run = guide.stages.find((s) => s.group === raid.group)
          const boss = run?.bosses[0]?.name ?? season.groups.find((g) => g.stageId === st.id)?.bosses.map((b) => b.name).join('、') ?? ''
          const face = run?.bosses[0]?.face
          const active = activeGroup === raid.group
          return (
            <li key={st.id}>
              <button
                type="button"
                onClick={() => onSelect(raid.group)}
                aria-current={active ? 'true' : undefined}
                aria-label={`${name}，首領${boss}，${run ? `${run.turns} 回合通關，出戰${run.squad.map((m) => m.name).join('、')}` : '還沒有通關紀錄'}`}
                className={`group grid w-full gap-1 rounded-lg border p-1 text-left transition-colors cursor-pointer ${COLS} ${
                  active ? 'border-text-primary bg-bg-card-hover' : 'border-border bg-bg-card hover:border-text-secondary'
                }`}
              >
                <span className="relative min-h-[46px] overflow-hidden rounded bg-gradient-to-r from-[#7f1d1d] to-[#b91c1c] sm:min-h-[60px]">
                  {face && (
                    <img
                      src={assetUrl(`/images/game/${face}_half.webp`)} alt="" width={340} height={340} loading="lazy"
                      className="absolute -right-3 top-[-22%] h-[190%] w-auto max-w-none sm:right-0"
                    />
                  )}
                  <span className="absolute inset-0 flex flex-col justify-center bg-gradient-to-r from-black/75 via-black/45 to-transparent px-2 text-white">
                    <b className="text-[13px] leading-tight sm:text-[15px]"><Tx text={name} /></b>
                    <span className="truncate text-[11.5px] leading-tight text-white/85 sm:text-[12.5px]">{boss}{run && <span className="hidden sm:inline">・{run.turns} 回合</span>}</span>
                  </span>
                </span>
                {Array.from({ length: SLOTS }, (_, i) => {
                  const m = run?.squad[i]
                  if (!m) {
                    return (
                      <span key={i} className="flex aspect-square items-center justify-center rounded border border-border-subtle bg-bg-dark/60 text-center text-[9px] leading-tight tracking-wide text-text-dim">
                        NO<br />DATA
                      </span>
                    )
                  }
                  return (
                    <span key={i} className="relative aspect-square overflow-hidden rounded border border-border bg-bg-dark">
                      <img src={assetUrl(`/images/game/${m.face}_head.webp`)} alt="" width={90} height={90} loading="lazy" className="h-full w-full object-cover" />
                      <span className="absolute bottom-0 right-0 rounded-tl bg-black/75 px-1 text-[11px] font-bold leading-[15px] text-accent-yellow tabular-nums">{m.potential}</span>
                    </span>
                  )
                })}
              </button>
            </li>
          )
        })}
      </ul>
      <p className="mt-1.5 text-[12.5px] text-text-secondary">站長的{guide.difficultyName}通關陣容，頭像角落是潛能。點一關看出戰配置與戰鬥重播。</p>
    </nav>
  )
}
