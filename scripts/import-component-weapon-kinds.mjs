#!/usr/bin/env node
// 元件可裝的武器種類：遊戲參數資料包 → src/data/componentWeaponKinds.json。
//
//   node scripts/import-component-weapon-kinds.mjs            預覽：只印差異與檢查結果，不寫任何檔案
//   node scripts/import-component-weapon-kinds.mjs --write    寫入（整份重寫，不要手改）
//   --db <路徑>     指定台版資料包資料夾（內含 遊戲資料.sqlite；預設：E:\ 底下最新的 Mecharashi_data_TW*）
//   --cn <路徑>     指定陸版資料包資料夾（預設：E:\Mecharashi_Data 底下最新一包）
//   --no-cn         不看陸版（台版還沒有的武器種類與元件會變成查不到）
//
// ── 什麼時候要重跑 ──
//   官方出新元件或新武器種類之後（後台建好元件、填好 gameRef.weaponEntryId 之後）。
//
// ── 兩個來源怎麼合 ──
//   台版是正本。陸版只補台版沒有的：整筆元件，以及台版還沒有的武器種類（例：浮游刃）能不能裝。
//   陸版改了台版既有的內容 → 不採用，只列在報告（台版更新後自然會跟上）。
//
// ── 輸出的形狀 ──
//   kinds         清單裡出現過的武器種類，依站上 WeaponKind 的順序
//   groups        { kinds, ids }：這些官方編號的元件只能裝在這些種類上；清單相同的併成一組，檔案才小。
//                 wType ＝ 這張清單就是 W 型元件本來就有的限制，圖鑑不必再寫一次
//   unrestricted  官方不限的編號。兩邊都沒有的編號＝查不到，站上退回元件自己的 allowedWeaponTypes（大類）
//
// 資料包一律唯讀開啟。

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { WeaponKind } from '../src/types/enums.ts'
import { latestGamePackage, latestTwGamePackage, openGamePackage, packageBuild } from './lib/gamePackage.mjs'
import { WEAPON_KIND } from './lib/weaponKinds.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'src', 'data', 'componentWeaponKinds.json')
const SITE = path.join(ROOT, 'src', 'utils', '__fixtures__', 'components.json')
const TABLE = 'ConfigDataWeaponEntryInfo'
const KIND_ORDER = Object.values(WeaponKind)

const args = process.argv.slice(2)
const WRITE = args.includes('--write')
const NO_CN = args.includes('--no-cn')
const argOf = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null)

const problems = []        // 會擋下寫入
const notes = []           // 只提醒

const pkgOf = (dir) => (fs.existsSync(path.join(dir, '遊戲資料.sqlite')) ? { label: path.basename(dir), dir } : null)
const twPkg = argOf('--db') ? pkgOf(argOf('--db')) : latestTwGamePackage()
const cnPkg = NO_CN ? null : argOf('--cn') ? pkgOf(argOf('--cn')) : latestGamePackage()
if (!twPkg) {
  console.error('✗ 找不到台版資料包。用 --db <資料夾> 指定，或把解包放在 E:\\Mecharashi_data_TW*\\遊戲參數\\')
  process.exit(1)
}
if (!cnPkg && !NO_CN) problems.push('找不到陸版資料包，台版還沒有的武器種類會不見。用 --cn <資料夾> 指定；確定不要就加 --no-cn')
const tw = openGamePackage(twPkg)
const cn = cnPkg ? openGamePackage(cnPkg) : null

// ─── 讀清單 ──────────────────────────────────────────────────────────────────

const TW = tw.table(TABLE)
const CN = cn?.table(TABLE) ?? new Map()
const weaponTypes = (pkg) => new Set([...(pkg?.table('ConfigDataWeaponInfo').values() ?? [])].map((w) => w.Type))
const twTypes = weaponTypes(tw)
/** 陸版有、台版還沒有的武器種類：台版的清單不會提到，要看陸版那一份 */
const cnOnly = new Set([...weaponTypes(cn)].filter((t) => WEAPON_KIND[t] && !twTypes.has(t)))

