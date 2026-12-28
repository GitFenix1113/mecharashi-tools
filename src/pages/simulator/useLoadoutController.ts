import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { Backpack, Mech, Pilot, PilotSkillDoc, Weapon } from '../../types'
import type { LoadoutDraft } from '../../types/loadout'
import type { ModuleSlotRef, SlotKey, WeaponSlotRef } from '../../types/slots'
import { WeaponEquipSlot } from '../../types/enums'
import type { MechPartPosition } from '../../types/enums'
import { useLoadoutGameData, type LoadoutStage } from '../../hooks/useFirestore'
import { usePatchVersions } from '../../hooks/usePatchVersions'
import { useGameData } from '../../contexts/GameDataContext'
import { equipSetKeys, lockedFormCards, DEFAULT_EQUIP_SET_KEY } from '../../utils/forms'
import { weaponRows } from '../../utils/loadoutRows'
import { loadoutSummaryText } from '../../utils/loadoutSummaryText'
import { buildNdAbilityMap } from '../../utils/neuralDriveAbilities'
import { defaultNdLevels, ndAffectZones } from '../../utils/ndOverrides'
import { ndPowerBonus, effectiveNdLevels } from '../../utils/ndPowerBonus'
import { readShelf } from '../../lib/localBuilds'
import { buildShareIndex } from '../../utils/loadoutCode/shareId'
import { shareIdAliases, shareIdRegisteredIds } from '../../utils/loadoutCode/shareIdRegistry'
import { encodeLoadout, decodeLoadout, type ShareIndexes } from '../../utils/loadoutCode/codec'
import { readShareCode, buildShareUrl, staleCacheKeys, SHARE_PARAM } from '../../utils/loadoutCode/shareLink'
import { buildSkillMap } from '../../utils/pilotSkills'
import { EX_SKILLS } from '../../lib/exSkills'
import { TRAININGS } from '../../lib/trainings'
import { trainingGroups, weaponScopeOf } from '../../utils/trainingRules'
import { exSkillToDoc } from '../../utils/exSkillRules'
import { WORKER_ENABLED, getWorkerDataVersions } from '../../lib/api/workerData'
import { getDataVersions } from '../../lib/api/versions'
import type { TrainingSlot } from '../../components/loadout/TrainingGrid'
import {
  backpackChoices, buildContext, buildWorld, canSelectMech, loadoutBudget, slotsOverlap,
  slotHasCandidates, slotOccupant, weaponChoices, type PickerEntry, type ResolutionAction,
} from '../../utils/loadoutRules'
import { INITIAL_SIM_STATE, isEmptyDraft, simReduce, type LoadoutAction, type SimState } from './simReducer'
import { MECH_QUALITY_ORDER, debutRank } from './pickerConfig'

// ─── 配裝頁控制器（PLAN-065-D B-1 自 LoadoutPage 拆出）───────────────────────
//
// 配裝頁的狀態、草稿還原與所有動作都在這一支；`LoadoutPage` 與同夾的欄位元件只負責畫面。
// 拆開是為了讓「配裝」與「傷害」兩種版面吃同一份配裝，不必各養一套狀態。
//
// ⚠ 這裡**不放版面的東西**（欄數、固定列高度、手機或桌機）：那些由頁面自己問。

/** 草稿暫存鍵。**只存一份**「現在正在配的這套」，書架是 052-C 的事。 */
const DRAFT_CACHE_KEY = 'mecharashi_loadout_draft'

function readDraftCache(): LoadoutDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as LoadoutDraft
    // 只做最低限度的形狀檢查；真正的合法性由 reconcile 統一負責
    return parsed && typeof parsed === 'object' && parsed.sets ? parsed : null
  } catch {
    return null   // 隱私模式／配額用盡／格式改過 —— 一律當作沒有草稿，不要讓整頁掛掉
  }
}

function writeDraftCache(draft: LoadoutDraft) {
  try { localStorage.setItem(DRAFT_CACHE_KEY, JSON.stringify(draft)) } catch { /* 寫不進去就算了 */ }
}

/**
 * 把網址上的分享碼解成草稿。**解不開時回 `undefined` 而不是丟例外** ——
 * 一個壞連結讓整頁白畫面，比看到空的模擬器更糟。
 *
 * ⚠ 解得開但有查不到的裝備時**照樣套用**（決策四）：對方可能在分享改版前的配裝，
 *   而「少一把武器」遠好過「整套都不給你看」。差別由 `notice` 說出來。
 */
function decodeShared(code: string, indexes: ShareIndexes): { draft?: LoadoutDraft; notice?: string } {
  const res = decodeLoadout(code, indexes)
  if (!res.ok) return { notice: res.message }
  const n = res.unresolved.length
  return {
    draft: res.draft,
    notice: n > 0 ? `這套配裝裡有 ${n} 項裝備在站上查不到，那幾格是空的。若這是剛上線的裝備，重新整理頁面（Ctrl+F5）後再試一次。` : undefined,
  }
}

export type ActivePicker =
  | { kind: 'pilot' }
  | { kind: 'mech' }
  | { kind: 'weapon'; ref: WeaponSlotRef }
  | { kind: 'backpack' }
  | null

/**
 * `shareExtra`：接在「複製分享連結」後面的參數（傷害模式與目標，見 useDamageMode）。
 * 書架、摘要與匯出圖的連結不帶 —— 那些只代表配裝本身。
 */
