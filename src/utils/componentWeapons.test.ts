import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { WeaponKind } from '../types/enums.ts'
import type { Component } from '../types/component.ts'
import { componentWeaponLimit, componentWeaponMismatch } from './componentWeapons.ts'

// 清單是產生的（scripts/import-component-weapon-kinds.mjs）；站上 208 筆元件的快照由 scripts/gen-component-fixture.mjs 產出。
type SiteComponent = Pick<Component, 'id' | 'name' | 'rarity' | 'componentsWType' | 'allowedWeaponTypes'> & { weaponEntryId?: number }
interface KindList { kinds: string[]; groups: { kinds: string[]; ids: number[]; wType?: boolean }[]; unrestricted: number[] }

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as T
const SITE = read<SiteComponent[]>('./__fixtures__/components.json')
const LIST = read<KindList>('../data/componentWeaponKinds.json')

const asComp = (c: SiteComponent) => ({ allowedWeaponTypes: c.allowedWeaponTypes, ...(c.weaponEntryId ? { gameRef: { weaponEntryId: c.weaponEntryId } } : {}) })
/** 同名的各品質都要是同一個答案，所以一次回全部 */
const named = (name: string) => {
  const found = SITE.filter((c) => c.name === name)
  assert.ok(found.length > 0, `快照裡沒有 ${name}`)
  return found.map(asComp)
}
const weapon = (kind: string, type: string) => ({ name: `某把${kind}`, kind, type })
const fits = (name: string, kind: string, type: string) => named(name).map((c) => componentWeaponMismatch(c, weapon(kind, type)) === null)
const all = (list: boolean[], want: boolean) => assert.ok(list.every((x) => x === want), JSON.stringify(list))

test('清單：種類名稱都是站上的、編號不重複，沒有編號同時算有限制又算不限', () => {
  const siteKinds = new Set<string>(Object.values(WeaponKind))
  for (const k of [...LIST.kinds, ...LIST.groups.flatMap((g) => g.kinds)]) assert.ok(siteKinds.has(k), k)
  const ids = [...LIST.groups.flatMap((g) => g.ids), ...LIST.unrestricted]
  assert.equal(new Set(ids).size, ids.length)
  assert.ok(LIST.groups.every((g) => g.kinds.length > 0 && g.ids.length > 0))
})

test('站上每一筆元件都有官方編號，而且在清單裡查得到（官方不限的也列得出來）', () => {
  const known = new Set([...LIST.groups.flatMap((g) => g.ids), ...LIST.unrestricted])
  assert.deepEqual(SITE.filter((c) => !c.weaponEntryId || !known.has(c.weaponEntryId)).map((c) => c.name), [])
})

test('大類看不出來的限制：同一大類裡，有的種類裝得上、有的裝不上', () => {
  all(fits('觸元件-壓迫', WeaponKind.Missile, '戰術'), false)
  all(fits('觸元件-壓迫', WeaponKind.Blade, '格鬥'), true)
  all(fits('觸元件-合擊', WeaponKind.Blade, '格鬥'), false)
  all(fits('觸元件-合擊', WeaponKind.Missile, '戰術'), true)
  all(fits('觸元件W-壓迫', WeaponKind.Funnel, '戰術'), false)
  all(fits('觸元件W-合擊', WeaponKind.Funnel, '戰術'), true)
  all(fits('觸元件-堅守', WeaponKind.Buckler, '格鬥'), true)
  all(fits('觸元件-堅守', WeaponKind.Blade, '格鬥'), false)
})

test('資料庫的大類寫得比官方窄時，照官方：機槍可以裝〈觸元件-警戒〉', () => {
  for (const c of named('觸元件-警戒')) assert.deepEqual(c.allowedWeaponTypes, ['射擊'])
  all(fits('觸元件-警戒', WeaponKind.MachineGun, '突擊'), true)
  all(fits('觸元件-警戒', WeaponKind.ShotGun, '突擊'), false)
})

test('官方不限的元件，每一種武器都裝得上', () => {
  for (const kind of LIST.kinds) all(fits('觸元件-憑逸', kind, '任何'), true)
})

test('查不到官方編號時退回大類；沒寫大類或四類全填＝不限', () => {
  const only = (allowedWeaponTypes: string[], weaponEntryId?: number) => ({ allowedWeaponTypes, ...(weaponEntryId ? { gameRef: { weaponEntryId } } : {}) })
  for (const c of [only(['射擊']), only(['射擊'], 999999)]) {
    assert.equal(componentWeaponMismatch(c, weapon('狙擊步槍', '射擊')), null)
    assert.match(componentWeaponMismatch(c, weapon('機槍', '突擊'))!, /僅限射擊武器.*某把機槍是突擊/)
    assert.equal(componentWeaponLimit(c)?.by, 'type')
  }
  for (const c of [only([]), only(['射擊', '格鬥', '突擊', '戰術'], 999999)]) {
    assert.equal(componentWeaponMismatch(c, weapon('導彈', '戰術')), null)
    assert.equal(componentWeaponLimit(c), null)
  }
})

test('清單產生之後才出的武器種類也退回大類，不會每一顆都裝不上', () => {
  for (const c of named('觸元件-壓迫')) assert.equal(componentWeaponMismatch(c, weapon('還沒有的種類', '格鬥')), null)
  for (const c of named('觸元件-警戒')) assert.ok(componentWeaponMismatch(c, weapon('還沒有的種類', '格鬥')))
})

test('說法：種類少就列裝得上的，種類多就列裝不上的；配裝頁的原因用同一句開頭', () => {
  const [堅守] = named('觸元件-堅守')
  assert.equal(componentWeaponLimit(堅守)?.text, '僅限大盾・手盾')
  const [壓迫] = named('觸元件-壓迫')
  const text = componentWeaponLimit(壓迫)!.text
  assert.equal(text, '不可裝在浮游刃・電磁炮・浮游炮・導彈・火箭')
  assert.equal(componentWeaponMismatch(壓迫, weapon('導彈', '戰術')), `${text} —— 某把導彈是導彈`)
})

test('W 型：只有 W 型本來那條限制的不重複寫，比它更窄的才寫', () => {
  const [蓬勃] = named('應元件W-蓬勃')
  assert.equal(componentWeaponLimit(蓬勃), null)
  assert.ok(componentWeaponMismatch(蓬勃, weapon('刀劍', '格鬥')))
  const [壓迫] = named('觸元件W-壓迫')
  assert.equal(componentWeaponLimit(壓迫)?.text, '僅限電鋸・長柄・重機槍・狙擊步槍')
})
