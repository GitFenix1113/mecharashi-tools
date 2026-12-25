import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import type { EntityRef, RefType, DescriptionRefs, PilotTalent, GameBuff, BuffLevel, GlossaryTerm } from '../../types'
import { useGameData, type CollectionKey } from '../../contexts/GameDataContext'
import { useReference } from '../../contexts/ReferenceContext'
import { STAT_LABELS } from '../../utils/moduleStats'
import { mechPortraitCandidates, pilotPortraitCandidates } from '../../utils/assets'
import { backpackIconCandidates, gameIconCandidates, weaponIconCandidates } from '../../utils/gameIcons'
import { pickLevel } from '../../utils/ndOverrides'
import { buffDescriptionView, type BuffLevelLine } from '../../utils/buffDescription'
import { formAllowLabels } from '../../utils/forms'
import { mechModuleSet, type MechModuleSet } from '../../utils/mechModules'
import { FallbackImage } from '../common/FallbackImage'
import { BuffGlyph } from '../icons/BuffGlyph'
import { TermGlyph } from '../icons/TermGlyph'
import { buffGlyphKey } from '../../utils/buffGlyph'
import { RefText } from './RefText'
import { RefScopeContext } from './RefChip'
import { RefMechModules } from './RefMechModules'
import { RefPilotTalents } from './RefPilotTalents'
import { RefWeaponSkills } from './RefWeaponSkills'
import { resolveWeaponSkills, type ResolvedWeaponSkill } from '../../utils/weaponSkills'
import { mechWeightClassOf, mechWeightShort } from '../../data/mechWeightClasses'
import { pilotClassMeta } from '../../data/pilotClasses'
import { ClassIcon } from '../icons/ClassIcon'
import { MechTypeIcon } from '../icons/MechTypeIcon'
import { BACKPACK_TYPE_CONFIG } from '../badges/BackpackBadges'
import { RaidSourceLine } from '../raids/RaidSource'
import { useRaidSource } from '../../hooks/useRaidSource'
import { raidGearKey } from '../../utils/raidProduction'

/**
 * PLAN-019 Layer 1 — 引用詳情卡片內容（被浮窗 / BottomSheet / hover 預覽共用）。
 * 依 EntityRef.refType 從 GameDataContext 解析目標實體。
 * 描述以 RefText 渲染並包在 RefScope(inPopover) 內，巢狀 [xxx] 可繼續 drill。
 */

const REF_TYPE_LABEL: Record<RefType, string> = {
  buff: 'BUFF / 狀態', skill: '技能', pilot: '機師', mech: '機甲', weapon: '武器',
  module: '模組', backpack: '背包', component: '元件', stat: '屬性', term: '詞條', neuralDrive: '神經驅動',
  form: '形態',
}

const REF_TO_COLLECTION: Partial<Record<RefType, CollectionKey>> = {
  pilot: 'pilots', mech: 'mechs', weapon: 'weapons',
  module: 'modules', backpack: 'backpacks', component: 'components', buff: 'buffs',
  skill: 'pilotSkills', term: 'glossaryTerms', neuralDrive: 'neuralDriveAbilities',
  form: 'forms',
}

/**
 * 有獨立詳情頁的型別 → 浮窗底部顯示「查看完整詳情 →」。
 *
 * PLAN-041 決策十一：**形態沒有自己的路由**，它是機師詳情頁的一個分頁。故本表填 'pilots'
 * 僅作為「這型別可跳轉」的旗標（:280 的 gate 需要它為真），實際目的地由 resolve() 回的
 * 完整 route 決定——那裡帶了 `?tab=` 讓落點直接是形態分頁，`${routeBase}/${refId}` 的
 * 拼接慣例對形態不適用（refId 不是 pilotId）。
 */
const REF_TO_ROUTE: Partial<Record<RefType, string>> = {
  pilot: 'pilots', mech: 'mechs', weapon: 'weapons', form: 'pilots',
}

const BUFF_TYPE_LABEL: Record<string, string> = {
  statBoost: '數值增益', resource: '資源', state: '狀態', debuff: '減益', control: '控制',
}

