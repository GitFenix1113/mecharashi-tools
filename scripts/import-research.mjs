#!/usr/bin/env node
// 科研與 EX 技能匯入：遊戲參數資料包 → src/data/research/ 靜態 JSON（PLAN-066）。
//
//   node scripts/import-research.mjs            預覽：只印差異與檢查結果，不寫任何檔案
//   node scripts/import-research.mjs --write    寫入 src/data/research/（整批重寫）
//   --db <路徑>     指定台版資料包資料夾（內含 遊戲資料.sqlite；預設：E:\ 底下最新的 Mecharashi_data_TW*）
//   --cn <路徑>     指定陸版資料包資料夾（預設：E:\Mecharashi_Data 底下最新一包）
//   --no-cn         不補陸版先行內容（會把目前的陸版條目拿掉）
//
// ── 兩個來源怎麼合 ──
//   台版是正本：文字用官方繁中。陸版只用來補「台版還沒有的東西」（例：浮游刃），文字以 OpenCC 轉成繁中：
//     · 陸版獨有的整筆（EX 技能、特訓）→ 照收，標 cn: true
//     · 兩邊都有的節點，陸版在清單後面多加了項目 → 併進來，標 cn: true
//     · 陸版改了既有數值或刪了東西 → 不採用，只列在報告（台版更新後自然會跟上）
//   台版更新後重跑一次：原本標 cn 的會自動換成官方文字與數值，不必手動清。
//   轉出來的字不滿意，寫進 scripts/lib/researchOverrides.json 的 cnTexts（"簡中原文": "想要的繁中"）。
//
// ── 為什麼是靜態檔、不進 Firestore ──
//   科研以年為單位才變一次，沒有後台編輯的需要；靜態檔 0 讀取，每次改版差了什麼看 git diff 就知道。
//
// 資料包一律唯讀開啟。

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { latestGamePackage, latestTwGamePackage, openGamePackage, packageBuild } from './lib/gamePackage.mjs'
import { machine } from './lib/raidI18n.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = path.join(ROOT, 'src', 'data', 'research')
const ICON_DIR = path.join(ROOT, 'public', 'images', 'game', 'icons', 'skill')
const OVERRIDES = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'lib', 'researchOverrides.json'), 'utf8'))

const args = process.argv.slice(2)
const WRITE = args.includes('--write')
const NO_CN = args.includes('--no-cn')
const argOf = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null)

// ─── 列舉值對照（右邊一律是站上的寫法）──────────────────────────────────────

