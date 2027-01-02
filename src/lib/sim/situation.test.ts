import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { GameBuff } from '../../types/index.ts'
import type { ScenarioSwitch, SimResultV1, SourceRef } from './contract.ts'
import { buildLedger, byReason, effectNames } from './ledger.ts'
import {
  buildBuffNames, currentText, defaultText, EMPTY_SITUATION, filledCount, fillStacks, givenText, mergeAsked, overMax, parseSwitch, situationFor, situationScenario, splitWarnings, switchGroup, switchLabel, switchLabels, withoutGone, yesNo,
  type AskedSwitch, type SituationInput,
} from './situation.ts'
import type { SourceEffect } from './sourceNames.ts'

const src = (over: Partial<SourceRef> = {}): SourceRef => ({ kind: 'wapEntryLevel', id: 2051, owner: 'atk', level: 4, ...over })
const sw = (id: string, over: Partial<ScenarioSwitch> = {}): ScenarioSwitch =>
  ({ id, kind: 'stacks', side: 'atk', default: 0, min: 0, max: 5, sources: [src()], tier: 'T2c', ...over })
const asked = (s: ScenarioSwitch, jobs = [0]): AskedSwitch => ({ ...s, jobs })
const result = (job: number, switches: ScenarioSwitch[], L1?: SimResultV1['L1']): SimResultV1 =>
  ({ job, status: 'partial', switches, derived: { panel: {} }, warnings: [], ...(L1 ? { L1 } : {}) })

const DISTANCE = sw('distance', { kind: 'int', tier: 'num', default: -1, max: 30 })
const HAS = sw('layers:7100109', { kind: 'bool', tier: 'T2b', default: false, min: undefined, max: undefined })
const flag = (id: string) => sw(id, { kind: 'bool', tier: 'num', default: false, min: undefined, max: undefined })
const PROC = sw('proc:100341', { kind: 'bool', tier: 'T1b', default: false, min: undefined, max: undefined })
const ALLY = { key: 'dmgUp', id: 7100304, layers: '1' }
const PART = sw('hp:target:body', { kind: 'percent', side: 'def', tier: 'num', default: 100, max: 100 })

test('mergeAsked：同一個鍵只列一次，記下哪幾個動作用得到，範圍取最寬、來源合併', () => {
  const out = mergeAsked(EMPTY_SITUATION, [
    result(0, [sw('stack:1', { max: 3 }), DISTANCE]),
    result(2, [sw('stack:1', { max: 8, sources: [src(), src({ id: 9 })] })]),
  ])
  assert.deepEqual(out.map((s) => [s.id, s.jobs, s.max]), [['stack:1', [0, 2], 8], ['distance', [0], 30]])
  assert.deepEqual(out[0].sources.map((x) => x.id), [2051, 9])
})

test('mergeAsked：這次沒問到的，填過值的留著、沒填的拿掉（不會有看不見卻送出的值）', () => {
  const prev: SituationInput = { ...EMPTY_SITUATION, asked: [asked(sw('stack:1')), asked(sw('stack:2'))], values: { 'stack:1': '4' } }
  const out = mergeAsked(prev, [result(0, [DISTANCE])])
  assert.deepEqual(out.map((s) => [s.id, s.jobs]), [['stack:1', []], ['distance', [0]]])
})

test('mergeAsked：列過的照原本的順序，新問的接在後面（正在填的那一格不會跳走）', () => {
  const prev: SituationInput = { ...EMPTY_SITUATION, asked: [asked(HAS), asked(sw('stack:1')), asked(DISTANCE)], values: { 'stack:1': '4' } }
  const out = mergeAsked(prev, [result(0, [sw('stack:9'), DISTANCE]), result(1, [HAS, sw('stack:8')])])
  assert.deepEqual(out.map((s) => s.id), ['layers:7100109', 'stack:1', 'distance', 'stack:9', 'stack:8'])
})

test('層數超過上限：照原樣送、由引擎夾回，畫面寫以上限計；其他種類超過就是填錯', () => {
  const s = sw('stack:1')
  assert.deepEqual([parseSwitch(s, '9'), overMax(s, '9'), currentText(s, '9')], [9, true, '5 層'])
  assert.deepEqual([overMax(s, '5'), overMax(s, ''), overMax(s, 'x'), overMax(DISTANCE, '99'), overMax(HAS, 'yes')], [false, false, false, false, false])
  assert.deepEqual([parseSwitch(s, '-1'), parseSwitch(s, '1.5'), parseSwitch(PART, '101')], [undefined, undefined, undefined])
  assert.deepEqual(situationScenario({ ...EMPTY_SITUATION, asked: [asked(s)], values: { 'stack:1': '9' } }).switches, { 'stack:1': 9 })
})

