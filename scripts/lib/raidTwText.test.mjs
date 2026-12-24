import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pairOfficial, twWeeks } from './raidTwText.mjs'
import { Translator, termHash } from './raidI18n.mjs'

const ex = (o) => ({ units: {}, vehicles: {}, buffs: {}, skills: {}, terrains: {}, battles: {}, seasons: [], atlas: [], meta: {}, ...o })

test('pairOfficial：同一筆設定的同一欄位互相對應，標籤轉成記號', () => {
  const { map, conflicts } = pairOfficial(
    ex({ buffs: { 1: { name: '宕机', desc: '遭受<buf ID=1>[宕机]</buf>' } }, atlas: [{ id: 7, quote: '数据' }] }),
    ex({ buffs: { 1: { name: '當機', desc: '遭受<buf ID=1>[當機]</buf>' } }, atlas: [{ id: 8, quote: '別人' }, { id: 7, quote: '資料' }] }),
  )
  assert.equal(map.get('宕机'), '當機')
  assert.equal(map.get('遭受⟦buf:1|宕机⟧'), '遭受⟦buf:1|當機⟧')
  assert.equal(map.get('数据'), '資料')
  assert.equal(conflicts.length, 0)
})

test('pairOfficial：兩種寫法不收、沒翻的不收、引用不同不收', () => {
  const { map, conflicts } = pairOfficial(
    ex({ buffs: { 1: { name: '机兵' }, 2: { name: '机兵' }, 3: { name: '护盾' }, 4: { desc: '获得<buf ID=5>[甲]</buf>' } } }),
    ex({ buffs: { 1: { name: '機甲' }, 2: { name: '機兵' }, 3: { name: '护盾' }, 4: { desc: '獲得<buf ID=6>[甲]</buf>' } } }),
  )
  assert.deepEqual(conflicts, [{ cn: '机兵', tws: ['機甲', '機兵'] }])
  assert.equal(map.size, 0)
})

test('pairOfficial：兩版一字不差時，本來就同字的收、還沒翻的不收', () => {
  const { map } = pairOfficial(
    ex({ units: { 1: { name: '污泥' }, 2: { name: '召唤预警' } }, buffs: { 1: { name: '污染扩散' } } }),
    ex({ units: { 1: { name: '污泥' }, 2: { name: '召唤预警' } }, buffs: { 1: { name: '污染擴散' } } }),
  )
  assert.equal(map.get('污泥'), '污泥') // 機轉會變成「汙泥」
  assert.equal(map.has('召唤预警'), false)
})

test('twWeeks：同一組加成才用台版週次', () => {
  const s = (...w) => ({ weekBuffs: w.map(([week, buffId]) => ({ week, buffId })) })
  assert.deepEqual(twWeeks(s([4, 1], [5, 2]), s([4, 1], [6, 2])), [4, 6])
  assert.equal(twWeeks(s([4, 1], [5, 2]), s([4, 1], [6, 3])), null)
  assert.equal(twWeeks(s([4, 1]), undefined), null)
})

test('Translator：已校 > 台版官方 > 待校條目 > 站上既有 > 機轉；用到的官方譯名記下來', () => {
  const doc = (entries) => ({ entries: Object.fromEntries(entries.map((e) => [termHash(e.cn), e])) })
  const t = new Translator(
    { buff: doc([{ cn: '宕机', tw: '人工', status: 'verified', source: 'manual' }, { cn: '过载', tw: '過載', status: 'pending', source: 'infodata' }]) },
    { mech: new Set(['機兵站']) },
    new Map([['宕机', '當機'], ['过载', '超載'], ['机兵站', '機甲站'], ['数据⟦em:3⟧', '資料⟦em:3⟧']]),
  )
  assert.deepEqual(t.lookup('buff', '宕机', 19), { tw: '人工', pending: false })
  assert.deepEqual(t.lookup('buff', '过载', 19), { tw: '超載', pending: false })
  assert.deepEqual(t.lookup('mech', '机兵站', 19), { tw: '機甲站', pending: false })
  assert.equal(t.text('text', '数据⟦em:3⟧', 19), '資料⟦em:3⟧')
  assert.equal(t.pendingList().length, 0)
  assert.deepEqual([...t.officialHits.values()].map((h) => `${h.kind}:${h.tw}`), ['buff:超載', 'mech:機甲站', 'text:資料⟦em:3⟧'])
})