const CLASS = { 1: '格鬥家', 2: '突擊手', 3: '狙擊手', 4: '戰術家', 5: '守護者', 6: '機械師', 8: '調構師' }
const CLASS_ORDER = Object.values(CLASS)
const SLOT_KIND = { 1: 'pilot', 2: 'mech', 3: 'weapon' }
const WEAPON_KIND = {
  1: '拳套', 2: '長柄', 4: '打樁機', 8: '手盾', 16: '機槍', 32: '重機槍', 64: '霰彈槍', 128: '輕型狙擊步槍', 256: '狙擊步槍',
  512: '導彈', 1024: '火箭', 2048: '大盾', 4096: '電磁炮', 262144: '噴火器', 524288: '電鋸', 1048576: '刀劍',
  2097152: '浮游炮', 4194304: '粒子莢艙', 8388608: '浮游刃',
}
/** 技能的武器條件＝這個值時代表「不需要武器」（護衛、手臂修復這類） */
const NO_WEAPON = 131072
/** 樹：節點 ID 前三碼（特訓與埠的 ID 前兩碼＋0）→ 屬於哪一類、哪一種。機甲用 ArmorType 的「中甲」 */
const TREES = {
  110: ['pilot', '格鬥家'], 120: ['pilot', '突擊手'], 130: ['pilot', '狙擊手'], 140: ['pilot', '戰術家'],
  150: ['pilot', '守護者'], 160: ['pilot', '機械師'], 170: ['pilot', '調構師'],
  210: ['mech', '輕型'], 220: ['mech', '中甲'], 230: ['mech', '重型'],
  300: ['weapon', '通用武器'], 310: ['weapon', '格鬥武器'], 320: ['weapon', '突擊武器'],
  330: ['weapon', '射擊武器'], 340: ['weapon', '戰術武器'], 350: ['weapon', '盾牌武器'],
}
const NODE_TYPE = { 1: 'stat', 2: 'port', 3: 'training', 5: 'exSkill', 6: 'upgradePlan', 7: 'advancePlan' }
/** 機師與機甲的屬性編號。Pct 結尾＝百分比（0.2 ＝ 20%） */
const STAT = {
  9: 'melee', 10: 'assault', 11: 'shooting', 12: 'tactics', 13: 'engineering', 15: 'defense',
  416: 'meleePct', 417: 'assaultPct', 418: 'shootingPct', 419: 'tacticsPct', 420: 'engineeringPct', 422: 'defensePct',
  41: 'torsoHP', 42: 'torsoArmor', 43: 'leftArmHP', 44: 'leftArmArmor', 45: 'rightArmHP', 46: 'rightArmArmor', 47: 'legsHP', 48: 'legsArmor',
  51: 'torsoHPPct', 52: 'torsoArmorPct', 53: 'leftArmHPPct', 54: 'leftArmArmorPct', 55: 'rightArmHPPct', 56: 'rightArmArmorPct', 57: 'legsHPPct', 58: 'legsArmorPct',
  465: 'firepower', 466: 'firepowerPct', 100: 'accuracy', 99: 'accuracyPct', 114: 'evasion', 113: 'evasionPct', 556: 'antiCrit', 755: 'antiCritPct',
}
/** 武器的屬性編號 → [武器種類, 屬性]。種類是 null ＝ 各種武器共用一個編號，要看節點自己列了哪幾種 */
const WEAPON_STAT = {
  132: ['拳套', 'attack'], 136: ['拳套', 'accuracy'], 143: ['長柄', 'attack'], 146: ['長柄', 'accuracy'],
  152: ['打樁機', 'attack'], 155: ['打樁機', 'accuracy'], 161: ['手盾', 'attack'], 164: ['手盾', 'accuracy'],
  170: ['機槍', 'attack'], 173: ['機槍', 'accuracy'], 179: ['重機槍', 'attack'], 182: ['重機槍', 'accuracy'],
  188: ['霰彈槍', 'attack'], 191: ['霰彈槍', 'accuracy'], 197: ['輕型狙擊步槍', 'attack'], 200: ['輕型狙擊步槍', 'accuracy'],
  206: ['狙擊步槍', 'attack'], 209: ['狙擊步槍', 'accuracy'], 215: ['導彈', 'attack'], 218: ['導彈', 'accuracy'],
  224: ['火箭', 'attack'], 227: ['火箭', 'accuracy'], 233: ['大盾', 'attack'], 236: ['大盾', 'accuracy'],
  242: ['電磁炮', 'attack'], 245: ['電磁炮', 'accuracy'], 668: ['噴火器', 'attack'], 671: ['噴火器', 'accuracy'],
  687: ['電鋸', 'attack'], 690: ['電鋸', 'accuracy'], 706: ['刀劍', 'attack'], 709: ['刀劍', 'accuracy'],
  768: ['浮游炮', 'attack'], 771: ['浮游炮', 'accuracy'], 848: ['粒子莢艙', 'attack'], 851: ['粒子莢艙', 'accuracy'],
  887: ['浮游刃', 'attack'], 890: ['浮游刃', 'accuracy'],
  618: [null, 'crit'], 360: [null, 'durability'],
}

// ─── 開資料包 ────────────────────────────────────────────────────────────────

const problems = []        // 會擋下寫入
const notes = []           // 只提醒
const fail = (m) => { problems.push(m) }

const pkgOf = (dir) => (fs.existsSync(path.join(dir, '遊戲資料.sqlite')) ? { label: path.basename(dir), dir } : null)
const twPkg = argOf('--db') ? pkgOf(argOf('--db')) : latestTwGamePackage()
const cnPkg = NO_CN ? null : argOf('--cn') ? pkgOf(argOf('--cn')) : latestGamePackage()
if (!twPkg) {
  console.error('✗ 找不到台版資料包。用 --db <資料夾> 指定，或把解包放在 E:\\Mecharashi_data_TW*\\遊戲參數\\')
  process.exit(1)
}
if (!cnPkg && !NO_CN) fail('找不到陸版資料包，陸版先行內容會不見。用 --cn <資料夾> 指定；確定不要就加 --no-cn')
const tw = openGamePackage(twPkg)
const cn = cnPkg ? openGamePackage(cnPkg) : null

