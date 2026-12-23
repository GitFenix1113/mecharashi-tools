// 站長配裝資料檔的守門測試（PLAN-052-H A-1）
//
// 這份檔案是公開的、又是腳本產生的，所以兩件事要在 build 之前擋下來：
//   ① 每一套都解得開，而且裝備在站上全部查得到（改了文件 ID 會在這裡紅，不是等訪客點了才發現）
//   ② 只有裝備資料，沒有混進方案名稱、備註或任何帳號資訊

import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { decodeLoadout, loadoutKey, type ShareIndexes } from '../utils/loadoutCode/codec.ts'
import { buildShareIndex, type ShareIdKind } from '../utils/loadoutCode/shareId.ts'
import { MECH_PART_ORDER } from '../utils/chassisStats.ts'
import { countIds, siteLoadoutsOf, type SiteLoadoutFile } from './siteLoadouts.ts'

const read = <T,>(rel: string): T => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8')) as T
const file = read<SiteLoadoutFile & { excluded: string[] }>('../data/siteLoadouts.json')

// 線上文件 ID 的快照（check:share-ids 維護）＋人工別名：不連線就能知道哪些裝備存在
const lock = read<{ kinds: Record<string, { derived: Record<string, string> }> }>('../../share-id.lock.json')
const registry = read<{ kinds: Record<string, { aliases: Record<string, number> }> }>('../utils/loadoutCode/shareIdRegistry.json')
const KINDS: ShareIdKind[] = ['pilot', 'mech', 'weapon', 'component', 'backpack', 'module', 'pilotSkill']
const indexes = Object.fromEntries(KINDS.map((k) => {
  const aliases = registry.kinds[k]?.aliases ?? {}
  return [k, buildShareIndex(k, [...Object.values(lock.kinds[k]?.derived ?? {}), ...Object.keys(aliases)], aliases)]
})) as unknown as ShareIndexes

test('每一套都解得開，沒有查不到的裝備，而且欄位與分享碼一致', () => {
  assert.ok(file.loadouts.length > 0)
  for (const l of file.loadouts) {
    const r = decodeLoadout(l.code, indexes)
    assert.ok(r.ok, `${l.pilot} 的分享碼解不開`)
    assert.deepEqual(r.unresolved, [], `${l.pilot}／${l.mech} 有站上查不到的裝備`)
    assert.equal(r.draft.pilotId, l.pilot)
    assert.equal(r.draft.mechId, l.mech)
    const set = r.draft.sets[r.draft.activeSetKey]
    assert.deepEqual(set.mounts.map((m) => m.weaponId), l.weapons)
    assert.equal(set.backpackId, l.backpack)
    assert.deepEqual(MECH_PART_ORDER.map((p) => r.draft.modules?.[p]).filter(Boolean), l.modules ?? [])
    assert.ok(l.weapons.length > 0, `${l.pilot} 這一套沒有武器`)
  }
})

test('沒有方案名稱、備註，也沒有白名單以外的欄位', () => {
  const allowed = new Set(['pilot', 'mech', 'weapons', 'backpack', 'modules', 'code'])
  assert.deepEqual(Object.keys(file).sort(), ['excluded', 'loadouts', 'updatedAt'])
  assert.match(file.updatedAt, /^\d{4}-\d{2}-\d{2}$/)
  for (const l of file.loadouts) {
    for (const k of Object.keys(l)) assert.ok(allowed.has(k), `多了不該公開的欄位：${k}`)
    const r = decodeLoadout(l.code, indexes)
    assert.ok(r.ok && !r.draft.name && !r.draft.note, `${l.pilot} 的分享碼帶著名稱或備註`)
  }
})

test('沒有重複，剔除過的也沒有跑回來', () => {
  const keys = file.loadouts.map((l) => loadoutKey(l.code))
  assert.equal(new Set(keys).size, keys.length)
  // 剔除清單存雜湊而不是分享碼：存分享碼等於把不想放的配裝也公開出去
  const hashes = new Set(keys.map((k) => createHash('sha256').update(k).digest('hex').slice(0, 12)))
  for (const h of file.excluded) {
    assert.match(h, /^[0-9a-f]{12}$/)
    assert.ok(!hashes.has(h), `剔除過的 ${h} 又出現了`)
  }
})

test('siteLoadoutsOf 只回該機師的；countIds 把左右手同一把收成一列', () => {
  const first = file.loadouts[0].pilot
  assert.ok(siteLoadoutsOf(file, first).every((l) => l.pilot === first))
  assert.deepEqual(siteLoadoutsOf(file, 'pilot_不存在'), [])
  assert.deepEqual(countIds(['a', 'b', 'a']), [{ id: 'a', count: 2 }, { id: 'b', count: 1 }])
})