interface Resolved {
  title: string
  subtitle?: string
  /** 副標前的小圖示（機師的職業、機甲的類型，PLAN-059）。自帶顏色 */
  subtitleIcon?: React.ReactNode
  /** 有序候選圖片路徑，載入失敗逐層退回（見 utils/assets 的 imageCandidates） */
  images?: string[]
  /** BUFF 專用：照遊戲畫法的色塊＋白色字形（PLAN-055 D-4），有它就不畫 images */
  buffGlyph?: { buff: GameBuff; level?: BuffLevel }
  /** 詞條專用：固定粉紫底＋白色字形。 */
  termGlyph?: GlossaryTerm
  description?: string
  descriptionRefs?: DescriptionRefs
  /** BUFF 專用：引用沒指定等級時列出的各級（PLAN-058）。頂層通用說明留空也不會是空白浮窗 */
  buffLevelLines?: BuffLevelLine[]
  /** 機甲專用：浮窗本文改列自帶模組（滿級），取代機體描述 */
  mechModules?: MechModuleSet
  /** 機師專用：浮窗本文改列天賦（最大強化），取代機師故事 */
  pilotTalents?: PilotTalent[]
  /** 武器專用：浮窗本文改列武器技能，取代武器故事 */
  weaponSkills?: { skills: ResolvedWeaponSkill[]; rarity: string }
  /** 武器與背包：出自哪一期武裝討伐的查詢鍵（PLAN-070） */
  raidKey?: string
  route?: string
  pending?: boolean
}

