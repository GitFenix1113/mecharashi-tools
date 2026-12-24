import { useMemo } from 'react'
import type { ExSkill, Pilot } from '../../types'
import { exSkillsFor, exSkillToDoc, lacksWeapon } from '../../utils/exSkillRules'
import { HUD, HUD_BTN, HUD_PANEL } from './loadoutTheme'
import { EquippedSkill, SkillOption } from './SkillOption'

// ─── 第 4 格：EX 技能（PLAN-066）─────────────────────────────────────────────
//
// 與前三格的 `SkillPanel` 同一個位置、同一套外觀，差在候選來源：這裡是科研解鎖的「·改」技能，
// 看職業而不是看機師，只有十幾筆，所以沒有搜尋框。
//
// ⚠ 目前沒帶對應武器的**照樣可以選**（遊戲裡也裝得上），只排到後面並註明。

interface Props {
  pilot: Pilot | null
  all: readonly ExSkill[]
  /** 目前第 4 格的 id */
  currentId: string | null
  /** 目前這一套裝著的武器種類 */
  weaponKinds: ReadonlySet<string>
  onBack: () => void
  onPick: (id: string) => void
  onClear: () => void
}

export function ExSkillPanel({ pilot, all, currentId, weaponKinds, onBack, onPick, onClear }: Props) {
  const list = useMemo(() => {
    const own = exSkillsFor(pilot, all).map((s) => ({ s, doc: exSkillToDoc(s), idle: lacksWeapon(s, weaponKinds) }))
    return [...own.filter((x) => !x.idle), ...own.filter((x) => x.idle)]
  }, [pilot, all, weaponKinds])
  const current = list.find((x) => x.s.id === currentId)

  return (
    <section className={`${HUD_PANEL} p-3.5`}>
      <div className="flex items-center" style={{ gap: 8 }}>
        <button type="button" onClick={onBack} className={`${HUD_BTN} shrink-0 px-2 py-1 text-[13px]`}>
          ← 返回
        </button>
        <h2 className={`${HUD.cardTitle} text-text-primary min-w-0 truncate`}>EX 技能 · 第 4 格</h2>
      </div>

      {current && <EquippedSkill skill={current.doc} onClear={onClear} />}

      <div className="flex flex-col mt-3" style={{ gap: 6 }}>
        {list.map(({ s, doc, idle }) => {
          const here = s.id === currentId
          return (
            <SkillOption
              key={s.id}
              skill={doc}
              meta={`${s.type} · ${s.ap} AP${s.cd ? ` · 冷卻 ${s.cd}` : ''}${s.cn ? ' · 台版未推出' : ''}`}
              here={here}
              badge={here ? <span className="text-text-dim">就在這一格</span>
                : idle ? <span className="text-text-dim">沒帶{s.weaponKinds!.join('／')}</span> : undefined}
              onPick={() => onPick(s.id)}
            />
          )
        })}
      </div>
    </section>
  )
}
