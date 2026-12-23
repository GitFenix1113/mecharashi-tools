// 站長的配裝 —— PLAN-052-H Phase A
//
// 資料是**隨網站發布的靜態檔**（src/data/siteLoadouts.json），不讀 Firestore、也不需要 Worker。
// 由站長本機的 scripts/temp_scripts/build-site-loadouts.mjs 產生，**不要手改**：
// 下次重新產生會蓋掉。不想放的配裝用該腳本的 `--drop` 剔除，它會記住。
//
// ⚠ 一律走 `loadSiteLoadouts()`（動態載入），不要在元件裡靜態 import 那份 JSON ——
//   它有近 50 KB，靜態 import 會被打包進機師頁與模擬器的主程式，沒有配裝的機師也要下載。

/** 一套現成配裝。裝備名稱不存：改譯名時會過期，一律用文件編號回查。 */
export interface SiteLoadout {
  /** 機師 doc id */
  pilot: string
  /** 軀幹那台機甲的 doc id */
  mech: string
  /** 武器 doc id，**同一把裝兩把就出現兩次** */
  weapons: string[]
  backpack?: string
  /** 科研「改」技能的名稱。站上還沒有這類技能的資料（見 LoadoutSkills.mod），套用後不會有，畫面要照實寫出來 */
  missing?: string[]
  /** 分享碼。套用走的就是 `?b=` 那條路 */
  code: string
}

export interface SiteLoadoutFile {
  /** 資料日期（YYYY-MM-DD） */
  updatedAt: string
  loadouts: SiteLoadout[]
}

let cache: Promise<SiteLoadoutFile> | null = null

/** 整份載入一次、之後共用。失敗時清掉快取，下一次進頁面才有機會重試。 */
export function loadSiteLoadouts(): Promise<SiteLoadoutFile> {
  cache ??= import('../data/siteLoadouts.json')
    .then((m) => m.default as SiteLoadoutFile)
    .catch((err: unknown) => { cache = null; throw err })
  return cache
}

export function siteLoadoutsOf(file: SiteLoadoutFile, pilotId: string): SiteLoadout[] {
  return file.loadouts.filter((l) => l.pilot === pilotId)
}

/** 武器清單收成「名稱 × 數量」：左右手同一把只列一次。順序照第一次出現。 */
export function countWeapons(ids: readonly string[]): { id: string; count: number }[] {
  const out: { id: string; count: number }[] = []
  for (const id of ids) {
    const hit = out.find((x) => x.id === id)
    if (hit) hit.count += 1
    else out.push({ id, count: 1 })
  }
  return out
}