function resolve(ref: EntityRef, gd: ReturnType<typeof useGameData>): Resolved | null {
  switch (ref.refType) {
    case 'pilot': {
      const p = gd.pilots.find(x => x.id === ref.refId)
      if (!p) return null
      return {
        title: p.name,
        // 職業排第一，緊貼它的圖示（PLAN-059 C-5）
        subtitle: [p.class, p.rarity, p.faction].filter(Boolean).join(' · '),
        subtitleIcon: <ClassIcon pilotClass={p.class} size={13} decorative className={pilotClassMeta(p.class)?.text} />,
        images: pilotPortraitCandidates(p),
        // 2026-10-09 站長決定：比照機甲卡，浮窗不放機師故事，改列天賦（見 RefPilotTalents）
        pilotTalents: p.talents ?? [],
        route: `/pilots/${p.id}`,
      }
    }
    case 'mech': {
      const m = gd.mechs.find(x => x.id === ref.refId)
      if (!m) return null
      return {
        title: m.name,
        subtitle: [mechWeightShort(m.armorType), m.quality].filter(Boolean).join(' · '),
        subtitleIcon: <MechTypeIcon type={m.armorType} size={13} decorative className={mechWeightClassOf(m.armorType)?.text} />,
        images: mechPortraitCandidates(m),
        // 2026-10-09 站長決定：浮窗不放機體描述（故事），改列模組——引用機甲時想知道的是
        // 「這台帶什麼」。modules 還沒載入時四組皆空，由 RefMechModules 顯示載入中。
        mechModules: mechModuleSet(m, gd.modules),
        route: `/mechs/${m.id}`,
      }
    }
    case 'weapon': {
      const w = gd.weapons.find(x => x.id === ref.refId)
      if (!w) return null
      // 2026-10-11 站長決定：比照機甲／機師卡，浮窗不放武器故事，改列技能（見 RefWeaponSkills）。
      // 技能多為引用格式，要技能庫才解析得出來；pilotSkills 還沒到時解析成 0 筆，由 loading 擋住
      const skillMap = new Map(gd.pilotSkills.map((s) => [s.id, s]))
      return {
        title: w.name,
        subtitle: [w.type, w.kind, w.rarity].filter(Boolean).join(' · '),
        images: weaponIconCandidates(w),
        weaponSkills: { skills: resolveWeaponSkills(w.skills, skillMap), rarity: w.rarity },
        raidKey: raidGearKey('weapon', w.gameRef?.weaponInfoId),
        route: `/weapons/${w.id}`,
      }
    }
    case 'module': {
      const mod = gd.modules.find(x => x.id === ref.refId)
      if (!mod) return null
      return {
        title: mod.name,
        subtitle: [mod.slot, mod.rarity].filter(Boolean).join(' · '),
        images: gameIconCandidates(mod.icon),
        description: mod.description,
        descriptionRefs: mod.descriptionRefs,
      }
    }
    case 'backpack': {
      const b = gd.backpacks.find(x => x.id === ref.refId)
      if (!b) return null
      return {
        title: b.name,
        subtitle: [BACKPACK_TYPE_CONFIG[b.type]?.label ?? b.type, b.rarity].filter(Boolean).join(' · '),
        images: backpackIconCandidates(b),
        raidKey: raidGearKey('backpack', b.gameRef?.backpackInfoId),
      }
    }
    case 'component': {
      const c = gd.components.find(x => x.id === ref.refId)
      if (!c) return null
      return {
        title: c.name,
        subtitle: c.rarity,
        images: gameIconCandidates(c.icon),
        description: c.description,
      }
    }
    case 'buff': {
      const b = gd.buffs.find(x => x.id === ref.refId)
      if (!b) return null
      const buffTypeLabel = BUFF_TYPE_LABEL[b.buffType] ?? b.buffType
      // PLAN-024：引用指定 level → 優先顯示該級資料（[凝勢I] 看 lv1、[凝勢III] 看 lv3）
      // 取級統一走 pickLevel（PLAN-034 B-3），與 numRefs 同源
      const lv = pickLevel(b.levels, ref.level)
      // termRef：掛了詞條則以官方關鍵字說明為通用/補充顯示來源
      const term = b.termRef ? gd.glossaryTerms.find(t => t.id === b.termRef) : undefined
      // 描述優先序（該級 > 詞條 > 通用說明，沒指定等級時另列各級）統一走 buffDescriptionView（PLAN-058）
      const view = buffDescriptionView(b, ref.level, term)
      const maxStack = lv?.maxStack ?? b.maxStack
      const maxTriggers = lv?.maxTriggers ?? b.maxTriggers
      const subtitle = [
        buffTypeLabel,
        lv ? `Lv${lv.level}` : '',
        maxStack != null ? `最大疊加 ${maxStack}` : '',
        maxTriggers != null ? `生效 ${maxTriggers} 次` : '',
        term ? `源自詞條：${term.name}` : '',
      ].filter(Boolean).join(' · ')
      // PLAN-055 D-4：有字形就畫成遊戲那樣的色塊；沒有字形才退回詞條的圖（都沒有就不畫，不留空框）
      const hasGlyph = !!buffGlyphKey(b, lv)
      return {
        title: b.name,
        subtitle,
        buffGlyph: hasGlyph ? { buff: b, level: lv } : undefined,
        images: hasGlyph ? undefined : gameIconCandidates(term?.icon),
        description: view.description,
        descriptionRefs: view.descriptionRefs,
        buffLevelLines: view.levelLines.length ? view.levelLines : undefined,
      }
    }
    case 'skill': {
      const s = gd.pilotSkills.find(x => x.id === ref.refId)
      if (!s) return null
      return {
        title: s.name,
        subtitle: [s.type, s.ap ? `AP ${s.ap}` : '', s.cd ? `CD ${s.cd}` : '', s.pp ? `消耗 ${s.pp}PP` : '']
          .filter(Boolean).join(' · '),
        images: gameIconCandidates(s.icon),
        description: s.description,
        descriptionRefs: s.descriptionRefs,
      }
    }
    case 'stat': {
      const s = STAT_LABELS.find(x => x.key === ref.refId)
      return {
        title: ref.label || s?.label || ref.refId,
        subtitle: '屬性加成',
        description: s ? `對應屬性欄位：${s.key}` : undefined,
      }
    }
    case 'term': {
      const t = gd.glossaryTerms.find(x => x.id === ref.refId)
      if (!t) return null
      return {
        title: t.name,
        subtitle: t.category,
        termGlyph: t,
        description: t.description,
        descriptionRefs: t.descriptionRefs,
      }
    }
    case 'form': {
      const f = gd.forms.find(x => x.id === ref.refId)
      if (!f) return null
      const owner = gd.pilots.find(p => p.id === f.pilotId)
      const restrictLabel = f.restrict?.kind === 'fixedArmament'
        ? '固定武裝'
        : formAllowLabels(f.restrict).length ? `限 ${formAllowLabels(f.restrict).join('・')}` : ''
      return {
        title: f.name,
        subtitle: [owner?.name, f.isSignature ? '天賦專屬形態' : '形態', restrictLabel]
          .filter(Boolean).join(' · '),
        images: gameIconCandidates(f.icon),
        description: f.description,
        descriptionRefs: f.descriptionRefs,
        // 形態沒有獨立詳情頁 → 帶 ?tab= 直接落在機師頁的形態分頁（見 REF_TO_ROUTE 註解）。
        // D-1 的 derived active tab 尚未落地前，該參數會被忽略，行為降級為「跳到機師頁」。
        route: `/pilots/${f.pilotId}?tab=形態`,
      }
    }
    case 'neuralDrive': {
      const a = gd.neuralDriveAbilities.find(x => x.id === ref.refId)
      if (!a) return null
      return {
        title: a.name,
        subtitle: '神經驅動能力',
        images: gameIconCandidates(a.icon),
        description: a.description,
        descriptionRefs: a.descriptionRefs,
      }
    }
    default:
      return { title: ref.label || ref.refId, pending: true }
  }
}

