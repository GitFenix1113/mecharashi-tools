import type { ReactNode } from 'react'
import type { PilotSkillDoc } from '../../types'
import { SkillIcon } from '../icons/SkillIcon'
import { RefText } from '../refs/RefText'
import { HUD, HUD_ACTIONABLE, HUD_BTN_DANGER, HUD_READONLY } from './loadoutTheme'
import { ActionChevron } from './ActionChevron'

// 挑選面板的兩個共用零件：前三格技能（SkillPanel）、第 4 格 EX 技能（ExSkillPanel）、
// 科研特訓（TrainingPanel）長得要一樣。

/** 面板最上面「目前這一格」那一列，附卸下鍵 */
export function EquippedSkill({ skill, onClear }: { skill: Pick<PilotSkillDoc, 'icon' | 'name'>; onClear: () => void }) {
  return (
    <div className={`${HUD_READONLY} rounded mt-3 p-2 flex items-center`} style={{ gap: 8 }}>
      <SkillIcon icon={skill.icon} name={skill.name} size="sm" />
      <span className="flex flex-col min-w-0 grow">
        <span className={`${HUD.bodyStrong} text-text-primary truncate`}>{skill.name}</span>
        <span className="text-[11px] text-text-dim">目前這一格</span>
      </span>
      <button type="button" onClick={onClear} className={`${HUD_BTN_DANGER} shrink-0 px-2 py-1 text-[12px]`}>
        卸下
      </button>
    </div>
  )
}

interface OptionProps {
  skill: Pick<PilotSkillDoc, 'icon' | 'name' | 'description' | 'descriptionRefs'>
  /** 名稱旁的小字（類型、AP） */
  meta: string
  /** 就是目前這一格裝著的：不能再點 */
  here: boolean
  /** 名稱列最右邊的狀態字 */
  badge?: ReactNode
  onPick: () => void
}

/**
 * 清單裡的一個選項：圖示＋名稱＋說明，整塊可點。
 *
 * ⚠ 外框是 `div` 不是 `button`：說明裡的關鍵字（`RefChip`）本身就是按鈕，按鈕不能包按鈕。
 *   滑鼠點整塊都算選取；鍵盤與報讀走名稱那顆真的按鈕（點擊會冒泡到外框，只觸發一次）。
 */
export function SkillOption({ skill, meta, here, badge, onPick }: OptionProps) {
  return (
    <div
      onClick={here ? undefined : onPick}
      className={`group hud-cut-sm border p-2 text-left flex items-start min-w-0 ${
        here ? `${HUD_READONLY} cursor-default` : HUD_ACTIONABLE
      }`}
      style={{ gap: 8 }}
    >
      <SkillIcon icon={skill.icon} name={skill.name} size="sm" />
      <div className="flex flex-col min-w-0 grow" style={{ gap: 2 }}>
        <div className="flex items-baseline flex-wrap min-w-0" style={{ gap: 6 }}>
          <button
            type="button"
            disabled={here}
            aria-label={`選擇 ${skill.name}`}
            className={`${HUD.bodyStrong} text-text-primary truncate text-left ${here ? 'cursor-default' : 'cursor-pointer'}`}
          >
            {skill.name}
          </button>
          <span className="text-[11px] text-text-dim shrink-0">{meta}</span>
          {badge && <span className="text-[11px] shrink-0 ml-auto">{badge}</span>}
        </div>
        <div className={`${HUD.body} text-text-secondary`}>
          <RefText text={skill.description} refs={skill.descriptionRefs} />
        </div>
      </div>
      {!here && <ActionChevron className="mt-1" />}
    </div>
  )
}
