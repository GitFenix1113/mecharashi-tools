// ── 配裝分享連結的預覽卡（PLAN-052-H Phase E）────────────────────────────────
//
// `/simulator?b=<分享碼>` 貼到 Discord／LINE 時，顯示**那一套配裝**而不是通用的站名卡。
// 三條鐵律與 socialPreview.ts 相同：非爬蟲不進來、任何失敗都退回原始 HTML、圖片一律絕對網址。
//
// 分享碼的解碼直接用站上那一份 codec（`src/utils/loadoutCode/codec.ts`，零 React／零 Firebase），
// **不要在這裡另寫一份**：格式只有一個正本，兩份必然漂移，而漂移的症狀是卡片講的與打開看到的不同。
//
// ── 號碼怎麼變回名稱 ─────────────────────────────────────────────────────────
// 分享碼裡只有號碼。站上是拿整個集合建索引來查，Worker 不能照做：免費方案每次請求只有 10 ms CPU，
// 而且為一張卡片讀 800 多份文件不划算。這裡改成**只讀用得到的那幾筆**：
//   · 機師／機甲／武器：doc id 是 `pilot_035_羅斯瑪麗`，號碼補滿三位就是前綴 → 用文件名稱的範圍查詢
//   · 模組：`mod_<號碼>`；別名區的（`mod_4001_2` 這種）查登錄簿
//   · 背包：官方 8 位數字＝號碼＋基底
// 前綴的假設由測試拿 `share-id.lock.json`（全部已發出的號碼）逐筆比對。
//
// ⚠ 別名表是打包進 Worker 的：新增「推不出號碼的模組」後，Worker 要重新部署才認得。
//   在那之前卡片會寫「另有 1 件」，不會寫錯名稱。

import { cleanCodeInput, decodeLoadout, type ShareIndexes } from '../../src/utils/loadoutCode/codec.ts'
import { ALIAS_BASE, BACKPACK_ID_OFFSET, toShareId, type ShareIdKind, type ShareIndex } from '../../src/utils/loadoutCode/shareId.ts'
import { sanitizeLoadoutName } from '../../src/utils/loadoutName.ts'
import { gamePortrait, pickImages, truncate, type OgMeta } from './socialPreview.ts'

/** 一種裝備 × 數量。左右手同一把、四部位同一顆模組只列一次。 */
export interface CountedRef {
  shareId: number
  count: number
}

/** 從分享碼抽出「卡片要講的東西」，全部還是號碼。 */
export interface LoadoutRefs {
  pilot?: number
  /** 軀幹那台機甲（混搭時與站上抬頭、立繪同一個判準） */
  mech?: number
  name?: string
  modules: CountedRef[]
  weapons: CountedRef[]
  backpack?: number
}

/** 不同武器最多查幾把。正常配裝不會超過 7 把；上限是擋人造的分享碼灌爆查詢數。 */
const MAX_WEAPONS = 8

/** 描述長度。比實體卡（110）寬：配裝是清單，截掉一半等於沒講。 */
const DESCRIPTION_MAX = 160

/**
 * 是不是配裝分享連結；是的話回清乾淨的分享碼。
 * `/simulator` 本身（沒有 `?b=`）回 null → 吃站名卡。
 */
export function parseLoadoutUrl(url: URL): string | null {
  if (!/^\/simulator\/?$/.test(url.pathname)) return null
  const raw = url.searchParams.get('b')
  return raw ? cleanCodeInput(raw) || null : null
}

/** 「號碼原樣放行」的假索引：這裡只要號碼，名稱之後再逐筆查。 */
const passIndex = (kind: ShareIdKind): ShareIndex => ({
  kind,
  toDocId: (n) => String(n),
  toShareId: () => null,
  unshareable: [],
  collisions: [],
  staleAliases: [],
  size: 0,
})

const PASS_INDEXES: ShareIndexes = {
  pilot: passIndex('pilot'),
  mech: passIndex('mech'),
  weapon: passIndex('weapon'),
  component: passIndex('component'),
  backpack: passIndex('backpack'),
  module: passIndex('module'),
  pilotSkill: passIndex('pilotSkill'),
}

/** 四部位的印出順序，與站上「站長的配裝」同一套：軀幹→左臂→右臂→腿部。 */
const PART_ORDER = ['torso', 'leftArm', 'rightArm', 'legs'] as const

function countRefs(ids: readonly (string | undefined)[]): CountedRef[] {
  const out: CountedRef[] = []
  for (const id of ids) {
    if (!id) continue
    const shareId = Number(id)
    const hit = out.find((x) => x.shareId === shareId)
    if (hit) hit.count += 1
    else out.push({ shareId, count: 1 })
  }
  return out
}