export function useLoadoutController({ shareExtra = '' }: { shareExtra?: string } = {}) {
  // 挑選器狀態先於狀態機宣告：send() 會順手清掉 hover 預覽
  const [picker, setPickerRaw] = useState<ActivePicker>(null)
  /**
   * 右欄鑽進元件面板的那一列（存 `SlotKey` 而不是整個 row 物件）。
   *
   * ⚠ 存 key 不存快照：武器被級聯移除、或被另一把取代時，快照會留在畫面上變成
   *   一份指向已不存在裝備的面板。存 key 則每次 render 重新查 —— 查不到就自動退回清單。
   */
  const [openRowKey, setOpenRowKey] = useState<SlotKey | null>(null)

  /**
   * 右欄鑽進模組面板的那個接口（PLAN-052-G C-3）。
   *
   * ⚠ 存**部位**而不是整個 ref 物件：部位是四個固定值，而 ref 每次重建都是新參考，
   *   放進 state 會讓每一次 render 都觸發下游 memo 重算。也與 `openRowKey` 存 key
   *   不存快照同一條理由 —— 機甲換掉時這個部位一樣還在，面板自己會重新查。
   */
  const [openModulePos, setOpenModulePos] = useState<MechPartPosition | null>(null)

  /**
   * 右欄鑽進技能面板的那一格（PLAN-052-L D-4）。存**格號**而不是技能 id：
   * 那一格可能是空的，而「第 2 格」在換機師之後仍然是第 2 格。
   * 與 `openModulePos` 存部位、`openRowKey` 存 key 同一條 —— 不存快照。
   */
  const [skillIndexRaw, setOpenSkillIndex] = useState<number | null>(null)
  /** 右欄鑽進特訓面板的那一格（PLAN-066 Phase C），與 `openSkillIndex` 同一種東西 */
  const [trainingRaw, setOpenTraining] = useState<TrainingSlot | null>(null)

  // ── 匯出配裝圖（PLAN-052-I E-3）──
  //    `exporting` 為真時才掛載離屏版面；失敗一定要說出來（按了沒反應是最糟的回饋）
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const startExport = useCallback(() => { setExportError(null); setExporting(true) }, [])
  const finishExport = useCallback((err: Error | null) => {
    setExporting(false)
    setExportError(err ? err.message : null)
  }, [])

  /** 開挑選器時一律收起元件面板：兩者同住右欄，疊在一起會讓「返回」變成回到哪裡都說不準 */
  const setPicker = useCallback((next: ActivePicker) => {
    setPickerRaw(next)
    if (next) { setOpenRowKey(null); setOpenSkillIndex(null); setOpenTraining(null) }
  }, [])
  // ⚠ `id` / `isBackpack` 是 PLAN-052-N 加的：天賦減重要查得到「這是什麼」才算得出來。
  //   只留 weight 的話，維娜 hover 電磁炮會預覽成 +1100（原重）、裝上去卻只加 740。
  const [hovered, setHovered] = useState<{ slot: SlotKey; weight: number; name: string; gameId?: string; icon?: string; id?: string; isBackpack?: boolean } | null>(null)
  const [hoverSegment, setHoverSegment] = useState<string | null>(null)

  // ⚠ 用 `useState` + 一支綁住 world 的 `send()`，**不是** `useReducer` ——
  //   reducer 需要 world，而 world 又要由 draft 決定載入到哪個階段。用 ref 打斷循環會在
  //   render 期間讀 ref（eslint `react-hooks/refs` 會擋，而且理由是對的）；
  //   把 world 綁進 send 的 closure 則自然正確：dispatch 一律發生在 render 之後的事件裡。
  const [state, setState] = useState<SimState>(INITIAL_SIM_STATE)

  // 有待還原的草稿時直接跳到最終階段：reconcile 會把「查不到資料的裝備」掃掉，
  // 在武器還沒載入時還原，等於把整套配裝洗掉 —— 而且沒有任何錯誤訊息
  const [pending, setPending] = useState<{ draft?: LoadoutDraft; code?: string } | null>(() => {
    // ⚠ 順序就是優先權，不要調換：**網址上的分享碼永遠贏過本機草稿**。
    //   點開別人連結的人，要的是那一套；把他自己上次配到一半的東西端出來，
    //   會讓「連結壞掉了」變成最合理的解讀。
    //   （原本這裡還有第三條：ProfilePage 用 `location.state.build` 送 v1 `Build` 進來。
    //   那條連同 `legacyBuildToDraft()` 已於 052-E B-6 刪除 —— 集合實測 0 筆，沒有東西要遷。
    //   雲端書架改走 `buildsApi`，送進來的一律是分享代碼，與這裡的 `code` 同一條路徑。）
    const shared = readShareCode(window.location.search)
    // ⚠ 兩個都有時**兩個都帶著**（PLAN-052-H A-5）：先還原草稿、再套用連結，
    //   被蓋掉的那一套才會進 undo、才有 [復原] 可按。原本草稿在這裡就丟了，而且隨即被覆寫。
    const cached = readDraftCache() ?? undefined
    if (shared) return { code: shared, draft: cached }
    return cached ? { draft: cached } : null
  })

  /** 分享碼送進來的東西解不開時要說出來（那幾格會是空的）。 */
  const [shareNotice, setShareNotice] = useState<string | null>(null)
  const [pasteOpen, setPasteOpen] = useState(false)
  /**
   * 複製回饋。**要分得出複製的是哪一種東西**（PLAN-052-L E-1 起有兩顆複製鍵）——
   * 只存 `'ok'` 的話，按「複製摘要」會讓旁邊的「複製分享連結」跟著變成「已複製」，
   * 而使用者手上的剪貼簿裡其實是另一種東西。
   */
  const [copied, setCopied] = useState<'link' | 'summary' | 'fail' | null>(null)

  // ── 本機書架（PLAN-052-C D-1）──
  //    筆數留在這一層，抬頭那顆鍵才印得出 `3/10`；對話框改動後回報上來。
  //    ⚠ 初值用 lazy initializer：`readShelf()` 每次 render 都跑一次是白讀 localStorage。
  const [shelfOpen, setShelfOpen] = useState(false)
  const [shelfCount, setShelfCount] = useState(() => readShelf().length)

  // ⚠ **兩個對話框一開就跳到 equip 階段**：它們都要「整個宇宙」才說得出真話。
  //   只載了 pilots 的時候，任何代碼裡的機甲與武器都會被判成「站上查不到」——
  //   而那是最嚇人的一種誤報：使用者打開書架，看到自己十套存檔全部標成失效。
  const stage: LoadoutStage =
    pending || pasteOpen || shelfOpen ? 'equip'
    : !state.draft.pilotId ? 'pilot'
    : !state.draft.mechId ? 'mech'
    : 'equip'

  const { data, loading } = useLoadoutGameData(stage)
  // 分享碼 header 的 GAMEVER 欄位。**與匯出圖用同一個來源**——各取各的必然漂移，
  // 而漂移的症狀是同一套配裝的圖與代碼標著不同版本。這支有靜態 fallback 且模組層快取，
  // 不會擋住畫面，代價是每個 session 多一次小集合請求。
  const { data: patchVersions } = usePatchVersions()
  const { reload: reloadGameData } = useGameData()
  // ⚠ 提前到 `world` 之前宣告：`buildWorld()` 現在要吃技能庫（見下方「技能庫」那一段
  //   的完整理由）。`useGameData()` 是同一個 context，多取一次沒有成本。
  const gd = useGameData()
  const gdSkills = gd.pilotSkills
  // ⚠ `world` 要**連技能庫一起帶**（PLAN-052-L D-3）：`reconcile()` 的候選池檢查靠它，
  //   而它刻意不在 `LOADOUT_STAGE_KEYS` 裡（見下方技能庫那一段）。空 Map 時 reconcile
  //   會跳過驗證而不是清空 —— 那條 gate 寫在 `reconcileSkills()` 裡。
  const world = useMemo(() => buildWorld({ ...data, pilotSkills: gdSkills, exSkills: EX_SKILLS, trainings: TRAININGS }), [data, gdSkills])

  // ── 技能庫（PLAN-032 的 `pilotSkills`）──────────────────────────────────────
  //
  // 武器技能與機師專武的天賦強化都住在這裡。**刻意不放進 `LOADOUT_STAGE_KEYS`**：
  //
  //   ① 那份清單的 `loading` 同時是**分享碼的編碼閘門**（`ctx.mech && !loading` 才敢編）。
  //      技能與分享碼毫無關係，把它加進去等於讓「複製分享連結」多等一個集合。
  //   ② 它只在 `equip` 階段有意義（要先有武器才有武器技能），而 `ensureLoaded()`
  //      本來就會記住已載入的集合，重複呼叫是零成本的。
  //
  // ⚠ 空 Map ＝ **還沒載入**，不是「這些武器沒有技能」（同 components／modules 那一條）。
  //   兩者都會渲染成空清單，但意思相反，故一律連 `skillsLoading` 一起傳下去。
  /**
   * ⚠ **一有機師就要載，不是等到 `equip`**（PLAN-052-L D-4 瀏覽器實測抓到）。
   *
   * 原本寫的是 `stage === 'equip'`（武器技能要先有武器）。但 D-4 的技能卡 gate 是
   * `ctx.pilot` —— 技能是機師的屬性，選機甲之前就該選得動。於是在「選完機師、
   * 還沒選機甲」那一段，`skillMap` 是空的而 `skillsLoading` 是 **false**
   * （`needSkills` 為假就恆為假）⇒ 卡片把「還沒載入」渲染成
   * 「這位機師的技能資料還沒建到可以挑選的程度」——一句**指控資料有缺**的話，
   * 而實際上只是集合還沒去拿。這正是本計畫反覆警告的那一類：
   * 空 Map ＝ 還沒載入，不是「沒有」。
   *
   * ⚠ 這**不等於**把 `pilotSkills` 加進 `LOADOUT_STAGE_KEYS`：那份 `loading` 同時是
   *   別處的閘門（見上方註解①），加進去會讓「複製分享連結」多等一個集合。
   *   這裡動的只有「什麼時候去拿」。
   */
  const needSkills = !!state.draft.pilotId
  useEffect(() => { if (needSkills) void gd.ensureLoaded(['pilotSkills']) }, [needSkills, gd])
  const skillMap = useMemo(() => buildSkillMap(gdSkills), [gdSkills])
  const skillsLoading = needSkills && !gd.loadedKeys.has('pilotSkills')

  /**
   * 分享碼的六個索引。
   *
   * ⚠ **`module` 也曾經是空索引**，一路空到 PLAN-052-G A-1 —— 而空陣列的意思不是
   *   「沒有別名」而是「這個集合根本沒進來」：`buildShareIndex()` 的迴圈一次都不跑，
   *   別名參數補的是「推導不出號碼」的缺口（41 筆 `mod_40xx_2` 第二型靠它），
   *   補不了一個空的來源。A-1 把「加集合」與「接索引」在同一個 commit 做完，
   *   正是因為兩者分開做過一次、而後半漏了三個 Phase（見下一段）。
   *
   * ⚠ **`component` 曾經是空索引，而那一行漏改了整整三個 Phase**（PLAN-052-D D-4 實地驗收抓到）。
   *   A-3 已把 `components` 加進 equip 階段，但這裡仍寫著 `[]`，於是：
   *   encode 時 `toShareId()` 回 null ⇒ **元件被靜默濾掉，分享碼裡根本沒有它們**；
   *   decode 時 `toDocId()` 回 null ⇒ 元件進 `unresolved` 被丟掉。
   *   玩家配好元件、複製連結、貼給別人，對方收到的是一套沒有元件的配裝 ——
   *   而兩邊的畫面都不會說任何話。單元測試抓不到這種事：codec 的測試自己建含元件的索引，
   *   壞掉的是**頁面這一層的接線**。
   *
   * ⚠ 時序上安全：`stage` 在有 `pending`（分享碼／書架／舊存檔）時直接跳 `equip`，
   *   而還原那一段的守衛是 `if (pending && !loading)` —— `loading` 為 false 就代表
   *   equip 階段的每個集合（含 components 與 modules）都到齊了。
   */
  const shareIndexes = useMemo<ShareIndexes>(() => ({
    pilot:     buildShareIndex('pilot',     data.pilots.map((x) => x.id)),
    mech:      buildShareIndex('mech',      data.mechs.map((x) => x.id)),
    weapon:    buildShareIndex('weapon',    data.weapons.map((x) => x.id)),
    backpack:  buildShareIndex('backpack',  data.backpacks.map((x) => x.id)),
    component: buildShareIndex('component', data.components.map((x) => x.id)),
    module:    buildShareIndex('module',    data.modules.map((x) => x.id), shareIdAliases('module')),
    /**
     * ⚠ 技能的來源刻意是**登錄簿而不是 `gd.pilotSkills`**（PLAN-052-L D-2）。
     *
     * 這一格是本檔最容易長出上面那兩個 ⚠ 的地方：`pilotSkills` **不在**
     * `LOADOUT_STAGE_KEYS` 裡（見 `useFirestore.ts` 與下方技能庫那一段），
     * 所以「集合還沒到」在這裡是**常態**。接成 `gd.pilotSkills` 的話，
     * 在它到齊之前按下「複製分享連結」，三個技能會被**靜默濾掉** ——
     * 而那正是 052-D 元件那個漏了三個 Phase 的坑。
     *
     * 技能的號碼 100% 來自登錄簿（doc id 推不出數字），登錄簿又是靜態 JSON、永遠在
     * ⇒ 直接拿它當來源，encode／decode 都不必等任何集合。理由全文見
     * `shareIdRegisteredIds()`。
     *
     * ⚠ 這**不代表**技能面板不必等集合：號碼查得到，但技能的**名稱與圖示**還是要
     *   `pilotSkills` 才有 —— 那一半由 `skillsLoading` 負責（見匯出鍵的 `busy`）。
     */
    pilotSkill: buildShareIndex('pilotSkill', shareIdRegisteredIds('pilotSkill'), shareIdAliases('pilotSkill')),
  }), [data])

  const send = useCallback((a: LoadoutAction) => {
    setState((s) => simReduce(s, a, world))
    setHovered(null)
  }, [world])

  // 還原：資料齊了就在 render 期間併進 state（React 官方的「render 期間調整 state」模式 ——
  // 同一次 render 內立即重跑，不會多畫一幀，也不必用 effect 製造串聯渲染）。
  if (pending && !loading) {
    // 先草稿、後連結：連結解不開時留在自己的草稿上（連同一則說明），而不是一片空白
    const incoming = pending.draft ? [pending.draft] : []
    if (pending.code) {
      const res = decodeShared(pending.code, shareIndexes)
      if (res.draft) incoming.push(res.draft)
      setShareNotice(res.notice ?? null)
    }
    setPending(null)
    setState((s) => incoming.reduce((acc, draft) => simReduce(acc, { type: 'loadDraft', draft }, world), s))
  }
  const restored = pending === null

  // 套用完就把分享碼從網址拿掉（PLAN-052-H A-5）：留著的話，改過之後一重新整理
  // 又會被網址上那一套蓋回去。
  // ⚠ 有東西解不開時**留著** —— 那則說明請使用者重新整理再試一次，拿掉就沒得試了。
  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => {
    if (!restored || shareNotice || !searchParams.has(SHARE_PARAM)) return
    setSearchParams((p) => { p.delete(SHARE_PARAM); return p }, { replace: true, preventScrollReset: true })
  }, [restored, shareNotice, searchParams, setSearchParams])

  // 草稿暫存是**外部系統**（localStorage），所以這一支是 effect 的正當用途。
  // 還原完成前不寫：否則會用初始空草稿蓋掉使用者上次留下的那一份。
  useEffect(() => { if (restored) writeDraftCache(state.draft) }, [state.draft, restored])

  // ── 分頁鍵：一律取自 equipSetKeys()（分頁列 UI 見 <FormTabs>，PLAN-052-F B-1）──
  //
  // ⚠ 不可改成 Object.keys(state.draft.sets)：那是「已經存過東西的分頁」，
  //   新建的配裝一個鍵都沒有 ⇒ 分頁整排消失，而且不會報錯。
  const setKeys = useMemo(
    () => (state.draft.pilotId ? equipSetKeys(state.draft.pilotId, data.forms) : [DEFAULT_EQUIP_SET_KEY]),
    [state.draft.pilotId, data.forms],
  )
  const activeKey = setKeys.includes(state.draft.activeSetKey) ? state.draft.activeSetKey : setKeys[0]
  const ctx = useMemo(() => buildContext(state.draft, activeKey, world), [state.draft, activeKey, world])

  // 這兩種面板的入口沒了（全部清空、拿掉機甲）就視同關閉。只看原始 state 的話，
  // 右欄會停在一張沒有機師的選單上，自動停在「選擇機師」那一步也被它擋住
  const openSkillIndex = ctx.pilot ? skillIndexRaw : null
  const openTraining = ctx.pilot && ctx.mech ? trainingRaw : null

  // ── 第 4 技能格：EX 技能（PLAN-066）──
  const exSkillId = state.draft.skills?.mod ?? null
  const exSkill = exSkillId ? world.exSkills.get(exSkillId) ?? null : null
  /** 這一套裝著的武器種類（含固定武裝）：EX 技能面板用它提醒「沒帶對應武器」 */
  const equippedKinds = useMemo(() => new Set(weaponRows(ctx).flatMap((r) => r.weapon?.kind ?? [])), [ctx])
  // ── 科研特訓（PLAN-066 Phase C）──
  const trainings = state.draft.trainings
  const trainingCtx = useMemo(
    () => ({ pilotClass: ctx.pilot?.class ?? null, armorType: ctx.mech?.armorType ?? null }),
    [ctx.pilot, ctx.mech],
  )
  const weaponScopes = useMemo(() => new Set(weaponRows(ctx).flatMap((r) => (r.weapon ? weaponScopeOf(r.weapon) : []))), [ctx])
  const trainingGroupsNow = useMemo(() => trainingGroups(trainings, world.trainings), [trainings, world.trainings])
  const budget = useMemo(() => loadoutBudget(ctx), [ctx])

  /** 「全部清空」要不要 disable。與 reducer 共用同一支判斷，不各判各的 */
  const draftEmpty = isEmptyDraft(state.draft)

  // ── 唯讀形態卡：鎖死整套配裝、因此不佔分頁的那幾個形態（PLAN-052-F C-1）──
  //
  // ⚠ 判準是 `lockedFormCards()`（＝「這位機師**有沒有分頁列**」），
  //   不是「有沒有 fixedArmament 形態」：曜同樣有一個（巡航），但他沒有分頁列，
  //   畫了就是站上多出一個遊戲沒有的東西。規則收在 utils/forms.ts，本頁不自己判。
  //
  // ⚠ 每一張卡吃**自己那個 formId 的 ctx**，不是目前分頁那一份：
  //   全鎖形態的整套 100% 由 form.restrict.mounts derive，`loadoutWeightSet()`
  //   對 `ctx.lock` 有專門的分支；傳錯會算出別頁的重量、掛上這一頁的名字。
  const lockedForms = useMemo(
    () => (state.draft.pilotId ? lockedFormCards(state.draft.pilotId, data.forms) : []),
    [state.draft.pilotId, data.forms],
  )
  const lockedCards = useMemo(
    () => lockedForms.map((form) => ({ form, ctx: buildContext(state.draft, form.id, world) })),
    [lockedForms, state.draft, world],
  )

  // ── 挑選器 ──
  // 沒有機師／機甲時，情境欄自動停在該選的那一步 —— 不必先點一下才知道要從哪裡開始。
  // 包 useMemo 是因為它會進到下面幾支 useMemo 的依賴：每次 render 產生新物件會讓清單白算一次
  //
  // ⚠ **對話框開著時一律不開挑選器**（D-1 瀏覽器實測）：還沒選機師的人一進頁面，
  //   挑選器就自動開著；手機版它是 BottomSheet，會整片蓋在書架／貼碼對話框上面
  //   —— 而那正是新訪客最可能先按書架的時機。「自動停在該選的那一步」在對話框開著時
  //   本來就不成立：現在該做的是那個對話框裡的事。`picker` 本身不清掉，關掉就回來。
  //
  // ⚠ **技能面板開著時同樣不自動開挑選器**（PLAN-052-L D-4 瀏覽器實測抓到）：
  //   技能卡的 gate 是 `ctx.pilot`（技能是機師的屬性，選機甲之前就該選得動），
  //   但「還沒選機甲」正是自動挑選器會佔住右欄的時候 —— 於是點下第 1 格什麼都不會發生，
  //   而畫面上沒有任何訊息說得出為什麼。`openSkillSlot()` 已經把 `picker` 清掉了，
  //   擋不住的是這裡的**自動回退**。理由與上面那條對話框完全相同：
  //   「自動停在該選的那一步」在使用者剛剛親手點開別的東西時本來就不成立。
  const effectivePicker = useMemo<ActivePicker>(
    () => (pasteOpen || shelfOpen || openSkillIndex !== null || openTraining
      ? null
      : picker ?? (!state.draft.pilotId ? { kind: 'pilot' } : !state.draft.mechId ? { kind: 'mech' } : null)),
    [picker, pasteOpen, shelfOpen, openSkillIndex, openTraining, state.draft.pilotId, state.draft.mechId],
  )

  /** 就地套用一套現成配裝。先放進 `pending`，資料齊了才還原 —— 與開啟分享連結同一條路 */
  const applyCode = (code: string) => { setPicker(null); setPending({ code }) }

  // 複製的成功回饋是按鈕文字換成「已複製連結」，兩秒後換回來 ——
  // 不換回來的話，下一次按下去就沒有任何回饋了
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(null), 2000)
    return () => clearTimeout(t)
  }, [copied])

  const closePicker = useCallback(() => { setPickerRaw(null); setHovered(null) }, [])

  const openSlot = useCallback((ref: WeaponSlotRef) => {
    setHovered(null)
    // 背槽同時是背包的位置。預設開哪一邊依現狀而定 —— 已裝背包、
    // 或這台機甲／這個形態根本沒有背部武器可選時，直接開背包清單。
    // 兩邊都有 [改選…] 切換鍵，不會把任一邊鎖死。
    if (ref.slot === WeaponEquipSlot.BACK && (ctx.backpack || !slotHasCandidates(ctx, ref))) {
      setPicker({ kind: 'backpack' })
    } else {
      setPicker({ kind: 'weapon', ref })
    }
  }, [ctx, setPicker])

  const clearSlot = useCallback((ref: WeaponSlotRef) => {
    const occ = slotOccupant(ctx, ref)
    send(occ.kind === 'backpack' ? { type: 'unequipBackpack' } : { type: 'unequip', ref })
  }, [ctx, send])

  const resolve = useCallback((action: ResolutionAction) => send(action), [send])

  /**
   * 開某一格武器的元件面板（PLAN-052-D）。槽位圖的 ⚙ 徽章與右欄武器列共用這一支。
   *
   * ⚠ 由 `ref` 反查 `weaponRows()` 的那一列而不是直接 `slotKey(ref)`：
   *   雙手武器的列鍵是 `dualHand`，而槽位圖給的是它蓋住的兩格之一（`singleHand`）——
   *   直接當鍵用會查無此列，症狀是「按了 ⚙ 什麼都沒發生」。
   */
  const openComponents = useCallback((ref: WeaponSlotRef) => {
    const row = weaponRows(ctx).find((r) => slotsOverlap(r.ref, ref))
    if (!row) return
    setPicker(null)
    setOpenRowKey(row.rowKey)
    setOpenModulePos(null)
    setOpenSkillIndex(null)
    setOpenTraining(null)
  }, [ctx, setPicker])

  /**
   * 開某個接口的模組面板（PLAN-052-G C-3）。四部位卡整卡可點，共用這一支。
   *
   * ⚠ 進來時把挑選器與元件面板都關掉：右欄是**一欄多種內容的切換鏈**，
   *   同時開兩種會讓返回鍵不知道要退回哪一層。
   */
  const openModule = useCallback((ref: ModuleSlotRef) => {
    setPicker(null)
    setOpenRowKey(null)
    setOpenModulePos(ref.position)
    setOpenSkillIndex(null)
    setOpenTraining(null)
  }, [setPicker])

  /**
   * 開技能面板（PLAN-052-L D-4）。中欄的三格整格可點，共用這一支。
   *
   * ⚠ 進來時把切換鏈上的其他三種都關掉，理由與 `openModule` 逐字相同：
   *   右欄是一欄多種內容，同時開兩種會讓返回鍵不知道要退回哪一層。
   */
  const openSkillSlot = useCallback((index: number) => {
    setPicker(null)
    setOpenRowKey(null)
    setOpenModulePos(null)
    setOpenSkillIndex(index)
    setOpenTraining(null)
  }, [setPicker])

  /** 開特訓面板（PLAN-066 Phase C）。一樣先把切換鏈上的其他幾種關掉 */
  const openTrainingSlot = useCallback((slot: TrainingSlot) => {
    setPicker(null)
    setOpenRowKey(null)
    setOpenModulePos(null)
    setOpenSkillIndex(null)
    setOpenTraining(slot)
  }, [setPicker])

  // ── 挑選器清單 ──
  const pilotEntries = useMemo<PickerEntry<Pilot>[]>(
    () => data.pilots.map((p) => ({ item: p, rejection: null })),
    [data.pilots],
  )
  // 預設排序：選得上的在前 → 品質 S→A→B → 登場版本新→舊（使用者要求 2026-08-29）。
  //
  // ⚠ **「選得上的在前」必須留在最外層**：開不動的機甲由 `HiddenCountBar` 摺成一行計數，
  //   而它摺的是清單尾端連續的那一段 —— 品質排到前面去會把它拆散。
  // ⚠ 第四層用名稱收尾**不是可有可無**：`Array.prototype.sort` 的穩定性保證的是
  //   「比較結果相等時維持原順序」，而原順序來自 Firestore 的回傳，同品質同版本的兩台
  //   會在不同 session 換位置。定住它，清單才不會每次開都長得不一樣。
  const mechEntries = useMemo<PickerEntry<Mech>[]>(
    () => data.mechs
      .map((m) => ({ item: m, rejection: canSelectMech(ctx.pilot, m) }))
      .sort((a, b) =>
        (a.rejection ? 1 : 0) - (b.rejection ? 1 : 0)
        || (MECH_QUALITY_ORDER[a.item.quality ?? ''] ?? 99) - (MECH_QUALITY_ORDER[b.item.quality ?? ''] ?? 99)
        || debutRank(b.item) - debutRank(a.item)
        || a.item.name.localeCompare(b.item.name, 'zh-Hant'),
      ),
    [data.mechs, ctx.pilot],
  )
  const weaponEntries = useMemo<PickerEntry<Weapon>[]>(
    () => (effectivePicker?.kind === 'weapon' ? weaponChoices(ctx, effectivePicker.ref) : []),
    [ctx, effectivePicker],
  )
  const backpackEntries = useMemo<PickerEntry<Backpack>[]>(
    () => (effectivePicker?.kind === 'backpack' ? backpackChoices(ctx) : []),
    [ctx, effectivePicker],
  )

  // hover 預覽的假想預算（半透明新分段）。粗指標裝置不做 hover 預覽（決策一）
  const previewBudget = useMemo(() => {
    if (!hovered) return null
    const ref = effectivePicker?.kind === 'weapon' ? effectivePicker.ref
      : effectivePicker?.kind === 'backpack' ? ({ bank: 'main', slot: WeaponEquipSlot.BACK } as WeaponSlotRef)
      : null
    if (!ref) return null
    return loadoutBudget(ctx, {
      add: hovered.isBackpack
        ? { ref, weight: hovered.weight, backpackId: hovered.id }
        : { ref, weight: hovered.weight, weaponId: hovered.id },
    })
  }, [hovered, ctx, effectivePicker])

  // ── 右欄的元件面板：由 key 反查目前的列（查不到＝那把武器已不在了 → 自動退回清單）──
  const openRow = useMemo(
    () => (openRowKey && ctx.mech ? weaponRows(ctx).find((r) => r.rowKey === openRowKey) ?? null : null),
    [openRowKey, ctx],
  )

  /**
   * 右欄的模組面板要對著哪一格（PLAN-052-G C-3）。
   * 機甲沒了就自動退回清單 —— 接口是機甲的，同 `openRow` 的處置。
   */
  const openModuleRef = useMemo<ModuleSlotRef | null>(
    () => (openModulePos && ctx.chassis ? { kind: 'module', position: openModulePos } : null),
    [openModulePos, ctx.chassis],
  )

  // ── 分享（PLAN-052-C C-1）──
  //
  //    ⚠ **只給「複製分享連結」，不給裸碼。** base64url 含 `_`，而 Discord 的 `_斜體_`
  //      語法會把裸碼中間的底線吃掉，對方複製到的是一串看起來正常、實際解不開的碼。
  //      網址會被當成連結、不套用 markdown，因此是安全的。
  const gameVersion = useMemo(() => patchVersions.find((v) => v.isTwCurrent)?.version, [patchVersions])

  /**
   * 把手上這一套編成分享碼。**編不出來回 `null` 而不是往外丟**——
   * `encodeLoadout` 對呼叫端的 bug 一律 throw（超出上限、認不得的槽位），
   * 而這兩個呼叫點（複製連結、匯出圖）都寧可少一個東西，也不要整頁掛掉。
   */
  //
  // ⚠ **資料沒載齊就不編**（`loading`）：`toShareId()` 查不到的東西會被編成 0（空格），
  //   所以在「機甲已載入、武器還沒」的那個瞬間編出來的碼，會是一套沒有武器的配裝——
  //   而它看起來完全正常，貼給別人也解得開。呼叫端一律連 `loading` 一起擋。
  const encodeCurrent = useCallback((): string | null => {
    try {
      return encodeLoadout(state.draft, { indexes: shareIndexes, gameVersion })
    } catch (err) {
      console.error('[Loadout] encode error:', err)
      return null
    }
  }, [state.draft, shareIndexes, gameVersion])

  /** 一串代碼 → 可以直接貼給別人的絕對網址。**只有這一支**（剪貼簿與 QR 都問它）。 */
  const shareUrlFor = useCallback(
    (code: string, extra?: string) => buildShareUrl(code, window.location.origin, import.meta.env.BASE_URL, extra),
    [],
  )

  /** 任意文字進剪貼簿。**兩顆複製鍵共用**，於是「被瀏覽器拒絕」的處置只有一種。 */
  const writeClipboard = useCallback(async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // 剪貼簿在非安全來源（http）與部分行動瀏覽器會直接拒絕
      return false
    }
  }, [])

  /** 把任一串代碼變成連結並放進剪貼簿（書架的每張卡）。與下面那支用同一個 `shareUrlFor`，兩處給的才是同一種東西。 */
  const copyLinkFor = useCallback(
    (code: string) => writeClipboard(shareUrlFor(code)),
    [writeClipboard, shareUrlFor],
  )

  const copyShareLink = useCallback(async () => {
    const code = encodeCurrent()
    setCopied(code && await writeClipboard(shareUrlFor(code, shareExtra)) ? 'link' : 'fail')
  }, [encodeCurrent, writeClipboard, shareUrlFor, shareExtra])

  // ── 神經驅動算力（PLAN-052-I D-1）──
  //
  // ⚠ **宣告位置提前到動作鍵之前**（PLAN-052-L E-1）：算力面板、匯出圖、純文字摘要
  //   三個消費者，而後兩者住在上面的按鈕列裡。const 有 TDZ，排在後面會直接爆。
  //
  // ⚠ **讀取時才把預設值疊上去**，不在選機師時寫死一份進 draft：`defaultNdLevels()` 會依
  //   該機師的 buffUpgrades 決定給 Lv1 還是滿級，把它的輸出落盤等於複製一份會過期的規則。
  //   `draft.ndLevels` 因此只存「玩家真的動過的分區」，其餘一律回落預設（含資料改版後
  //   新增的分區 —— 舊分享碼沒有那一鍵，疊上去就自動有了合理值）。
  const ndAbilityMap = useMemo(() => buildNdAbilityMap(data.neuralDriveAbilities), [data.neuralDriveAbilities])
  const ndLevels = useMemo(
    () => ({
      ...defaultNdLevels(ctx.pilot?.neuralDrive, (aid) => ndAbilityMap.get(aid)),
      ...state.draft.ndLevels,
    }),
    [ctx.pilot, ndAbilityMap, state.draft.ndLevels],
  )
  const ndZones = useMemo(
    () => ndAffectZones(ctx.pilot, (aid) => ndAbilityMap.get(aid)),
    [ctx.pilot, ndAbilityMap],
  )

  /**
   * 模組給的算力加成（PLAN-052-M）。強擊模組 LV.MAX ／ 觀星者單元 ——
   * 「已解鎖的神經驅動分區中最低的區域算力 +3」。
   *
   * ⚠ 收的是 `ndLevels`（**投入**值），吐的是「加在哪一區、加完幾級」。
   *   絕不能把 `ndLevelsEffective` 餵回去 —— 那會每 render 再加一次 3。
   * ⚠ 走 `ctx.stacks`（含天生貢獻）：疾嘯那 8 級是**天生**的，
   *   四部位各 2 級湊滿 LV.MAX，玩家一格接口都不必插。
   */
  const ndBonus = useMemo(
    () => ndPowerBonus(ctx.pilot?.neuralDrive, ndLevels, ctx.stacks, ctx.moduleBlocks),
    [ctx.pilot, ndLevels, ctx.stacks, ctx.moduleBlocks],
  )
  /**
   * **生效**的分區 Lv ＝ 投入 ＋ 加成。
   *
   * 「哪些能力亮著」「圖上與純文字摘要印幾級」一律用這一份；
   * 「玩家投入多少 / γ 預算用掉多少」一律用上面的 `ndLevels`。
   * ⚠ 兩者在有加成時**本來就不相等**（投入 23 可以生效 26）——
   *   混用不會報錯，只會讓條上的格子與徽章的數字對不起來。
   */
  const ndLevelsEffective = useMemo(() => effectiveNdLevels(ndLevels, ndBonus), [ndLevels, ndBonus])

  // 匯出圖右下角的分享碼（052-C E-1）與圖底 QR 的連結（052-L E-2）。
  // **只在真的要拍照時才編**：平常沒人看它，而每次改一格配裝就重編一次是白工。
  // 編不出來時兩者都是 undefined ⇒ 整條分享碼帶不印（元件的約定），
  // 因為印一串解不開的碼會有人拿去貼。
  const exportShareCode = useMemo(
    () => (exporting ? encodeCurrent() ?? undefined : undefined),
    [exporting, encodeCurrent],
  )
  const exportShareUrl = useMemo(
    () => (exportShareCode ? shareUrlFor(exportShareCode) : undefined),
    [exportShareCode, shareUrlFor],
  )

  /**
   * 匯出圖上的攜帶技能（PLAN-052-L D-5）。**解析好才傳**，元件保持純渲染。
   *
   * ⚠ 查不到的 id 直接跳過而不是塞一個佔位：這張圖是印刷品，一顆寫著 `skill_xxx`
   *   的 chip 讀者無從查證。真的斷鏈時圖上少一個，畫面上的三格則會顯示 doc id
   *   （`CarriedSkillRow` 那一段）—— 兩邊的角色不同：畫面要能除錯，圖只要誠實。
   */
  // 第 4 格 EX 技能排在最後，與遊戲的技能列同順序（PLAN-066）
  const carriedSkillDocs = useMemo(
    () => [
      ...(state.draft.skills?.carried ?? []).map((id) => skillMap.get(id)).filter((d): d is PilotSkillDoc => !!d),
      ...(exSkill ? [exSkillToDoc(exSkill)] : []),
    ],
    [state.draft.skills?.carried, skillMap, exSkill],
  )

  /**
   * 匯出閘門（PLAN-052-L D-6）。
   *
   * ⚠ `waitForRenderReady()` **只等圖與字體、不等集合** —— 在 `pilotSkills` 到齊之前
   *   開拍，拍到的是一張技能區空白的圖，而「沒帶技能」與「還沒載入」在那張圖上
   *   長得一模一樣（B-3 的 α／β 那一條也是同一種病）。
   *
   * ⚠ 條件式而不是把 `pilotSkills` 加進 `LOADOUT_STAGE_KEYS`：那份 `loading` 同時是
   *   別的東西的閘門，加進去會讓每一次「複製分享連結」都多等一個集合。
   *   **沒帶技能的人一秒都不必等**（今天絕大多數的圖）。
   *
   * ⚠ 分享碼**不需要**這道閘門：技能的號碼來自靜態登錄簿而不是集合
   *   （見上方 `shareIndexes` 的 `pilotSkill`），所以編碼從來不會因為集合沒到而漏東西。
   */
  const skillsNotReady = skillsLoading && (state.draft.skills?.carried?.length ?? 0) > 0

  /**
   * 「複製配裝摘要（純文字）」（PLAN-052-L E-1）。
   *
   * 團隊回饋 1：本站的優勢是「資料詳細、可引用」——而 PNG 不可引用、不可搜尋、
   * 不可貼進 wiki。這顆按鈕給的就是那個可引用的出口。
   *
   * ⚠ **走與「複製分享連結」同一條剪貼簿路徑**（`writeClipboard`）：http 與部分行動
   *   瀏覽器會直接拒絕，而錯誤文案只該有一份。
   * ⚠ 連結**編不出來就整段不印**（`shareUrl` 傳 undefined），不塞佔位字串 ——
   *   同匯出圖的處置，理由也一樣：印一串打不開的東西會有人拿去貼。
   * ⚠ 技能與匯出圖共用 `carriedSkillDocs`，所以這顆也吃同一道 `skillsNotReady` 閘門：
   *   `pilotSkills` 還沒到齊時複製出來的摘要會少一整段，而「沒帶技能」與「還沒載入」
   *   在那段文字裡長得一模一樣。
   */
  const copySummary = useCallback(async () => {
    const code = encodeCurrent()
    const d = new Date()
    const p = (n: number) => String(n).padStart(2, '0')
    const text = loadoutSummaryText({
      ctx, budget, ndAbilityMap,
      ndLevels: ndLevelsEffective,
      ndBonus,
      name: state.draft.name,
      note: state.draft.note,
      skills: carriedSkillDocs,
      trainings: trainingGroupsNow,
      setCount: setKeys.length,
      shareUrl: code ? shareUrlFor(code) : undefined,
      generatedAt: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
      gameVersion,
    })
    setCopied(await writeClipboard(text) ? 'summary' : 'fail')
  }, [
    ctx, budget, ndLevelsEffective, ndBonus, ndAbilityMap, state.draft.name, state.draft.note,
    carriedSkillDocs, trainingGroupsNow, setKeys.length, encodeCurrent, shareUrlFor, gameVersion, writeClipboard,
  ])

  /**
   * 本機遊戲資料是否落後於伺服器（決策四的舊快取防護）。
   * 只在貼碼有解不開的東西時才被呼叫 —— 沒事不多打這一次請求。
   */
  const checkStale = useCallback(async () => {
    const server = await (WORKER_ENABLED ? getWorkerDataVersions() : getDataVersions())
    return staleCacheKeys(server, ['pilots', 'mechs', 'weapons', 'backpacks', 'forms']).length > 0
  }, [])

  return {
    // 資料與這一套配裝
    data, world, loading, state, send, resolve, ctx, setKeys, activeKey, budget, draftEmpty,
    lockedForms, lockedCards, skillMap, skillsLoading, skillsNotReady,
    exSkillId, exSkill, equippedKinds, trainings, trainingCtx, weaponScopes, trainingGroupsNow, carriedSkillDocs,
    // 神經驅動
    ndAbilityMap, ndLevels, ndZones, ndBonus, ndLevelsEffective,
    // 挑選器與 hover 預覽
    effectivePicker, setPicker, closePicker, pilotEntries, mechEntries, weaponEntries, backpackEntries,
    hovered, setHovered, hoverSegment, setHoverSegment, previewBudget,
    // 槽位圖與右欄的切換鏈
    openSlot, clearSlot, openComponents, openModule, openSkillSlot, openTrainingSlot,
    openRowKey, setOpenRowKey, openRow, openModulePos, setOpenModulePos, openModuleRef,
    openSkillIndex, setOpenSkillIndex, openTraining, setOpenTraining,
    // 分享、書架、貼碼
    shareIndexes, encodeCurrent, copyLinkFor, copyShareLink, copySummary, copied, applyCode, checkStale, reloadGameData,
    shareNotice, setShareNotice, pasteOpen, setPasteOpen, shelfOpen, setShelfOpen, shelfCount, setShelfCount,
    // 匯出圖
    exporting, startExport, finishExport, exportError, setExportError, exportShareCode, exportShareUrl,
  }
}

export type LoadoutController = ReturnType<typeof useLoadoutController>
