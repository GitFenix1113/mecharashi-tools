// PLAN-065-D：傷害模式在後端出錯、回應不完整、放不出來時的畫面
//
// 排程與用戶端都用真的，只換掉 fetch 與時鐘；元件轉成 HTML 看玩家讀得到什麼。

import { existsSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
import type { SimLoadoutV1, SimRequestV1 } from '../../lib/sim/contract.ts'
import { createDamageScheduler, SEND_DELAY_MS } from '../../lib/sim/damageScheduler.ts'
import { defaultScenario } from '../../lib/sim/requestBuilder.ts'
import { resetSimClientState, runSim } from '../../lib/sim/simClient.ts'
import type { DamageCalc } from './useDamageCalc.ts'
import type { DamageMode } from './useDamageMode.ts'

// node 不支援 JSX，也不認得元件裡省略副檔名的 import；元件一定要在這之後才動態載入
registerHooks({
  resolve(specifier, context, next) {
    const found = specifier.startsWith('.') && ['.ts', '.tsx', '/index.ts'].map((ext) => new URL(specifier + ext, context.parentURL)).find((url) => existsSync(url))
    return next(found ? found.href : specifier, context)
  },
  load(url, context, next) {
    if (url.includes('/node_modules/') || !/\.(tsx|json)$/.test(url)) return next(url, context)
    const text = readFileSync(fileURLToPath(url), 'utf8')
    const source = url.endsWith('.json') ? `export default ${text}`
      // import.meta.env 要 Vite 建置才有
      : ts.transpileModule(text.replaceAll('import.meta.env', '({ BASE_URL: "/" })'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023, jsx: ts.JsxEmit.ReactJSX } }).outputText
    return { format: 'module', source, shortCircuit: true }
  },
})
const { DamageReadout } = await import('./DamageTargetBar.tsx')
const { DamageWeaponRow } = await import('./DamageWeaponRow.tsx')

beforeEach(() => { resetSimClientState(); mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 }) })
afterEach(() => mock.timers.reset())
async function advance(ms: number) {
  for (let left = ms; left > 0; left -= 50) { mock.timers.tick(Math.min(50, left)); for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)) }
}

const SEGMENT = { stage: 'first', occurProb: 1, hits: 2, expected: 1234, perHitMean: 617, hitRate: 0.9, critRate: 0.2 }
const RESULT = { job: 0, status: 'ok', switches: [], derived: { panel: {} }, warnings: [], L0: { perAction: { mean: 1234 }, segments: [SEGMENT], approx: true, badge: 'approx' } }
const unavailable = (code: string) => ({ ...RESULT, status: 'unsupported', L0: undefined, warnings: [{ code }] })
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers })
const answer = (...results: unknown[]) => json({ engineVersion: '9.9.9', results })

type Reply = (init: RequestInit | undefined) => Response | Promise<Response>

/** 一把武器的傷害模式；reply 決定後端怎麼回，之後可以換掉 */
function page(first: Reply) {
  const state = { reply: first, calls: 0 }
  const fetchImpl = async (_: string, init?: RequestInit) => { state.calls++; return state.reply(init) }
  const s = createDamageScheduler({ send: (req: SimRequestV1, signal) => runSim(req, { signal, deps: { fetchImpl, random: () => 0.5 } }) })
  const weapon = { key: 'a', name: '甲槍', where: '右手', slot: 'rh' }
  return {
    state, retry: s.retry,
    async equip(power: number, wait = 60_000) {
      s.update({ loadout: { pilot: { pilotInfoId: 1 }, power, weapons: [{ key: 'a', weaponInfoId: 1 }] } as unknown as SimLoadoutV1, target: { kind: 'training', battleMapId: 1, templateId: 1 }, scenario: defaultScenario(), actions: [{ weaponKey: 'a', skill: 7 }] })
      await advance(SEND_DELAY_MS + wait)
    },
    advance,
    /** 結果列與武器下面那一條，去掉標籤 */
    screen() {
      const snapshot = s.getSnapshot()
      const calc = {
        ...snapshot, retry: s.retry, weapons: [weapon], focus: { weaponKey: 'a', skill: 7 }, problem: null, assumptions: '', usualText: '', situation: { custom: false }, pickSkill() {}, pickWeapon() {},
        skills: [{ id: 'default', name: '一般攻擊' }, { id: 7, name: '絕招', blocked: snapshot.blocked.get(7) }],
      } as unknown as DamageCalc
      const html = renderToStaticMarkup(createElement('div', null,
        createElement(DamageReadout, { damage: { target: { target: {} }, catalogLoading: false } as unknown as DamageMode, calc }),
        createElement(DamageWeaponRow, { weapon: weapon as DamageCalc['weapons'][number], calc })))
      return { html, text: html.replace(/<[^>]+>/g, '｜').replace(/｜+/g, '｜'), retry: /<button[^>]*>再試一次/.exec(html)?.[0], busy: html.includes('aria-busy="true"') }
    },
  }
}

