// ─── 常用的隊友效果：驗證台的選單（PLAN-065-E E-1）──────────────────────────────────
//
// 自己掛得上的效果引擎會列成開關（situation.ts）；隊友給的引擎不知道有誰，由這裡列常用的，放進 scenario.declared。
// 只收官方說明寫明會給友軍、或掛在目標身上的。同一級有「持續 1 回合／2 回合」兩個編號時數值相同，只列一個。
//
// ⚠ 後端對一般請求也只收這一份清單。編號與層數上限要和私有 repo 的 worker/src/ally-effects.ts 一樣，
//   由凍結的契約樣本比對（requestBuilder.test.ts 的 UPDATE_SIM_SAMPLES）。改的順序：私有端 → 這裡 → 更新樣本。
//
// 這裡只有編號、名稱與誰給的；效果內容以站上 BUFF 庫的說明為準。純資料與純函式，可單測（npm test）。

import type { GameBuff } from '../../types/index.ts'
import type { DeclaredStateV1, GameId, Side } from './contract.ts'

export interface AllyLevel {
  id: GameId
  /** 等級或種類；只有一種時省略 */
  label?: string
  /** 最多疊幾層；省略＝不疊 */
  max?: number
}

export interface AllyEffect {
  key: string
  name: string
  /** 效果在誰身上：'atk' 自己、'def' 目標 */
  side: Side
  /** 常見的來源（顯示用，不是全部） */
  from: string
  levels: readonly AllyLevel[]
}

export const ALLY_EFFECTS: readonly AllyEffect[] = [
  // 隊友給自己的
  {
    key: 'dmgUp', name: '傷害提升', side: 'atk', from: '守望者模塊、火控校正、昏星之引',
    levels: [{ id: 7100302, label: 'Ⅰ' }, { id: 7100304, label: 'Ⅱ' }, { id: 7100306, label: 'Ⅲ' }, { id: 7100307, label: 'Ⅳ' }, { id: 7100309, label: 'Ⅴ' }],
  },
  {
    key: 'hitUp', name: '命中率提升', side: 'atk', from: '戰地校準、元氣十足、待時',
    levels: [{ id: 7100102, label: 'Ⅰ' }, { id: 7100104, label: 'Ⅱ' }, { id: 7100106, label: 'Ⅲ' }],
  },
  { key: 'critUp', name: '暴擊率提升', side: 'atk', from: '元氣十足、昏星之引', levels: [{ id: 7100401, label: 'Ⅰ' }, { id: 7100404, label: 'Ⅱ' }] },
  { key: 'assault', name: '強攻戰術', side: 'atk', from: '戰術指揮', levels: [{ id: 4010041 }] },
  { key: 'allOut', name: '全面進攻', side: 'atk', from: '戰術指揮（總攻戰術）', levels: [{ id: 4010042 }] },
  { key: 'intel', name: '情報', side: 'atk', from: '戰術指揮、算無遺策', levels: [{ id: 4010501, label: 'Ⅰ', max: 25 }, { id: 4010503, label: 'Ⅱ', max: 25 }] },
  { key: 'attackUp', name: '攻擊強化', side: 'atk', from: '軍事指導', levels: [{ id: 2006502, label: 'Ⅰ', max: 3 }, { id: 2006462, label: 'Ⅱ', max: 5 }] },
  { key: 'lovely', name: '惹人憐愛', side: 'atk', from: '艾米莉', levels: [{ id: 2007502, label: 'Ⅰ' }, { id: 2007503, label: 'Ⅱ' }] },
  { key: 'formGain', name: '形態增益', side: 'atk', from: '昏星之引', levels: [{ id: 8001515, label: '先鋒' }, { id: 8001518, label: '突擊' }, { id: 8001520, label: '戰術' }] },
  { key: 'dragon', name: '龍威·啟明', side: 'atk', from: '輝龍', levels: [{ id: 304812, label: 'Ⅰ' }, { id: 304823, label: 'Ⅱ' }] },
  { key: 'modelLovely', name: '模型-憐愛', side: 'atk', from: '復仇女神', levels: [{ id: 204572 }] },
  { key: 'longRange', name: '遠攻模組', side: 'atk', from: '遠攻模組的光環', levels: [{ id: 301784 }] },
  // 隊友掛在目標身上的
  { key: 'vulnerable', name: '遭受傷害提升', side: 'def', from: '融資、威勢、易傷掃蕩', levels: [{ id: 7101802, label: 'Ⅰ' }, { id: 7101804, label: 'Ⅱ' }] },
  { key: 'armorDown', name: '護甲降低', side: 'def', from: '戰術削弱、蝕罪極影', levels: [{ id: 7101701, label: 'Ⅰ' }, { id: 7101702, label: 'Ⅱ' }, { id: 7101706, label: 'Ⅲ' }] },
  {
    key: 'dodgeDown', name: '迴避率降低', side: 'def', from: '戰術削弱、應元件-戰慄',
    levels: [{ id: 7101104, label: 'Ⅱ' }, { id: 7101106, label: 'Ⅲ' }, { id: 7101107, label: 'Ⅳ' }, { id: 7101109, label: 'Ⅴ' }],
  },
  { key: 'unstable', name: '失穩', side: 'def', from: '挾制、給你兩下！', levels: [{ id: 1004502, label: 'Ⅰ', max: 3 }, { id: 1004412, label: 'Ⅱ', max: 5 }, { id: 530572, label: 'Ⅲ', max: 5 }] },
  { key: 'coerce', name: '威壓', side: 'def', from: '威嚇矩陣、狂嵐', levels: [{ id: 1021503, max: 5 }] },
  { key: 'coerceAura', name: '威壓光環', side: 'def', from: '白月', levels: [{ id: 1009502, label: 'Ⅰ' }, { id: 1009412, label: 'Ⅱ' }, { id: 1009462, label: 'Ⅲ' }] },
  {
    key: 'fission', name: '裂解核心·裂', side: 'def', from: '裂解核心',
    levels: [{ id: 205312, label: 'Lv.1', max: 3 }, { id: 205322, label: 'Lv.2', max: 3 }, { id: 205332, label: 'Lv.3', max: 5 }, { id: 205342, label: 'Lv.4', max: 5 }],
  },
  { key: 'broken', name: '構造殘損', side: 'def', from: '震盪射擊', levels: [{ id: 2021050 }] },
  {
    key: 'jammer', name: '強波干擾儀', side: 'def', from: '強波干擾儀的光環',
    levels: [{ id: 202112, label: 'Lv.1' }, { id: 202122, label: 'Lv.2' }, { id: 202132, label: 'Lv.3' }, { id: 202142, label: 'Lv.4' }],
  },
  { key: 'weaken', name: '作戰能力降低', side: 'def', from: '應元件-挫志', levels: [{ id: 500966, label: 'Ⅰ' }, { id: 500976, label: 'Ⅱ' }, { id: 500986, label: 'Ⅲ' }] },
]