const RESEARCH_TABLES = ['RnDNodeInfo', 'RnDCollectionInfo', 'RnDExpertiseNodeInfo', 'RnDExpertiseSlotNodeInfo']
const load = (pkg, name) => pkg.table(`ConfigData${name}`)

// ─── 文字 ────────────────────────────────────────────────────────────────────

const usedFixes = new Set()
const usedCnTexts = new Set()
const cnTexts = new Map()          // 報告用：簡中 → 轉出來的繁中
function fixText(s) {
  let out = s
  for (const f of OVERRIDES.textFixes) if (out.includes(f.from)) { out = out.split(f.from).join(f.to); usedFixes.add(f.from) }
  return out
}
/** 讀一筆文字。fromCn ＝ 這一筆只有陸版有，簡中轉繁中 */
function text(key, fromCn) {
  if (!key) return ''
  if (!fromCn) return fixText(tw.text(key))
  const raw = cn.text(key)
  if (!raw) return ''
  const manual = OVERRIDES.cnTexts[raw]
  if (manual != null) usedCnTexts.add(raw)
  const out = fixText(manual ?? machine(raw))
  cnTexts.set(raw, out)
  return out
}
const plain = (s) => s.replace(/<[^>]+>/g, '')
/** 說明裡的 <buf ID=n>[名稱]</buf> → 純文字 [名稱] ＋ 站上的引用表（與 pilotSkills 的 descriptionRefs 同形狀） */
function withRefs(s, where) {
  const refs = {}
  for (const [, id, label] of s.matchAll(/<buf ID=(\d+)>\[([^\]]+)\]<\/buf>/g)) {
    const ref = OVERRIDES.bufRefs[id]
    if (ref) refs[label] = ref
    else notes.push(`${where} 的 [${label}]（效果 ${id}）還沒有對到站上的條目 → researchOverrides.json 的 bufRefs`)
  }
  return { description: plain(s), ...(Object.keys(refs).length ? { descriptionRefs: refs } : {}) }
}
const baseName = (s) => (s || '').split('/').at(-1)
const icons = new Set()
const icon = (s) => { const k = baseName(s); if (k) icons.add(k); return k }

// ─── 合併台版與陸版 ──────────────────────────────────────────────────────────

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const isTextKey = (k) => k.endsWith('StrKey') || k === '_source'
/** 陸版清單是「台版清單＋多出來的項目」→ 回多出來的；否則回 null */
function pureAdditions(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return null
  const rest = [...b]
  for (const x of a) {
    const i = rest.findIndex((y) => same(x, y))
    if (i < 0) return null
    rest.splice(i, 1)
  }
  return rest
}

const cnOnly = {}                  // 表 → Set<id>：陸版獨有
const cnMerged = {}                // 表 → Set<id>：台版的筆，併進了陸版多出來的項目
const ignored = []                 // 陸版改了既有內容，不採用
function mergeTable(name) {
  const a = load(tw, name)
  cnOnly[name] = new Set(); cnMerged[name] = new Set()
  if (!cn) return a
  const out = new Map(a)
  for (const [id, y] of load(cn, name)) {
    const x = a.get(id)
    if (!x) { out.set(id, y); cnOnly[name].add(id); continue }
    let merged = null
    for (const k of Object.keys(x)) {
      if (isTextKey(k) || same(x[k], y[k])) continue
      const add = pureAdditions(x[k], y[k])
      if (add?.length) merged = { ...(merged ?? x), [k]: [...x[k], ...add] }
      else if (!add) ignored.push(`${name} ${id} 的 ${k}`)
    }
    if (merged) { out.set(id, merged); cnMerged[name].add(id) }
  }
  return new Map([...out].sort((p, q) => Number(p[0]) - Number(q[0])))
}
const [NODES, MATRICES, TRAININGS, PORTS] = RESEARCH_TABLES.map(mergeTable)
const cnFlag = (table, id) => (cnOnly[table].has(id) || cnMerged[table].has(id) ? { cn: true } : {})

