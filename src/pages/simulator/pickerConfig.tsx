import type { Backpack, Mech, Pilot, Weapon } from '../../types'
import type { WeaponSlotRef } from '../../types/slots'
import { slotKey } from '../../types/slots'
import { MechLicense, WeaponEquipSlot, WeaponKind, WeaponType } from '../../types/enums'
import { formWeaponRule } from '../../utils/forms'
import { mechSlotCapacity, slotLabel } from '../../utils/mechSlots'
import { mechPortraitPath, pilotPortraitPath } from '../../utils/assets'
import { licenseAllows } from '../../utils/normalizeArmorType'
import type { buildContext } from '../../utils/loadoutRules'
import { PILOT_CLASS_NAMES, pilotClassMeta } from '../../data/pilotClasses'
import { mechWeightClassOf, mechWeightShort } from '../../data/mechWeightClasses'
import { ClassIcon } from '../../components/icons/ClassIcon'
import { MechTypeIcon } from '../../components/icons/MechTypeIcon'
import type { PickerFilterGroup } from '../../components/loadout/PickerShell'
import type { PickerRowItem } from '../../components/loadout/RejectionRow'
import { BACKPACK_TYPE_CONFIG } from '../../components/badges/BackpackBadges'

// ─── 四種挑選器的列、篩選晶片與提示文字 ──────────────────────────────────────
//
// 只有「資料 → 要印什麼」的對照，沒有狀態。畫面在 LoadoutPickers.tsx。

// ⚠ `icon` 給的是**頭像**（官方 `<artKey>_half`，沒有才退回 `p.portrait`；1240×1080 的半身另有其路，
//   見 `pilotFullArtPath()`）。頭像牆要的正是頭像。
export const pilotRow = (p: Pilot): PickerRowItem => ({
  id: p.id, name: p.name, icon: pilotPortraitPath(p) ?? '',
  meta: `${p.class ?? ''} · ${p.license}`.replace(/^ · /, ''),
  tone: pilotClassMeta(p.class)?.text,
  metaIcon: <ClassIcon pilotClass={p.class} size={11} decorative />,
  badge: p.rarity,
})

export const mechRow = (m: Mech): PickerRowItem => {
  const cap = mechSlotCapacity(m)
  return {
    id: m.id, name: m.name, icon: mechPortraitPath(m) ?? '',
    weight: m.weight,
    meta: `${mechWeightShort(m.armorType)}${m.quality ? ` · ${m.quality}` : ''}`,
    // 機甲類型色（青／綠／紅）與機甲圖鑑、武器限定同一份（data/mechWeightClasses.ts，PLAN-059 決策十）
    tone: mechWeightClassOf(m.armorType)?.text,
    metaIcon: <MechTypeIcon type={m.armorType} size={11} decorative />,
    // 槽位數是「這台裝得下什麼」的第一個答案，比品質更值得佔這一行
    sub: `出力 ${m.output.toLocaleString()} · 手${cap.singleHand}${cap.shoulder ? ` 肩${cap.shoulder}` : ''} 背${cap.back}`,
    // ⚠ 出力 0 ＝ 官方數值尚未公布的佔位機甲（如 mech_090_美杜莎MK2），**不是**壞資料。
    //   不寫這一句，它會渲染成一台什麼都裝不下的機甲，看起來像 bug。
    warning: m.output === 0 ? '官方數值尚未公布，暫時無法計算可用出力' : undefined,
  }
}

// ─── 挑選器的篩選晶片（PLAN-052-I C-2／C-3）──────────────────────────────────
//
// ⚠ `test` 一律比對**資料欄位**而不是 `row.meta` 的字串 —— 副標措辭改一個字就會
//   讓字串比對靜默失效，而那種失效沒有任何錯誤訊息，只是篩出零筆。

export const PILOT_FILTERS: readonly PickerFilterGroup<Pilot>[] = [
  {
    key: 'class', label: '職業',
    // 遊戲內篩選的順序（data/pilotClasses.ts）
    options: PILOT_CLASS_NAMES.map((c) => ({ value: c, label: c, tone: pilotClassMeta(c)?.text, icon: <ClassIcon pilotClass={c} size={12} decorative /> })),
    test: (p, v) => p.class === v,
  },
  {
    // 欄位短稱統一「駕照」（PLAN-059 決策十）；機師處的駕照圖示用中性色
    key: 'license', label: '駕照',
    options: Object.values(MechLicense).map((l) => ({ value: l, label: l, icon: <MechTypeIcon type={l} size={12} decorative /> })),
    test: (p, v) => p.license === v,
  },
  {
    key: 'rarity', label: '品質',
    options: [{ value: 'S', label: 'S' }, { value: 'A', label: 'A' }, { value: 'B', label: 'B' }],
    test: (p, v) => p.rarity === v,
  },
]