test('filledCount：耐久與戰況都算，填錯的與隊友效果不算', () => {
  assert.equal(filledCount(EMPTY_SITUATION), 0)
  assert.equal(filledCount({ ...EMPTY_SITUATION, targetHp: '50', selfHp: '120', asked: [asked(DISTANCE), asked(HAS)], values: { distance: '99', 'layers:7100109': 'no' }, allies: [ALLY] }), 2)
})

test('選了隊友效果後引擎重複列出的那一格不問、不算沒填；自己也掛得上的照問', () => {
  const ally = src({ kind: 'override', id: 205342, owner: 'def', level: undefined })
  const r = result(0, [sw('layers:target:205342', { side: 'def', sources: [ally] }), sw('layers:target:530572', { side: 'def', sources: [src(), ally] })],
    { zones: [], counted: [{ src: ally, bufIds: [205342] }], notCounted: [] })
  assert.deepEqual(mergeAsked(EMPTY_SITUATION, [r]).map((s) => s.id), ['layers:target:530572'])
  assert.deepEqual(splitWarnings(r, {}).unfilled, ['1 項層數或狀態'])
  const row = buildLedger(r).find((g) => g.title === '隊友效果')!.rows[0]
  assert.deepEqual([row.counted, row.switches.map((s) => s.id)], [true, ['layers:target:530572']])
})

test('situationFor：換機師只留位置與數量、隊友效果；同一位機師、還沒載入配裝都不動', () => {
  const input: SituationInput = { targetHp: '50', selfHp: '', pilotId: 'a', asked: [asked(DISTANCE), asked(HAS)], values: { distance: '3', 'layers:7100109': 'yes' }, allies: [ALLY] }
  assert.equal(situationFor(input, 'a'), input)
  assert.equal(situationFor(input, undefined), input)
  const b = situationFor(input, 'b')
  assert.deepEqual([b.values, b.asked.map((s) => s.id), b.targetHp, b.pilotId, b.allies], [{ distance: '3' }, ['distance'], '50', 'b', [ALLY]])
  // 地形是站位，留著；彈藥、再攻擊看的是那位機師的這次出手，不留
  const more = { ...input, asked: [flag('terrain:self:4:0'), flag('extra'), sw('ammo')].map((s) => asked(s)), values: { 'terrain:self:4:0': 'yes', extra: 'yes', ammo: '2' } }
  assert.deepEqual(situationFor(more, 'b').values, { 'terrain:self:4:0': 'yes' })
})

test('withoutGone：後端不再問的，欄位與填過的值一起拿掉；沒有要拿掉的就是原本那一份', () => {
  const input: SituationInput = { ...EMPTY_SITUATION, targetHp: '50', asked: [asked(DISTANCE), asked(HAS)], values: { distance: '3', 'layers:7100109': 'yes' }, allies: [ALLY] }
  const out = withoutGone(input, new Set(['layers:7100109', 'never']))
  assert.deepEqual([out.asked.map((s) => s.id), out.values, out.targetHp, out.allies], [['distance'], { distance: '3' }, '50', [ALLY]])
  assert.deepEqual(situationScenario(out).switches, { distance: 3 })
  assert.equal(withoutGone(input, new Set(['never'])), input)
})

test('parseSwitch：空的不送、範圍外與格式不對算填錯', () => {
  assert.equal(parseSwitch(DISTANCE, ''), null)
  assert.equal(parseSwitch(DISTANCE, undefined), null)
  assert.equal(parseSwitch(DISTANCE, '0'), 0)
  for (const bad of ['-1', '31', '2.5', 'abc']) assert.equal(parseSwitch(DISTANCE, bad), undefined, bad)
  assert.equal(parseSwitch(PART, '62.5'), 62.5) // 百分比可以有小數
  assert.deepEqual([parseSwitch(HAS, 'yes'), parseSwitch(HAS, 'no'), parseSwitch(HAS, '1')], [true, false, undefined])
  const e = sw('x', { kind: 'enum', options: ['a', 'b'] })
  assert.deepEqual([parseSwitch(e, 'a'), parseSwitch(e, 'c')], ['a', undefined])
})

