// PLAN-065-D C-3：結果列的數字與文字
//   npm test   →   node --test "src/**/*.test.ts"

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { SimResultV1 } from './contract.ts'
import { assumptionText, changeOf, DEFAULT_LUCK, figuresOf, fixedRows, fullResult, knowsCasts, knowsReactions, luckUsed, mainOnly, reactionNote, reactionOf, shoulderReason, skillBlockText, volleyRows, whyNoDamage, whyNoDamageShort } from './damageResult.ts'
import { DEFAULT_GROWTH } from './growthMemory.ts'

const ok = (mean: number): SimResultV1 => ({
  job: 0, status: 'ok', switches: [], derived: { panel: {} }, warnings: [],
  L0: {
    perAction: { mean }, approx: true, badge: 'approx',
    segments: [{ stage: 'first', occurProb: 1, hits: 4, expected: mean, perHitMean: 260.4, hitRate: 0.96, critRate: 0.38 }],
  },
})
const none = (...codes: string[]): SimResultV1 =>
  ({ job: 0, status: 'unsupported', switches: [], derived: { panel: {} }, warnings: codes.map((code) => ({ code })) })

test('figuresOf：取整數；算不出來或沒有攻擊段是 null', () => {
  assert.deepEqual(figuresOf(ok(1000.4)), { total: 1000, perHit: 260, hits: 4, splash: false, hitRate: 0.96, critRate: 0.38, follow: null, again: null, fixed: false })
  assert.equal(figuresOf(none('x')), null)
  assert.equal(figuresOf(undefined), null)
  const empty = ok(1)
  assert.equal(figuresOf({ ...empty, L0: { ...empty.L0!, segments: [] } }), null)
})

test('fullResult：沒有東西可以疊時疊滿就是開場；還在算時沒有', () => {
  const given = { opening: {} }
  const [opening, stacked] = [ok(1), ok(2)]
  assert.equal(fullResult({ opening, stacked, complete: true, given }), stacked)
  assert.equal(fullResult({ opening, complete: true, given }), opening)
  assert.equal(fullResult({ opening, complete: false, given }), undefined)
})

test('changeOf：多了、少了、一樣；任一邊沒有數字就不比，上一次是 0 時不寫幅度', () => {
  assert.deepEqual(changeOf(ok(1129), ok(1000)), { diff: 129, ratio: 0.129 })
  assert.deepEqual(changeOf(ok(750), ok(1000)), { diff: -250, ratio: -0.25 })
  assert.deepEqual(changeOf(ok(1000.2), ok(1000)), { diff: 0, ratio: 0 })
  assert.deepEqual(changeOf(ok(5), ok(0)), { diff: 5 })
  assert.equal(changeOf(none('x'), ok(1)), null)
  assert.equal(changeOf(ok(1), none('x')), null)
  assert.equal(changeOf(ok(1), undefined), null)
})

test('whyNoDamage：從附註裡找認得的原因；認不得的不把代碼寫給玩家看', () => {
  assert.match(whyNoDamage(none('refitAssumedMax', 'transformSourceMissing')), /其他幾套裝備/)
  assert.match(whyNoDamage(none('unknownTarget')), /目標/)
  for (const r of [none(), none('internalError'), none('constructor')]) assert.equal(whyNoDamage(r), '這個組合目前還算不出來。')
})

test('兩肩一起打的、還不支援的：結果列與武器旁各有說法，挑得出是兩肩的問題', () => {
  for (const [code, full, short, shoulder] of [
    ['shouldersRequired', '要左右肩都裝同一類武器。', '兩肩要同類', true],
    ['weaponRequired', '這個技能要在指定的位置裝著指定的武器才放得出來。', '缺少武器', true],
    ['shoulderBroken', '有一側手臂壞了，那一側的武器不能用。', '手臂壞了', true],
    ['ammoShort', '肩武器彈藥不夠，或還在裝填。', '彈藥不夠', true],
    ['skillUnsupported', '還不支援計算這個技能的傷害。', '算不了', false],
    ['skillWeaponMismatch', '這個技能不能用這把武器施放。', '這招不能用', false],
  ] as const) {
    const r = none('refitAssumedMax', code)
    assert.deepEqual([whyNoDamage(r), skillBlockText(code), whyNoDamageShort(r), shoulderReason(r)], [full, full, short, shoulder], code)
  }
  assert.equal(shoulderReason(undefined), false)
  assert.equal(shoulderReason({ ...ok(1), warnings: [{ code: 'ammoShort' }] }), false, '有數字就不是放不出來')
  assert.equal(whyNoDamageShort(none('constructor')), '算不了')
})

test('武器旁的短說法與技能按鈕的提示', () => {
  assert.equal(whyNoDamageShort(none('skillWeaponMismatch')), '這招不能用')
  assert.equal(whyNoDamageShort(none('skillHasNoAttack')), '算不了')
  assert.match(skillBlockText('skillHasNoAttack'), /不是攻擊/)
  assert.doesNotMatch(skillBlockText('somethingNew'), /somethingNew/)
})

