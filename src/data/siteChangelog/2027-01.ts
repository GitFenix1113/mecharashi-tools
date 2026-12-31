import type { ChangelogMonth } from './types'

const jan2027: ChangelogMonth = {
  month: '2027-01',
  entries: [
    { date: '2027-01-01', type: 'fix', summary: '配裝模擬器的傷害模式（開發中，管理員限定）<b>戰況欄補上原本沒列出來、卻會影響傷害的條件</b>，'
      + '「疊滿」也跟著算進去，例如弗雷姬塔的三種輪舞、卡夏的蓄勢（計算服務更新後才會生效）。' },
  ],
}

export default jan2027
