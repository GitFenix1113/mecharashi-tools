// 科研靜態檔的把關 —— PLAN-066
//
// src/data/research/*.json 是腳本產生的，這裡擋的是「重跑之後悄悄少了東西」：
// 斷鏈、筆數變少、全滿加成跑掉、EX 技能沒有分享碼號碼。官方改版真的動到數字時，改這裡的期望值再提交。

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import type {
  ExSkill, ResearchBonuses, ResearchMaterial, ResearchMatrix, ResearchMeta, ResearchNode, ResearchTree, Training, TrainingPort,
} from '../types'
import { ArmorType, PilotClass, WeaponKind } from '../types/enums.ts'

const read = <T>(name: string) => JSON.parse(fs.readFileSync(new URL(`../data/research/${name}.json`, import.meta.url), 'utf8')) as T
const exSkills = read<ExSkill[]>('exSkills')
const { ports, trainings } = read<{ ports: TrainingPort[]; trainings: Training[] }>('trainings')
const { trees, matrices } = read<{ trees: ResearchTree[]; matrices: ResearchMatrix[] }>('trees')
const nodes = read<ResearchNode[]>('nodes')
const materials = read<ResearchMaterial[]>('materials')
const bonuses = read<ResearchBonuses>('bonuses')
const meta = read<ResearchMeta>('meta')

const idSet = (list: readonly { id: number }[]) => new Set(list.map((x) => x.id))
const CLASSES = new Set<string>(Object.values(PilotClass))
const ARMORS = new Set<string>(Object.values(ArmorType))
const KINDS = new Set<string>(Object.values(WeaponKind))

test('編號不重複，筆數沒有變少', () => {
  for (const [name, list, min] of [
    ['EX 技能', exSkills, 17], ['特訓', trainings, 230], ['埠', ports, 33], ['樹', trees, 16],
    ['矩陣', matrices, 172], ['節點', nodes, 1962], ['材料', materials, 75],
  ] as const) {
    assert.equal(new Set(list.map((x) => x.id)).size, list.length, `${name} 有重複的編號`)
    assert.ok(list.length >= min, `${name} 剩 ${list.length} 筆，原本至少 ${min} 筆`)
  }
})

test('互相引用的編號都找得到', () => {
  const N = idSet(nodes), M = idSet(matrices), T = idSet(trainings), TREE = idSet(trees), MAT = idSet(materials)
  const unlockable = { port: idSet(ports), training: T, exSkill: new Set(exSkills.map((e) => e.gameId)) } as Record<string, Set<number>>
  for (const n of nodes) {
    assert.ok(TREE.has(n.tree), `節點 ${n.id} 的樹`)
    if (n.matrix) assert.ok(M.has(n.matrix), `節點 ${n.id} 的矩陣`)
    else assert.ok(n.progress != null, `節點 ${n.id} 沒有矩陣，只有靠進度點亮的調構師可以`)
    for (const r of n.requires ?? []) assert.ok(N.has(r), `節點 ${n.id} 的前置 ${r}`)
    for (const m of Object.keys(n.cost ?? {})) assert.ok(MAT.has(Number(m)), `節點 ${n.id} 的材料 ${m}`)
    if (n.type in unlockable) {
      assert.ok(n.unlocks?.length, `節點 ${n.id} 應該解鎖東西`)
      for (const u of n.unlocks!) assert.ok(unlockable[n.type].has(u), `節點 ${n.id} 解鎖的 ${u}`)
    }
  }
  for (const m of matrices) {
    assert.ok(TREE.has(m.tree) && N.has(m.core), `矩陣 ${m.id}`)
    for (const r of m.requires ?? []) assert.ok(M.has(r), `矩陣 ${m.id} 的前置 ${r}`)
  }
  for (const t of trainings) if (t.requires) assert.ok(T.has(t.requires), `特訓 ${t.name} 的前置`)
  for (const e of exSkills) for (const n of e.nodes) assert.ok(N.has(n), `${e.name} 的解鎖節點 ${n}`)
})

test('每個特訓、埠、EX 技能都有節點解鎖得到', () => {
  const unlocked = (type: ResearchNode['type']) => new Set(nodes.filter((n) => n.type === type).flatMap((n) => n.unlocks ?? []))
  const T = unlocked('training'), P = unlocked('port'), E = unlocked('exSkill')
  assert.deepEqual(trainings.filter((t) => !T.has(t.id)).map((t) => t.name), [])
  assert.deepEqual(ports.filter((p) => !P.has(p.id)).map((p) => p.id), [])
  assert.deepEqual(exSkills.filter((e) => !E.has(e.gameId)).map((e) => e.name), [])
})