// ─── 機甲挑選器的篩選與排序（使用者要求 2026-08-29）──────────────────────────
//
// ⚠ **只有品質這一組，刻意沒有「裝甲類型」。** 機師的執照本來就把裝甲類型限死成一種
//   （中型執照 → 只有中型機甲），再給一排「輕型／中型／重型」的晶片，其中兩顆按下去
//   必然是零筆 —— 那不是篩選，是把已經成立的限制再問一次。品質不同：S／A／B 在
//   任何一種執照底下都同時存在（線上 S 64 / A 16 / B 10），三顆都篩得出東西。
//   開不動的機甲仍由 `HiddenCountBar` 摺疊成一行計數，要看原因按一下就展開。

/**
 * 品質階序。**同時決定兩件事**：晶片的排列順序，以及清單的預設排序（S→A→B）。
 *
 * ⚠ 這份與 `MechsPage` 的 `QUALITY_ORDER` 是**兩份刻意分開的複本**，因為兩邊的排序
 *   優先序相反：圖鑑以「版本新→舊」為主鍵（看改版新增了什麼），挑選器以「品質」為主鍵
 *   （選裝時先問這台強不強）。共用一份常數不會讓兩邊的排序變成同一件事，只會讓
 *   下一個改其中一邊的人以為改了另一邊。
 *
 * `EX` 目前無機甲使用，先列著讓值域完整 —— `PickerShell` 會自動隱藏這份清單裡
 * 一筆都沒有的選項（見它的 `available`），所以列著不會多出一顆按了是零筆的晶片。
 */
export const MECH_QUALITY_ORDER: Record<string, number> = { EX: 0, S: 1, A: 2, B: 3 }

export const MECH_FILTERS: readonly PickerFilterGroup<Mech>[] = [
  {
    key: 'quality', label: '品質',
    // 不給 tone：同一個對話框裡機甲名已經用類型色上了色（輕型青／中型綠／
    // 重型紅），品質晶片再上一組色會讓同一個顏色同時代表兩件事。
    // 武器／背包的品質晶片也是無色的，這裡跟著它們走。
    options: Object.keys(MECH_QUALITY_ORDER).map((q) => ({ value: q, label: q })),
    test: (m, v) => m.quality === v,
  },
]

/**
 * 登場版本轉成可比大小的數字。無版本回 -1（新→舊排序時自然沉到最後）。
 *
 * ⚠ **不用 `parseFloat`**（圖鑑那份用了）：`'3.10'` 會被解成 3.1，與 `'3.1'` 撞在一起。
 *   目前官方的次版號沒破過 8（1.0–1.8 → 2.0），所以圖鑑那份還沒踩到；
 *   這裡按段拆比較，多一行就不必賭它永遠不破 9。
 */
export function debutRank(m: Mech): number {
  const [maj, min] = (m.debutVersion ?? '').split('.').map(Number)
  return Number.isFinite(maj) ? maj * 1000 + (Number.isFinite(min) ? min : 0) : -1
}

// ─── 武器挑選器的篩選（使用者要求：品質 ＋ 類型）──────────────────────────────

/** 武器與背包共用同一組品質值域（`WeaponRarity`），由高到低。 */
const RARITY_OPTIONS = (['SS', 'S+', 'S', 'A', 'B'] as const).map((r) => ({ value: r, label: r }))


