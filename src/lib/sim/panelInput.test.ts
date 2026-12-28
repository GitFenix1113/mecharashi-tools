import { test } from 'node:test'
import assert from 'node:assert/strict'
import { panelOverridesOf, panelValue } from './panelInput.ts'

test('panelValue：空白不送，不是 0 以上的數字算填錯', () => {
  assert.deepEqual([panelValue(''), panelValue(undefined), panelValue('  ')], [null, null, null])
  assert.deepEqual([panelValue('0'), panelValue(' 1469 '), panelValue('12.5')], [0, 1469, 12.5])
  assert.deepEqual([panelValue('-1'), panelValue('abc'), panelValue('1,469')], [undefined, undefined, undefined])
})

test('panelOverridesOf：只送填對的；武器已經不在配裝裡、認不得的鍵都不送', () => {
  const input = { shooting: '1469', melee: '', tactics: 'x', 'weaponAttack:m-rs': '5200', 'weaponHit:m-ls': '300', bogus: '1' }
  assert.deepEqual(panelOverridesOf(input, ['m-rs']), { shooting: 1469, 'weaponAttack:m-rs': 5200 })
  assert.equal(panelOverridesOf({ melee: '', 'weaponHit:m-ls': '300' }, ['m-rs']), undefined)
})
