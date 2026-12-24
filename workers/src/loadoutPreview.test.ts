// 配裝分享連結預覽卡的純函式測試（PLAN-052-H Phase E）。
// 判錯的後果都是「上線才會發現」：卡片講的配裝與打開看到的不同，或整張退回站名卡。

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  backpackDocId, buildLoadoutOgMeta, docIdPrefix, isDocOfShareId, moduleDocId,
  parseLoadoutUrl, readLoadoutRefs, type LoadoutDocs, type LoadoutRefs,
} from './loadoutPreview.ts'
import { DEFAULT_OG_IMAGE } from './socialPreview.ts'
import { encodeLoadout, type ShareIndexes } from '../../src/utils/loadoutCode/codec.ts'
import { buildShareIndex, type ShareIdKind } from '../../src/utils/loadoutCode/shareId.ts'
import type { LoadoutDraft } from '../../src/types/loadout.ts'

const json = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'))
const lock = json('../../share-id.lock.json').kinds as Record<string, { derived: Record<string, string> }>
const registry = json('../../src/utils/loadoutCode/shareIdRegistry.json').kinds as Record<string, { aliases: Record<string, number> }>
const site = json('../../src/data/siteLoadouts.json').loadouts as {
  pilot: string; mech: string; weapons: string[]; backpack?: string; modules?: string[]; code: string
}[]
const moduleAliases = registry.module.aliases

const idx = (kind: ShareIdKind) => buildShareIndex(
  kind,
  [...Object.values(lock[kind].derived), ...Object.keys(registry[kind].aliases)],
  registry[kind].aliases,
)
const indexes: ShareIndexes = {
  pilot: idx('pilot'), mech: idx('mech'), weapon: idx('weapon'), component: idx('component'),
  backpack: idx('backpack'), module: idx('module'), pilotSkill: idx('pilotSkill'),
}
const encode = (d: LoadoutDraft) => encodeLoadout(d, { indexes })
const url = (s: string) => new URL(s, 'https://mecharashi.wiki')

test('parseLoadoutUrl：只認 /simulator 帶 ?b= 的連結', () => {
  assert.equal(parseLoadoutUrl(url('/simulator?b=AQMy_1-2')), 'AQMy_1-2')
  assert.equal(parseLoadoutUrl(url('/simulator/?utm_source=x&b=AQMy')), 'AQMy')
  assert.equal(parseLoadoutUrl(url('/simulator')), null)
  assert.equal(parseLoadoutUrl(url('/simulator?b=')), null)
  assert.equal(parseLoadoutUrl(url('/simulator/x?b=AQMy')), null)
  assert.equal(parseLoadoutUrl(url('/simulators?b=AQMy')), null)
  assert.equal(parseLoadoutUrl(url('/pilots/x?b=AQMy')), null)
})

test('號碼 → doc id：對全部已發出的號碼都成立（前綴與補零的假設）', () => {
  for (const kind of ['pilot', 'mech', 'weapon'] as const) {
    const rows = Object.entries(lock[kind].derived)
    assert.ok(rows.length > 50, `${kind} 的號碼表是空的`)
    for (const [n, docId] of rows) {
      const prefix = docIdPrefix(kind, Number(n))
      // 範圍查詢 [prefix, prefix + '`') 撈得到它
      assert.ok(docId >= prefix && docId < `${prefix}\``, `${docId} 不在 ${prefix} 的範圍內`)
      assert.ok(isDocOfShareId(kind, docId, Number(n)), docId)
    }
  }
  for (const [n, docId] of Object.entries(lock.module.derived)) assert.equal(moduleDocId(Number(n), moduleAliases), docId)
  for (const [docId, n] of Object.entries(moduleAliases)) assert.equal(moduleDocId(n, moduleAliases), docId)
  for (const [n, docId] of Object.entries(lock.backpack.derived)) assert.equal(backpackDocId(Number(n)), docId)
})

test('isDocOfShareId：前綴撈到的鄰居不算', () => {
  assert.equal(isDocOfShareId('pilot', 'pilot_0350_別人', 35), false)
  assert.equal(isDocOfShareId('pilot', 'pilot_035_羅斯瑪麗', 35), true)
  assert.equal(moduleDocId(1_999_999, moduleAliases), null)
})

