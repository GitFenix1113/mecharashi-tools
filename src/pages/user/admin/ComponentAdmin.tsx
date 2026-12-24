import { useState, useEffect } from 'react'
import type { Component, ComponentBase, ConditionComponent, FunctionComponent, StageDrop } from '../../../types'
import {
  ComponentType, ConditionType, EffectType, ModuleSubtype, ItemRarity, ComponentsWType,
  COMPONENT_WEAPON_TYPES,
} from '../../../types/enums'
import { assetUrl } from '../../../utils/assets'
import { gameIconCandidates } from '../../../utils/gameIcons'
import { FallbackImage } from '../../../components/common/FallbackImage'
import { GameIconField } from '../../../components/admin/GameIconPicker'
import { getBossImagePath } from '../../../data/bossDrops'
import { Field, AdminModal, useNewItemCreation, NewItemDialog, useServerPaged, LoadMoreButton, GRID_AUTO_FIELDS, DraftRestoreBar } from './shared'
import { useDraftWrite, useDraftRestore } from '../../../hooks/useDraftAutosave'
import { getCollectionPage, updateComponent, docExists } from '../../../lib/firestoreApi'
import { makeEntityId, stripIdPrefix } from '../../../utils/idSlug'
import { useGameData } from '../../../contexts/GameDataContext'
import { RefPicker } from '../../../components/admin/RefPicker'
import { BuffIdsField } from '../../../components/admin/BuffIdsField'
import { GameRefRow, GameRefBadge } from '../../../components/admin/GameRefField'
import { withServerGameRef } from './gameRefGuard'
import {
  COMPONENT_TYPE_LABEL, CONDITION_TYPE_LABEL, EFFECT_TYPE_LABEL,
  MODULE_SUBTYPE_LABEL, COMPONENT_RARITY_CLASS,
} from './constants'

type ComponentFilters = { type: string; rarity: string; wType: string; subtype: number | 'all' }

// ─── 預設值工廠 ────────────────────────────────────────────────────────────────
function makeDefaultComponent(id: string, name = ''): Component {
  return {
    id,
    name,
    componentType: ComponentType.CONDITION,
    moduleSubtype: ModuleSubtype.ATTACK_METHOD,
    probabilityLevel: 1,
    description: '',
    // ⚠ 用 COMPONENT_WEAPON_TYPES 而非 Object.values(WeaponType)：後者含「特殊」，
    //   會讓新建的元件宣稱可裝在固定武裝上（見 enums.ts 的 COMPONENT_WEAPON_TYPES）
    allowedWeaponTypes: [...COMPONENT_WEAPON_TYPES],
    rarity: ItemRarity.A,
    icon: undefined,
    componentsWType: ComponentsWType.NORMAL,
    conditionType: ConditionType.ALWAYS,
    condition: '',
  } as ConditionComponent
}

