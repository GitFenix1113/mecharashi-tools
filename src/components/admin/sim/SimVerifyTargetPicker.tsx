import type { RaidCatalogSeason, ResolvedTarget } from '../../../lib/sim/target'
import { SimTargetPicker } from '../../sim/SimTargetPicker'
import { targetIdText, type VerifyTargetSelection } from './verifyTarget'

// ─── 驗證台的目標挑選：共用的挑選器＋手動填遊戲 ID＋送出去的編號 ────────────────────────

const MANUAL_FIELDS: { key: keyof NonNullable<VerifyTargetSelection['manual']>; label: string }[] = [
  { key: 'seasonNo', label: '期數' }, { key: 'stageNo', label: '關卡序' }, { key: 'difficulty', label: '難度編號' },
  { key: 'battleMapId', label: 'battleMapId' }, { key: 'templateId', label: 'templateId' }, { key: 'bossIndex', label: '首領序號' },
]

interface Props {
  catalog: readonly RaidCatalogSeason[]
  value: VerifyTargetSelection
  onChange: (next: VerifyTargetSelection) => void
  /** value 換算的結果（resolveVerifyTarget） */
  resolved: ResolvedTarget
}

export function SimVerifyTargetPicker({ catalog, value, onChange, resolved }: Props) {
  const manual = value.mode === 'manual'
  return (
    <SimTargetPicker
      catalog={catalog}
      value={{ ...value, mode: value.mode === 'manual' ? 'raid' : value.mode }}
      onChange={(next) => onChange({ ...value, ...next })}
      reason={resolved.reason}
      detail={resolved.target && <span className="text-text-dim font-mono text-[11px]">{targetIdText(resolved.target)}</span>}
      extraMode={{
        label: '手動填遊戲 ID',
        active: manual,
        onSelect: () => onChange({ ...value, mode: 'manual' }),
        fields: (
          <div className="flex flex-wrap gap-2">
            {MANUAL_FIELDS.map((f) => (
              <label key={f.key} className="flex items-center gap-1 text-[12px] text-text-secondary">
                {f.label}
                <input
                  type="number"
                  value={value.manual?.[f.key] ?? ''}
                  onChange={(e) => {
                    const next = { ...value.manual }
                    const n = e.target.value === '' ? undefined : Number(e.target.value)
                    if (n === undefined || !Number.isFinite(n)) delete next[f.key]
                    else next[f.key] = n
                    onChange({ ...value, manual: next })
                  }}
                  className="w-24 px-1.5 py-0.5 rounded border border-border bg-bg-dark text-text-primary text-[12px]"
                />
              </label>
            ))}
          </div>
        ),
      }}
    />
  )
}