test('situationScenario：鍵原樣送回；沒填與填錯的不送；隊友效果走 declared、耐久走 numeric', () => {
  const input: SituationInput = {
    targetHp: '62.5', selfHp: '101', asked: [asked(DISTANCE), asked(HAS), asked(sw('stack:1')), asked(PROC)],
    values: { distance: '3', 'layers:7100109': 'no', 'stack:1': '1.5', '沒問過的鍵': '1' }, allies: [ALLY],
  }
  assert.deepEqual(situationScenario(input), { switches: { distance: 3, 'layers:7100109': false }, declared: { 'layers:7100304': { present: true } }, numeric: { targetHpPct: 62.5 } })
  assert.deepEqual(situationScenario(EMPTY_SITUATION), { switches: {}, declared: {}, numeric: {} })
})

test('fillStacks：層數填上限、狀態填有；距離與靠運氣的不動', () => {
  const v = fillStacks({ ...EMPTY_SITUATION, values: { distance: '3' }, asked: [asked(DISTANCE), asked(HAS), asked(sw('stack:1', { max: 8 })), asked(PROC)] })
  assert.deepEqual(v, { distance: '3', 'layers:7100109': 'yes', 'stack:1': '8' })
})

test('出手時的情況：不跟著「全部疊滿」打開；自成一組，答案寫是或否', () => {
  const list = ['extra', 'sameTarget', 'counter:no', 'reloading:3', 'terrain:target:4:0', 'line:0', 'tempHp:0'].map((id) => flag(id))
  assert.deepEqual(fillStacks({ ...EMPTY_SITUATION, asked: list.map((s) => asked(s)) }), {})
  assert.deepEqual([...list, sw('ammo'), sw('spend')].map(switchGroup), ['act', 'act', 'act', 'act', 'num', 'num', 'self', 'act', 'act'])
  assert.deepEqual([defaultText(list[0]), givenText(list[0], true), givenText(list[0], undefined)], ['否', '是', '沒填，當作否'])
  assert.deepEqual([yesNo(HAS), yesNo(PROC)], [['有', '沒有'], ['發生', '不發生']])
})

test('引擎 0.33.0、0.34.0 的欄位：每一格都有自己的名稱，不寫成「… 的效果」；分到對的那一組', () => {
  const list = [flag('extra:same'), flag('link:no'), sw('cooling:12'), sw('squad:acted')].map((s) => ({ ...s, tier: 'num' as const }))
  assert.deepEqual(list.map((s) => switchLabel(s, new Map(), '某個來源')), [
    '這次〔再攻擊〕放的是剛才觸發它的那一招', '沒有隊友協力這次攻擊', '冷卻中的強襲與指令技能數（不含這一招）', '這一回合已經行動完的其他隊友數',
  ])
  assert.deepEqual(list.map(switchGroup), ['act', 'act', 'num', 'num'])
  assert.equal(switchLabel(sw('near:f52:5', { kind: 'int' }), new Map(), '某個來源'), '周圍 3 格內的親衛數')
  assert.equal(switchLabel(sw('layers:target:7101504', { side: 'def' }), new Map(), '某個來源'), '移動阻礙 Ⅰ')
  const marks = [206505, 206506, 206507, 206508, 206509].map((id) => switchLabel(sw(`layers:${id}`), new Map(), '同一個模組'))
  assert.equal(new Set(marks).size, 5)
})

test('隨機抽到才有的狀態：和其他狀態列在一起、答有或沒有，但不跟著「全部疊滿」打開', () => {
  const mine = flag('layers:7100304')
  const theirs = { ...flag('layers:target:7101804'), side: 'def' as const }
  assert.deepEqual(fillStacks({ ...EMPTY_SITUATION, asked: [asked(mine), asked(theirs)] }), {})
  assert.deepEqual([mine, theirs].map(switchGroup), ['self', 'target'])
  assert.deepEqual([yesNo(mine), givenText(mine, undefined)], [['有', '沒有'], '沒填，當作沒有'])
})

