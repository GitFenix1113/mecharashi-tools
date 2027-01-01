// ─── 背包 ──────────────────────────────────────────────────────────────────

import type { BackpackGameRef } from './gameRef'

/**
 * 背包的製作前置關係（PLAN-036）。前置主背包一律是「低一階」的背包：
 *   · SS 特種背包 ← S+ 前置主背包（無法從名字 derive，後台手輸；如 征服者背包 ← 某 S+）
 *   · S+ 複合背包 ← S 變體背包（可從名字 derive，腳本填；
 *       如 出力強化背包·首攻 ＝ 出力背包(S) + 強化背包·首攻(S)，存變體背包「強化背包·首攻」）
 * 只存前置主背包這一個 id；種類/線/變體皆由此 id 查 backpacks 表 derive。
 *
 * · 圖紙 ＝ derive（name + '設計圖'），材料來源（武裝討伐）為未來擴充點，不存。
 * · S+ 的另一材料「功能背包」（出力背包）可由 base derive，不存；任意 3 個 S ＝萬用，不存。
 * · 形態二（特種背包武器，如裁決者）產物是武器，已由 PLAN-031 weapon.upgrade 涵蓋，不在此。
 */
export interface BackpackCraft {
  /** 前置主背包 doc id（低一階背包；SS←S+ 手輸、S+←S 名稱可推）。 */
  prereqBackpackId: string
}

export interface Backpack {
  id: string
  name: string
  /**
   * 遊戲 ID（PLAN-056）：官方背包圖示 `Icon_backpack_<gameId>` 的編號，例如 '60100101'。
   * 外觀編號、同類共用（出力背包 B／A／S 與其干擾／強化 S+ 共用 60100101），不是背包身分。
   * 有 2 個官方檔名是 `Icon_BackPack_`（大寫），換算由 `equipIconKey()` 查表，讀取端一律走 `backpackIconCandidates()`。
   */
  gameId?: string
  /** 遊戲身分鍵（PLAN-065-A）：背包記錄 ID，傷害模擬用。見 types/gameRef.ts。 */
  gameRef?: BackpackGameRef
  /**
   * 自訂圖（非官方原檔）的路徑；只在沒有 gameId 時才會用到。
   * PLAN-056 C-5 之前這裡還存著官方圖的舊路徑 `/images/backpacks/Icon_backpack_*.png`（過渡期後備）。
   */
  icon?: string
  type: string            // BackpackType：'Heal' | 'Ammo' | 'Interference' | 'Invisible' | 'BackupEquipment' | 'MovePointAdd' | 'Flow'
  rarity: string          // WeaponRarity（與武器共用）：'SS' | 'S+' | 'S' | 'A' | 'B' · API quality: SSSR→SS / UR→S+ / SSR→S / SR→A / R→B
  weight: number          // 重量（佔機甲出力）· API: weight
  slot: string                // WeaponEquipSlot：固定為 'back'（WeaponEquipSlot.BACK）；與武器共用 enum 供裝備計算器統一判斷部位
  assemblableArmorType: string[]  // AssemblableArmorType 陣列（正向邏輯）：[] = 無限制；['Light'] / ['Medium'] / ['Heavy'] / 複數 = 指定機甲類型 · API: AssemblableAirmenType
  repairAmount: number    // 修理量；非修理類背包填 0 · API: AmountOfRepair
  /** SS 特種背包製作關係（PLAN-036）；僅 SS 且後台已輸入者有值。無值＝未關聯，前台優雅降級。 */
  craft?: BackpackCraft
  /**
   * 遊戲內背包卡下方的灰字風味文案（PLAN-043）。
   * 例：移動背包 →「直接將額外動能輸送到腿部傳動裝置，無論是使用滑輪還是步行，機甲的移動力都能得到提升。」
   *
   * 屬於**背包**而非技能：換背包掛同一個技能時這段不會跟著走。官方 WIKI 未錄入，純人工維護。
   */
  flavor?: string
  /**
   * 掛載的背包技能 doc id（PLAN-043）。元素格式同 buffIds，可含 `id@N` 指定等級
   * （如 `bpskill_移動強化@1` ＝ 移動強化Ⅰ）。
   *
   * 用陣列而非單一 skillId：當初（Phase A）實務長度恆為 0 或 1，開成陣列的理由是
   * 「改陣列的成本只是渲染側多一層 map，日後出現雙技能背包才不用再走一次型別遷移」。
   * **Phase F 兌現了這個預留**——98 筆 S+ 複合背包各掛兩支，全庫 181 筆的分佈是 1 或 2。
   *
   * ⚠ **順序有語意**（PLAN-043 Phase F）：
   *   · `[0]` ＝ 本體側（功能背包那支），完整生效。
   *   · `[1..]` ＝ 材料側（變體背包那支），**不帶底線加成**——官方複合技能文本裡
   *     「軀幹耐久值提升X%」只出現一次且來自本體側。前台由 `resolveBackpackSkills()`
   *     標成 `role: 'addon'` 並扣掉該句；細節與 97/98 逐字佐證見 `utils/backpackSkills.ts`。
   *   排序被打亂不會壞編譯、也不會壞畫面，只會讓底線加成扣錯邊，所以後台若日後開放
   *   拖曳排序，要把這條寫進提示。
   */
  skillIds: string[]
  /**
   * 固定背包（2027-01-01）：焊在某個機師形態上、玩家不能裝也不能卸的背包。目前只有曜巡航形態的浮滄。
   *
   * 語意與 `Weapon.isFixedArmament` 相同：模擬器的背包挑選器不列、圖鑑預設不顯示、不算「最近新增」。
   * 焊在誰身上**不存在這裡**，由形態的 `restrict.backpackId` 反查（`fixedBackpackHosts()`），
   * 與固定武裝「只存宿主那一側」同一個原則。
   */
  isFixedArmament?: boolean
}