export function EntityRefView({ entityRef, interactive, showClose = false }: { entityRef: EntityRef; interactive: boolean; showClose?: boolean }) {
  const gd = useGameData()
  const { back, close, canBack } = useReference()
  const navigate = useNavigate()

  const collectionKey = REF_TO_COLLECTION[entityRef.refType]
  // PLAN-024：buff 掛 termRef 時詞條說明來自 glossaryTerms，須一併載入（僅在該 buff 確有 termRef 時才抓，省 read）
  const buffNeedsTerm = entityRef.refType === 'buff'
    && !!gd.buffs.find(x => x.id === entityRef.refId)?.termRef
  // PLAN-041：形態卡的副標要顯示所屬機師名（形態 doc 只存 pilotId）。機甲頁等引用來源
  // 不保證載過 pilots，漏了副標會少一截；pilots 有版本快取，一個 session 只付一次。
  const formNeedsPilot = entityRef.refType === 'form'
  // 機甲卡本文是模組清單。modules 與其他集合同走版本快取：本機有快取就 0 請求，
  // 沒有也只打一次 Worker（邊緣快取命中則 0 Firestore read）。
  const mechNeedsModules = entityRef.refType === 'mech'
  // 武器卡本文是技能清單，技能定義住在技能庫（PLAN-032）。武器詳情頁本來就載過，其他頁同走版本快取
  const weaponNeedsSkills = entityRef.refType === 'weapon'
  useEffect(() => {
    const keys: CollectionKey[] = []
    if (collectionKey) keys.push(collectionKey)
    if (buffNeedsTerm) keys.push('glossaryTerms')
    if (formNeedsPilot) keys.push('pilots')
    if (mechNeedsModules) keys.push('modules')
    if (weaponNeedsSkills) keys.push('pilotSkills')
    if (keys.length) gd.ensureLoaded(keys)
  }, [collectionKey, buffNeedsTerm, formNeedsPilot, mechNeedsModules, weaponNeedsSkills, gd])

  const loading = collectionKey ? !gd.loadedKeys.has(collectionKey) : false
  const resolved = resolve(entityRef, gd)
  const routeBase = REF_TO_ROUTE[entityRef.refType]
  const raidSource = useRaidSource(resolved?.raidKey)

  return (
    <div className="flex flex-col max-h-[inherit]">
      {/* header */}
      <div className="flex-shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border">
        <div className="flex items-center gap-2 min-w-0">
          {interactive && canBack && (
            <button
              onClick={back}
              className="w-6 h-6 flex items-center justify-center rounded text-text-dim hover:text-text-primary hover:bg-bg-dark transition-colors text-sm leading-none"
              aria-label="返回"
            >←</button>
          )}
          <span className="text-[12px] font-[Orbitron,sans-serif] tracking-widest uppercase text-accent-purple truncate">
            {REF_TYPE_LABEL[entityRef.refType]}
          </span>
        </div>
        {showClose && (
          <button
            onClick={close}
            className="w-6 h-6 flex items-center justify-center rounded-full text-text-dim hover:text-text-primary hover:bg-bg-dark transition-colors text-base leading-none"
            aria-label="關閉"
          >✕</button>
        )}
      </div>

      {/* body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5">
        {loading && !resolved && <div className="text-text-dim text-sm py-6 text-center">載入中…</div>}
        {!loading && !resolved && (
          <div className="text-text-secondary text-sm py-6 text-center">
            找不到對應資料（{entityRef.refType}/{entityRef.refId}）。
          </div>
        )}
        {resolved && (
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              {resolved.buffGlyph && <BuffGlyph buff={resolved.buffGlyph.buff} level={resolved.buffGlyph.level} size="xl" />}
              {resolved.termGlyph && <TermGlyph term={resolved.termGlyph} size="xl" />}
              {!!resolved.images?.length && (
                <FallbackImage
                  candidates={resolved.images}
                  alt={resolved.title}
                  className="w-14 h-14 rounded-lg object-cover bg-bg-dark border border-border flex-shrink-0"
                />
              )}
              <div className="min-w-0">
                <h3 className="font-bold text-[15px] text-text-primary">{resolved.title}</h3>
                {resolved.subtitle && (
                  <p className="flex items-center gap-1 text-[12px] text-text-secondary mt-0.5">
                    {resolved.subtitleIcon}
                    {resolved.subtitle}
                  </p>
                )}
              </div>
            </div>

            {resolved.description && (
              <p className="text-sm text-text-secondary leading-relaxed whitespace-pre-wrap">
                <RefScopeContext.Provider value={{ inPopover: true }}>
                  <RefText text={resolved.description} refs={resolved.descriptionRefs} />
                </RefScopeContext.Provider>
              </p>
            )}

            {resolved.buffLevelLines && (
              <RefScopeContext.Provider value={{ inPopover: true }}>
                <dl className="space-y-1.5 text-sm text-text-secondary leading-relaxed">
                  {resolved.buffLevelLines.map((l) => (
                    <div key={l.level} className="flex gap-2">
                      <dt className="shrink-0 text-[12px] font-bold font-[JetBrains_Mono,monospace] text-accent-orange pt-0.5">
                        Lv{l.level}{l.name && <span className="ml-1 font-sans font-normal text-text-dim">{l.name}</span>}
                      </dt>
                      <dd className="min-w-0 whitespace-pre-wrap"><RefText text={l.description} refs={l.descriptionRefs} /></dd>
                    </div>
                  ))}
                </dl>
              </RefScopeContext.Provider>
            )}

            {resolved.mechModules && (
              <RefScopeContext.Provider value={{ inPopover: true }}>
                <RefMechModules
                  set={resolved.mechModules}
                  loading={!gd.loadedKeys.has('modules')}
                  clamp={!interactive}
                />
              </RefScopeContext.Provider>
            )}

            {resolved.pilotTalents && (
              <RefScopeContext.Provider value={{ inPopover: true }}>
                <RefPilotTalents talents={resolved.pilotTalents} clamp={!interactive} />
              </RefScopeContext.Provider>
            )}

            {resolved.weaponSkills && (
              <RefScopeContext.Provider value={{ inPopover: true }}>
                <RefWeaponSkills
                  skills={resolved.weaponSkills.skills}
                  rarity={resolved.weaponSkills.rarity}
                  loading={!gd.loadedKeys.has('pilotSkills')}
                />
              </RefScopeContext.Provider>
            )}

            {raidSource && <RaidSourceLine source={raidSource} interactive={interactive} onNavigate={close} />}

            {resolved.pending && (
              <div className="rounded-lg bg-accent-purple/5 border border-accent-purple/25 px-3 py-2.5 text-[12px] text-text-secondary leading-relaxed">
                此引用為「{REF_TYPE_LABEL[entityRef.refType]}」，目前尚無對應詳情資料，先以名稱呈現。
              </div>
            )}
          </div>
        )}
      </div>

      {/* footer */}
      {interactive && resolved?.route && routeBase && (
        <div className="flex-shrink-0 px-4 py-2.5 border-t border-border">
          <button
            onClick={() => { navigate(resolved.route!); close() }}
            className="w-full text-center text-sm font-semibold text-accent-purple bg-accent-purple/10 border border-accent-purple/30 rounded-lg py-2 hover:bg-accent-purple/20 transition-colors cursor-pointer"
          >
            查看完整詳情 →
          </button>
        </div>
      )}
    </div>
  )
}