test('assumptionText：預設、自訂改裝、沒有科研與改裝、填了晶片與面板、靠運氣的都發生', () => {
  const base = { growth: DEFAULT_GROWTH, affixes: 0, chips: 0, panel: 0, luck: DEFAULT_LUCK } as const
  assert.equal(assumptionText(base), '一次行動含追擊與連續攻擊；再攻擊另外列，協力攻擊、反擊和打完接著放的招不在內。以科研全滿、改裝全滿（不含隨機詞條）、沒有晶片計算；靠運氣的效果沒有指定的照機率平均。')
  assert.equal(assumptionText({ ...base, growth: { ...DEFAULT_GROWTH, refit: { normal: 8, advanced: 2 } }, affixes: 3, chips: 3, panel: 2, luck: 'never' }), '一次行動含追擊與連續攻擊；再攻擊另外列，協力攻擊、反擊和打完接著放的招不在內。以科研全滿、一般改裝 8 階、進階改裝 2 階（隨機詞條已填 3 條）、晶片已填 3 項、面板改用你填的 2 項計算；靠運氣的效果沒有指定的當作不發生。')
  assert.equal(assumptionText({ ...base, growth: { research: 'none', refit: { normal: 0, advanced: 0 } }, luck: 'always' }), '一次行動含追擊與連續攻擊；再攻擊另外列，協力攻擊、反擊和打完接著放的招不在內。以沒有科研、沒有改裝、沒有晶片計算；靠運氣的效果沒有指定的當作發生。')
})

test('協力攻擊與反擊：後端會算才列出來，說明寫清楚什麼時候打得出來', () => {
  assert.deepEqual([undefined, '', '0.24.1', '0.25.0', '0.26.3', '1.0.0'].map(knowsReactions), [false, false, false, true, true, true])
  assert.deepEqual([undefined, '', '0.25.0', '0.26.0', '1.0.0'].map(knowsCasts), [false, false, false, true, true])
  assert.deepEqual([reactionOf('link'), reactionOf('counter'), reactionOf('default'), reactionOf(200708), reactionOf(undefined)], ['link', 'counter', undefined, undefined, undefined])
  assert.deepEqual([reactionNote('default', none()), reactionNote(undefined, undefined)], [undefined, undefined])
  assert.match(reactionNote('counter', undefined)!, /被打/)
  assert.doesNotMatch(reactionNote('link', none())!, /靠隊友給/)
  assert.match(reactionNote('link', none('linkNotOwned'))!, /靠隊友給/)
  assert.deepEqual(['weaponCannotLink', 'weaponCannotCounter'].map((c) => [whyNoDamageShort(none(c)), whyNoDamage(none(c))]), [['不會協力', '這種武器不會協力攻擊。'], ['不會反擊', '這種武器不會反擊。']])
  const base = { growth: DEFAULT_GROWTH, affixes: 0, chips: 0, panel: 0, luck: DEFAULT_LUCK } as const
  assert.match(assumptionText({ ...base, reactions: true }), /協力攻擊、反擊要另外選出手方式/)
  assert.match(assumptionText({ ...base, reactions: true }), /一次行動含追擊與連續攻擊；.*打完接著放的招不在內。/)
  assert.match(assumptionText({ ...base, reactions: true, reaction: 'link' }), /^以科研全滿/)
  assert.match(assumptionText({ ...base, reactions: true, casts: true }), /^一次行動含追擊、連續攻擊和打完接著放的招；再攻擊另外列，協力攻擊、反擊要另外選出手方式。以/)
})

test('luckUsed：後端說它當作不發生，就照它說的寫；自己選的不改', () => {
  const old = none('probabilityAssumed')
  assert.deepEqual([luckUsed('expected', [none(), old]), luckUsed('expected', [none()]), luckUsed('always', [old]), luckUsed('never', [])], ['never', 'expected', 'always', 'never'])
})

