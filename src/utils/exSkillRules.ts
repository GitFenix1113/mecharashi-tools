// EX 技能的規則 —— PLAN-066。純函式，資料由呼叫端傳入（見 src/lib/exSkills.ts）。
//
// ── 規則只有兩條 ──
//   ① 每套配裝最多帶一個（`LoadoutSkills.mod`）。
//   ② 機師的職業要在 `classes` 裡（護衛·改限守護者、制式修理·改限機械師，其餘七職業都能帶）。
// ⚠ **沒帶對應武器不是錯誤**：遊戲裡裝得上，只是戰鬥中用不出來。畫面只提醒、不擋、不自動拿掉。

import type { ExSkill, Pilot, PilotSkillDoc } from '../types'

/** 這位機師帶得動的 EX 技能，順序照官方 */
export function exSkillsFor(pilot: Pick<Pilot, 'class'> | null | undefined, all: Iterable<ExSkill>): ExSkill[] {
  if (!pilot) return []
  return [...all].filter((s) => (s.classes as string[]).includes(pilot.class))
}

/**
 * 換機師之後，原本帶的 EX 技能還留不留。
 *
 * ⚠ **不認得的 id 一律留著**：分享碼可能來自比較新的版本（多了新技能），
 *   在舊版頁面開一次就洗掉，對方的配裝會少一格而沒有任何提示。
 */
export function keepsExSkill(id: string, pilot: Pick<Pilot, 'class'>, all: ReadonlyMap<string, ExSkill>): boolean {
  const s = all.get(id)
  return !s || (s.classes as string[]).includes(pilot.class)
}

/** 目前沒帶對應武器 → true（只拿來提醒）。不看武器的技能一律 false */
export function lacksWeapon(s: ExSkill, equipped: ReadonlySet<string>): boolean {
  return !!s.weaponKinds && !s.weaponKinds.some((k) => equipped.has(k))
}

/** 轉成技能文件的形狀，讓配裝圖、文字摘要與一般攜帶技能走同一套顯示 */
export function exSkillToDoc(s: ExSkill): PilotSkillDoc {
  return {
    id: s.id, name: s.name, type: s.type, icon: s.icon, ap: String(s.ap), cd: String(s.cd),
    description: s.description, ...(s.descriptionRefs ? { descriptionRefs: s.descriptionRefs } : {}),
    effects: [], buffIds: [],
  }
}
