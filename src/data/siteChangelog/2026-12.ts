import type { ChangelogMonth } from './types'

const dec2026: ChangelogMonth = {
  month: '2026-12',
  entries: [
    { date: '2026-12-24', type: 'feat', summary: '後台「用戶管理」（管理員限定）可以用 Email 或顯示名稱的一部分找人。' },
    { date: '2026-12-23', type: 'feat', summary: '後台「傷害模擬驗證台」（管理員限定）的目標新增「<b>訓練木樁</b>」：'
      + '可直接拿「實彈訓練」的木樁對帳，不必占用武裝討伐每週的關卡名額。' },
    { date: '2026-12-04', type: 'feat', summary: '機師故事館補上「<b>艾蔻</b>」的四篇軼聞（隊內通知一～三、秘密記錄）、評語與扉頁簡介；'
      + '內容依陸版資料建檔，譯文為暫譯，台版上線後再改成官方用語。艾蔻與蝕刃·奧菲利亞也補上英文名。' },
  ],
}

export default dec2026
