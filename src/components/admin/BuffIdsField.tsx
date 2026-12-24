// ── 「會賦予哪些 BUFF」欄位（buffIds）────────────────────────────────────────────
// 用搜尋挑選而不是手打：指錯的 id 在前台沒有任何症狀，2026-12-23 就清掉 323 個全部指不到的舊值。
// 既有的壞值照樣列出並標紅，由人移除，不會自動消失。

import { useEffect, useMemo, useState } from 'react'
import type { GameBuff } from '../../types'
import { useGameData } from '../../contexts/GameDataContext'
import { buffRefIssue, formatBuffRef, parseBuffRef, type BuffRefIssue } from '../../utils/buffRef'

const MAX_RESULTS = 12

const ISSUE_TEXT: Record<BuffRefIssue, string> = {
  missing: '找不到這份 BUFF',
  noLevel: '這份 BUFF 沒有這一級',
  needLevel: '請選等級',
}

const levelLabel = (buff: GameBuff, level: number) =>
  buff.levels?.find((l) => l.level === level)?.name || `Lv${level}`

export function BuffIdsField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string[] | undefined
  /** 清空時回傳 undefined，Firestore 不存空欄位 */
  onChange: (next: string[] | undefined) => void
}) {
  const { buffs, loadedKeys, ensureLoaded } = useGameData()
  const [query, setQuery] = useState('')
  useEffect(() => { void ensureLoaded(['buffs']) }, [ensureLoaded])

  const entries = value ?? []
  const ready = loadedKeys.has('buffs')
  const commit = (next: string[]) => onChange(next.length ? [...new Set(next)] : undefined)

  const q = query.trim().toLowerCase()
  const matches = useMemo(
    () => (q ? buffs.filter((b) => b.name.toLowerCase().includes(q) || b.id.toLowerCase().includes(q)) : []),
    [buffs, q],
  )

  // 分級 BUFF 刻意不預選等級：先標紅「請選等級」，否則忘了改就會默默存成 Lv1
  function add(buff: GameBuff) {
    commit([...entries, buff.id])
    setQuery('')
  }

  return (
    <div>
      <span className="text-xs text-text-dim mb-1 block">{label}</span>

      {entries.length > 0 && (
        <ul className="space-y-1.5 mb-2">
          {entries.map((raw, i) => {
            const { buffId, level } = parseBuffRef(raw)
            const buff = buffs.find((b) => b.id === buffId)
            const issue = ready ? buffRefIssue(raw, buffs) : null
            return (
              <li key={`${raw}-${i}`} className="flex flex-wrap items-center gap-2 px-2.5 py-1.5 bg-bg-dark border border-border/60 rounded-lg">
                <span className="text-sm text-text-primary">{buff?.name ?? raw}</span>
                <span className="text-[12px] text-text-dim break-all">{buffId}</span>
                {issue && <span className="text-[12px] text-accent-red">⚠ {ISSUE_TEXT[issue]}</span>}
                <div className="ml-auto flex items-center gap-2">
                  {!!buff?.levels?.length && (
                    <select
                      aria-label={`${buff.name} 的等級`}
                      value={level ?? ''}
                      onChange={(e) => commit(entries.map((x, j) => (j === i ? formatBuffRef(buffId, Number(e.target.value)) : x)))}
                      className="px-2 py-1 rounded bg-bg-card border border-border text-text-primary text-[13px]"
                    >
                      {issue && <option value={level ?? ''} disabled>選等級</option>}
                      {buff.levels.map((l) => <option key={l.level} value={l.level}>{levelLabel(buff, l.level)}</option>)}
                    </select>
                  )}
                  <button
                    type="button"
                    aria-label={`移除 ${buff?.name ?? raw}`}
                    onClick={() => commit(entries.filter((_, j) => j !== i))}
                    className="text-[13px] px-1.5 py-0.5 text-accent-red border border-accent-red/30 rounded hover:bg-accent-red/10"
                  >
                    ✕
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          if (matches.length === 1) add(matches[0])
        }}
        aria-label={`${label}：搜尋要加入的 BUFF`}
        placeholder={ready ? '搜尋 BUFF 名稱加入' : 'BUFF 清單載入中…'}
        disabled={!ready}
        className="input-field disabled:opacity-50"
      />
      {q && (
        <div className="flex flex-wrap gap-1.5 mt-1.5">
          {matches.slice(0, MAX_RESULTS).map((b) => (
            <button
              key={b.id}
              type="button"
              title={b.id}
              onClick={() => add(b)}
              className="text-[13px] px-2 py-1 rounded border border-border text-text-secondary hover:border-accent-cyan hover:text-accent-cyan"
            >
              + {b.name}
              {matches.some((m) => m.id !== b.id && m.name === b.name) && <span className="ml-1 text-text-dim">{b.id}</span>}
            </button>
          ))}
          {matches.length === 0 && <p className="text-[12px] text-text-dim">沒有符合的 BUFF，請先到 BUFF 管理建檔。</p>}
          {matches.length > MAX_RESULTS && <p className="text-[12px] text-text-dim self-center">還有 {matches.length - MAX_RESULTS} 個，請再多打幾個字</p>}
        </div>
      )}
    </div>
  )
}