test('buildBuffNames：分級用該級名稱；好幾級共用編號時用總名', () => {
  const names = buildBuffNames([
    { name: '傷害提升', levels: [{ level: 1, name: '傷害提升Ⅰ', gameRef: { bufIds: [1] } }, { level: 2, gameRef: { bufIds: [2] } }] },
    { name: '幹勁', levels: [{ level: 1, name: '幹勁甲', gameRef: { bufIds: [3] } }, { level: 2, name: '幹勁乙', gameRef: { bufIds: [3] } }] },
    { name: '隱形', gameRef: { bufIds: [4, 5] } },
    { name: '沒連結' },
  ] as unknown as GameBuff[])
  assert.deepEqual([...names], [[1, '傷害提升Ⅰ'], [2, '傷害提升 Lv.2'], [3, '幹勁'], [4, '隱形'], [5, '隱形']])
})

test('buildBuffNames：一個部位一個編號的效果附上部位；不是四個連號、說明不是寫部位的不附', () => {
  const buff = (description: string, ...bufIds: number[]) => buildBuffNames([{ name: '破綻', levels: [{ level: 2, description, gameRef: { bufIds } }] }] as unknown as GameBuff[])
  const four = ['破綻 Lv.2（軀幹）', '破綻 Lv.2（左臂）', '破綻 Lv.2（右臂）', '破綻 Lv.2（腿部）']
  assert.deepEqual([11, 12, 13, 14].map((id) => buff('部位被命中權重提升', 13, 11, 12, 14).get(id)), four)
  // 兩組各四個：每一組自己從頭數
  assert.deepEqual([51, 52, 53, 54].map((id) => buff('部位被命中權重提升', 11, 12, 13, 14, 51, 52, 53, 54).get(id)), four)
  assert.equal(buff('部位被命中權重提升', 11, 12, 13).get(11), '破綻 Lv.2')
  assert.equal(buff('部位被命中權重提升', 11, 12, 13, 15).get(11), '破綻 Lv.2')
  assert.equal(buff('迴避率降低', 11, 12, 13, 14).get(11), '破綻 Lv.2')
})

test('switchLabel：常見的鍵有說法；BUFF 查名稱；認不得就用來源', () => {
  const names = new Map([[7100109, '蓄勢']])
  const label = (id: string, over: Partial<ScenarioSwitch> = {}) => switchLabel(sw(id, over), names, '模組〈甲〉')
  assert.equal(label('distance'), '與目標的距離（格）')
  assert.equal(label('near:enemy:4'), '周圍 2 格內的敵機數')
  assert.equal(label('near:enemy:-1'), '武器射程內的敵機數')
  assert.equal(label('near:ally:30'), '周圍 1 圈內的友軍數')
  assert.equal(label('near:target:ally:6'), '目標周圍 4 格內的其他友軍數')
  assert.equal(label('near:f10:99'), '特定範圍內符合模組〈甲〉條件的機體數')
  assert.equal(label('near:f10:64'), '場上符合模組〈甲〉條件的機體數')
  assert.equal(label('near:f52:64'), '場上的親衛數')
  assert.equal(label('near:target:foe:4'), '目標周圍 2 格內的其他敵機數')
  assert.equal(label('terrain:target:4:0'), '目標站在燃燒地形上')
  assert.equal(label('terrain:self:0:1'), '自己站在友方地形效果上')
  assert.equal(label('terrain:self:11:1:own'), '自己站在自己製造的特定地形效果上')
  assert.equal(label('reloading:3'), '右肩武器正在裝填')
  assert.equal(label('tempHp:0'), '身上有臨時耐久')
  assert.equal(label('ammo'), '出手前彈倉剩幾發')
  assert.equal(switchLabel(sw('near:f10:99'), names, '', { showCodes: true }), '範圍 99 內符合條件的機體數')
  assert.equal(label('count:1'), '自己身上的增益效果數')
  assert.equal(label('count:target:2'), '目標身上的減益效果數')
  assert.equal(label('count:68'), '自己身上符合模組〈甲〉條件的效果數')
  assert.equal(label('layers:7100109'), '蓄勢')
  assert.equal(label('layers:target:7100109'), '蓄勢')
  assert.equal(label('layers:beside:7100109'), '一起被打到的其他敵人身上〈蓄勢〉共幾層')
  assert.equal(label('layers:beside:9'), '一起被打到的其他敵人身上〈標記〉共幾層')
  assert.equal(label('stack:5'), '模組〈甲〉 的層數')
  assert.equal(label('layers:5', { kind: 'bool', tier: 'T2b' }), '模組〈甲〉 的效果')
  // 站上 BUFF 沒對到編號，但隊友效果清單有
  assert.equal(label('layers:target:500976'), '作戰能力降低 Ⅱ')
  // 站上沒有這個 BUFF、來源的說明又只提到另一個：照官方文字取名，才不會兩格同名；站上之後建了就用站上的
  assert.equal(label('layers:7000101', { kind: 'bool', tier: 'T2b' }), '援護防禦')
  assert.equal(switchLabel(sw('layers:7000101'), new Map([[7000101, '站上的名稱']]), ''), '站上的名稱')
  // stack 是組別編號，剛好等於第 1 級的效果編號時不能標成第 1 級
  assert.equal(switchLabel(sw('stack:205314'), new Map([[205314, '裂解核心·解 Lv.1']]), ''), '裂解核心·解')
  assert.equal(switchLabel(sw('layers:205314'), new Map([[205314, '裂解核心·解 Lv.1']]), ''), '裂解核心·解 Lv.1')
  assert.equal(label('proc:7100109', { tier: 'T1b' }), '模組〈甲〉（靠運氣）')
  assert.equal(label('以後才有的鍵', { kind: 'bool' }), '模組〈甲〉 的效果')
})