/** 分享碼 → 卡片要講的東西。解不開、或既沒機師也沒機甲就回 null（退回站名卡）。 */
export function readLoadoutRefs(code: string): LoadoutRefs | null {
  const res = decodeLoadout(code, PASS_INDEXES)
  if (!res.ok) return null
  const d = res.draft
  const mechId = d.parts?.torso ?? d.mechId
  if (!d.pilotId && !mechId) return null

  // 多形態機師只講目前那一頁：玩家複製連結時看著的就是它
  const set = d.sets[d.activeSetKey]
  const name = sanitizeLoadoutName(d.name)
  return {
    ...(d.pilotId ? { pilot: Number(d.pilotId) } : {}),
    ...(mechId ? { mech: Number(mechId) } : {}),
    ...(name ? { name } : {}),
    modules: countRefs(PART_ORDER.map((p) => d.modules?.[p])),
    weapons: countRefs((set?.mounts ?? []).map((m) => m.weaponId)).slice(0, MAX_WEAPONS),
    ...(set?.backpackId ? { backpack: Number(set.backpackId) } : {}),
  }
}

/** 名字帶流水號的三種實體：號碼 → doc id 前綴（`pilot_035`）。 */
export function docIdPrefix(kind: 'pilot' | 'mech' | 'weapon', shareId: number): string {
  return `${kind}_${String(shareId).padStart(3, '0')}`
}

/** 查到的文件是不是真的是這個號碼。範圍查詢會連 `pilot_0350…` 一起撈到，要再核對一次。 */
export function isDocOfShareId(kind: ShareIdKind, docId: string, shareId: number): boolean {
  return toShareId(kind, docId) === shareId
}

/** 模組號碼 → doc id。別名區查登錄簿，查不到回 null。 */
export function moduleDocId(shareId: number, aliases: Readonly<Record<string, number>>): string | null {
  if (shareId < ALIAS_BASE) return `mod_${shareId}`
  for (const [docId, n] of Object.entries(aliases)) if (n === shareId) return docId
  return null
}

export function backpackDocId(shareId: number): string {
  return String(shareId + BACKPACK_ID_OFFSET)
}

/** 查好名稱的配裝。查不到的一律 `null`／不在表裡，不猜。 */
export interface LoadoutDocs {
  pilot: Record<string, unknown> | null
  mech: Record<string, unknown> | null
  /** 號碼 → 名稱 */
  modules: ReadonlyMap<number, string>
  weapons: ReadonlyMap<number, string>
  backpack: string | null
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/** 「氣輝系統 ×2、增傷模組Ⅱ ×2」。查不到名稱的合併成「另有 n 件」，不印號碼也不假裝沒有。 */
function listNames(refs: readonly CountedRef[], names: ReadonlyMap<number, string>): string {
  const known: string[] = []
  let missing = 0
  for (const { shareId, count } of refs) {
    const n = names.get(shareId)
    if (n) known.push(count > 1 ? `${n} ×${count}` : n)
    else missing += count
  }
  if (missing > 0) known.push(`另有 ${missing} 件`)
  return known.join('、')
}

/**
 * 組出卡片。機師與機甲都查不到就回 null（退回站名卡）。
 *
 * · 描述**先寫模組**：站長裁決（2026-12-24）「裝備什麼模組是重點」；技能看情況配，不列。
 * · 標題一律以機師 × 機甲開頭，方案名稱放在後面的「」裡：名稱是分享者自己打的字，
 *   放最前面會讀成本站的公告。備註同理，整段不放。
 */
export function buildLoadoutOgMeta(refs: LoadoutRefs, docs: LoadoutDocs): OgMeta | null {
  const pilot = text(docs.pilot?.name)
  const mech = text(docs.mech?.name)
  if (!pilot && !mech) return null

  const who = [pilot, mech].filter(Boolean).join(' × ')
  const lines = [
    ['模組', listNames(refs.modules, docs.modules)],
    ['武器', listNames(refs.weapons, docs.weapons)],
    ['背包', docs.backpack ?? ''],
  ].filter(([, v]) => v).map(([k, v]) => `${k}：${v}`)

  return {
    title: refs.name ? `${who}「${refs.name}」` : `${who} 的配裝`,
    description: truncate(lines.length ? lines.join('｜') : '點開就能在配裝模擬器裡載入這套配裝', DESCRIPTION_MAX),
    ...pickImages(
      docs.pilot && gamePortrait('pilots', docs.pilot), docs.pilot?.portrait,
      docs.mech && gamePortrait('mechs', docs.mech), docs.mech?.portrait,
    ),
  }
}