const FAILURES: Array<[name: string, reply: Reply, text: string]> = [
  ['後端出錯（500）', () => json({ error: 'internal' }, 500), '傷害計算失敗'],
  ['閘道錯誤頁，不是 JSON（502）', () => new Response('<html>', { status: 502 }), '傷害計算失敗'],
  ['請求被退回（400）', () => json({ error: 'badRequest', detail: 'loadouts[0].weapons 內部細節' }, 400), '傷害計算失敗'],
  ['太頻繁（429）', () => json({ error: 'rateLimited' }, 429, { 'Retry-After': '5' }), '算得太頻繁，請稍等一下再試'],
  ['太頻繁，沒說要等多久（429）', () => json({ error: 'rateLimited' }, 429), '算得太頻繁，請稍等一下再試'],
  ['關閉功能（503）', () => json({ error: 'disabled' }, 503, { 'Retry-After': '3600' }), '傷害計算暫停服務中'],
  ['斷線', () => Promise.reject(new TypeError('Failed to fetch')), '連不上傷害計算服務'],
  ['一直沒有回應', (init) => new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))), '連不上傷害計算服務'],
  ['200 但不是 JSON', () => new Response('<html>'), '傷害計算失敗'],
  ['200 但是空的', () => json(null), '傷害計算失敗'],
  ['少了結果', () => json({ engineVersion: '9.9.9' }), '傷害計算失敗'],
  ['結果是空的', () => answer(), '傷害計算失敗'],
  ['結果裡沒有東西', () => answer({ job: 0, status: 'ok' }), '傷害計算失敗'],
  ['少了面板', () => answer({ ...RESULT, derived: undefined }), '傷害計算失敗'],
  ['少了攻擊段', () => answer({ ...RESULT, L0: { ...RESULT.L0, segments: undefined } }), '傷害計算失敗'],
  ['數字是空的', () => answer({ ...RESULT, L0: { ...RESULT.L0, perAction: { mean: null } } }), '傷害計算失敗'],
]

for (const [name, reply, text] of FAILURES) {
  test(`${name}：寫一句原因、可以再試一次；上一次的數字留著並標明是換之前的`, async () => {
    const p = page(reply)
    await p.equip(1)
    const first = p.screen()
    assert.ok(first.text.includes(text), first.text)
    assert.ok(first.retry && !first.retry.includes('disabled=""'), '要能按再試一次')
    assert.equal(first.busy, false)
    assert.doesNotMatch(first.text, /NaN|undefined|null|\d{3}|內部細節|rateLimited|badRequest/)
    const { calls } = p.state
    await p.advance(60_000)
    assert.equal(p.state.calls, calls, '不會自己一直重送')

    p.state.reply = () => answer(RESULT)
    p.retry(); await p.advance(5000)
    const good = p.screen()
    assert.ok(good.text.includes('1,234') && !good.text.includes(text) && !good.retry, good.text)

    p.state.reply = reply
    await p.equip(2)
    const old = p.screen()
    assert.ok(old.text.includes('1,234') && old.text.includes('換之前的') && old.text.includes(text), old.text)
  })
}

test('等回應的時候寫計算中，不寫錯誤；取代沒有數字的那幾格', async () => {
  const p = page(() => new Promise(() => {}))
  await p.equip(1, 1000)
  const { text, busy, retry } = p.screen()
  assert.deepEqual([busy, retry, text.includes('計算中…')], [true, undefined, true])
})

test('後端比網站舊、少了選填欄位：照樣有數字', async () => {
  const p = page(() => json({ engineVersion: '0.1.0', results: [RESULT] }))
  await p.equip(1)
  assert.match(p.screen().text, /1,234/)
})

const REASONS: Array<[code: string, full: string, short: string]> = [
  ['shouldersRequired', '要左右肩都裝同一類武器。', '兩肩要同類'],
  ['weaponRequired', '這個技能要在指定的位置裝著指定的武器才放得出來。', '缺少武器'],
  ['shoulderBroken', '有一側手臂壞了，那一側的武器不能用。', '手臂壞了'],
  ['ammoShort', '肩武器彈藥不夠，或還在裝填。', '彈藥不夠'],
  ['skillUnsupported', '還不支援計算這個技能的傷害。', '算不了'],
  ['skillWeaponMismatch', '這個技能不能用這把武器施放。', '這招不能用'],
  ['brandNewReason', '這個組合目前還算不出來。', '算不了'],
]
for (const [code, full, short] of REASONS) {
  test(`放不出來（${code}）：結果列寫完整原因，武器下面寫短的，不寫代碼也不算錯誤`, async () => {
    const p = page(() => answer(unavailable(code)))
    await p.equip(1)
    const { html, text, retry } = p.screen()
    assert.ok(text.includes(`算不了：｜${full}`) || text.includes(`算不了：${full}`), text)
    assert.match(html, new RegExp(`aria-label="看甲槍（右手）的傷害：算不了，${full}"`))
    assert.ok(text.endsWith(`${short}｜`), text)
    assert.deepEqual([retry, html.includes(code)], [undefined, false])
  })
}

test('整個技能都不能用：按鈕上的字不變長，只劃掉並唸得出來', async () => {
  const p = page(() => answer(unavailable('skillHasNoAttack')))
  await p.equip(1)
  const { html } = p.screen()
  assert.match(html, /<span class="[^"]*line-through[^"]*">絕招<span class="sr-only">（算不了）<\/span><\/span>/)
})