export const WEAPON_FILTERS: readonly PickerFilterGroup<Weapon>[] = [
  {
    key: 'type', label: '類型',
    // ⚠ 刻意**不含「特殊」**：那是固定武裝專用的 type（衝擊炮／嵐質儲能艙／多功能彈倉），
    //   而固定武裝一律被 `canEquipWeapon` 以 FIXED_ARMAMENT 擋在挑選器外。
    //   列出來會是一顆按下去恆為零筆的晶片。
    options: [
      { value: WeaponType.Melee, label: WeaponType.Melee },
      { value: WeaponType.Sniper, label: WeaponType.Sniper },
      { value: WeaponType.Assault, label: WeaponType.Assault },
      { value: WeaponType.Heavy, label: WeaponType.Heavy },
    ],
    test: (w, v) => w.type === v,
  },
  {
    // ── 種類：類型的**子篩選**（使用者要求 2026-08-27）────────────────────
    //
    // 「篩了格鬥就該看得到刀劍／長柄／電鋸」。這一排只在選了類型之後才出現，
    // 且只列得出該類型底下**這一格真的裝得上**的種類 —— 由 `PickerShell` 實測算出，
    // 這裡不維護任何「類型 → 種類」對照表（見 `dependsOn` 的註解）。
    //
    // ⚠ 選項刻意直接鋪 `WeaponKind` 全 17 值，包含「固定武裝」：多餘的值一律由
    //   `available` 濾掉（固定武裝被 `canEquipWeapon` 擋在挑選器外，永遠不會出現）。
    //   在這裡先手動剔除，等於把同一條規則寫兩次，而第二份會在官方新增種類時過期。
    key: 'kind', label: '種類',
    dependsOn: 'type',
    options: Object.values(WeaponKind).map((k) => ({ value: k, label: k })),
    test: (w, v) => w.kind === v,
  },
  {
    key: 'rarity', label: '品質',
    options: RARITY_OPTIONS,
    test: (w, v) => w.rarity === v,
  },
]

// ─── 背包挑選器的篩選（使用者要求：種類 ＋ 品質）────────────────────────────
//
// ⚠ 種類的**值是英文 enum**（'PowerAdd' / 'EMP' / 'Flow'…），標籤一律走圖鑑那一份
//   `BACKPACK_TYPE_CONFIG` —— 直接印 `b.type` 會讓篩選列出現一排只有開發者看得懂的字。
// ⚠ 這裡把 11 種全列出來，沒有的種類由 PickerShell 自動隱藏（例：中甲裝不了的那些）。
export const BACKPACK_FILTERS: readonly PickerFilterGroup<Backpack>[] = [
  {
    key: 'type', label: '種類',
    options: Object.entries(BACKPACK_TYPE_CONFIG).map(([value, cfg]) => ({
      value,
      label: cfg.label,
      // className 是「文字色 底色 框線」三件一組，晶片只要文字色那一段
      tone: cfg.className.split(' ')[0],
    })),
    test: (b, v) => b.type === v,
  },
  {
    key: 'rarity', label: '品質',
    options: RARITY_OPTIONS,
    test: (b, v) => b.rarity === v,
  },
]

/**
 * 「選了這位機師會換掉目前的機甲」。
 *
 * ⚠ **不擋也不灰掉**，只印一句話 —— 與武器的 `replaceNote` 同一條原則（決策三）。
 *   換機師本來就是可以做的事，reconcile 會把裝不上的機甲掃掉並跳出可復原的提示；
 *   在這裡擋下來只會逼玩家先清空機甲再選人。
 */
export function pilotWallHint(ctx: ReturnType<typeof buildContext>): React.ReactNode {
  if (!ctx.mech) return null
  // 機甲資料存「中甲」、駕照存「中型」——一律經 mechWeightShort 印成同一個短名（PLAN-059 決策十）
  const need = mechWeightShort(ctx.mech.armorType)
  return (
    <>
      目前的機甲<strong className="text-text-primary">{ctx.mech.name}</strong>需要
      <strong className="text-text-primary">{need}執照</strong>。
      標了 <span className="text-accent-yellow font-bold">!</span> 的機師執照不符 ——
      仍然可以選，只是選了會一併換掉機甲（會跳出可復原的提示）。
    </>
  )
}

export function pilotSwapNote(ctx: ReturnType<typeof buildContext>, p: Pilot): string | undefined {
  if (!ctx.mech || ctx.pilot?.id === p.id) return undefined
  if (licenseAllows(p.license, ctx.mech.armorType)) return undefined
  return `${p.license}執照開不了${ctx.mech.name}，選了會換掉它`
}

export const weaponRow = (w: Weapon): PickerRowItem => ({
  id: w.id, name: w.name, gameId: w.gameId, icon: w.icon, weight: w.weight, isExclusive: w.isExclusive,
  meta: `${w.type} · ${w.kind} · ${w.rarity}`,
})

// ❌ 不可直接印 `b.type`：背包的 type 是**英文 enum**（'PowerAdd' / 'EMP' / 'Heal'…）——
//    直接渲染會讓挑選器出現一排只有開發者看得懂的字。中文標籤共用圖鑑的那一份。
export const backpackRow = (b: Backpack): PickerRowItem => ({
  id: b.id, name: b.name, gameId: b.gameId, icon: b.icon, weight: b.weight, isBackpack: true,
  meta: `${BACKPACK_TYPE_CONFIG[b.type]?.label ?? b.type} · ${b.rarity}`,
})

