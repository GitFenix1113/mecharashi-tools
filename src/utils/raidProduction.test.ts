import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  mainStage, materialsByStage, productionRows, raidGearKey, raidProductKey, raidSourceIndex, stageMaterials,
  type RaidProduct, type RaidProductionData,
} from './raidProduction.ts'

const DATA = JSON.parse(fs.readFileSync(new URL('../data/raidProduction.json', import.meta.url), 'utf8')) as RaidProductionData
const s19 = DATA.seasons['19']
const all = Object.values(DATA.seasons).flatMap((s) => s.items)
const laughing = s19.items.find((i) => i.weapon === 10215123)! // 笑謊者
const triumph = s19.items.find((i) => i.weapon === 10214123)! // 凱旋·改Ⅲ
const talent = s19.items.find((i) => i.backpack)! // 威能者背包

test('資料檔：第 2 期起每一期都有，每件只屬於一期，都有材料名稱與掉落關卡', () => {
  for (let seq = 2; seq <= 19; seq++) assert.ok(DATA.seasons[seq]?.items.length, `第 ${seq} 期沒有生產清單`)
  assert.equal(new Set(all.map(raidProductKey)).size, all.length)
  for (const s of Object.values(DATA.seasons)) {
    for (const i of s.items) {
      assert.ok(!!i.weapon !== !!i.backpack, '武器與背包二擇一')
      for (const [id, count] of i.materials) {
        assert.ok(DATA.materials[id], `材料 ${id} 沒有名稱`)
        assert.ok(count > 0 && s.drops[id]?.length, `材料 ${id} 沒有掉落關卡`)
      }
    }
  }
})

test('資料檔：專武的前置 S+ 就在同一期', () => {
  for (const s of Object.values(DATA.seasons)) {
    const splus = new Set(s.items.filter((i) => i.kind === 'splus').map((i) => i.weapon))
    for (const i of s.items) if (i.kind === 'ss') assert.ok(splus.has(i.from), `${i.weapon} 的前置 ${i.from} 不在同一期`)
  }
})

test('武器反查期數；沒有官方編號的查不到', () => {
  const index = raidSourceIndex(DATA)
  assert.equal(index.get(raidGearKey('weapon', 10215123)!)?.seq, 19)
  assert.equal(index.get(raidGearKey('backpack', talent.backpack)!)?.seq, 19)
  assert.equal(raidGearKey('weapon', undefined), undefined)
})

test('材料依掉落關卡分組，並挑出最該打的那一關', () => {
  assert.deepEqual(materialsByStage(s19, laughing).map((g) => g.groups), [[4]])
  assert.deepEqual(materialsByStage(s19, triumph).map((g) => g.groups), [[1, 2], [1, 3]])
  assert.equal(mainStage(s19, laughing), 4)
  assert.equal(mainStage(s19, triumph), 1) // 兩種勳章只有一號通道都掉
  assert.equal(mainStage(s19, talent), 4) // 三種材料有兩種在最終關
  assert.equal(mainStage(s19, { kind: 'ss', weapon: 1, materials: [[1, 1]] }), undefined)
})

test('一關的材料與用途：數量是做一件要幾個', () => {
  const g1 = stageMaterials(s19, 1)
  assert.deepEqual(g1.map((m) => DATA.materials[m.id]), ['黑曜石懸賞勳章Ⅰ', '黑曜石懸賞勳章Ⅱ'])
  assert.deepEqual(g1[1].uses.map((u) => [u.product.weapon, u.count]), [[20214123, 4], [10214123, 8]])
  assert.deepEqual(stageMaterials(s19, 9), [])
})

test('本期清單：S+ 與專武併成一列，沒有對應專武的 S+ 自己一列', () => {
  const rows = productionRows(s19)
  assert.deepEqual(rows.weapons.map((r) => [r.base?.weapon, r.product.weapon]), [[20214123, 20215123], [10214123, 10215123]])
  assert.equal(rows.special.length, 2)
  const lone: RaidProduct = { kind: 'splus', weapon: 5, materials: [] }
  assert.deepEqual(productionRows({ items: [lone], drops: {} }).weapons, [{ product: lone }])
})
