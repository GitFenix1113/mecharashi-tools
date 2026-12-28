// 首頁「最新登場」的選段規則：日期已到、預測不算、三段版本與空名單。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { latestDebut } from './latestDebut.ts'
import type { PatchVersion } from '../data/patchVersions/types.ts'

// 2026-12-28 正式站的實際檔期
const VERSIONS: PatchVersion[] = [
  {
    version: '3.5',
    upper: { cnDate: '2026/07/16', twDate: '2026/12/24', pilots: ['曜'], mechs: ['星夜女神'] },
    lower: { cnDate: '2026/08/06', twDate: '2027/01/14', pilots: ['阿列娜'], mechs: ['雪崩'] },
    entityIds: { pilots: { 曜: 'pilot_088_曜' }, mechs: { 星夜女神: 'mech_089_星夜女神' } },
    iconUrls: { pilots: { 曜: '/images/a.webp' } },
  },
  {
    version: '4.0',
    upper: { cnDate: '2026/11/19', twDate: '2027/04/29', pilots: ['蝕刃·奧菲利亞'], mechs: ['耶夢加得'] },
    middle: { cnDate: '2026/12/10', pilots: ['艾蔻'], mechs: ['嘲鶇'] },
    lower: { cnDate: '2026/12/31', pilots: ['卡桑德拉'], mechs: ['阿爾戈斯'] },
  },
]
const on = (y: number, m: number, d: number, h = 14) => new Date(y, m - 1, d, h)
const names = (v: PatchVersion[], s: 'tw' | 'cn', now: Date) => latestDebut(v, s, now)?.pilots.map((p) => p.name)

test('台服與陸服各自取日期已到的最新一段；中半不會被略過', () => {
  assert.deepEqual(names(VERSIONS, 'tw', on(2026, 12, 28)), ['曜'])
  assert.deepEqual(names(VERSIONS, 'cn', on(2026, 12, 28)), ['艾蔻'])
  const cn = latestDebut(VERSIONS, 'cn', on(2026, 12, 28))!
  assert.equal(cn.label, 'v4.0 中半')
  assert.equal(cn.dateLabel, '12/10')
})

test('日期當天零點起換人，前一天不換', () => {
  assert.deepEqual(names(VERSIONS, 'cn', on(2026, 12, 30, 23)), ['艾蔻'])
  assert.deepEqual(names(VERSIONS, 'cn', on(2026, 12, 31, 0)), ['卡桑德拉'])
  assert.deepEqual(names(VERSIONS, 'tw', on(2027, 1, 13, 23)), ['曜'])
  assert.deepEqual(names(VERSIONS, 'tw', on(2027, 1, 14, 0)), ['阿列娜'])
})

test('台服標成預測的不算（延期）；陸服不受該旗標影響', () => {
  const delayed: PatchVersion[] = [
    { version: '3.4', upper: { cnDate: '2026/06/04', twDate: '2026/11/12', pilots: ['黑障'] }, lower: { cnDate: '' } },
    { version: '3.5', upper: { cnDate: '2026/07/16', twDate: '2026/12/24', twIsPredicted: true, pilots: ['曜'] }, lower: { cnDate: '' } },
  ]
  assert.deepEqual(names(delayed, 'tw', on(2026, 12, 28)), ['黑障'])
  assert.deepEqual(names(delayed, 'cn', on(2026, 12, 28)), ['曜'])
})

test('名單空白的分段略過；都沒有回 null；與輸入順序無關', () => {
  const blank: PatchVersion = { version: '4.1', upper: { cnDate: '2026/12/20' }, lower: { cnDate: '未定' } }
  assert.deepEqual(names([blank, ...VERSIONS].reverse(), 'cn', on(2026, 12, 28)), ['艾蔻'])
  assert.equal(latestDebut([blank], 'cn', on(2026, 12, 28)), null)
  assert.equal(latestDebut(VERSIONS, 'tw', on(2020, 1, 1)), null)
})

test('文件 ID 與圖各自可缺：有就帶，沒有就是 undefined', () => {
  const tw = latestDebut(VERSIONS, 'tw', on(2026, 12, 28))!
  assert.deepEqual(tw.pilots, [{ name: '曜', id: 'pilot_088_曜', image: '/images/a.webp' }])
  assert.deepEqual(tw.mechs, [{ name: '星夜女神', id: 'mech_089_星夜女神', image: undefined }])
})