test('volleyRows：主攻擊拆成幾份；只有一份的不拆，附帶的傷害不算打幾下', () => {
  const rates = { hitRate: 1, critRate: 0 }
  const seg = {
    stage: 'first', occurProb: 1, hits: 72, expected: 4500, perHitMean: 50, ...rates,
    volleys: [
      { kind: 'strike', weaponKey: 'a', times: 1, hits: 12, expected: 3000, perHitMean: 250.4, ...rates },
      { kind: 'echo', weaponKey: 'a', times: 5, hits: 12, expected: 900, perHitMean: 15, ...rates },
      { kind: 'splash', weaponKey: 'b', times: 1, hits: 3, expected: 600, perHitMean: 1200, ...rates },
    ],
  }
  for (const volleys of [undefined, seg.volleys.slice(0, 1)]) assert.deepEqual(volleyRows({ ...seg, volleys }, () => undefined), [])
  assert.deepEqual(volleyRows(seg, (k) => (k === 'a' ? '終末之嘆' : undefined)), [
    { label: '終末之嘆', text: '共 12 下，每下約 250', expected: 3000 },
    { label: '終末之嘆追加 5 輪', text: '共 60 下，每下約 15', expected: 900 },
    { label: '另一把武器附帶', text: '固定傷害共 3 次，每次約 1,200', expected: 600 },
  ])
  // 先打一圈、再打主目標：兩輪是同一把，標第幾輪
  const twice = [seg.volleys[0], { ...seg.volleys[0], hits: 15, expected: 3300 }, seg.volleys[2]]
  assert.deepEqual(volleyRows({ ...seg, volleys: twice }, () => '晝夜雙分').map((r) => r.label), ['晝夜雙分第 1 輪', '晝夜雙分第 2 輪', '晝夜雙分附帶'])
  const base = ok(1)
  assert.deepEqual([figuresOf(base)?.splash, figuresOf({ ...base, L0: { ...base.L0!, segments: [seg] } })?.splash], [false, true])
})

test('figuresOf：平均下來的擊數留一位小數', () => {
  const r = { L0: { perAction: { mean: 100.4 }, segments: [{ hits: 10.3567, perHitMean: 9.6, hitRate: 0.5, critRate: 0.1 }] }, warnings: [] } as unknown as SimResultV1
  assert.deepEqual([figuresOf(r)?.hits, figuresOf(r)?.total], [10.4, 100])
})

test('figuresOf：打完接著打的平均加進一次行動；再攻擊另外列', () => {
  const r = ok(1000)
  r.L0!.perAction.mean = 1300
  r.L0!.segments.push(
    { stage: 'pursuit', occurProb: 0.5, hits: 4, expected: 500, perHitMean: 125, hitRate: 1, critRate: 0, src: { kind: 'talent', id: 1, owner: 'atk' }, weaponKey: 'w2' },
    { stage: 'pursuit', occurProb: 0.1, hits: 4, expected: 500, perHitMean: 125, hitRate: 1, critRate: 0 },
    { stage: 'combo', occurProb: 0, hits: 4, expected: 900, perHitMean: 225, hitRate: 1, critRate: 0 },
  )
  r.L0!.again = { occurProb: 0.4, sources: [], mean: 1299.6 }
  const f = figuresOf(r)!
  assert.deepEqual([f.total, f.follow, f.again], [1300, { name: '追擊', mean: 300 }, { prob: 0.4, mean: 1300 }])
  r.L0!.again = { occurProb: 0, sources: [] }
  assert.deepEqual(figuresOf(r)!.again, { prob: 0 })
  r.L0!.segments.push({ stage: 'cast', occurProb: 1, hits: 12, expected: 200, perHitMean: 17, hitRate: 1, critRate: 0 })
  assert.equal(figuresOf(r)!.follow!.name, '追擊、接著放的招')
})

test('fixedRows：另外扣的固定傷害自成一列，不加進任何一個數字', () => {
  const src = { kind: 'activeSkill', id: 1, owner: 'atk' } as const
  const [plain, r] = [ok(1000), ok(1000)]
  assert.deepEqual([fixedRows(undefined), fixedRows(none('x')), fixedRows(plain)], [[], [], []])
  r.L0!.fixed = [
    { when: 'before', src, occurProb: 1, parts: 4, expected: 5000.4, self: 2999.6 },
    { when: 'after', src: { ...src, id: 2 }, occurProb: 0.5, parts: 3, expected: 700 },
    { when: '以後才有的', src, occurProb: 0, parts: 1, expected: 1, self: 0 },
  ]
  assert.deepEqual(fixedRows(r), [
    { text: '打之前先扣・每次都會・目標 4 個部位合計', target: 5000, self: 3000, src },
    { text: '整招結束後才扣・50% 會發生・目標 3 個部位合計', target: 700, src: { ...src, id: 2 } },
    { text: '另外扣・0% 會發生・目標 1 個部位合計', target: 1, self: 0, src },
  ])
  // 有沒有這一筆，其他數字都一樣，和上一次也沒有差
  assert.deepEqual(figuresOf(r), { ...figuresOf(plain), fixed: true })
  assert.deepEqual(changeOf(r, plain), { diff: 0, ratio: 0 })
  assert.equal(figuresOf({ ...r, L0: { ...r.L0!, fixed: [] } })?.fixed, false)
})

test('mainOnly：後端說它只算主攻擊，就照它說的寫', () => {
  assert.deepEqual([mainOnly([none(), none('timingAssumedFirst')]), mainOnly([none()]), mainOnly([])], [true, false, false])
  const text = assumptionText({ growth: DEFAULT_GROWTH, affixes: 0, chips: 0, panel: 0, luck: DEFAULT_LUCK, mainOnly: true })
  assert.match(text, /^只算主攻擊，追擊、再攻擊、協力攻擊等另外打的不在內。以/)
})