/**
 * 「這個形態只收某幾類武器」的說明（PLAN-052-F B-3）。
 *
 * ⚠ **這一條非有不可，因為那個規則今天在挑選器裡是完全隱形的。**
 *   `FORM_WEAPON_TYPE` 是 `structural` tier，而 052-I 驗收後 PickerShell
 *   把 structural 的項目**整批不列**（原本會摺疊成一行計數，改成不列的理由是
 *   「那一行對玩家沒有可行動的資訊」）。於是切到先鋒形態、點開肩部那一格，
 *   玩家看到的是一句「這一格沒有任何可裝的裝備。」—— 規則本身、以及規則講得
 *   一清二楚的那句「先鋒形態只能裝備格鬥／射擊類武器」，一個字都不會出現。
 *
 *   `canEquipWeapon()` 的那句 reason 之所以到不了畫面，是因為它只掛在被濾掉的列上。
 *   本函式把同一件事講在**清單之上**：不論清單是短了一截還是整個空掉，都看得到。
 *
 * ⚠ 不重複實作限制的判斷 —— 句子來自 `formWeaponRule()`，
 *   與 `canEquipWeapon()` 的 `FORM_WEAPON_TYPE` 分支同一個來源。
 *   全鎖形態（`fixedArmament`）不走這裡：那是 `blockedReason()` 的 `ctx.lock`，
 *   整個挑選器降級，不是「清單短了一截」。
 */
export function formWeaponHint(ctx: ReturnType<typeof buildContext>): string | null {
  if (ctx.form?.restrict.kind !== 'weaponType') return null
  return `${formWeaponRule(ctx.form)}，其餘不列入清單。`
}

/**
 * 整個挑選器不該開的原因（`blocked` tier）。降級並說明，不是給一個空清單。
 *
 * 兩個實際會走到的來源：全鎖形態（虛粒子／巡航）與機甲數值未公布（美杜莎MK2）。
 */
export function blockedReason(ctx: ReturnType<typeof buildContext>, ref: WeaponSlotRef): string | null {
  if (ctx.lock) return `${ctx.lock.formName}的武裝已鎖死，這個形態無法調整任何裝備。`
  const occ = ctx.occupied.get(slotKey(ref))
  if (occ) {
    const w = ctx.world.weapons.get(occ.mount.weaponId)
    return `${slotLabel(occ.ref)}已由固定武裝${w ? `「${w.name}」` : ''}佔用，無法更換。`
  }
  if (ctx.chassis && ctx.chassis.output === 0) {
    // ⚠ 判準是 `chassis.output`（**只有軀幹有出力**），所以缺數值的是**軀幹那台**，
    //   不是基底 —— 混搭時講錯名字會讓人去翻一台資料其實齊全的機甲。
    return `${(ctx.identityMech ?? ctx.mech)?.name ?? '這台機甲'}的官方數值尚未公布，無法計算可用出力，因此暫不提供配裝。`
  }
  return null
}

/**
 * 背槽專用的切換鍵。背包與背部武器共用同一格但是兩份不同的清單，
 * 而其他槽位沒有另一份清單可換 —— 回 `undefined` 就不會長出那顆鍵。
 */
export function backAlt(ref: WeaponSlotRef, onClick: () => void) {
  return ref.slot === WeaponEquipSlot.BACK ? { label: '改選背包', onClick } : undefined
}

export const backWeaponAlt = (onClick: () => void) => ({ label: '改選背部武器', onClick })

/**
 * 「裝上將取代 右手 麥克斯」。
 *
 * ⚠ 只印字，**不灰掉也不阻擋**（決策三）：換手上那把是配裝最常見的動作，
 *   擋下來只會逼玩家先卸再裝、多按一次。
 */
export function replaceNote(ctx: ReturnType<typeof buildContext>, ref: WeaponSlotRef, w: Weapon): string | undefined {
  const targets = w.equipSlot === WeaponEquipSlot.DUAL_HAND
    ? ctx.set.mounts.filter((m) => m.bank === ref.bank && (m.slot === WeaponEquipSlot.SINGLE_HAND || m.slot === WeaponEquipSlot.DUAL_HAND))
    : ctx.set.mounts.filter((m) => m.bank === ref.bank && m.slot === ref.slot && m.side === ref.side)
  if (targets.length === 0) return undefined
  const names = targets.map((m) => {
    const cur = ctx.world.weapons.get(m.weaponId)
    return `${slotLabel({ bank: m.bank, slot: m.slot, side: m.side })} ${cur?.name ?? m.weaponId}`
  })
  return `裝上將取代 ${names.join('、')}`
}