test('職業、裝甲、武器種類用的是站上的寫法', () => {
  for (const e of exSkills) {
    assert.ok(e.classes.length > 0 && e.classes.every((c) => CLASSES.has(c)), `${e.name} 的職業`)
    assert.ok((e.weaponKinds ?? []).every((k) => KINDS.has(k)), `${e.name} 的武器種類`)
  }
  for (const t of trainings) {
    if (t.kind === 'pilot') assert.ok(CLASSES.has(t.scope), t.name)
    if (t.kind === 'mech') assert.ok(ARMORS.has(t.scope), t.name)
    assert.ok(t.ports.length > 0 && t.ports.every((p) => p >= 1 && p <= 3), t.name)
  }
  for (const n of nodes) for (const k of Object.keys(n.weaponStats ?? {})) assert.ok(KINDS.has(k), `節點 ${n.id} 的 ${k}`)
  assert.deepEqual(Object.keys(bonuses.pilotByClass).sort(), [...CLASSES].sort())
  assert.deepEqual(Object.keys(bonuses.mechByArmor).sort(), [...ARMORS].sort())
})

test('文字齊全，沒有殘留的標籤或簡體用字', () => {
  const texts = [...exSkills, ...trainings].flatMap((x) => [x.name, x.description])
  assert.deepEqual(texts.filter((s) => !s || /[<>]|ST:|精准|伤害|攻击|浮遊|遊刃/.test(s)), [])
  // 說明裡的 [名稱] 要嘛有引用、要嘛就不該用方括號
  for (const e of exSkills) {
    for (const [, label] of e.description.matchAll(/\[([^\]]+)\]/g)) assert.ok(e.descriptionRefs?.[label], `${e.name} 的 [${label}] 沒有引用`)
  }
})

test('同一個互斥組不會跨種類，Ⅱ 階與它的 Ⅰ 階同組', () => {
  const byGroup = new Map<number, Set<string>>()
  for (const t of trainings) (byGroup.get(t.group) ?? byGroup.set(t.group, new Set()).get(t.group)!).add(t.kind)
  assert.deepEqual([...byGroup].filter(([, kinds]) => kinds.size > 1), [])
  const byId = new Map(trainings.map((t) => [t.id, t]))
  for (const t of trainings) if (t.tier === 2 && t.requires) assert.equal(byId.get(t.requires)!.group, t.group, t.name)
})

test('全滿加成：抽樣對照遊戲畫面與 EN wiki 的數字', () => {
  assert.equal(bonuses.pilotByClass['格鬥家'].melee, 2244)
  assert.equal(bonuses.pilotByClass['守護者'].melee, 1884)
  assert.equal(bonuses.pilotByClass['調構師'].tactics, 2244)
  assert.equal(bonuses.pilotByClass['狙擊手'].shootingPct, 0.2)
  assert.equal(bonuses.mechByArmor['中甲'].torsoHP, 6202)
  assert.equal(bonuses.mechByArmorSS['中甲'].firepower, 333)
  assert.equal(bonuses.weaponByKind['狙擊步槍']?.attack, 462)
  // 大盾與手盾共用同一個官方屬性編號，要依節點對象分開算
  assert.equal(bonuses.weaponByKind['大盾']?.durability, 1716)
  assert.equal(bonuses.weaponByKind['手盾']?.durability, 604)
})

test('陸版先行內容有標記；meta 的日期與有沒有標記一致', () => {
  const ahead = [...exSkills, ...trainings, ...nodes].filter((x) => x.cn)
  assert.equal(meta.cnDate !== null, ahead.length > 0)
  assert.match(meta.tw.build, /\S/)
})

test('⚠ 每個 EX 技能都有分享碼號碼（沒有的話會被靜默濾出分享碼）', () => {
  const registry = JSON.parse(fs.readFileSync(new URL('../utils/loadoutCode/shareIdRegistry.json', import.meta.url), 'utf8'))
  const aliases = registry.kinds.pilotSkill.aliases as Record<string, number>
  assert.deepEqual(
    exSkills.filter((e) => !Number.isInteger(aliases[e.id])).map((e) => `${e.id} ${e.name}`), [],
    '跑 node scripts/check-share-ids.mjs --accept 發號',
  )
})