/** 被引用到的附屬記錄（技能、被動、材料）：台版有就用台版，沒有才用陸版 */
function related(table, id) {
  const t = tw.rec(`ConfigData${table}`, id)
  if (t) return { rec: t, fromCn: false }
  const c = cn?.rec(`ConfigData${table}`, id)
  if (c) return { rec: c, fromCn: true }
  fail(`${table} ${id} 兩邊都查不到`)
  return null
}

// ─── EX 技能（第 4 技能格的「·改」技能）──────────────────────────────────────

const unlockedBy = new Map()       // EX 技能 ID → [{ class, node }]
for (const [id, v] of NODES) {
  if (NODE_TYPE[v.NodeType] !== 'exSkill') continue
  const cls = TREES[id.slice(0, 3)]?.[1]
  for (const s of v.NodeConfigIdList) (unlockedBy.get(s) ?? unlockedBy.set(s, []).get(s)).push({ cls, node: Number(id) })
}
/** 原版技能：同名去掉「·改」。範圍限通用技能的編號段，免得撞到機師專屬技能 */
const baseByName = new Map()
for (const [id, v] of load(tw, 'MainSkillInfo')) if (/^7000\d\d$/.test(id) && !unlockedBy.has(Number(id))) baseByName.set(text(v.NameStrKey), Number(id))
if (cn) for (const [id, v] of load(cn, 'MainSkillInfo')) {
  if (/^7000\d\d$/.test(id) && !unlockedBy.has(Number(id)) && !tw.rec('ConfigDataMainSkillInfo', id)) baseByName.set(fixText(machine(cn.text(v.NameStrKey))), Number(id))
}

const exSkills = [...unlockedBy.keys()].sort((a, b) => a - b).flatMap((gameId) => {
  const r = related('MainSkillInfo', gameId)
  if (!r) return []
  const s = r.rec
  const name = text(s.NameStrKey, r.fromCn)
  const from = unlockedBy.get(gameId)
  // 同一種武器會因為左右手各列一次，去重
  const kinds = [...new Set(s.WeaponActiveSkillList.filter((w) => w.type !== NO_WEAPON).map((w) => WEAPON_KIND[w.type] ?? fail(`EX 技能 ${name} 有不認得的武器種類 ${w.type}`)))].filter(Boolean)
  const requires = text(s.MatchEquipmentTypeStrKey, r.fromCn)
  const baseGameId = baseByName.get(name.replace(/·改$/, ''))
  return [{
    id: `ex_${gameId}`,
    gameId,
    name,
    // 圖示檔名的字頭就是官方分類：order＝指令技能、main＝主動技能（與站上 22 筆原版技能的 type 逐筆相同）
    type: /_order_/.test(s.Icon) ? '指令技能' : '主動技能',
    ap: Number(s.ApCost) || 0,
    cd: s.ShowCd,
    icon: icon(s.Icon),
    ...(kinds.length ? { weaponKinds: kinds } : {}),
    ...(requires ? { requires } : {}),
    ...withRefs(text(s.SkillDescStrKey, r.fromCn), `EX 技能 ${name}`),
    // 斬擊、火焰噴射這幾個沒有通用的原版技能，欄位就不出現
    ...(baseGameId ? { baseGameId } : {}),
    classes: CLASS_ORDER.filter((c) => from.some((f) => f.cls === c)),
    nodes: from.map((f) => f.node),
    ...(r.fromCn ? { cn: true } : {}),
  }]
})

// ─── 特訓與埠 ────────────────────────────────────────────────────────────────

