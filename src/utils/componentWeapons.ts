// 元件裝得上哪些武器。
//
// 官方逐武器種類規定（刀劍、導彈…），資料庫的 `allowedWeaponTypes` 只分到大類（格鬥、戰術…）。
// 清單由 scripts/import-component-weapon-kinds.mjs 從遊戲設定表產生，以元件的官方編號
// （gameRef.weaponEntryId）查；下列情況退回 `allowedWeaponTypes`：
//   · 元件沒有官方編號，或編號不在清單裡（產生清單之後才出的新元件）
//   · 武器種類不在清單裡（產生清單之後才出的新種類）—— 清單沒提到，不等於官方不准裝
//
// 配裝頁的規則、面板上的原因、元件圖鑑的「限定」都問這一支，三處才不會各說各話。

import kindsJson from '../data/componentWeaponKinds.json' with { type: 'json' }
import type { Component } from '../types/component.ts'
import type { Weapon } from '../types/weapon.ts'
import { COMPONENT_WEAPON_TYPES } from '../types/enums.ts'

type LimitSource = Pick<Component, 'allowedWeaponTypes' | 'gameRef'>

export interface ComponentWeaponLimit {
  /** `kind` ＝ 官方逐種類的清單；`type` ＝ 退回資料庫的大類 */
  by: 'kind' | 'type'
  /** 裝得上的種類（或大類） */
  allow: readonly string[]
  /** 一句話的說法，如「僅限手盾・大盾」；裝得上的種類很多時改講裝不上的那幾種 */
  text: string
}

interface KindGroup { kinds: string[]; ids: number[]; wType?: boolean }

const KINDS: readonly string[] = kindsJson.kinds
/** 官方編號 → 清單；null ＝ 官方不限 */
const OFFICIAL = new Map<number, KindGroup | null>([
  ...(kindsJson.groups as KindGroup[]).flatMap((g) => g.ids.map((id) => [id, g] as const)),
  ...kindsJson.unrestricted.map((id) => [id, null] as const),
])

/** 官方清單；`undefined` ＝ 查不到，`null` ＝ 官方不限 */
const officialOf = (comp: LimitSource): KindGroup | null | undefined =>
  comp.gameRef ? OFFICIAL.get(comp.gameRef.weaponEntryId) : undefined

/** 裝得上的超過一半就改講裝不上的：「不可裝在導彈・火箭」比列出十三種好讀 */
const kindText = (kinds: readonly string[]): string =>
  kinds.length <= KINDS.length / 2
    ? `僅限${kinds.join('・')}`
    : `不可裝在${KINDS.filter((k) => !kinds.includes(k)).join('・')}`

/**
 * 資料庫的大類限制。**空陣列或填滿全部種類，都等於不限**：
 * 後台的「全選」寫進去的就是四個值全填，所以用「長度大於等於全部種類數」判斷。
 */
function typeLimit(comp: LimitSource): ComponentWeaponLimit | null {
  const allow = comp.allowedWeaponTypes ?? []
  if (allow.length === 0 || allow.length >= COMPONENT_WEAPON_TYPES.length) return null
  return { by: 'type', allow, text: `僅限${allow.join('・')}武器` }
}

/**
 * 給圖鑑看的限制；null ＝ 沒有另外的限制。
 *
 * W 型元件的清單若就是 W 型本來的限制（只能裝在雙手／背部武器），也回 null ——
 * W 型那一條各處本來就有寫，不重複。
 */
export function componentWeaponLimit(comp: LimitSource): ComponentWeaponLimit | null {
  const official = officialOf(comp)
  if (official === undefined) return typeLimit(comp)
  if (official === null || official.wType) return null
  return { by: 'kind', allow: official.kinds, text: kindText(official.kinds) }
}

/** 這顆元件在遊戲裡裝不上這把武器的原因；裝得上回 null。只看武器種類，不看槽位與數量。 */
export function componentWeaponMismatch(comp: LimitSource, weapon: Pick<Weapon, 'name' | 'type' | 'kind'>): string | null {
  const official = KINDS.includes(weapon.kind) ? officialOf(comp) : undefined
  if (official === undefined) {
    const limit = typeLimit(comp)
    return !limit || limit.allow.includes(weapon.type) ? null : `${limit.text} —— ${weapon.name}是${weapon.type}`
  }
  if (official === null || official.kinds.includes(weapon.kind)) return null
  return `${kindText(official.kinds)} —— ${weapon.name}是${weapon.kind}`
}
