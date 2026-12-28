// PLAN-065-D B-3：傷害模式的網址參數
//   npm test   →   node --test "src/**/*.test.ts"

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanCodeInput } from '../../utils/loadoutCode/codec.ts'
import { buildShareUrl, readShareCode } from '../../utils/loadoutCode/shareLink.ts'
import { bossDamageLink, damageQuery, readMode, readTarget, withMode, withTarget } from './damageParams.ts'
import type { TargetSelection } from './target.ts'

const q = (s: string) => new URLSearchParams(s)

test('模式：只認 damage，其他一律配裝', () => {
  assert.equal(readMode(q('mode=damage'), true), 'damage')
  for (const s of ['', 'mode=', 'mode=Damage', 'mode=loadout', 'mode=1']) assert.equal(readMode(q(s), true), 'loadout', s)
})

test('沒開放給這個人時，帶著參數進來也是配裝', () => {
  assert.equal(readMode(q('b=AbC&mode=damage&season=raid-18&stage=raid-18-g1'), false), 'loadout')
})

test('目標寫進網址再讀回來要一樣', () => {
  const cases: TargetSelection[] = [
    { mode: 'raid' },
    { mode: 'raid', seasonId: 'raid-18' },
    { mode: 'raid', seasonId: 'raid-18', stageId: 'raid-18-g1', difficulty: 'hell', bossId: 'raid-18-g1-b2', part: 'larm' },
    { mode: 'training', dummyId: 400901, part: 'leg' },
  ]
  for (const t of cases) assert.deepEqual(readTarget(withTarget(q(''), t)), t)
})

test('預設值不寫：自動瞄準；木樁沒選＝前排', () => {
  assert.equal(withTarget(q(''), { mode: 'raid', part: 'auto' }).toString(), '')
  assert.equal(withTarget(q(''), { mode: 'training' }).toString(), 'dummy=400902')
})

test('換目標會清掉上一個的欄位，分享碼與其他參數不動', () => {
  const p = withTarget(q('b=AbC_-9&x=1&mode=damage&season=raid-18&stage=raid-18-g1&d=d4&aim=body'), { mode: 'training', dummyId: 400902 })
  assert.equal(p.toString(), 'b=AbC_-9&x=1&mode=damage&dummy=400902')
})

test('換模式時目標留著，也不改到傳進來的參數', () => {
  const p = q('mode=damage&season=raid-18')
  assert.equal(withMode(p, 'loadout').toString(), 'season=raid-18')
  assert.equal(p.toString(), 'mode=damage&season=raid-18')
  assert.equal(withMode(q('b=x'), 'damage').toString(), 'b=x&mode=damage')
})

test('認不得的值當作沒寫', () => {
  assert.deepEqual(readTarget(q('season=raid-18&d=nightmare&aim=head')), { mode: 'raid', seasonId: 'raid-18' })
  assert.deepEqual(readTarget(q('season=%3Cscript%3E&stage=raid-18-g1&d=d4')), { mode: 'raid' })
  assert.deepEqual(readTarget(q(`season=${'a'.repeat(65)}`)), { mode: 'raid' })
  assert.deepEqual(readTarget(q('stage=raid-18-g1&boss=raid-18-g1-b1')), { mode: 'raid' })
  assert.deepEqual(readTarget(q('dummy=abc')), { mode: 'training', dummyId: 400902 })
})

test('分享連結帶著傷害模式：分享碼與目標都讀得回來；配裝模式的連結不變', () => {
  const t: TargetSelection = { mode: 'raid', seasonId: 'raid-18', stageId: 'raid-18-g1', difficulty: 'd4' }
  const url = buildShareUrl('AbC_-9', 'https://example.test', '/', damageQuery(t))
  assert.equal(url, 'https://example.test/simulator?b=AbC_-9&mode=damage&season=raid-18&stage=raid-18-g1&d=d4')
  const { search, searchParams } = new URL(url)
  assert.equal(readShareCode(search), 'AbC_-9')
  assert.equal(readMode(searchParams, true), 'damage')
  assert.deepEqual(readTarget(searchParams), t)
  assert.equal(buildShareUrl('AbC_-9', 'https://example.test', '/'), 'https://example.test/simulator?b=AbC_-9')
})

test('帶著傷害參數的連結貼進「貼上分享碼」也讀得到分享碼', () => {
  const raid = damageQuery({ mode: 'raid', seasonId: 'raid-18', stageId: 'raid-18-g1', difficulty: 'd4', bossId: 'raid-18-g1-b1', part: 'body' })
  for (const extra of [raid, damageQuery({ mode: 'training', dummyId: 400901 })]) {
    assert.equal(cleanCodeInput(buildShareUrl('AbC_-9', 'https://example.test', '/', extra)), 'AbC_-9', extra)
  }
})

test('分享碼套用後網址只剩模式與目標，不會被誤認成一段分享碼', () => {
  assert.equal(readShareCode('?mode=damage&season=raid-18&stage=raid-18-g1'), null)
})

test('從武裝討伐頁帶首領過來：連結讀回來就是那位首領；沒有煉獄的首領沒有入口', () => {
  const boss = { id: 'raid-11-g1-b2', seasonId: 'raid-11', stageId: 'raid-11-g1' }
  const variants = { normal: {}, d4: {} } as Parameters<typeof bossDamageLink>[0]['variants']
  const link = bossDamageLink({ ...boss, variants })
  assert.equal(link?.difficulty, 'd4')
  const { pathname, searchParams } = new URL(link!.to, 'https://example.test')
  assert.equal(pathname, '/simulator')
  assert.equal(readMode(searchParams, true), 'damage')
  assert.deepEqual(readTarget(searchParams), { mode: 'raid', seasonId: 'raid-11', stageId: 'raid-11-g1', difficulty: 'd4', bossId: 'raid-11-g1-b2' })
  assert.equal(bossDamageLink({ ...boss, variants: { normal: {} } as typeof variants }), null)
  assert.equal(bossDamageLink({ id: 'x', variants }), null)
})