const scopeOf = (id) => TREES[`${id.slice(0, 2)}0`]?.[1] ?? fail(`特訓／埠 ${id} 不屬於任何一棵樹`)
const trainings = [...TRAININGS].flatMap(([id, v]) => {
  const fromCn = cnOnly.RnDExpertiseNodeInfo.has(id)
  const kinds = new Set(v.SlotEffectInfoList.map((e) => SLOT_KIND[e.NodeEffectType]))
  if (kinds.size !== 1 || kinds.has(undefined)) fail(`特訓 ${id} 的埠種類不單純`)
  const kind = [...kinds][0]
  const name = text(v.NameStrKey, fromCn)
  if (v.SpecialityPassiveList.length !== 1) fail(`特訓 ${name} 的效果不是剛好一條`)
  const p = related('PassiveSkillInfo', v.SpecialityPassiveList[0])
  if (!p) return []
  return [{
    id: Number(id),
    kind,
    scope: scopeOf(id),
    // 機甲特訓的對象參數 0 ＝ 不限尺寸
    ...(kind === 'mech' && v.SlotEffectInfoList[0].Param === 0 ? { anyScope: true } : {}),
    name,
    description: plain(text(p.rec.SkillDescStrKey, p.fromCn)),
    icon: icon(v.Icon),
    ports: v.SlotEffectInfoList.map((e) => e.Index + 1),
    group: v.IncompatibleGroup,
    tier: name.endsWith('Ⅱ') ? 2 : 1,
    ...(v.PreRequisiteNode ? { requires: v.PreRequisiteNode } : {}),
    ...(fromCn ? { cn: true } : {}),
  }]
})
const ports = [...PORTS].map(([id, v]) => ({
  id: Number(id), kind: SLOT_KIND[v.SlotEffectInfoList[0].NodeEffectType], scope: scopeOf(id), port: v.SlotEffectInfoList[0].Index + 1,
}))

// ─── 樹、矩陣、節點 ──────────────────────────────────────────────────────────

const trees = Object.entries(TREES).map(([id, [kind, scope]]) => ({ id: Number(id), kind, scope }))
const matrixOf = new Map()
const matrices = [...MATRICES].map(([id, v]) => {
  for (const n of v.NodeList) matrixOf.set(n, Number(id))
  return {
    id: Number(id), tree: Number(`${id.slice(0, 2)}0`), name: text(v.NameStrKey), core: v.CoreNode, layer: v.Layer, deg: v.Deg, icon: baseName(v.Image),
    ...(v.PreCollectionIdList.length ? { requires: v.PreCollectionIdList } : {}),
  }
})

/** 定點數 → 一般數字，去掉 0.19999999995 這種尾巴 */
const num = (p) => Math.round(tw.fx(p.Value) * 1e6) / 1e6
const nodes = []
const sums = new Map()             // `${樹}|${ss}` → 屬性加總
const weaponSums = {}
const add = (o, k, v) => { o[k] = Math.round(((o[k] ?? 0) + v) * 1e6) / 1e6 }
for (const [id, v] of NODES) {
  const type = NODE_TYPE[v.NodeType]
  if (!type) { fail(`節點 ${id} 的類型 ${v.NodeType} 不認得`); continue }
  const treeId = id.slice(0, 3)
  // 調構師那棵樹是一條直線，沒有矩陣
  const matrix = matrixOf.get(Number(id))
  if (!matrix && v.ProcessPercent < 0) fail(`節點 ${id} 不屬於任何矩陣`)
  const ssOnly = v.NodeEffectInfoList.some((e) => e.Param2 === 8)
  const kinds = v.NodeEffectInfoList.filter((e) => e.NodeEffectType === 3).map((e) => WEAPON_KIND[e.Param]).filter(Boolean)
  const stats = {}
  const weaponStats = {}
  for (const p of [...v.EffectPropertyInfoList, ...v.EffectGlobalPropertyInfoList]) {
    const x = num(p)
    if (STAT[p.Id]) {
      stats[STAT[p.Id]] = x
      const key = `${treeId}|${ssOnly ? 1 : 0}`
      add(sums.get(key) ?? sums.set(key, {}).get(key), STAT[p.Id], x)
    } else if (WEAPON_STAT[p.Id]) {
      const [kind, stat] = WEAPON_STAT[p.Id]
      for (const k of kind ? [kind] : kinds) {
        (weaponStats[k] ??= {})[stat] = x
        add(weaponSums[k] ??= {}, stat, x)
      }
    } else fail(`節點 ${id} 有不認得的屬性 ${p.Id}`)
  }
  const isPlan = type === 'upgradePlan' || type === 'advancePlan'
  nodes.push({
    id: Number(id), type, tree: Number(treeId), ...(matrix ? { matrix } : {}), layer: v.Layer, deg: v.Deg, icon: baseName(v.Icon),
    ...(v.PreNodeIdList.length ? { requires: v.PreNodeIdList } : {}),
    ...(v.ActiveCostNormalItemList.length ? { cost: Object.fromEntries(v.ActiveCostNormalItemList.map((c) => [c.NormalItemId, c.Count])) } : {}),
    ...(v.ActiveCostCurrencyList.length ? { credits: v.ActiveCostCurrencyList.reduce((n, c) => n + c.Count, 0) } : {}),
    ...(Object.keys(stats).length ? { stats } : {}),
    ...(Object.keys(weaponStats).length ? { weaponStats } : {}),
    ...(ssOnly ? { ssOnly: true } : {}),
    ...(v.NodeConfigIdList.length ? { unlocks: v.NodeConfigIdList } : {}),
    // 調構師的節點不花材料，靠整體科研進度（%）自動點亮
    ...(v.ProcessPercent >= 0 ? { progress: v.ProcessPercent } : {}),
    ...(isPlan ? { plans: [...text(v.DescStrKey).matchAll(/解鎖【(.+?)】/g)].map((m) => m[1]) } : {}),
    ...cnFlag('RnDNodeInfo', id),
  })
}