// ─── 圖示預覽（含載入狀態診斷）────────────────────────────────────────────────
function ComponentIconPreview({
  outerFrameSrc,
  iconSrc,
  hasOuterFrameLocal,
}: {
  outerFrameSrc: string
  iconSrc?: string
  hasOuterFrameLocal: boolean
}) {
  const [frameStatus, setFrameStatus] = useState<'loading' | 'ok' | 'error'>('loading')
  const [iconStatus, setIconStatus]   = useState<'loading' | 'ok' | 'error'>('loading')

  useEffect(() => { setFrameStatus('loading') }, [outerFrameSrc])
  useEffect(() => { setIconStatus('loading') }, [iconSrc])

  return (
    <div className="flex items-start gap-4 p-3 bg-bg-dark rounded-lg border border-border/60">
      <div className="relative w-20 h-20 shrink-0 rounded" style={{ background: '#3a3a4a' }}>
        <img
          src={outerFrameSrc}
          alt="outer frame"
          className="absolute object-contain"
          style={{ top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: '80%', height: '80%' }}
          onLoad={() => setFrameStatus('ok')}
          onError={() => setFrameStatus('error')}
        />
        {iconSrc && (
          <img
            src={iconSrc}
            alt="skill icon"
            className="absolute object-contain"
            style={{ top: '50%', left: '50%', transform: 'translate(-51%, -52%) rotate(16deg)', width: '48%', height: '48%' }}
            onLoad={() => setIconStatus('ok')}
            onError={() => setIconStatus('error')}
          />
        )}
      </div>
      <div className="space-y-1 text-[12px] pt-0.5">
        <p className="text-text-secondary font-medium text-[13px]">圖示預覽</p>
        <p>
          <span className="text-text-dim mr-1">外框：</span>
          {frameStatus === 'ok'      && <span className="text-green-400">✓ 載入成功</span>}
          {frameStatus === 'error'   && <span className="text-accent-red">✗ 載入失敗</span>}
          {frameStatus === 'loading' && <span className="text-text-dim">載入中…</span>}
        </p>
        {iconSrc && (
          <p>
            <span className="text-text-dim mr-1">技能圖：</span>
            {iconStatus === 'ok'      && <span className="text-green-400">✓ 載入成功</span>}
            {iconStatus === 'error'   && <span className="text-accent-red">✗ 載入失敗</span>}
            {iconStatus === 'loading' && <span className="text-text-dim">載入中…</span>}
          </p>
        )}
        {!hasOuterFrameLocal && (
          <p className="text-accent-orange">⚠ outerFrameLocal 未設定，使用推算路徑</p>
        )}
        <p className="text-text-dim break-all max-w-xs leading-relaxed">{outerFrameSrc}</p>
      </div>
    </div>
  )
}

// ─── 掉落關卡編輯器 ───────────────────────────────────────────────────────────
// 每個關卡有若干 BOSS（1–4）。資料存於 comp.dropStages（PLAN-025 由靜態表移入 Firestore）。
const BOSS_NUMS = [1, 2, 3, 4]

function DropStagesEditor({
  value,
  onChange,
}: {
  value?: StageDrop[]
  onChange: (v: StageDrop[] | undefined) => void
}) {
  const drops = value ?? []
  const [newStage, setNewStage] = useState('')

  // 空陣列一律回傳 undefined，避免 Firestore 存空欄位
  const commit = (next: StageDrop[]) =>
    onChange(next.length ? [...next].sort((a, b) => a.stage - b.stage) : undefined)

  function addStage() {
    const s = Number(newStage)
    if (!s || s < 1 || drops.some((d) => d.stage === s)) return
    commit([...drops, { stage: s, bosses: [] }])
    setNewStage('')
  }
  function removeStage(stage: number) {
    commit(drops.filter((d) => d.stage !== stage))
  }
  function toggleBoss(stage: number, boss: number) {
    commit(
      drops.map((d) =>
        d.stage !== stage
          ? d
          : {
              ...d,
              bosses: d.bosses.includes(boss)
                ? d.bosses.filter((b) => b !== boss)
                : [...d.bosses, boss].sort((a, b) => a - b),
            },
      ),
    )
  }

  return (
    <Field label="掉落關卡 dropStages（空 = 無掉落資料）">
      <div className="space-y-2">
        {drops.length === 0 && (
          <p className="text-[13px] text-text-dim">尚無掉落關卡，於下方新增。</p>
        )}

        {drops.map((d) => (
          <div key={d.stage} className="bg-bg-dark border border-border/60 rounded-lg px-3 py-2">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-bold text-accent-yellow">第 {d.stage} 關</span>
              <button
                type="button"
                onClick={() => removeStage(d.stage)}
                className="text-[12px] text-accent-red hover:underline"
              >
                移除本關
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {BOSS_NUMS.map((boss) => {
                const active = d.bosses.includes(boss)
                return (
                  <button
                    key={boss}
                    type="button"
                    onClick={() => toggleBoss(d.stage, boss)}
                    className={`flex flex-col items-center gap-1 p-1 rounded-lg border transition-colors ${
                      active
                        ? 'border-accent-yellow/60 bg-accent-yellow/10'
                        : 'border-border bg-bg-card opacity-50 hover:opacity-90'
                    }`}
                    title={`BOSS #${boss}`}
                  >
                    <img
                      src={assetUrl(getBossImagePath(d.stage, boss))}
                      alt={`Stage ${d.stage} Boss ${boss}`}
                      className="w-10 h-10 rounded object-cover object-top border border-border"
                      onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')}
                    />
                    <span className={`text-[11px] font-bold ${active ? 'text-accent-yellow' : 'text-text-dim'}`}>
                      #{boss}
                    </span>
                  </button>
                )
              })}
            </div>
            {d.bosses.length === 0 && (
              <p className="text-[12px] text-accent-orange mt-1.5">⚠ 本關未選任何 BOSS，儲存後仍會列出空關卡</p>
            )}
          </div>
        ))}

        <div className="flex items-center gap-2 pt-1">
          <input
            type="number"
            min={1}
            value={newStage}
            onChange={(e) => setNewStage(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addStage() } }}
            placeholder="關卡編號"
            className="input-field w-28"
          />
          <button
            type="button"
            onClick={addStage}
            className="text-[13px] px-3 py-1.5 bg-accent-orange/90 text-black font-bold rounded-lg hover:opacity-90"
          >
            + 新增關卡
          </button>
        </div>
      </div>
    </Field>
  )
}

