import assert from 'node:assert/strict'
import { test } from 'node:test'
import { footprint, gridFormCells, gridFormLabel, type GridPoint } from './gridForms.ts'

const at: GridPoint = [10, 10]
const has = (cells: GridPoint[] | null, x: number, y: number) => !!cells?.some((p) => p[0] === x && p[1] === y)

test('菱形、環形、方形、十字的格數與邊界', () => {
  const n = (f: string) => gridFormCells(f, at)?.length
  assert.deepEqual(['Rhombus1', 'Rhombus3', 'RingRhombus2to4', 'RingRhombus3to6', 'Square1', 'Square2', 'Cross2to6', 'Dir', 'EightDir'].map(n), [4, 24, 36, 72, 8, 24, 20, 4, 8])
  const ring = gridFormCells('RingRhombus3to6', at)
  assert.ok(has(ring, 13, 10) && has(ring, 10, 16) && !has(ring, 12, 10) && !has(ring, 10, 17))
})

test('扇形與直線要有方向，往外一排一排展開', () => {
  const s = gridFormCells('Sector5:N', at)
  assert.equal(s?.length, 3 + 5 + 7 + 9 + 11)
  assert.ok(has(s, 9, 11) && has(s, 15, 15) && !has(s, 8, 11) && !has(s, 10, 9))
  assert.deepEqual(gridFormCells('Line5by3:W', at)?.length, 15)
  assert.ok(has(gridFormCells('Line5:*', at), 10, 5) && has(gridFormCells('Line5:*', at), 15, 10))
  assert.equal(gridFormCells('Line5', at), null)
  // 四個方向的扇形在斜角會重疊，不重複列
  const all = gridFormCells('Sector2:*', at)!
  assert.equal(new Set(all.map(String)).size, all.length)
})

test('以目標格為中心時含中心；認不得的格型回 null', () => {
  assert.equal(gridFormCells('Rhombus1', at, { center: true })?.length, 5)
  assert.deepEqual(gridFormCells('SingleGridOrSelf', at), [at])
  assert.equal(gridFormCells('All', at), null)
  assert.equal(gridFormCells('Butterfly3', at), null)
})

test('佔 2×2 的單位從外框往外量', () => {
  const area: [number, number, number, number] = [0, -1, 2, 2]
  assert.deepEqual(footprint(at, area), [[10, 9], [11, 9], [10, 10], [11, 10]])
  const one = gridFormCells('Rhombus1', at, { area })
  assert.equal(one?.length, 8)
  assert.ok(has(one, 12, 9) && has(one, 9, 10) && !has(one, 12, 11))
  assert.equal(gridFormCells('Line5:E', at, { area })?.length, 10)
})

test('給讀者看的說法', () => {
  assert.deepEqual(['Rhombus3', 'RingRhombus3to6', 'Sector6:N', 'Cross2to6', 'Line5by3:*', 'Square1', 'SingleGridOrSelf', 'All'].map(gridFormLabel),
    ['3 格內', '3～6 格', '扇形 6 格', '十字直線 2～6 格', '直線 5 格、寬 3 格', '1 圈（含斜角）', '單一目標', '全場'])
})
