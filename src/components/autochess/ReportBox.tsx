import { useState } from 'react'
import { DISCORD_URL, LINE_URL } from '../../data/communityLinks'

/** 回報推演和實際不符（PLAN-071 C）：複製帶陣型連結的範本，貼到社群。 */
export function ReportBox({ link }: { link: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle')
  const text = `【爭鋒戰局推演回報】\n陣型：${link}\n第幾回合、哪一台：\n推演說打誰：\n實際打了誰：\n評估勝率幾成、實際輸贏：`
  const copy = () => navigator.clipboard.writeText(text).then(() => setState('copied'), () => setState('manual'))
  return (
    <details className="mt-4 rounded-lg border border-border bg-bg-card px-3 py-2 text-[13px]">
      <summary className="cursor-pointer font-bold">和實際打的不一樣？回報給我們</summary>
      <p className="mt-2 leading-relaxed text-text-secondary">推演本來就只是粗略估計，有落差很正常。複製下面的範本，填好後貼到社群，附上戰鬥截圖更好。</p>
      <pre className="mt-2 overflow-x-auto rounded border border-border-subtle bg-bg-dark p-2 text-[12px] leading-relaxed whitespace-pre-wrap break-all">{text}</pre>
      <div className="mt-2 mb-1 flex flex-wrap items-center gap-2">
        <button type="button" onClick={copy} className="cursor-pointer rounded border border-accent-orange px-3 py-1.5 text-accent-orange hover:bg-accent-orange/15">{state === 'copied' ? '已複製' : '複製範本'}</button>
        <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className="rounded border border-border px-3 py-1.5 text-text-primary no-underline hover:border-border-accent">Discord 社群</a>
        <a href={LINE_URL} target="_blank" rel="noopener noreferrer" className="rounded border border-border px-3 py-1.5 text-text-primary no-underline hover:border-border-accent">LINE 社群</a>
        {state === 'manual' && <span className="text-text-secondary">瀏覽器不允許自動複製，請手動選取上面的文字。</span>}
      </div>
    </details>
  )
}
