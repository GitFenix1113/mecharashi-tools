import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { GameBuff } from '../../types/index.ts'
import { ALLY_EFFECTS, allyLabel, buildBuffTexts, declaredOf, findPick, newPick, pickLayers, withLevel, type AllyPick } from './allyEffects.ts'

const effect = (key: string) => ALLY_EFFECTS.find((e) => e.key === key)!
const pick = (key: string, id: number, layers = '1'): AllyPick => ({ key, id, layers })

test('清單：種類、編號、名稱都不重複；疊得起來的上限大於 1；有好幾級時每級都有標示', () => {
  const ids = ALLY_EFFECTS.flatMap((e) => e.levels.map((l) => l.id))
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(new Set(ALLY_EFFECTS.map((e) => e.key)).size, ALLY_EFFECTS.length)
  assert.equal(new Set(ids.map(allyLabel)).size, ids.length)
  for (const e of ALLY_EFFECTS) {
    assert.ok(e.levels.length > 0 && e.from, e.key)
    for (const l of e.levels) {
      assert.ok(l.max === undefined || l.max > 1, `${e.key} ${l.id}`)
      if (e.levels.length > 1) assert.ok(l.label, `${e.key} ${l.id}`)
    }
  }
})

test('newPick：預設最高級、疊滿', () => {
  assert.deepEqual(newPick(effect('unstable')), pick('unstable', 530572, '5'))
  assert.deepEqual(newPick(effect('assault')), pick('assault', 4010041))
})

test('withLevel：換到上限較小的等級時夾回，其他照舊', () => {
  assert.equal(withLevel(pick('unstable', 530572, '5'), 1004502).layers, '3')
  assert.equal(withLevel(pick('unstable', 530572, '2'), 1004502).layers, '2')
  assert.equal(withLevel(pick('dmgUp', 7100309), 7100302).layers, '1')
})

test('pickLayers：1 到上限的整數；不疊的一律 1，不看輸入框', () => {
  assert.equal(pickLayers(pick('unstable', 530572, '4')), 4)
  for (const bad of ['', '0', '6', '1.5', 'abc']) assert.equal(pickLayers(pick('unstable', 530572, bad)), undefined, bad)
  assert.equal(pickLayers(pick('assault', 4010041, '')), 1)
})

test('declaredOf：自己與目標的鍵不同；填錯的、清單沒有的不送', () => {
  assert.deepEqual(declaredOf([
    pick('dmgUp', 7100304), pick('unstable', 530572, '4'), pick('coerce', 1021503, '9'), pick('dmgUp', 1), pick('沒有這種', 7100304),
  ]), {
    'layers:7100304': { present: true },
    'layers:target:530572': { present: true, level: 4 },
  })
  assert.equal(findPick(pick('dmgUp', 530572)), undefined) // 編號是別種的
})

test('buildBuffTexts：分級用該級說明；空白的不收', () => {
  const texts = buildBuffTexts([
    { name: '甲', description: '總說明', gameRef: { bufIds: [9] }, levels: [{ level: 1, description: '一級', gameRef: { bufIds: [1, 2] } }] },
    { name: '乙', description: '', gameRef: { bufIds: [3] } },
  ] as unknown as GameBuff[])
  assert.deepEqual([...texts], [[1, '一級'], [2, '一級'], [9, '總說明']])
})
