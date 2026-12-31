import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ScenarioSwitch, SimL1V1, SimResultV1, SourceRef } from './contract.ts'
import { damageDetail, rowCount, subtotals } from './damageDetail.ts'

const src = (kind: SourceRef['kind'], id = 1, more: Partial<SourceRef> = {}): SourceRef => ({ kind, id, owner: 'atk', ...more })
const sw = (id: string, source: SourceRef, more: Partial<ScenarioSwitch> = {}): ScenarioSwitch =>
  ({ id, kind: 'stacks', side: 'atk', default: 0, min: 0, max: 5, sources: [source], tier: 'T2c', ...more })
const result = (L1: Partial<SimL1V1>, more: Partial<SimResultV1> = {}): SimResultV1 =>
  ({ job: 0, status: 'ok', L1: { zones: [], counted: [], notCounted: [], ...L1 }, switches: [], derived: { panel: {} }, warnings: [], ...more }) as SimResultV1

const KIND: Partial<Record<SourceRef['kind'], string>> = { wapEntryLevel: '模組', bossTrigger: '首領機制', weapon: '武器', activeSkill: '出手的技能' }
const NAMES = { buffNames: new Map([[11, '增傷'], [12, '增傷'], [13, '破甲']]), sourceText: (s: SourceRef) => `${KIND[s.kind] ?? s.kind}〈${s.id}〉` }

test('subtotals：照固定順序；沒有影響的組不列，還沒算好的那一欄留空', () => {
  const zones = (...v: Array<[string, number]>) => result({ zones: v.map(([key, value]) => ({ key, value })) })
  const a = zones(['atkPanel', 8170], ['perHitRandom', 1], ['ratioR', 0.948], ['armor', 89.7], ['skillMulti', 1.1], ['dmgMerged', 1], ['npcShield', 1], ['fixedAdd', 0])
  const b = zones(['atkPanel', 8170], ['ratioR', 0.948], ['armor', 0], ['skillMulti', 1.1], ['dmgMerged', 2.69], ['npcShield', 1], ['fixedAdd', 0], ['新的一組', 3])
  assert.deepEqual(subtotals([a, b]).map((r) => [r.label, ...r.cells]), [
    ['武器攻擊力', '8,170', '8,170'], ['技能倍率', '110%', '110%'], ['傷害加成', '沒有', '+169%'],
    ['機師與目標的屬性差距', '−5.2%', '−5.2%'], ['目標裝甲抵銷', '−90', '沒有'],
  ])
  assert.deepEqual(subtotals([a, undefined]).map((r) => r.cells[1]), [undefined, undefined, undefined, undefined])
  assert.deepEqual([subtotals([]), subtotals([undefined, undefined])], [[], []])
  assert.deepEqual(subtotals([zones(['ownHpFlat', 16757.3])]), [{ key: 'ownHpFlat', label: '固定傷害（看自己的耐久）', cells: ['16,757'] }])
})

test('damageDetail：三份清單各列各的，同一個來源可以都出現', () => {
  const m = src('wapEntryLevel')
  const r = result({
    counted: [{ src: src('weapon'), bufIds: [] }, { src: m, bufIds: [11, 12, 99] }, { src: src('wapEntryLevel', 2), bufIds: [98] }],
    notCounted: [{ src: m, bufId: 13, reason: 'dynamicUnsupported', forceable: false }, { src: m, bufId: 97, reason: 'funcTypeUnsupported', forceable: false }],
  }, { switches: [sw('stack:13', m), sw('layers:55', m), sw('layers:56', m), sw('proc:7', m, { kind: 'bool', tier: 'T1b', default: false })] })
  const d = damageDetail(r, { 'stack:13': 3, 'layers:55': 9 }, NAMES)
  assert.deepEqual(d.counted, [
    // 兩級同名只寫一次；只有一個又沒有名稱的不寫
    { title: '機甲、模組與背包', rows: [{ name: '模組〈1〉', lines: [{ text: '增傷、其他 1 個效果' }] }, { name: '模組〈2〉', lines: [] }] },
    { title: '武器與元件', rows: [{ name: '武器〈1〉', lines: [] }] },
  ])
  // 送超過上限以上限計；沒有名稱的不重複寫來源
  assert.deepEqual(d.asked[0].rows, [{ name: '模組〈1〉', lines: [
    { text: '破甲：3 層' }, { text: '層數（1）：5 層' }, { text: '層數（2）：沒填，當作 0 層' }, { text: '靠運氣的效果：沒填，當作不發生' },
  ] }])
  assert.deepEqual(d.missing[0].rows, [{ name: '模組〈1〉', lines: [
    // 原因的先後固定，和後端列的順序無關
    { text: '還不支援這種效果' }, { text: '要看戰鬥怎麼進行，只看一次出手算不出來', effects: '破甲' },
  ] }])
  assert.deepEqual([rowCount(d.counted), rowCount(d.asked), rowCount(d.missing)], [3, 1, 1])
})

test('damageDetail：看戰況的名稱裡，寫在上一行的來源不重複', () => {
  const sourceText = (s: SourceRef) => `${KIND[s.kind]}〈${s.id}〉${s.slot ? `（${s.slot}）` : ''}`
  const flag = { kind: 'bool', default: false } as const
  const both = [src('weapon', 1, { slot: '左手' }), src('weapon', 1, { slot: '右手' })]
  const d = damageDetail(result({}, { switches: [
    sw('stack:11', src('wapEntryLevel')), sw('stack:12', src('activeSkill')),
    sw('proc:7', both[0], { ...flag, tier: 'T1b', sources: both }), sw('layers:9', both[1], { ...flag, tier: 'T2b' }),
  ] }), {}, { ...NAMES, sourceText })
  assert.deepEqual(d.asked.flatMap((g) => g.rows), [
    { name: '出手的技能〈1〉', lines: [{ text: '增傷：沒填，當作 0 層' }] },
    { name: '模組〈1〉', lines: [{ text: '增傷：沒填，當作 0 層' }] },
    { name: '武器〈1〉（左手）', lines: [{ text: '靠運氣的效果：沒填，當作不發生' }] },
    { name: '武器〈1〉（右手）', lines: [{ text: '靠運氣的效果：沒填，當作不發生' }, { text: '效果：沒填，當作沒有' }] },
  ])
})

test('damageDetail：同名的來源併成一列；技能與科研整體沒算的另外列，計算假設不列', () => {
  const boss = (level: number) => src('bossTrigger', 9, { owner: 'def', level })
  const d = damageDetail(result({
    counted: [{ src: boss(1), bufIds: [11] }],
    notCounted: [1, 2, 3].map((l) => ({ src: boss(l), bufId: 90 + l, reason: 'timingOutOfScope', forceable: false })),
  }, { warnings: [{ code: 'researchPassivesNotCounted' }, { code: 'stackAssumed' }, { code: 'skillEffectNotCounted' }] }), {}, NAMES)
  assert.equal(rowCount(d.counted), 1)
  assert.deepEqual(d.missing, [
    { title: '目標與關卡', rows: [{ name: '首領機制〈9〉', lines: [{ text: '不是在這次出手時發動', effects: '3 個效果' }] }] },
    { title: '整體', rows: [{ name: '這個技能的特殊效果沒有算，只算它的攻擊。', lines: [] }, { name: '科研的特質與專精效果沒有算。', lines: [] }] },
  ])
  assert.deepEqual(damageDetail(result({}, { L1: undefined }), {}, NAMES), { counted: [], asked: [], missing: [] })
})