test('switchLabel：數場上有幾台、幾個、幾格的，名稱照鍵的通則組，寫出要填的單位', () => {
  const label = (id: string) => switchLabel(sw(id), new Map(), '天賦〈乙〉')
  assert.deepEqual(['marks:us:64:73', 'count:target:59', 'marks:enemy:64:72', 'marked:enemy:64:75', 'marked:enemy:30:26', 'marks:enemy:64:85', 'marks:enemy:64:2', 'terrain:count:4003081:1'].map(label), [
    '場上攜帶〔任命〕的友軍數（台）',
    '目標身上的〔戰損〕數（個）',
    '場上敵機的〔戰損〕總數（個）',
    '場上攜帶〔磁能鎖定〕的敵機數（台）',
    '周圍 1 圈內攜帶〔膽怯〕的敵機數（台）',
    '場上攜帶〔仇楔〕的敵機數（台）',
    '場上敵機的減益效果總數（個）',
    '場上友方燃燒地形數（格）',
  ])
  // 換個範圍、換個對象照樣組得出來
  assert.deepEqual(['marks:ally:5:72', 'marked:all:30:75', 'marked:us:64:73', 'terrain:count:4003081:0', 'terrain:count:4003081:2', 'count:59'].map(label), [
    '周圍 3 格內友軍的〔戰損〕總數（個）', '周圍 1 圈內攜帶〔磁能鎖定〕的機體數（台）', '場上攜帶〔任命〕的友軍數（台）', '場上燃燒地形數（格）', '場上敵方燃燒地形數（格）', '自己身上的〔戰損〕數（個）',
  ])
  // 認不得是哪一種：寫是誰的條件，不把編號寫出來。兩種編號不能混用，59 在這裡是認不得的
  const unknown = ['marks:enemy:64:59', 'marked:enemy:99:98765', 'marks:誰:64:98765', 'marks:foe:64:98765', 'terrain:count:98765:1', 'count:target:98765'].map(label)
  assert.deepEqual(unknown, [
    '場上敵機身上符合天賦〈乙〉條件的效果總數（個）', '特定範圍內攜帶符合天賦〈乙〉條件的效果的敵機數（台）', '天賦〈乙〉 的層數', '場上機體身上符合天賦〈乙〉條件的效果總數（個）', '場上友方符合天賦〈乙〉條件的地形數（格）', '目標身上符合天賦〈乙〉條件的效果數',
  ])
  for (const text of unknown) assert.doesNotMatch(text, /\d{2,}/)
  // 用來源當名稱時不寫是哪一把武器：這一格問的是場上
  const at = [{ ...src(), slot: '左手' }]
  const from = (s: SourceRef) => `模組〈甲〉${s.slot ? `（${s.slot}）` : ''}`
  assert.deepEqual([...switchLabels([sw('marks:enemy:64:7', { sources: at }), sw('terrain:count:7:0', { sources: at })], new Map(), from).values()], ['場上敵機身上符合模組〈甲〉條件的效果總數（個）', '場上符合模組〈甲〉條件的地形數（格）'])
})

