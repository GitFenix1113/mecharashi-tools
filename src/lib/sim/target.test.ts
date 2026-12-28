// PLAN-065-C C-2：目標選擇（resolveTarget）
//   npm test   →   node --test "src/**/*.test.ts"
//
// 換算本身由 requestBuilder 的 buildRaidTarget 負責（那邊有逐筆對過引擎資料的測試）；
// 這裡只守選擇的部分：預設難度與首領、瞄準「自動」不送、顯示名稱與對不上時的原因。
// 驗證台的手動模式在 components/admin/sim/verifyTarget.test.ts。

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Boss, RaidSeason, Stage } from '../../types/boss.ts'
import { damageCatalog, publishedCatalog, resolveDamageTarget, resolveTarget, type RaidCatalogSeason } from './target.ts'

const season = (seq: number, name: string, difficulties: readonly string[]): RaidSeason => ({
  id: `raid-${seq}`, seq, name, difficulties: [...difficulties],
  difficultyNames: { normal: '初試', hard: '磨鍊', hell: '死境', d4: '煉獄' },
} as unknown as RaidSeason)

/** variants：難度 → [battleId, 變體名, bossIds] */
const stage = (seasonId: string, group: number, variants: Record<string, [number, string, string[]]>): Stage => ({
  id: `${seasonId}-g${group}`, name: `關卡${group}`, category: '討伐', bossIds: [],
  raid: {
    kind: 'dungeon', seasonId, group, order: 1, isFinal: false, unitDict: {}, refDict: {},
    variants: Object.fromEntries(Object.entries(variants).map(([d, [battleId, name, bossIds]]) =>
      [d, { levelId: 0, battleId, name, turnLimit: 0, bossIds, units: [], reinforcements: [], bounties: [] }])),
  },
} as unknown as Stage)

const boss = (id: string, name: string, variants: Record<string, number>): Boss => ({
  id, name, skills: [],
  variants: Object.fromEntries(Object.entries(variants).map(([d, templateId]) => [d, { templateId, level: 0, weapons: [], skills: [], estimated: false }])),
} as unknown as Boss)

// 第 18 期 18-1（單首領、四個難度）；第 11 期 11-1（雙首領、只有煉獄）
const CATALOG: RaidCatalogSeason[] = [
  {
    season: season(18, '逐火之心', ['normal', 'hard', 'hell', 'd4']),
    stages: [stage('raid-18', 1, { hell: [8467, '群舞', ['b18']], d4: [8468, '群舞', ['b18']] })],
    bosses: [boss('b18', '黛博拉', { hell: 846799, d4: 846899 })],
    source: 'draft',
  },
  {
    season: season(11, '末路盡頭', ['d4']),
    stages: [stage('raid-11', 1, { d4: [8356, '雙雄', ['b11a', 'b11b']] })],
    bosses: [boss('b11a', '隼人', { d4: 835601 }), boss('b11b', '桑尼', { d4: 835602 })],
    source: 'published',
  },
]

test('武裝討伐：預設最高難度、第一位首領；瞄準「自動」不送', () => {
  const r = resolveTarget(CATALOG, { mode: 'raid', seasonId: 'raid-18', stageId: 'raid-18-g1', part: 'auto' })
  assert.deepEqual(r.target, { kind: 'raid', seasonNo: 18, stageNo: 1, difficulty: 4, battleMapId: 8468, templateId: 846899, bossIndex: 0 })
  assert.equal(r.label, '#18 逐火之心・1 群舞・煉獄・黛博拉')
  assert.equal(r.reason, undefined)
})

test('武裝討伐：指定難度、第二位首領、瞄準部位', () => {
  const hell = resolveTarget(CATALOG, { mode: 'raid', seasonId: 'raid-18', stageId: 'raid-18-g1', difficulty: 'hell', part: 'body' })
  assert.deepEqual(hell.target, { kind: 'raid', seasonNo: 18, stageNo: 1, difficulty: 3, battleMapId: 8467, templateId: 846799, bossIndex: 0, part: 'body' })
  assert.equal(hell.label, '#18 逐火之心・1 群舞・死境・黛博拉')

  const second = resolveTarget(CATALOG, { mode: 'raid', seasonId: 'raid-11', stageId: 'raid-11-g1', bossId: 'b11b' })
  assert.equal(second.target?.templateId, 835602)
  assert.ok(second.target?.kind === 'raid')
  assert.equal(second.target.bossIndex, 1)
  assert.ok(second.label.endsWith('・桑尼'))
})