const listOf = (r) => r.InstallableEquipmentTypeList ?? []
const sorted = (list) => [...list].sort((a, b) => a - b).join()
const nameOf = (id) => (TW.has(id) ? tw : cn).text((TW.get(id) ?? CN.get(id)).NameStrKey)

/** 官方編號 → 種類名稱（站上順序）；null ＝ 不限 */
const limits = new Map()
const cnChanged = []
for (const id of [...new Set([...TW.keys(), ...CN.keys()])].sort((a, b) => a - b)) {
  const t = TW.get(id)
  const c = CN.get(id)
  if (t && c && sorted(listOf(t)) !== sorted(listOf(c).filter((x) => !cnOnly.has(x)))) cnChanged.push(id)
  const base = listOf(t ?? c)
  if (base.length === 0) { limits.set(id, null); continue }
  // 陸版清單是空的 ＝ 那邊不限，新種類當然也裝得上
  const extra = t && c ? [...cnOnly].filter((x) => listOf(c).length === 0 || listOf(c).includes(x)) : []
  const codes = [...new Set([...base, ...extra])]
  for (const x of codes) if (!KIND_ORDER.includes(WEAPON_KIND[x])) problems.push(`${nameOf(id)}（${id}）的清單有不認得的武器種類 ${x} → scripts/lib/weaponKinds.mjs 與 src/types/enums.ts`)
  limits.set(id, KIND_ORDER.filter((k) => codes.some((x) => WEAPON_KIND[x] === k)))
}

// ─── 分組 ────────────────────────────────────────────────────────────────────

const limited = [...limits].filter(([, kinds]) => kinds)
const usedKinds = KIND_ORDER.filter((k) => limited.some(([, kinds]) => kinds.includes(k)))
/** W 型元件（名稱是「觸元件W-…」「應元件W-…」）本來就只能裝這幾種 */
const isW = (id) => /^[觸触應应]元件W-/.test(nameOf(id))
const wKinds = usedKinds.filter((k) => limited.some(([id, kinds]) => isW(id) && kinds.includes(k)))
const groups = new Map()
for (const [id, kinds] of limited) {
  const wType = isW(id) && kinds.length === wKinds.length
  const key = `${wType}|${kinds.join()}`
  if (!groups.has(key)) groups.set(key, { ...(wType ? { wType } : {}), kinds, ids: [] })
  groups.get(key).ids.push(Number(id))
}
for (const [id, kinds] of limits) if (isW(id) && !kinds) problems.push(`${nameOf(id)}（${id}）是 W 型，官方卻沒有限制武器種類`)

const twBuild = packageBuild(twPkg)
const out = {
  tw: twBuild.build,
  /** 用到陸版內容時，取自哪一天的資料；null ＝ 沒有用到 */
  cnDate: cnOnly.size > 0 || [...CN.keys()].some((id) => !TW.has(id)) ? /(\d{8})$/.exec(cnPkg.label)?.[1] ?? cnPkg.label : null,
  kinds: usedKinds,
  groups: [...groups.values()].sort((a, b) => a.ids[0] - b.ids[0]),
  unrestricted: [...limits].filter(([, kinds]) => !kinds).map(([id]) => Number(id)),
}
const next = `{\n${Object.entries(out).map(([k, v]) => `"${k}": ${
  k === 'groups' ? `[\n${v.map((g) => `  ${JSON.stringify(g)}`).join(',\n')}\n]` : JSON.stringify(v)}`).join(',\n')}\n}\n`

// ─── 報告 ────────────────────────────────────────────────────────────────────