test('readLoadoutRefs：站長的每一套配裝，解出來的裝備與站上卡片一致', () => {
  const sorted = (ids: readonly (string | null)[]) => [...ids].sort()
  assert.ok(site.length > 100)
  for (const s of site) {
    const r = readLoadoutRefs(s.code)
    assert.ok(r, s.code)
    const spread = (refs: LoadoutRefs['modules'], f: (n: number) => string | null) =>
      sorted(refs.flatMap(({ shareId, count }) => Array<string | null>(count).fill(f(shareId))))
    assert.equal(indexes.pilot.toDocId(r.pilot!), s.pilot)
    assert.equal(indexes.mech.toDocId(r.mech!), s.mech)
    assert.deepEqual(spread(r.weapons, (n) => indexes.weapon.toDocId(n)), sorted(s.weapons))
    assert.deepEqual(spread(r.modules, (n) => moduleDocId(n, moduleAliases)), sorted(s.modules ?? []))
    assert.equal(r.backpack ? backpackDocId(r.backpack) : undefined, s.backpack)
  }
})

test('readLoadoutRefs：混搭時機甲看軀幹、多形態只取目前那一頁', () => {
  const pilotId = lock.pilot.derived['35'], [base, torso] = [lock.mech.derived['1'], lock.mech.derived['37']]
  const w = (n: string) => [{ weaponId: lock.weapon.derived[n], bank: 'main', slot: 'singleHand', side: 'left' } as const]
  const r = readLoadoutRefs(encode({
    pilotId, mechId: base, parts: { torso }, name: '對空\u202E',
    activeSetKey: 'b', sets: { a: { mounts: w('1') }, b: { mounts: w('2') } },
  }))
  assert.deepEqual(r, { pilot: 35, mech: 37, name: '對空', modules: [], weapons: [{ shareId: 2, count: 1 }] })
})

test('readLoadoutRefs：壞碼、空配裝回 null（退回站名卡）', () => {
  const ok = site[0].code
  assert.equal(readLoadoutRefs('not a code'), null)
  assert.equal(readLoadoutRefs(ok.slice(0, -3)), null)
  assert.equal(readLoadoutRefs('A'.repeat(5000)), null)
  assert.equal(readLoadoutRefs(encode({ activeSetKey: 'default', sets: {} })), null)
})

const refs: LoadoutRefs = {
  pilot: 35, mech: 37,
  modules: [{ shareId: 1, count: 2 }, { shareId: 2, count: 1 }],
  weapons: [{ shareId: 101, count: 1 }, { shareId: 158, count: 1 }],
  backpack: 9,
}
const docs: LoadoutDocs = {
  pilot: { name: '羅斯瑪麗', gameId: '10103174', artKey: 'Pilot_10103174A' },
  mech: { name: '裁決者', gameId: '1001' },
  modules: new Map([[1, '氣輝系統'], [2, '增傷模組Ⅱ']]),
  weapons: new Map([[101, 'RA09'], [158, '否決']]),
  backpack: '強襲者背包',
}

test('buildLoadoutOgMeta：先寫模組，不列技能；圖用機師立繪、機甲當後備', () => {
  const m = buildLoadoutOgMeta(refs, docs)!
  assert.equal(m.title, '羅斯瑪麗 × 裁決者 的配裝')
  assert.equal(m.description, '模組：氣輝系統 ×2、增傷模組Ⅱ｜武器：RA09、否決｜背包：強襲者背包')
  assert.match(m.image, /og\/entities\/game\/pilots\/10103174\/Pilot_10103174A_half\.jpg$/)
  assert.match(m.fallbackImages!.at(-1)!, /og\/entities\/game\/mechs\/1001\/Icon_mecha_wap1001\.jpg$/)
})

test('buildLoadoutOgMeta：方案名稱放在機師與機甲之後', () => {
  assert.equal(buildLoadoutOgMeta({ ...refs, name: '官方公告' }, docs)!.title, '羅斯瑪麗 × 裁決者「官方公告」')
})

test('buildLoadoutOgMeta：查不到名稱的合併成「另有 n 件」，不猜也不印號碼', () => {
  const m = buildLoadoutOgMeta(refs, { ...docs, modules: new Map([[2, '增傷模組Ⅱ']]), weapons: new Map(), backpack: null })!
  assert.equal(m.description, '模組：增傷模組Ⅱ、另有 2 件｜武器：另有 2 件')
})

test('buildLoadoutOgMeta：只有一邊查得到也成卡；都查不到才退回站名卡', () => {
  const bare: LoadoutRefs = { mech: 37, modules: [], weapons: [] }
  const none = { modules: new Map(), weapons: new Map(), backpack: null }
  const m = buildLoadoutOgMeta(bare, { ...none, pilot: null, mech: { name: '裁決者' } })!
  assert.equal(m.title, '裁決者 的配裝')
  assert.equal(m.image, DEFAULT_OG_IMAGE)
  assert.ok(m.description.length > 0)
  assert.equal(buildLoadoutOgMeta(bare, { ...none, pilot: null, mech: null }), null)
})
