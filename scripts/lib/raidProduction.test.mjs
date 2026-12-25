import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildRaidProduction, serializeRaidProduction } from './raidProduction.mjs'

const every = ['normal', 'hard']
const cn = {
  materials: { 1: '雷击武器手册Ⅰ', 2: '特遣悬赏勋章Ⅳ' },
  production: {
    2: { items: [{ kind: 'ss', weapon: 101, from: 100, name: '简体名', materials: [[1, 6]] }], drops: { 1: { 4: every } } },
    20: { items: [{ kind: 'splus', weapon: 200, name: '凯旋·改Ⅲ', materials: [[2, 8]] }], drops: { 2: { 3: every, 1: every } } },
  },
}
const tw = {
  materials: { 1: '雷擊武器手冊Ⅰ' },
  production: { 2: { items: [{ kind: 'ss', weapon: 101, from: 100, name: '台版名', materials: [[1, 6]] }], drops: { 1: { 4: every } } } },
}
const none = { weapon: new Set(), backpack: new Set() }

test('台版有的期用台版，沒有的期用陸版並轉繁體；站上有的產物不寫名稱', () => {
  const r = buildRaidProduction(cn, tw, { weapon: new Set([101]), backpack: new Set() })
  assert.deepEqual(r.data.seasons['2'], { items: [{ kind: 'ss', weapon: 101, from: 100, materials: [[1, 6]] }], drops: { 1: [4] } })
  assert.equal(r.data.materials[1], '雷擊武器手冊Ⅰ')
  assert.equal(r.data.materials[2], '特遣懸賞勳章Ⅳ')
  assert.deepEqual(r.data.seasons['20'].drops, { 2: [1, 3] })
  assert.equal(r.data.seasons['20'].items[0].name, '凱旋·改Ⅲ')
  assert.deepEqual(r.unlinked, ['第 20 期 凱旋·改Ⅲ（武器 200）'])
  assert.deepEqual(r.oddDrops, [])
  assert.equal(r.count, 2)
})

test('沒有台版資料包也能產生', () => {
  assert.equal(buildRaidProduction(cn, null, none).data.materials[1], '雷擊武器手冊Ⅰ')
})

test('初試不掉、或找不到掉落關卡的材料要報出來', () => {
  const odd = structuredClone(cn)
  odd.production[2].drops = { 1: { 4: ['hell'] } }
  odd.production[20].drops = {}
  const r = buildRaidProduction(odd, null, none)
  assert.equal(r.oddDrops.length, 2)
  assert.match(r.oddDrops[0], /第 4 關的初試不掉/)
  assert.match(r.oddDrops[1], /找不到掉落的關卡/)
})

test('輸出是合法 JSON，而且一件一行', () => {
  const { data } = buildRaidProduction(cn, tw, none)
  const text = serializeRaidProduction(data)
  assert.deepEqual(JSON.parse(text), JSON.parse(JSON.stringify(data)))
  assert.equal(text.split('\n').filter((l) => l.includes('"kind"')).length, 2)
})
