import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const FACES = JSON.parse(fs.readFileSync(new URL('../data/raidBossFaces.json', import.meta.url), 'utf8')) as Record<string, string>
const GAME = new URL('../../public/images/game/', import.meta.url)

test('首領圖對照：每一位的半身像與頭部特寫都在圖庫裡', () => {
  const missing = Object.entries(FACES).flatMap(([id, face]) => ['half', 'head']
    .filter((k) => !fs.existsSync(new URL(`${face}_${k}.webp`, GAME))).map((k) => `${id} → ${face}_${k}.webp`))
  // NPC 轉正成可抽機師時，圖會從 npc/ 搬到 pilots/：重跑 import-raid-dungeons.mjs --faces 就會更新路徑
  assert.deepEqual(missing, [], '圖不見了：跑 node scripts/import-raid-dungeons.mjs --faces 更新對照檔')
})

test('首領圖對照：鍵是首領文件 id，台版已開放的第 1～19 期都有收錄', () => {
  assert.ok(Object.keys(FACES).every((id) => /^raid-\d{2,}-g\d+-b\d+$/.test(id)))
  const seasons = new Set(Object.keys(FACES).map((id) => Number(id.split('-')[1])))
  for (let seq = 1; seq <= 19; seq++) assert.ok(seasons.has(seq), `第 ${seq} 期沒有首領圖`)
})