test('武裝討伐：還沒選期或關卡、關卡不屬於這一期 → 沒有目標', () => {
  assert.deepEqual(resolveTarget(CATALOG, { mode: 'raid' }), { target: null, label: '', reason: '請選擇期與關卡' })
  assert.equal(resolveTarget(CATALOG, { mode: 'raid', seasonId: 'raid-18', stageId: 'raid-11-g1' }).target, null)
})

test('武裝討伐：這一關沒有選到的難度 → 沒有目標，但保留顯示名稱與原因', () => {
  const r = resolveTarget(CATALOG, { mode: 'raid', seasonId: 'raid-18', stageId: 'raid-18-g1', difficulty: 'normal' })
  assert.equal(r.target, null)
  assert.equal(typeof r.reason, 'string')
  assert.ok(r.label.startsWith('#18 逐火之心'))
})

test('訓練木樁：沒選＝前排、選了照選的送、瞄準自動不送', () => {
  const front = resolveTarget([], { mode: 'training', part: 'auto' })
  assert.deepEqual(front.target, { kind: 'training', battleMapId: 4009, templateId: 400902 })
  assert.equal(front.label, '實彈訓練木樁（前排 9 具）')

  const centre = resolveTarget([], { mode: 'training', dummyId: 400901, part: 'body' })
  assert.deepEqual(centre.target, { kind: 'training', battleMapId: 4009, templateId: 400901, part: 'body' })
})

test('前台目錄：只列已發布的期、新的在前，關卡與首領各歸各期', () => {
  const pub = (s: RaidSeason, published: boolean): RaidSeason => ({ ...s, published })
  const bossOf = (id: string, seasonId: string): Boss => ({ ...boss(id, id, {}), seasonId })
  const out = publishedCatalog(
    [pub(season(11, '末路盡頭', ['d4']), true), pub(season(20, '還沒發布', ['d4']), false), pub(season(18, '逐火之心', ['d4']), true)],
    [stage('raid-11', 1, {}), stage('raid-18', 1, {}), stage('raid-18', 2, {}), stage('raid-20', 1, {})],
    [bossOf('b11', 'raid-11'), bossOf('b18', 'raid-18'), bossOf('b20', 'raid-20')],
  )
  assert.deepEqual(out.map((x) => [x.season.id, x.stages.map((s) => s.id), x.bosses.map((b) => b.id), x.source]), [
    ['raid-18', ['raid-18-g1', 'raid-18-g2'], ['b18'], 'published'],
    ['raid-11', ['raid-11-g1'], ['b11'], 'published'],
  ])
})

test('傷害模式的目錄：沒有煉獄的期不列', () => {
  const pub = (s: RaidSeason): RaidSeason => ({ ...s, published: true })
  const out = damageCatalog([pub(season(3, '過界', ['normal', 'hard', 'hell'])), pub(season(18, '逐火之心', ['normal', 'd4']))], [stage('raid-3', 1, {}), stage('raid-18', 1, {})], [])
  assert.deepEqual(out.map((x) => x.season.id), ['raid-18'])
})

test('傷害模式：算不出來的期與難度不送出去，並寫明原因', () => {
  const reason = (sel: Parameters<typeof resolveDamageTarget>[1]) => {
    const r = resolveDamageTarget(CATALOG, sel)
    assert.equal(r.target, null)
    return r.reason
  }
  assert.match(reason({ mode: 'raid', seasonId: 'raid-3', stageId: 'raid-3-g1' })!, /這一期/)
  assert.match(reason({ mode: 'raid', seasonId: 'raid-18', stageId: 'raid-18-g1', difficulty: 'hell' })!, /這個難度/)
  assert.match(reason({ mode: 'raid' })!, /點一位首領/)
  assert.match(reason({ mode: 'raid', seasonId: 'raid-18' })!, /點一位首領/)

  const same = (sel: Parameters<typeof resolveDamageTarget>[1]) => assert.deepEqual(resolveDamageTarget(CATALOG, sel), resolveTarget(CATALOG, sel))
  same({ mode: 'raid', seasonId: 'raid-18', stageId: 'raid-18-g1' })
  same({ mode: 'raid', seasonId: 'raid-11', stageId: 'raid-11-g1', difficulty: 'd4', bossId: 'b11b', part: 'leg' })
  same({ mode: 'training', dummyId: 400901 })
})
