import type { ReactNode } from 'react'
import { cellOf, type ChessEngine } from '../../lib/autochess/engine'
import type { ChessSeason } from '../../lib/autochess/seasons'
import type { AiMode, Placement } from '../../lib/autochess/types'
import { ChessBoard } from './ChessBoard'
import { ChessFace } from './ChessArt'
import { WIN_BANDS, WIN_RUNS } from '../../lib/autochess/winRate'

// AI 規則說明（PLAN-071 B-2）。圖例的落點由規則核心當場算出，不是手畫的——規則改了，圖會跟著變。

const CICERO = 11102115
const EXAMPLE: Placement[] = ([
  ['ally', CICERO, 3, 3], ['enemy', 11101109, 2, 7], ['enemy', 11103103, 4, 7], ['enemy', 11103118, 3, 9],
] as const).map(([side, pilot, x, y], i) => ({ key: `u${i}`, side, pilot, star: 1, cell: cellOf(x, y) }))

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-2 text-[18px] font-bold">{title}</h2>
      <div className="flex flex-col gap-2 text-[14px] leading-relaxed text-text-secondary [&_b]:text-text-primary">{children}</div>
    </section>
  )
}

function Step({ no, title, children, yes }: { no: number; title: string; children: ReactNode; yes: string }) {
  return (
    <li className="relative rounded-lg border border-border bg-bg-card p-3 not-last:mb-6 not-last:after:absolute not-last:after:top-full not-last:after:left-6 not-last:after:text-[13px] not-last:after:leading-6 not-last:after:text-text-dim not-last:after:content-['↓_沒有']">
      <p className="font-bold text-text-primary"><span className="mr-2 text-accent-orange">{no}</span>{title}</p>
      <p className="mt-1 text-[13px]">{children}</p>
      <p className="mt-1 text-[13px] text-accent-cyan">有 → {yes}</p>
    </li>
  )
}

