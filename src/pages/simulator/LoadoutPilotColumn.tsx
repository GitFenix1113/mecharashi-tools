import type { ReactNode } from 'react'
import { NdPowerBar } from '../../components/common/NdPowerBar'
import { PilotIdentityCard } from '../../components/loadout/PilotIdentityCard'
import { PilotTalentStrip } from '../../components/loadout/PilotTalentStrip'
import { HUD } from '../../components/loadout/loadoutTheme'
import { Panel } from './LoadoutWidgets'
import type { LoadoutController } from './useLoadoutController'

/**
 * 左欄（只有三欄版有）：機師身分卡、天賦、神經驅動。其餘版面由 `LoadoutRigColumn` 疊在槽位圖上下。
 * `lead`：傷害模式用戰況與養成取代機師卡；天賦與神經驅動留著，兩者都會影響傷害。
 */
export function LoadoutPilotColumn({ c, lead }: { c: LoadoutController; lead?: ReactNode }) {
  const { ctx, state, send, setPicker, skillMap, skillsLoading } = c
  return (
    <div className="space-y-3 min-w-0">
      {lead ?? <PilotIdentityCard pilot={ctx.pilot} onChange={() => setPicker({ kind: 'pilot' })} />}
      {/* 天賦條緊貼機師卡：兩者回答的是同一個問題（「這位機師帶來什麼」），
          而專武強化只有在天賦旁邊才對比得起來 */}
      <PilotTalentStrip
        ctx={ctx}
        skillMap={skillMap}
        loading={skillsLoading}
        potential={state.draft.potential}
        onPotentialChange={(potential) => send({ type: 'setPotential', potential })}
        onEquipWeapon={(ref, weaponId) => send({ type: 'equipWeapon', ref, weaponId })}
      />
      <NdPanel c={c} />
    </div>
  )
}

export function NdPanel({ c: { ctx, ndLevels, ndZones, ndAbilityMap, ndBonus, send } }: { c: LoadoutController }) {
  if (!ctx.pilot?.neuralDrive?.length) return null
  return (
    <Panel
      title="神經驅動算力"
      // 沒有任何 ★ 分區時不印圖例：一句解釋畫面上不存在的符號，只會讓人回頭找那顆星
      titleExtra={ndZones.size > 0
        ? <span className={`${HUD.body} text-text-dim truncate`}>★ 的分區會改寫敘述</span>
        : undefined}
    >
      <NdPowerBar
        layout="panel"
        drives={ctx.pilot.neuralDrive}
        // ⚠ 這裡傳**投入**值：γ 預算閘門要讀它，而加成不花預算。
        //   傳生效值的症狀是「裝上加成模組，反而少能點一格」。
        levels={ndLevels}
        affectZones={ndZones}
        abilityMap={ndAbilityMap}
        bonus={ndBonus}
        onChange={(levels) => send({ type: 'setNdLevels', levels })}
      />
    </Panel>
  )
}

// ⏸ 「配裝概況」面板下架（PLAN-052-I，使用者驗收指示）。
//
//    它只剩兩個數字，而兩個都已經被別處答掉或答不準：
//      · 已用槽位 —— D-3 的武器列抬頭寫了「共 N 把」，匯出圖寫了「N 個槽位 · 已裝 M」，
//                    槽位圖本身更是一眼可數。第三個地方再講一次只會多一份要對帳的數字。
//      · 平均射程 —— 把不同用途的武器射程平均起來，得到的是一個沒有人會據以決策的數。
//                    要比射程的人比的是「這一把」，不是全套的算術平均。
//
//    `LoadoutSummary.tsx` 本體保留：等傷害模擬（總綱）把「情境有效值」定義出來之後，
//    這一欄要放的是那種真的答得出問題的彙總，而不是現在這兩個。
//
// const infoPanel = !ctx.mech ? null : (
//   <div className="space-y-3">
//     <Panel title="配裝概況"><LoadoutSummary ctx={ctx} /></Panel>
//   </div>
// )
//
// ⏸ 「裝配武器」面板同樣下架（更早）：攻擊力口徑未定（DB 值＝全部連擊總和，官方卡片＝每擊值，
//    兩者差額 17.3–18.6% 且逐把不同），在傷害模擬計畫釐清前不對外露出任何攻擊數值。
//    EquippedStats.tsx 本體保留備用，屆時連同元件槽一起復原。
//
// 六維屬性面板已移除（不保留）：機師六維是滿級固定值、不隨配裝變動，要看六維去機師詳情頁。
