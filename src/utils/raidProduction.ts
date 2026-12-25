// PLAN-070：武裝討伐的生產清單——純函式（node:test 直接測），資料入口在 src/lib/raidProductionData.ts。
//
// 遊戲每一期有一張生產清單：能做哪些武器與背包、各要什麼材料；材料寫明掉在哪一關。
// 檔案只存官方編號，用 gameRef 對站上文件，所以同一份資料武器頁與討伐頁都能用。
//
// ⚠ 只寫關卡、不寫難度：材料放在初試與磨煉的獎勵包，但選高難度會一併拿到低難度的關卡獎勵，每個難度都拿得到。
//   遊戲若改成高難度才掉，匯入報告會列「不合規律的掉落」，那時這裡才需要加難度。

/** splus＝懸賞勳章換的 S+「·改」武器、ss＝由 S+ 升級的專武、special＝特種背包製作的圖紙（背包或複合武器） */
export type RaidProductKind = 'splus' | 'ss' | 'special'

export interface RaidProduct {
  kind: RaidProductKind
  /** 官方武器編號（gameRef.weaponInfoId）；與 backpack 二擇一 */
  weapon?: number
  /** 官方背包編號（gameRef.backpackInfoId） */
  backpack?: number
  /** ss 的前置 S+ 武器 */
  from?: number
  /** 匯入時站上還沒有這件，先記官方名稱給畫面用 */
  name?: string
  /** [材料編號, 需要幾個] */
  materials: [number, number][]
}

export interface RaidProduction {
  items: RaidProduct[]
  /** 材料編號 → 掉落的關卡組 */
  drops: Record<string, number[]>
}

export interface RaidProductionData {
  materials: Record<string, string>
  seasons: Record<string, RaidProduction>
}

/** 產物的鍵；沒有官方編號（還沒連結）回 undefined */
export const raidGearKey = (gear: 'weapon' | 'backpack', id: number | undefined) => (id ? `${gear}:${id}` : undefined)
export const raidProductKey = (p: RaidProduct) => (p.weapon ? `weapon:${p.weapon}` : `backpack:${p.backpack}`)

/** 產物 → 出自哪一期。每件只屬於一期（測試會驗） */
export function raidSourceIndex(data: RaidProductionData): Map<string, { seq: number; product: RaidProduct }> {
  return new Map(Object.entries(data.seasons).flatMap(([seq, s]) => s.items.map((product) => [raidProductKey(product), { seq: Number(seq), product }] as const)))
}

/** 一件產物的材料，掉在同樣關卡的併成一組 */
export function materialsByStage(p: RaidProduction, product: RaidProduct): { groups: number[]; materials: [number, number][] }[] {
  const out = new Map<string, { groups: number[]; materials: [number, number][] }>()
  for (const m of product.materials) {
    const groups = p.drops[m[0]] ?? []
    const row = out.get(groups.join()) ?? { groups, materials: [] }
    row.materials.push(m)
    out.set(groups.join(), row)
  }
  return [...out.values()]
}

/** 只能帶人去一關時選哪一關：掉最多種材料的；一樣多取前面的 */
export function mainStage(p: RaidProduction, product: RaidProduct): number | undefined {
  const hits = new Map<number, number>()
  for (const [id] of product.materials) for (const g of p.drops[id] ?? []) hits.set(g, (hits.get(g) ?? 0) + 1)
  return [...hits].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0]
}

/** 一關掉哪些材料、各用在哪幾件上 */
export function stageMaterials(p: RaidProduction, group: number): { id: number; uses: { product: RaidProduct; count: number }[] }[] {
  return Object.entries(p.drops).filter(([, groups]) => groups.includes(group)).map(([key]) => {
    const id = Number(key)
    return {
      id,
      uses: p.items.flatMap((product) => product.materials.filter(([m]) => m === id).map(([, count]) => ({ product, count }))),
    }
  })
}

/** 本期清單的列：S+ 與它升級成的專武併成一列，圖紙另外放 */
export function productionRows(p: RaidProduction): { weapons: { base?: RaidProduct; product: RaidProduct }[]; special: RaidProduct[] } {
  const ss = p.items.filter((i) => i.kind === 'ss')
  const used = new Set(ss.map((i) => i.from))
  return {
    weapons: [
      ...ss.map((product) => ({ base: p.items.find((i) => i.kind === 'splus' && i.weapon === product.from), product })),
      ...p.items.filter((i) => i.kind === 'splus' && !used.has(i.weapon)).map((product) => ({ product })),
    ],
    special: p.items.filter((i) => i.kind === 'special'),
  }
}