const materials = [...new Set(nodes.flatMap((n) => Object.keys(n.cost ?? {})))].sort((a, b) => a - b).flatMap((id) => {
  const r = related('NormalItemInfo', id)
  return r ? [{ id: Number(id), name: text(r.rec.NameStrKey, r.fromCn), description: plain(text(r.rec.DescStrKey, r.fromCn)), icon: baseName(r.rec.Icon) }] : []
})

// ─── 全部點滿的加成（由節點加總，不手動維護）──────────────────────────────────

const bonuses = {
  pilotByClass: {}, mechByArmor: {}, mechByArmorSS: {}, weaponByKind: weaponSums,
}
for (const [key, s] of sums) {
  const [tree, ss] = key.split('|')
  const [kind, scope] = TREES[tree]
  if (kind === 'pilot' && ss === '0') bonuses.pilotByClass[scope] = s
  else if (kind === 'mech') bonuses[ss === '1' ? 'mechByArmorSS' : 'mechByArmor'][scope] = s
  else fail(`加總 ${scope} 出現沒預期的組合（SS 限定＝${ss}）`)
}

// ─── 斷鏈檢查 ────────────────────────────────────────────────────────────────

const nodeIds = new Set(nodes.map((n) => n.id))
const trainingIds = new Set(trainings.map((t) => t.id))
const portIds = new Set(ports.map((p) => p.id))
const exIds = new Set(exSkills.map((e) => e.gameId))
const matrixIds = new Set(matrices.map((m) => m.id))
for (const n of nodes) {
  for (const r of n.requires ?? []) if (!nodeIds.has(r)) fail(`節點 ${n.id} 的前置 ${r} 不存在`)
  const pool = { port: portIds, training: trainingIds, exSkill: exIds }[n.type]
  for (const u of n.unlocks ?? []) if (pool && !pool.has(u)) fail(`節點 ${n.id} 解鎖的 ${u} 不存在`)
}
for (const m of matrices) for (const r of m.requires ?? []) if (!matrixIds.has(r)) fail(`矩陣 ${m.id} 的前置 ${r} 不存在`)
for (const t of trainings) if (t.requires && !trainingIds.has(t.requires)) fail(`特訓 ${t.name} 的前置 ${t.requires} 不存在`)
for (const [what, list] of Object.entries({ exSkills, trainings, matrices, materials })) {
  for (const x of list) if (!x.name || ('description' in x && what !== 'materials' && !x.description)) fail(`${what} ${x.id} 缺文字`)
}

// ─── 輸出與報告 ──────────────────────────────────────────────────────────────

const twBuild = packageBuild(twPkg)
const cnUsed = [...exSkills, ...trainings, ...nodes].some((x) => x.cn)
const meta = {
  tw: { build: twBuild.build, buildTime: twBuild.buildTime },
  /** 陸版先行內容取自哪一天的資料；null ＝ 目前沒有任何先行內容 */
  cnDate: cnUsed ? /(\d{8})$/.exec(cnPkg.label)?.[1] ?? cnPkg.label : null,
}
const files = {
  'meta.json': meta, 'exSkills.json': exSkills, 'trainings.json': { ports, trainings }, 'trees.json': { trees, matrices },
  'nodes.json': nodes, 'materials.json': materials, 'bonuses.json': bonuses,
}
/** 一筆一行：改版後的 git diff 直接看得出動了哪幾筆 */
const rows = (list) => `[\n${list.map((x) => `  ${JSON.stringify(x)}`).join(',\n')}\n]`
const render = (v) => (Array.isArray(v) ? `${rows(v)}\n`
  : Object.values(v).every(Array.isArray) ? `{\n${Object.entries(v).map(([k, l]) => `"${k}": ${rows(l)}`).join(',\n')}\n}\n`
  : `${JSON.stringify(v, null, 2)}\n`)

