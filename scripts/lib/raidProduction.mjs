/**
 * PLAN-070：武裝討伐的生產清單 → 前台用的靜態檔 src/data/raidProduction.json。
 *
 * 遊戲每一期都有一張生產清單（能做哪些武器與背包、要什麼材料），關卡獎勵寫明材料掉在哪一關。
 * 這裡只存官方編號，前台開啟時才用 gameRef 對站上文件：新武器建檔並填好官方編號就會自動連上，不必重跑。
 */

import { machine } from './raidI18n.mjs'

const byNumber = (a, b) => Number(a) - Number(b)

/**
 * 台版為正本；台版還沒有的期才用陸版（材料名稱跟著暫譯，台版上線後重跑就換成官方的）。
 * @param cn／tw  擷取結果（extract-raid-dungeons.py 的輸出；tw 可能沒有）
 * @param linked  站上已建檔的官方編號 { weapon: Set<number>, backpack: Set<number> }
 */
export function buildRaidProduction(cn, tw, linked) {
  const seasons = {}
  const materials = {}
  const unlinked = [] // 站上還沒有的產物：前台只寫名稱、不能點
  const oddDrops = [] // 不合現行規律的掉落：前台寫的關卡會誤導人，要改程式
  const ids = [...new Set([...Object.keys(cn.production || {}), ...Object.keys(tw?.production || {})])].sort(byNumber)
  for (const id of ids) {
    const src = tw?.production?.[id] ?? cn.production[id]
    const items = src.items.map(({ name, ...item }) => {
      const key = item.weapon ? 'weapon' : 'backpack'
      if (linked[key].has(item[key])) return item
      const shown = tw?.production?.[id] ? name : machine(name || '')
      unlinked.push(`第 ${id} 期 ${shown || '（沒有名稱）'}（${key === 'weapon' ? '武器' : '背包'} ${item[key]}）`)
      return { ...item, ...(shown ? { name: shown } : {}) }
    })
    const drops = {}
    for (const m of [...new Set(items.flatMap((i) => i.materials.map(([mid]) => mid)))].sort(byNumber)) {
      const name = tw?.materials?.[m] ?? machine(cn.materials?.[m] || '')
      materials[m] = name
      const groups = Object.entries(src.drops[m] || {})
      if (!groups.length) oddDrops.push(`第 ${id} 期 ${name}：找不到掉落的關卡`)
      // 選高難度會一併拿到低難度的關卡獎勵，所以「初試有掉」＝每個難度都拿得到；初試沒有的就要寫難度了
      for (const [g, codes] of groups) if (!codes.includes('normal')) oddDrops.push(`第 ${id} 期 ${name}：第 ${g} 關的初試不掉（${codes.join('、')}）`)
      drops[m] = groups.map(([g]) => Number(g)).sort(byNumber)
    }
    seasons[id] = { items, drops }
  }
  return { data: { materials, seasons }, unlinked, oddDrops, count: Object.values(seasons).reduce((n, s) => n + s.items.length, 0) }
}

/** 一件一行，改版時的 git 差異才看得出多了什麼 */
export function serializeRaidProduction({ materials, seasons }) {
  const line = (o) => JSON.stringify(o)
  const mats = Object.keys(materials).sort(byNumber).map((k) => `  "${k}": ${line(materials[k])}`)
  const list = Object.keys(seasons).sort(byNumber).map((k) => [
    `  "${k}": {`,
    '   "items": [',
    seasons[k].items.map((i) => `    ${line(i)}`).join(',\n'),
    '   ],',
    `   "drops": ${line(seasons[k].drops)}`,
    '  }',
  ].join('\n'))
  return `{\n "materials": {\n${mats.join(',\n')}\n },\n "seasons": {\n${list.join(',\n')}\n }\n}\n`
}