console.log(`元件可裝的武器種類｜台版 ${twPkg.label}（${twBuild.build}）｜陸版補充 ${cnPkg?.label ?? '不使用'}`)
console.log(`  有限制 ${limited.length} 筆（${groups.size} 種清單）、不限 ${out.unrestricted.length} 筆`)
console.log(`  取自陸版的武器種類：${[...cnOnly].map((x) => WEAPON_KIND[x]).join('、') || '沒有'}`)
const cnRows = [...limits.keys()].filter((id) => !TW.has(id))
console.log(`  取自陸版的元件：${cnRows.map((id) => `${nameOf(id)}（${id}）`).join('、') || '沒有'}`)
if (cnChanged.length) console.log(`  陸版改了既有清單、沒有採用：${cnChanged.map((id) => `${nameOf(id)}（${id}）`).join('、')}`)

/** 讀回檔案 → 編號對清單文字，拿來比差異 */
const flat = (d) => new Map([...d.groups.flatMap((g) => g.ids.map((id) => [id, g.kinds.join('・')])), ...d.unrestricted.map((id) => [id, '不限'])])
const prevText = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : null
const same = prevText === next
console.log(`\n${prevText === null ? '新檔' : same ? '和現在的檔案相同' : '和現在的檔案不同'}`)
if (prevText !== null && !same) {
  const a = flat(JSON.parse(prevText))
  const b = flat(out)
  const rows = [...new Set([...a.keys(), ...b.keys()])].filter((id) => a.get(id) !== b.get(id))
  for (const id of rows) console.log(`  ${limits.has(String(id)) ? nameOf(String(id)) : ''}（${id}）：${a.get(id) ?? '沒有這筆'} → ${b.get(id) ?? '拿掉了'}`)
  if (rows.length === 0) console.log('  清單內容沒有變，只有版號或分組不同')
}

const known = flat(out)
const site = JSON.parse(fs.readFileSync(SITE, 'utf8'))
const noId = site.filter((c) => !c.weaponEntryId)
const missing = site.filter((c) => c.weaponEntryId && !known.has(c.weaponEntryId))
if (noId.length) notes.push(`站上 ${noId.length} 筆元件沒有官方編號，會照大類判斷：${noId.map((c) => c.name).join('、')} → 後台補 gameRef.weaponEntryId`)
if (missing.length) notes.push(`站上 ${missing.length} 筆元件的官方編號不在清單裡，會照大類判斷：${missing.map((c) => `${c.name}（${c.weaponEntryId}）`).join('、')}`)
for (const id of cnRows) if (!site.some((c) => String(c.weaponEntryId) === id)) notes.push(`陸版的新元件站上還沒有：${nameOf(id)}（${id}）`)

console.log('\n檢查')
console.log(`  ${problems.length ? '✗' : '✅'} 武器種類與 W 型${problems.length ? `：${problems.length} 個問題` : '都對得上'}`)
for (const p of problems.slice(0, 20)) console.log(`     ✗ ${p}`)
console.log(`  ${noId.length || missing.length ? '⬜' : '✅'} 站上 ${site.length} 筆元件，查得到 ${site.length - noId.length - missing.length} 筆`)
for (const n of notes) console.log(`  ⬜ ${n}`)

if (problems.length) {
  console.log('\n有問題沒解決，不寫入。')
  process.exitCode = 1
} else {
  if (WRITE && !same) fs.writeFileSync(OUT, next, 'utf8')
  if (WRITE) console.log(same ? '\n✅ 檔案已經是最新的，沒有寫入' : '\n✅ 已寫入 src/data/componentWeaponKinds.json')
  console.log('\n下一步')
  if (!WRITE) console.log(same ? '  ✅ 檔案已經是最新的' : '  ⬜ node scripts/import-component-weapon-kinds.mjs --write')
  console.log('  ⬜ node scripts/gen-component-fixture.mjs     後台新增或改過元件時，先更新站上元件的快照再重跑本腳本')
  console.log('  ⬜ npm test')
}
tw.close(); cn?.close()