console.log(`科研匯入｜台版 ${twPkg.label}（${twBuild.build}）｜陸版補充 ${cnPkg?.label ?? '不使用'}`)
const count = (k) => ({ 'exSkills.json': exSkills.length, 'trainings.json': `${trainings.length}＋埠 ${ports.length}`, 'trees.json': `${trees.length} 樹＋${matrices.length} 矩陣`, 'nodes.json': nodes.length, 'materials.json': materials.length })[k]
let changed = 0
for (const [name, data] of Object.entries(files)) {
  const file = path.join(OUT_DIR, name)
  const next = render(data)
  const prev = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : null
  let diff = '新檔'
  if (prev === next) diff = '沒有變動'
  else if (prev != null) {
    const a = new Set(prev.split('\n')), b = new Set(next.split('\n'))
    diff = `少 ${[...a].filter((l) => !b.has(l)).length} 行、多 ${[...b].filter((l) => !a.has(l)).length} 行`
  }
  if (prev !== next) changed++
  console.log(`  ${name.padEnd(16)} ${String(count(name) ?? '').padEnd(18)} ${diff}`)
}

console.log('\n陸版先行內容（台版更新後重跑，會自動換成官方文字）')
if (!cnUsed) console.log('  沒有')
else {
  console.log(`  整筆新增：${[...exSkills, ...trainings].filter((x) => x.cn).map((x) => x.name).join('、') || '沒有'}`)
  console.log(`  多了內容的節點：${nodes.filter((n) => n.cn).length} 個`)
  for (const [a, b] of cnTexts) console.log(`  轉換：${plain(a)} → ${plain(b)}`)
}
if (ignored.length) console.log(`  陸版改了既有內容、沒有採用：${ignored.length} 處（${ignored.slice(0, 5).join('、')}${ignored.length > 5 ? '…' : ''}）`)

const missing = [...icons].filter((k) => !fs.existsSync(path.join(ICON_DIR, `${k}.webp`)))
if (missing.length) notes.push(`圖庫缺 ${missing.length} 張圖示：${missing.join('、')}`)
for (const f of OVERRIDES.textFixes) if (!usedFixes.has(f.from)) notes.push(`修正「${f.from}→${f.to}」已經用不到，可以從 researchOverrides.json 刪掉`)
for (const k of Object.keys(OVERRIDES.cnTexts)) if (!usedCnTexts.has(k)) notes.push(`陸版譯文「${k}」已經用不到，可以從 researchOverrides.json 刪掉`)

console.log('\n檢查')
console.log(`  ${problems.length ? '✗' : '✅'} 關聯、文字、屬性編號${problems.length ? `：${problems.length} 個問題` : '都對得上'}`)
for (const p of problems.slice(0, 20)) console.log(`     ✗ ${p}`)
for (const n of notes) console.log(`  ⬜ ${n}`)

if (problems.length) {
  console.log('\n有問題沒解決，不寫入。')
  process.exitCode = 1
} else if (WRITE) {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(OUT_DIR, name), render(data), 'utf8')
  console.log(`\n✅ 已寫入 src/data/research/（${changed} 個檔案有變動）`)
}
if (!problems.length) {
  console.log('\n下一步')
  if (!WRITE) console.log(`  ${changed ? '⬜ node scripts/import-research.mjs --write' : '✅ 檔案已經是最新的'}`)
  console.log('  ⬜ node scripts/check-share-ids.mjs           有新的 EX 技能時會列出「還沒有號碼」')
  console.log('  ⬜ node scripts/check-share-ids.mjs --accept  確認後發號')
  console.log('  ⬜ npm test')
}
tw.close(); cn?.close()