// ─── 元件編輯面板 ──────────────────────────────────────────────────────────────
function ComponentEditPanel({
  component: comp,
  onSave,
  onCancel,
}: {
  component: Component
  onSave: (c: Component) => Promise<void>
  onCancel: () => void
}) {
  const [form, setForm]     = useState<Component>({ ...comp })
  useDraftWrite('components', form, (c) => c.name)   // 草稿暫存（PLAN-045）：監聽的必須是 form，不是外層的 editing
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState<string | null>(null)

  useEffect(() => { setForm({ ...comp }) }, [comp])

  function updateBase<K extends keyof ComponentBase>(key: K, value: ComponentBase[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  function handleTypeChange(newType: string) {
    if (newType === ComponentType.CONDITION) {
      setForm({
        ...form,
        componentType: ComponentType.CONDITION,
        conditionType: ConditionType.ALWAYS,
        condition: '',
      } as ConditionComponent)
    } else {
      const { condition: _cond, conditionType: _ct, ...rest } = form as ConditionComponent
      setForm({
        ...rest,
        componentType: ComponentType.FUNCTION,
        effectType: EffectType.DMG_BOOST,
      } as FunctionComponent)
    }
  }

  function toggleWeaponType(wt: string) {
    const current = form.allowedWeaponTypes ?? []
    const next = current.includes(wt) ? current.filter((x) => x !== wt) : [...current, wt]
    updateBase('allowedWeaponTypes', next)
  }

  async function handleSubmit() {
    setSaving(true); setError(null)
    try { await onSave(form) }
    catch (e) { setError(e instanceof Error ? e.message : '儲存失敗，請重試'); setSaving(false) }
  }

  const isCondition = form.componentType === ComponentType.CONDITION

  return (
    <AdminModal saving={saving} error={error} onSave={handleSubmit} onCancel={onCancel}>
      <h3 className="text-lg font-bold mb-4 flex items-center gap-2 shrink-0">
        <span className={isCondition ? 'text-accent-purple' : 'text-accent-cyan'}>◆</span>
        {isCondition ? '編輯觸元件' : '編輯應元件'}
        <span className="text-text-dim text-sm font-normal ml-1">{form.id}</span>
      </h3>
      <GameRefRow value={form.gameRef} className="-mt-2 mb-3 shrink-0" />

      <div className="overflow-y-auto flex-1 pr-1 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="元件名稱 name">
            <input value={form.name} onChange={(e) => updateBase('name', e.target.value)} className="input-field" />
          </Field>
          <Field label="元件類型 componentType">
            <select value={form.componentType} onChange={(e) => handleTypeChange(e.target.value)} className="input-field">
              <option value={ComponentType.CONDITION}>Condition — 觸元件</option>
              <option value={ComponentType.FUNCTION}>Function — 應元件</option>
            </select>
          </Field>
        </div>

        <div className={`${GRID_AUTO_FIELDS} gap-3`}>
          <Field label="稀有度 rarity">
            <select value={form.rarity} onChange={(e) => updateBase('rarity', e.target.value)} className="input-field">
              {Object.values(ItemRarity).map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </Field>
          <Field label="元件等級 probabilityLevel">
            <input type="number" min={1} value={form.probabilityLevel} onChange={(e) => updateBase('probabilityLevel', Number(e.target.value))} className="input-field" />
          </Field>
          <Field label="W 類型 componentsWType">
            <select value={form.componentsWType} onChange={(e) => updateBase('componentsWType', e.target.value as 'W' | 'Normal')} className="input-field">
              <option value={ComponentsWType.NORMAL}>Normal — 一般元件</option>
              <option value={ComponentsWType.W}>W — W型元件</option>
            </select>
          </Field>
        </div>

        <Field label="子類型 moduleSubtype">
          <select value={form.moduleSubtype} onChange={(e) => updateBase('moduleSubtype', Number(e.target.value))} className="input-field">
            {Object.entries(ModuleSubtype).map(([, v]) => (
              <option key={v} value={v}>{v} — {MODULE_SUBTYPE_LABEL[v]}</option>
            ))}
          </select>
        </Field>

        <Field label="完整效果描述 description">
          <textarea value={form.description} onChange={(e) => updateBase('description', e.target.value)} className="input-field min-h-[150px] resize-y" />
        </Field>
        <RefPicker
          text={form.description}
          value={form.descriptionRefs}
          onChange={(refs) => updateBase('descriptionRefs', refs)}
          onCompileText={(tf, refs) => { updateBase('description', tf(form.description)); if (refs) updateBase('descriptionRefs', refs) }}
        />
        <BuffIdsField
          label="會賦予的 BUFF buffIds（只當觸發條件的不填）"
          value={form.buffIds}
          onChange={(v) => updateBase('buffIds', v)}
        />

        {isCondition ? (
          <>
            <Field label="觸發條件類型 conditionType">
              <select
                value={(form as ConditionComponent).conditionType}
                onChange={(e) => setForm((f) => ({ ...f, conditionType: e.target.value } as ConditionComponent))}
                className="input-field"
              >
                {Object.values(ConditionType).map((v) => (
                  <option key={v} value={v}>{CONDITION_TYPE_LABEL[v] ?? v}</option>
                ))}
              </select>
            </Field>
            <Field label="觸發條件描述文字 condition">
              <input
                value={(form as ConditionComponent).condition}
                onChange={(e) => setForm((f) => ({ ...f, condition: e.target.value } as ConditionComponent))}
                className="input-field"
                placeholder="如：同時使用兩把武器攻擊時"
              />
            </Field>
          </>
        ) : (
          <Field label="效果類型 effectType">
            <select
              value={(form as FunctionComponent).effectType}
              onChange={(e) => setForm((f) => ({ ...f, effectType: e.target.value } as FunctionComponent))}
              className="input-field"
            >
              {Object.values(EffectType).map((v) => (
                <option key={v} value={v}>{EFFECT_TYPE_LABEL[v] ?? v}</option>
              ))}
            </select>
          </Field>
        )}

        <Field label="允許裝備的武器種類 allowedWeaponTypes（空 = 不限）">
          <div className="flex flex-wrap gap-4 mt-1">
            {COMPONENT_WEAPON_TYPES.map((wt) => {
              const checked = (form.allowedWeaponTypes ?? []).includes(wt)
              return (
                <label key={wt} className="flex items-center gap-1.5 text-sm cursor-pointer hover:text-text-primary">
                  <input type="checkbox" checked={checked} onChange={() => toggleWeaponType(wt)} className="accent-accent-orange w-3.5 h-3.5" />
                  {wt}
                </label>
              )
            })}
          </div>
          <button
            className="text-[13px] text-accent-cyan mt-1.5"
            onClick={() => updateBase('allowedWeaponTypes', [...COMPONENT_WEAPON_TYPES])}
          >全選</button>
        </Field>

        {/* PLAN-055：原本是兩個手打欄位（key＋路徑），改成選圖器；只寫官方檔名 key 到 icon（C 階段起 DB 已沒有 iconLocal） */}
        <GameIconField
          label="技能圖示（官方檔名）"
          value={form.icon}
          onChange={(k) => updateBase('icon', k || undefined)}
          presetKinds={['passive', 'rnd']}
        />

        <Field label="外框圖路徑 outerFrameLocal（由 patch 腳本自動填入）">
          <input
            value={form.outerFrameLocal ?? ''}
            onChange={(e) => updateBase('outerFrameLocal', e.target.value || undefined)}
            className="input-field"
            placeholder="/images/components/OuterFrame/statetype_Condition.png"
          />
          <p className="text-[12px] text-text-dim mt-1">
            若空白則自動推算：OuterFrame/statetype_{form.componentType}{form.componentsWType === ComponentsWType.W ? '_W' : ''}.png
          </p>
        </Field>

        <DropStagesEditor
          value={form.dropStages}
          onChange={(v) => updateBase('dropStages', v)}
        />

        {(form.icon || form.outerFrameLocal) && (
          <ComponentIconPreview
            outerFrameSrc={assetUrl(form.outerFrameLocal ?? `/images/components/OuterFrame/statetype_${form.componentType}${form.componentsWType === ComponentsWType.W ? '_W' : ''}.png`)}
            iconSrc={gameIconCandidates(form.icon)[0]}
            hasOuterFrameLocal={!!form.outerFrameLocal}
          />
        )}
      </div>
    </AdminModal>
  )
}

// ─── 元件管理列表 ──────────────────────────────────────────────────────────────
export default function ComponentAdmin({ initialSearch = '' }: { initialSearch?: string }) {
  const [editing, setEditing] = useState<Component | null>(null)
  const draft = useDraftRestore<Component>('components')
  const gd = useGameData()

  const {
    items: filtered, loading, error, hasMore, search, setSearch,
    filters, setFilter, submitSearch, loadMore, upsert,
  } = useServerPaged<Component, ComponentFilters>({
    fetchPage: (opts) => getCollectionPage<Component>('components', opts),
    initialSearch,
    initialFilters: { type: 'all', rarity: 'all', wType: 'all', subtype: 'all' },
    toEquals: (f) => ({
      ...(f.type !== 'all' ? { componentType: f.type } : {}),
      ...(f.rarity !== 'all' ? { rarity: f.rarity } : {}),
      ...(f.wType !== 'all' ? { componentsWType: f.wType } : {}),
      ...(f.subtype !== 'all' ? { moduleSubtype: f.subtype } : {}),
    }),
    matchFilters: (c, f) =>
      (f.type === 'all' || c.componentType === f.type) &&
      (f.rarity === 'all' || c.rarity === f.rarity) &&
      (f.wType === 'all' || c.componentsWType === f.wType) &&
      (f.subtype === 'all' || c.moduleSubtype === f.subtype),
  })

  // 輸入框收「名稱」，ID 由系統生成 comp_<slug(name)>（PLAN-020 同制，補上武器/元件當初漏掉的部分）。
  // 手打 ID 沒有格式防呆，會建出無前綴文件（weapons 集合已被這樣汙染 4 筆）。
  // 注意：components 走 useServerPaged，**沒有**全集合 in-memory 副本，
  // 所以 in-memory 撞名只能查已載入的 `filtered`（會漏），真正的把關是下面伺服器端的 docExists。
  const { creating, newId, setNewId, newIdError, setNewIdError, openCreate, cancelCreate, confirmCreate, derivedId } =
    useNewItemCreation(
      filtered,
      (c) => c.id,
      (id, name) => makeDefaultComponent(id, stripIdPrefix('comp', name)),
      (name) => makeEntityId('comp', name),                 // deriveId：comp_<slug(name)>
      (c) => c.name,                                        // 名稱撞名：ID 可能因改名而與 name 脫鉤
    )

  async function confirmCreateChecked() {
    const id = makeEntityId('comp', newId)
    if (!id) { setNewIdError('名稱無法產生有效 ID，請改用其他名稱'); return }
    // 伺服器端撞 ID 檢查：涵蓋不在記憶體中的元件（撞名 = 撞 ID，導引去編輯既有項）
    if (await docExists('components', id)) {
      setNewIdError(`已有同名元件（ID：${id}），請改名或編輯既有項目`)
      return
    }
    const item = confirmCreate()
    if (item) setEditing(item)
  }

  async function handleSave(edited: Component) {
    const updated = await withServerGameRef('components', edited)   // gameRef 唯讀：一律用伺服器現值（PLAN-065-A）
    const version = await updateComponent(updated)
    upsert(updated)
    gd.patchCollectionItem('components', updated, version)
    draft.commit()   // 存檔成功 → 清除本機草稿，避免下次進頁跳過期提示
    setEditing(null)
  }

  const conditions = filtered.filter((c): c is ConditionComponent => c.componentType === ComponentType.CONDITION)
  const functions_ = filtered.filter((c): c is FunctionComponent  => c.componentType === ComponentType.FUNCTION)

  return (
    <div>
      <DraftRestoreBar draft={draft} onRestore={setEditing} />
      {/* 篩選列 */}
      <div className="flex flex-wrap gap-2 mb-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') submitSearch() }}
          placeholder="搜尋名稱開頭（Enter 搜尋）..."
          className="flex-1 min-w-[180px] px-3 py-2 rounded-lg bg-bg-dark border border-border text-text-primary text-sm focus:outline-none focus:border-accent-orange"
        />
        <button
          onClick={submitSearch}
          className="px-3 py-2 bg-bg-dark border border-border text-text-secondary text-sm rounded-lg hover:border-border-accent hover:text-text-primary transition-colors"
        >
          搜尋
        </button>
        <select value={filters.type} onChange={(e) => setFilter('type', e.target.value)} className="px-3 py-2 rounded-lg bg-bg-dark border border-border text-text-primary text-sm">
          <option value="all">全部類型</option>
          {Object.values(ComponentType).map((v) => <option key={v} value={v}>{COMPONENT_TYPE_LABEL[v] ?? v}</option>)}
        </select>
        <select value={filters.rarity} onChange={(e) => setFilter('rarity', e.target.value)} className="px-3 py-2 rounded-lg bg-bg-dark border border-border text-text-primary text-sm">
          <option value="all">全部稀有度</option>
          {Object.values(ItemRarity).map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <select value={filters.wType} onChange={(e) => setFilter('wType', e.target.value)} className="px-3 py-2 rounded-lg bg-bg-dark border border-border text-text-primary text-sm">
          <option value="all">全部 W 類型</option>
          <option value={ComponentsWType.NORMAL}>Normal — 一般</option>
          <option value={ComponentsWType.W}>W — W型元件</option>
        </select>
        <select
          value={filters.subtype === 'all' ? 'all' : String(filters.subtype)}
          onChange={(e) => setFilter('subtype', e.target.value === 'all' ? 'all' : Number(e.target.value))}
          className="px-3 py-2 rounded-lg bg-bg-dark border border-border text-text-primary text-sm"
        >
          <option value="all">全部子類型</option>
          {Object.entries(ModuleSubtype).map(([, v]) => (
            <option key={v} value={v}>{v} — {MODULE_SUBTYPE_LABEL[v]}</option>
          ))}
        </select>
      </div>

      {/* 計數 + 新增 */}
      <div className="flex items-center justify-between mb-3">
        <p className="text-text-dim text-xs">
          {error ? <span className="text-accent-red">載入失敗：{error}</span>
            : loading ? '載入中...'
            : `顯示 ${filtered.length} 個元件${hasMore ? '（可載入更多）' : ''}`}
          {!error && <>
            <span className="ml-2 text-accent-purple">觸元件 {conditions.length}</span>
            <span className="ml-2 text-accent-cyan">應元件 {functions_.length}</span>
          </>}
        </p>
        <button
          onClick={openCreate}
          className="text-xs px-3 py-1.5 bg-accent-orange text-black font-bold rounded-lg hover:opacity-90 transition-opacity"
        >
          + 新增元件
        </button>
      </div>

      <NewItemDialog
        creating={creating}
        newId={newId}
        newIdError={newIdError}
        placeholder="元件名稱"
        hint={<>輸入新元件<span className="text-accent-cyan">名稱</span>，文件 ID 由系統生成（儲存後不可更改）</>}
        onChangeId={(v) => { setNewId(v); setNewIdError('') }}
        onConfirm={() => { void confirmCreateChecked() }}
        onCancel={cancelCreate}
        deriveMode
        derivedId={derivedId}
      />

      {/* 元件列表 */}
      <div className="space-y-1.5 max-h-[600px] overflow-y-auto pr-1">
        {filtered.map((comp) => {
          const isCondition  = comp.componentType === ComponentType.CONDITION
          const accentClass  = isCondition ? 'text-accent-purple' : 'text-accent-cyan'
          const borderAccent = isCondition ? 'border-accent-purple/20' : 'border-accent-cyan/20'
          return (
            <div
              key={comp.id}
              className={`bg-bg-dark border rounded-lg px-3 py-2.5 flex items-center gap-3 hover:border-border-accent transition-colors cursor-pointer ${borderAccent}`}
              onClick={() => setEditing(comp)}
            >
              <div className="relative w-9 h-9 shrink-0">
                <img
                  src={assetUrl(comp.outerFrameLocal ?? `/images/components/OuterFrame/statetype_${comp.componentType}${comp.componentsWType === ComponentsWType.W ? '_W' : ''}.png`)}
                  alt=""
                  className="absolute object-contain"
                  style={{ top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: '80%', height: '80%' }}
                  onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')}
                />
                <FallbackImage
                  candidates={gameIconCandidates(comp.icon)}
                  alt=""
                  className="absolute object-contain"
                  style={{ top: '50%', left: '50%', transform: 'translate(-51%, -52%) rotate(16deg)', width: '48%', height: '48%' }}
                />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-sm text-text-primary truncate">
                    {comp.name || <span className="text-text-dim font-normal">（未命名）</span>}
                  </span>
                  <span className={`text-[13px] px-1.5 py-0.5 rounded border font-bold shrink-0 ${COMPONENT_RARITY_CLASS[comp.rarity] ?? 'text-text-dim border-border bg-bg-card'}`}>
                    {comp.rarity}
                  </span>
                  <span className={`text-[13px] px-1.5 py-0.5 rounded border shrink-0 ${isCondition ? 'text-accent-purple bg-accent-purple/10 border-accent-purple/30' : 'text-accent-cyan bg-accent-cyan/10 border-accent-cyan/30'}`}>
                    {isCondition ? '觸元件' : '應元件'}
                  </span>
                  {comp.componentsWType === ComponentsWType.W && (
                    <span className="text-[13px] px-1.5 py-0.5 rounded bg-accent-orange/10 text-accent-orange border border-accent-orange/30 shrink-0">W型</span>
                  )}
                  <span className="text-[13px] text-text-dim shrink-0">Lv.{comp.probabilityLevel}</span>
                  <GameRefBadge value={comp.gameRef} />
                </div>
                <div className="text-[14px] mt-0.5 truncate">
                  <span className="text-text-dim mr-2">{MODULE_SUBTYPE_LABEL[comp.moduleSubtype] ?? comp.moduleSubtype}</span>
                  {isCondition
                    ? <span className={accentClass}>{(comp as ConditionComponent).condition || '—'}</span>
                    : <span className={accentClass}>{EFFECT_TYPE_LABEL[(comp as FunctionComponent).effectType] ?? (comp as FunctionComponent).effectType}</span>
                  }
                </div>
              </div>
            </div>
          )
        })}
        {filtered.length === 0 && !loading && (
          <p className="text-text-dim text-sm text-center py-8">找不到符合條件的元件</p>
        )}
      </div>

      <LoadMoreButton hasMore={hasMore} loading={loading} onClick={loadMore} />

      {editing && (
        <ComponentEditPanel
          component={editing}
          onSave={handleSave}
          onCancel={() => { draft.discard(); setEditing(null) }}
        />
      )}
    </div>
  )
}
