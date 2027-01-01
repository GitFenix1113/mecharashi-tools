// 背包管理：固定背包焊在哪個形態上（唯讀）。掛載關係存在形態那側，理由同 FixedArmamentHostsField。
import { useForms, usePilots } from '../../hooks/useFirestore'
import { fixedBackpackHosts } from '../../utils/mechSlots'

export function FixedBackpackHostsField({ backpackId }: { backpackId: string }) {
  const { data: forms, loading } = useForms()
  const { data: pilots } = usePilots()
  if (loading) return <p className="text-[12px] text-text-dim">宿主：載入中…</p>

  const hosts = fixedBackpackHosts(backpackId, forms)
  if (hosts.length === 0) {
    return (
      <p className="text-[12px] text-accent-yellow leading-relaxed">
        ⚠ 尚未連結到任何形態。到「機師形態」→ 該形態 →「固定背包」選這一個。
      </p>
    )
  }
  return (
    <div className="space-y-1">
      {hosts.map((f) => (
        <p key={f.id} className="text-[13px] text-text-secondary">
          <span className="text-text-dim">焊在</span>{' '}
          {pilots.find((p) => p.id === f.pilotId)?.name ?? f.pilotId}・{f.name}
          <span className="ml-2 text-[11px] text-text-dim">（要改到「機師形態」）</span>
        </p>
      ))}
    </div>
  )
}