export function RulesTab({ engine, season }: { engine: ChessEngine; season: ChessSeason }) {
  const { data } = engine, { checked } = season
  const faces = (list: typeof data.units) => (
    <div className="flex flex-wrap gap-x-3 gap-y-1.5">
      {list.map((u) => <span key={u.id} className="inline-flex items-center gap-1 text-[13px] text-text-primary"><ChessFace pilot={u.id} name={u.name} cost={u.cost} className="size-7" />{u.name}</span>)}
    </div>
  )
  const ofMode = (mode: AiMode) => data.units.filter((u) => u.ai === mode)
  const speeds = [...new Set(data.units.map((u) => u.speed))].sort((a, b) => b - a)
  const nameOf = (key: string) => engine.pilots.get(EXAMPLE.find((u) => u.key === key)!.pilot)!.name
  const [free, locked] = [null, 'u1'].map((lock) => {
    const { units } = engine.start(EXAMPLE)
    units[0].lock = lock
    return engine.decide(units, units[0])
  })
  const example = (d: typeof free) => (
    <ChessBoard tokens={EXAMPLE} pilots={engine.pilots} nameOf={nameOf} impact={engine.impactCells(d)} label={`西塞羅的落點示意：打到 ${d.affected.length} 台`} className="max-w-60" />
  )

  return (
    <div className="max-w-3xl rounded-xl border border-border bg-bg-dark/85 px-4 pb-6 sm:px-6">
      <Section title="選定目標後，就打到對方倒下為止">
        <p>雙方都由同一套 AI 操作。它不看職業、也不看誰快倒了，只問：<b>這回合打得到的敵人裡，誰離我最近</b>（狙擊手是最遠）。選定之後就鎖住，直到對方倒下或打不到。</p>
        <p>地圖不大，幾乎都打得到，所以實戰裡很少換人：手上有目標的 5,009 次攻擊中，對方還活著卻換人的只有 41 次。<b>第一個被盯上的是誰，比什麼都重要。</b></p>
      </Section>

      <Section title="輪到一台機體時，AI 依序這樣判斷">
        <ol className="mt-1">
          <Step no={1} title="有隊友需要修，而且我會修？" yes="先修，就算手上有鎖定的目標也一樣。">耐久低於 65%，或有部位損毀才算需要。單體修理挑耐久比例最低的。</Step>
          <Step no={2} title="鎖定的目標還打得到？" yes="繼續打它。能不動就不動。">移動後能進射程、對方沒有隱形，就算打得到。</Step>
          <Step no={3} title="有範圍攻擊可以放？" yes="挑能打到最多台的位置，不管距離。">西塞羅、艾琳的火箭等。這一步會不會鎖定人，看落點，下面有例子。</Step>
          <Step no={4} title="單體攻擊打得到誰？" yes="挑最近（狙擊手挑最遠）的，並鎖定它。">AP 夠就先用技能，不夠用普通攻擊。</Step>
          <li className="rounded-lg border border-border bg-bg-card p-3"><p className="font-bold text-text-primary"><span className="mr-2 text-accent-orange">5</span>誰都打不到</p><p className="mt-1 text-[13px]">往最近的敵人靠近。</p></li>
        </ol>
      </Section>

      <Section title="西塞羅的火箭為什麼有時不打人多的地方">
        <p>關鍵是<b>落點那一格有沒有站人</b>。火箭打 3×3，落點可以是空格。</p>
        <div className="my-1 grid grid-cols-2 gap-3 sm:gap-4">
          <figure>
            {example(free)}
            <figcaption className="mt-2 text-[13px]"><b>沒有鎖定：</b>挑能打到最多台的落點，這裡是中間的空格，打到 {free.affected.length} 台。落在空格不會鎖定任何人，下次再重新挑。</figcaption>
          </figure>
          <figure>
            {example(locked)}
            <figcaption className="mt-2 text-[13px]"><b>已經鎖定左邊那台：</b>落點固定在它身上，只打到 {locked.affected.length} 台，旁邊人再多也不換，直到它倒下。</figcaption>
          </figure>
        </div>
        <p>所以他會突然「變笨」：某一發的落點剛好踩在敵人那格，從此就黏著那台打。實戰的 714 發裡有 194 發是這種狀態，其中 83 發本來可以打到更多台。</p>
        <p>好幾個落點一樣好時，選<b>最左邊</b>的；同一行再選<b>最下面</b>的。因此落點常常偏在一群敵人的左下角，看起來像打歪了。</p>
      </Section>

      <Section title="三種選人方式">
        <h3 className="font-bold text-text-primary">打最遠（{ofMode(2).length} 台，都是狙擊手）</h3>
        {faces(ofMode(2))}
        <h3 className="mt-2 font-bold text-text-primary">不鎖定，每次重選（只有亞瑟）</h3>
        {faces(ofMode(0))}
        <p>先看快倒下的，再挑反擊射程最長的（通常是狙擊手），最後挑剩餘耐久比例最低的。</p>
        <h3 className="mt-2 font-bold text-text-primary">打最近（其餘 {ofMode(1).length} 台）</h3>
        <p>距離用<b>移動前</b>的位置算，直的加橫的格數。一樣遠時選左邊那一行的，同一行選下面的。</p>
      </Section>

      <Section title="誰先動">
        <p>雙方混在一起排，速度高的先；同速我方先；同一方又同速，排在隊伍前面的先。「先機模組」3 人全隊速度 +1，5 人 +2。</p>
        <table className="text-[13px]">
          <tbody>
            {speeds.map((s) => (
              <tr key={s} className="border-t border-border-subtle align-top">
                <th scope="row" className="w-16 py-2 text-left whitespace-nowrap text-text-primary">速度 {s}</th>
                <td className="py-2">{faces(data.units.filter((u) => u.speed === s))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="排陣時可以怎麼利用">
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li><b>坦克要在敵人動之前就是最近的一台。</b>第一次被選中之後，敵人幾乎不會改打別人。</li>
          <li><b>狙擊手會跳過前排。</b>在更遠、但仍打得到的地方放一台耐打的當誘餌。</li>
          <li><b>我方打最近的機體擺在一起</b>，比較容易盯上同一台，自然集火。</li>
          <li><b>左右對稱時，左邊的會先被打</b>，耐打的放左邊。</li>
          <li><b>貝拉行動完，周圍 2 格沒有敵人就會隱形</b>，不能被單體攻擊選中；範圍攻擊仍打得到。</li>
          <li><b>斷手的機體放不出 AP 攻擊技能</b>，斷腿的每回合只能走 1 格。</li>
        </ul>
      </Section>

      <Section title="勝率評估是什麼意思">
        <p><b>只是評估，不是保證。</b>傷害、暴擊和敵方能力都看運氣，同一個陣型打兩次，可能一勝一敗。評估 70% 的意思是「這種局面打十次大概贏七次」，剩下三次會輸。</p>
        <p>做法是從你排的站位一路打到分出勝負，重複 {WIN_RUNS} 次。每一次都讓雙方強弱隨機差一點，敵方也加上後段關卡的平均加成。</p>
        {checked ? (
          <>
            <table className="text-[13px]">
              <thead><tr className="text-left"><th scope="col" className="py-1.5 pr-3">評估</th><th scope="col" className="py-1.5 pr-3">實戰場數</th><th scope="col" className="py-1.5">實際贏了</th></tr></thead>
              <tbody>
                {checked.winRate.map(({ battles, won }, i) => (
                  <tr key={WIN_BANDS[i].min} className="border-t border-border-subtle text-text-primary">
                    <th scope="row" className="py-1.5 pr-3 text-left font-normal">{i ? `${WIN_BANDS[i].min || 5}～${WIN_BANDS[i - 1].min - 5}%` : `${WIN_BANDS[i].min}% 以上`}・{WIN_BANDS[i].label}</th>
                    <td className="py-1.5 pr-3">{battles} 場</td>
                    <td className="py-1.5">{won} 場（{Math.round((won / battles) * 100)}%）</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>這些場次也用來校正算法，而且幾乎都來自同一個帳號，換成別的陣容可能沒這麼準。打到一半返回重打的算沒有贏；前兩回合就返回的看不出勝負，不列入。</p>
          </>
        ) : <p>{season.name}還沒有和實戰的勝負核對過。</p>}
      </Section>

      <Section title="有多準，哪些還不確定">
        {checked ? (
          <p>拿 {checked.battles} 場實戰的 {checked.actions.toLocaleString('en-US')} 次出手核對，單看「這一下打誰」有 {checked.single}% 正確。只給開場站位往後推，第 1 回合約 {checked.turns[0]}%，第 2 回合約 {checked.turns[1]}%，因為傷害有隨機，倒下的人不同，局面就分岔了。</p>
        ) : (
          <p><b>{season.name}還沒有和實戰核對過。</b>選人的規則沿用前一屆確認過的，新機師與新羈絆的部分可能不準，歡迎回報。</p>
        )}
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>誰會倒下是粗略估的：有算羈絆的耐久、護盾、增傷與減傷，但不分招式，也沒算多數被動。有些羈絆沒有算進去，排陣頁的「已啟動的羈絆」會標明。</li>
          {season.gaps.map((gap) => <li key={gap}>{gap}</li>)}
          {checked && <li>核對用的實戰幾乎都來自同一個帳號，我方陣容偏固定幾套。</li>}
        </ul>
      </Section>
    </div>
  )
}
