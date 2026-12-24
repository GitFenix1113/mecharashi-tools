/**
 * PLAN-064 Phase C 補強（2026-12-24）：用台版資料包的官方文字當譯名來源。
 *
 * 台版比陸版慢一到兩期，但已經上線的期，台版客戶端裡就有官方繁中。兩版用同一支 extract-raid-dungeons.py 擷取，
 * 同一筆設定（同單位、同技能、同戰場…）的同一個欄位互相對應，所以是逐欄位配對、不是用文字猜。
 * ⚠ 不要改用文字編號（ST:xxxxx）對：第 14 期起兩版各自發號，同號會對到不相干的句子。
 */

import { convertTags, tokenRefs } from './raidRender.mjs'
import { machine } from './raidI18n.mjs'

/** 依 ID 對得上的大表；seasons／atlas 是陣列，另外用 id 對 */
const ID_TABLES = ['units', 'vehicles', 'buffs', 'skills', 'terrains', 'battles']
const LIST_TABLES = ['seasons', 'atlas']

const toText = (raw) => convertTags(raw).text
const refKey = (s) => tokenRefs(s).sort().join(',')

/**
 * 兩版擷取結果 → 官方譯名對照。
 * @returns {{ map: Map<string, string>, conflicts: { cn: string, tws: string[] }[] }}
 *   map：簡中（已轉成 ⟦…⟧ 記號）→ 台版官方；同一句在台版有兩種寫法的不收，列進 conflicts 留給人決定。
 */
export function pairOfficial(cnEx, twEx) {
  const seen = new Map()
  const twChars = new Set() // 台版譯文實際用到的字
  const sameText = [] // 兩版一字不差、機轉卻會改掉的
  const put = (cn, tw) => {
    if (!seen.has(cn)) seen.set(cn, new Set())
    seen.get(cn).add(tw)
  }
  const add = (cnRaw, twRaw) => {
    const cn = toText(cnRaw)
    const tw = toText(twRaw)
    if (!cn || !tw) return
    if (refKey(cn) !== refKey(tw)) return // 引用的效果／技能不同＝兩版說明本來就不一樣
    if (tw !== cn) for (const c of tw) twChars.add(c)
    else if (machine(cn) !== cn) { sameText.push(cn); return }
    put(cn, tw)
  }
  const walk = (a, b) => {
    if (typeof a === 'string') { if (typeof b === 'string') add(a, b); return }
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return
    if (Array.isArray(a) !== Array.isArray(b)) return
    if (Array.isArray(a) && a.length !== b.length) return // 長度不同就無法確定誰對誰
    for (const k of Object.keys(a)) if (k in b) walk(a[k], b[k])
  }
  for (const t of ID_TABLES) walk(cnEx[t], twEx[t])
  for (const t of LIST_TABLES) {
    const byId = new Map((twEx[t] || []).map((x) => [x.id, x]))
    for (const x of cnEx[t] || []) walk(x, byId.get(x.id))
  }
  walk(cnEx.meta?.difficultyNames, twEx.meta?.difficultyNames)
  // 兩版一字不差有兩種：台版還沒翻（照放簡中，多半是企劃備註），或本來就同字（污泥、雇主、埃里克——機轉反而會轉錯）。
  // 會被機轉改掉的字，台版別處的譯文也在用 → 本來就同字；沒人用 → 還是簡體，不收。
  for (const cn of sameText) if ([...cn].every((c) => machine(c) === c || twChars.has(c))) put(cn, cn)

  const map = new Map()
  const conflicts = []
  for (const [cn, tws] of seen) {
    if (tws.size === 1) map.set(cn, [...tws][0])
    else conflicts.push({ cn, tws: [...tws] })
  }
  return { map, conflicts }
}

/** 每週加成的週次兩版不同（陸版 4／5／6、台版 4／6／7）：站上寫台版的。加成順序或筆數對不上就回 null，沿用陸版並由報告提示。 */
export function twWeeks(cnSeason, twSeason) {
  if (!twSeason || twSeason.weekBuffs?.length !== cnSeason.weekBuffs?.length) return null
  if (!cnSeason.weekBuffs.every((w, i) => w.buffId === twSeason.weekBuffs[i].buffId)) return null
  return twSeason.weekBuffs.map((w) => w.week)
}