test('數場上別台的：沒填與填了寫台、個，不寫層；歸在位置與數量，會越疊越多的換機師就清掉', () => {
  const ALLIES = sw('marks:us:64:73', { max: 7 })
  const FOES = sw('marks:enemy:64:72', { kind: 'int', tier: 'num', max: 30 })
  const TARGET = sw('count:target:59', { side: 'def', max: 6 })
  assert.deepEqual([ALLIES, TARGET, FOES].map(defaultText), ['0 台', '0 個', '0'])
  assert.deepEqual([currentText(ALLIES, ''), currentText(ALLIES, '9'), givenText(TARGET, 2), givenText(FOES, 4)], ['沒填，當作 0 台', '7 台', '2 個', '4'])
  assert.deepEqual([ALLIES, FOES, TARGET, sw('terrain:count:4003081:1', { kind: 'int', tier: 'num' })].map(switchGroup), ['num', 'num', 'target', 'num'])
  const input: SituationInput = { ...EMPTY_SITUATION, pilotId: 'a', asked: [ALLIES, FOES, TARGET].map((s) => asked(s)), values: { [ALLIES.id]: '2', [FOES.id]: '4', [TARGET.id]: '1' } }
  assert.deepEqual(situationScenario(input).switches, { [ALLIES.id]: 2, [FOES.id]: 4, [TARGET.id]: 1 })
  assert.deepEqual(situationFor(input, 'b').values, { [FOES.id]: '4' })
  assert.equal(situationFor(input, 'a'), input)
  assert.deepEqual(fillStacks(input), { [ALLIES.id]: '7', [FOES.id]: '4', [TARGET.id]: '6' })
})

test('switchLabel：查不到編號時看來源的說明；查得到的不看，靠運氣的也不看', () => {
  const asked: string[] = []
  const sourceEffect: SourceEffect = (_, how) => { asked.push(how); return { stack: '情報', self: '架起', target: '領域甲' }[how] }
  const label = (id: string, over: Partial<ScenarioSwitch> = {}) => switchLabel(sw(id, over), new Map([[1, '蓄勢']]), '天賦〈乙〉', { sourceEffect })
  const flag = { kind: 'bool', tier: 'T2b' } as const
  assert.equal(label('stack:9'), '情報')
  assert.equal(label('layers:9', flag), '架起')
  assert.equal(label('layers:target:9', flag), '領域甲')
  assert.equal(label('count:68'), '自己身上〈情報〉共幾層')
  assert.equal(label('count:target:11'), '目標身上〈情報〉共幾層')
  assert.deepEqual(asked, ['stack', 'self', 'target', 'stack', 'stack'])
  // 會疊層但不是同一組共用的，說明提到的常是別的東西，不猜
  assert.equal(label('layers:9'), '天賦〈乙〉 的層數')
  assert.equal(label('stack:1'), '蓄勢')
  assert.equal(label('count:2'), '自己身上的減益效果數')
  assert.equal(label('proc:9', { kind: 'bool', tier: 'T1b' }), '天賦〈乙〉（靠運氣）')
  assert.equal(asked.length, 5)
})

test('switchLabels：同名的附編號或序號，不同名的不動', () => {
  const names = new Map([[11, '被命中提升'], [12, '被命中提升'], [13, '蓄勢']])
  const list = [sw('layers:target:11'), sw('layers:target:12'), sw('layers:13'), sw('stack:7'), sw('stack:8'), DISTANCE]
  const from = () => '模組〈甲〉'
  const coded = switchLabels(list, names, from, { showCodes: true })
  assert.deepEqual([...coded.values()], ['被命中提升 #11', '被命中提升 #12', '蓄勢', '模組〈甲〉 的層數 #7', '模組〈甲〉 的層數 #8', '與目標的距離（格）'])
  const plain = switchLabels(list, names, from)
  assert.deepEqual([...plain.values()], ['被命中提升（1）', '被命中提升（2）', '蓄勢', '模組〈甲〉 的層數（1）', '模組〈甲〉 的層數（2）', '與目標的距離（格）'])
  // 換個順序列，每一項的序號不變（戰況區與效果去處各列一份，要對得起來）
  const reversed = switchLabels([...list].reverse(), names, from)
  for (const [id, text] of plain) assert.equal(reversed.get(id), text)
})