/** 選了哪一種、哪一級、幾層（層數是輸入框的字串；不疊的不看）。同一種只選一次：同族的效果不會同時作用。 */
export interface AllyPick {
  key: string
  id: GameId
  layers: string
}

const BY_KEY = new Map(ALLY_EFFECTS.map((e) => [e.key, e]))
const LABELS = new Map(ALLY_EFFECTS.flatMap((e) => e.levels.map((l) => [l.id, e.name + (l.label ? ` ${l.label}` : '')])))

/** 選單裡的效果編號 → 「傷害提升 Ⅱ」；不在清單的回 undefined。 */
export const allyLabel = (id: GameId): string | undefined => LABELS.get(id)

/** 選項對應的種類與等級；清單改過、舊的選項找不到時回 undefined（不送也不顯示）。 */
export function findPick(p: AllyPick): { effect: AllyEffect; level: AllyLevel } | undefined {
  const effect = BY_KEY.get(p.key)
  const level = effect?.levels.find((l) => l.id === p.id)
  return effect && level && { effect, level }
}

/** 新加一種：預設最高級、疊滿。 */
export function newPick(effect: AllyEffect): AllyPick {
  const level = effect.levels[effect.levels.length - 1]
  return { key: effect.key, id: level.id, layers: String(level.max ?? 1) }
}

/** 換等級：疊層上限變小時跟著夾回，其他照舊。 */
export function withLevel(p: AllyPick, id: GameId): AllyPick {
  const max = findPick({ ...p, id })?.level.max
  return { ...p, id, layers: max !== undefined && Number(p.layers) > max ? String(max) : p.layers }
}

/** 要送的層數；不疊的回 1，填錯（不是 1–上限的整數）回 undefined。 */
export function pickLayers(p: AllyPick): number | undefined {
  const max = findPick(p)?.level.max
  if (max === undefined) return 1
  const n = p.layers.trim() === '' ? NaN : Number(p.layers)
  return Number.isInteger(n) && n >= 1 && n <= max ? n : undefined
}

export const declaredKey = (side: Side, id: GameId) => (side === 'def' ? `layers:target:${id}` : `layers:${id}`)

/** 選好的隊友效果 → scenario.declared。填錯的不送（畫面會標紅）。 */
export function declaredOf(picks: readonly AllyPick[]): Record<string, DeclaredStateV1> {
  const out: Record<string, DeclaredStateV1> = {}
  for (const p of picks) {
    const found = findPick(p)
    const n = pickLayers(p)
    if (!found || n === undefined) continue
    out[declaredKey(found.effect.side, p.id)] = found.level.max === undefined ? { present: true } : { present: true, level: n }
  }
  return out
}

/** 官方 BUFF 編號 → 站上的效果說明（分級的用那一級的）。 */
export function buildBuffTexts(buffs: Iterable<GameBuff>): ReadonlyMap<GameId, string> {
  const out = new Map<GameId, string>()
  const add = (ids: readonly number[] | undefined, text: string | undefined) => {
    if (text) for (const id of ids ?? []) if (!out.has(id)) out.set(id, text)
  }
  for (const b of buffs) {
    for (const l of b.levels ?? []) add(l.gameRef?.bufIds, l.description)
    add(b.gameRef?.bufIds, b.description)
  }
  return out
}