test('switchLabels：同名但來源不同的寫來源；最多一格沒有自己的來源，再多就用序號', () => {
  const src = (id: number): SourceRef => ({ kind: 'wapEntryLevel', id, owner: 'atk' })
  const from = (s: SourceRef) => `模組〈${s.id}〉`
  const names = new Map([[11, '虎威'], [12, '虎威'], [13, '虎威']])
  const texts = (...ids: number[][]) => [...switchLabels(ids.map((x, i) => sw(`stack:${11 + i}`, { sources: x.map(src) })), names, from).values()]
  assert.deepEqual(texts([1], [2]), ['虎威（模組〈1〉）', '虎威（模組〈2〉）'])
  assert.deepEqual(texts([1], [1, 2]), ['虎威（模組〈1〉）', '虎威（模組〈2〉）'])
  assert.deepEqual(texts([1], [1], [2]), ['虎威（1）', '虎威（2）', '虎威（3）'])
  assert.deepEqual(texts([], [2]), ['虎威（1）', '虎威（2）'])
  // 名稱本來就是來源的，不重複寫一次
  const marks = [sw('layers:21', { sources: [src(1)] }), sw('layers:22', { sources: [src(3), src(2)] })]
  assert.deepEqual([...switchLabels(marks, new Map([[22, '模組〈1〉 的層數']]), from).values()], ['模組〈1〉 的層數', '模組〈1〉 的層數（模組〈3〉）'])
})

test('switchLabels：同一個效果一級一組、各疊各的時寫等級；有一組站上分不出等級就用序號', () => {
  const texts = (names: ReadonlyArray<[number, string]>) => [...switchLabels([sw('stack:31'), sw('stack:32')], new Map(names), () => '模組〈甲〉').values()]
  assert.deepEqual(texts([[31, '特種彈 Lv.1'], [32, '特種彈 Lv.2']]), ['特種彈 Lv.1', '特種彈 Lv.2'])
  assert.deepEqual(texts([[31, '特種彈 Lv.1'], [32, '特種彈']]), ['特種彈 Lv.1', '特種彈'])
  assert.deepEqual(texts([[31, '特種彈 Lv.1'], [32, '特種彈 Lv.1']]), ['特種彈（1）', '特種彈（2）'])
})

test('switchLabels：同一個效果裝在好幾把武器上，名稱不寫武器；神經驅動的分區照寫', () => {
  const at = (kind: SourceRef['kind'], ...slots: string[]) => slots.map((slot): SourceRef => ({ kind, id: 7, owner: 'atk', slot }))
  const from = (s: SourceRef) => `${s.kind === 'ndEffect' ? '神經驅動' : '元件〈甲〉'}${s.slot ? `（${s.slot}）` : ''}`
  const one = (id: string, sources: SourceRef[]) => switchLabels([sw(id, { kind: 'bool', tier: 'T1b', sources })], new Map(), from).get(id)
  assert.equal(one('proc:1', at('componentPair', '左手')), '元件〈甲〉（左手）（靠運氣）')
  assert.equal(one('proc:1', at('componentPair', '左手', '右手')), '元件〈甲〉（靠運氣）')
  assert.equal(one('proc:1', at('ndEffect', 'γ1', 'γ2')), '神經驅動（γ1）（靠運氣）')
  assert.equal(one('near:f1:4', at('componentPair', '左手')), '周圍 2 格內符合元件〈甲〉條件的機體數')
})

test('switchLabels：沒有來源的開關不把鍵寫出來，要看代號才寫', () => {
  const odd = sw('以後才有的鍵', { kind: 'bool', sources: [] })
  assert.deepEqual([...switchLabels([odd], new Map(), String).values()], ['其他 的效果'])
  assert.deepEqual([...switchLabels([odd], new Map(), String, { showCodes: true }).values()], ['以後才有的鍵 的效果'])
})

test('effectNames：站上沒建檔的只寫個數；要看代號時照順序逐個寫', () => {
  const names = new Map([[2, '蓄勢']])
  assert.equal(effectNames([1, 2, 3], names), '蓄勢、其他 2 個效果')
  assert.equal(effectNames([1, 3], names), '2 個效果')
  assert.equal(effectNames([2, 7100304], names), '蓄勢、傷害提升 Ⅱ')
  assert.equal(effectNames([], names), '')
  // 四個部位各一個編號：這裡只寫一次
  assert.equal(effectNames([5, 6], new Map([[5, '破綻（軀幹）'], [6, '破綻（左臂）']])), '破綻')
  assert.equal(effectNames([1, 2, 3], names, { showCodes: true }), '#1、蓄勢、#3')
})

test('splitWarnings：戰況沒填的附註收成一行，其他照列', () => {
  const r = { ...result(0, [DISTANCE, HAS]), warnings: [{ code: 'stackAssumed', detail: 'x' }, { code: 'targetHpAssumed' }, { code: 'refitAssumedMax', detail: 'y' }] }
  assert.deepEqual(splitWarnings(r, { distance: '3' }), { warnings: [{ code: 'refitAssumedMax', detail: 'y' }], unfilled: ['目標剩餘耐久', '1 項層數或狀態'] })
  assert.deepEqual(splitWarnings({ ...r, switches: [], warnings: [{ code: 'unknownSwitch', detail: 'layers:1 等 7 個' }] }, {}), { warnings: [], unfilled: [] })
  assert.deepEqual(splitWarnings({ ...r, warnings: [] }, { distance: '3', 'layers:7100109': 'no' }), { warnings: [], unfilled: [] })
})

test('沒填與填了的說法', () => {
  assert.deepEqual([DISTANCE, HAS, PROC, PART, sw('stack:1', { default: 5 })].map(defaultText), ['不計入', '沒有', '不發生', '100%', '5 層'])
  assert.equal(currentText(DISTANCE, ''), '沒填，不計入')
  assert.equal(currentText(HAS, undefined), '沒填，當作沒有')
  const averaged = { ...PROC, default: 'expected' } // 取期望值時
  assert.deepEqual([defaultText(averaged), currentText(averaged, undefined), currentText(averaged, 'yes'), currentText(averaged, 'no')], ['照機率平均', '沒填，照機率平均', '發生', '不發生'])
  assert.equal(currentText(sw('stack:1', { max: 5 }), '9'), '5 層')
  assert.equal(currentText(DISTANCE, '3'), '3')
  assert.equal(currentText(HAS, 'yes'), '有')
  assert.equal(currentText(PROC, 'yes'), '發生')
  assert.equal(currentText(DISTANCE, '99'), '填錯，沒有送出')
  assert.deepEqual([DISTANCE, HAS, PART, PROC, sw('layers:target:1', { side: 'def' })].map(switchGroup), ['num', 'self', 'num', 'luck', 'target'])
})

test('buildLedger：同一個來源併成一列，每一筆都有去處', () => {
  const L1: NonNullable<SimResultV1['L1']> = {
    zones: [],
    counted: [{ src: src({ kind: 'weapon', id: 1, level: undefined }), bufIds: [] }, { src: src(), bufIds: [11, 12] }],
    notCounted: [
      { src: src(), bufId: 13, reason: 'condUnsupported', forceable: false },
      { src: src(), bufId: 14, reason: 'condUnsupported', forceable: false },
      { src: src(), reason: 'dynamicUnsupported', forceable: false },
      { src: src({ level: 1 }), bufId: 15, reason: 'condUnsupported', forceable: false },
      { src: src({ kind: 'override', id: 5 }), reason: 'flagPending', forceable: false },
    ],
  }
  const groups = buildLedger(result(0, [sw('stack:1')], L1))
  assert.deepEqual(groups.map((g) => [g.title, g.rows.length]), [['機甲、模組與背包', 2], ['武器與元件', 1], ['隊友效果', 1]])
  const row = groups[0].rows[1] // 依等級排，Lv.4 在後
  assert.deepEqual([row.counted, row.bufIds, row.switches.map((s) => s.id), row.notCounted.length], [true, [11, 12], ['stack:1'], 3])
  assert.deepEqual(byReason(row.notCounted), [{ reason: 'condUnsupported', bufIds: [13, 14], count: 2 }, { reason: 'dynamicUnsupported', bufIds: [], count: 1 }])
  const total = groups.flatMap((g) => g.rows).reduce((n, r) => n + r.notCounted.length, 0)
  assert.equal(total, L1.notCounted.length)
  assert.deepEqual(buildLedger(result(0, [])), [])
})
