import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildTicketLines, encodeTicket, toAscii, wrap, COLS, ticketTime } from '../lib/print-ticket.ts'

const base = {
  id: 'N-0031', orderNumber: 31, subtotal: 59, total: 59,
  timestamp: '2026-12-10T14:41:00',
  items: [
    { menuItemId: 'a', displayName: 'Matcha Latte', price: 15, quantity: 2 },
    { menuItemId: 'b', displayName: 'Latte', temperature: 'iced' as const, price: 14, quantity: 1 },
    { menuItemId: 'c', displayName: 'Coconut Matcha Cloud Extra Long Name Here', temperature: 'hot' as const, price: 17, quantity: 1 },
  ],
}

const widthOf = (size?: string) => (size === 'big' ? COLS / 2 : COLS)

test('every line fits the paper', () => {
  for (const order of [{ ...base, customerName: 'Nurul Aina binti Abdullah' }, base, { ...base, id: 'NOKO-261003-6DNQ', customerName: 'Web · Self Pick-up' }]) {
    for (const l of buildTicketLines(order)) assert.ok(l.text.length <= widthOf(l.size), `too wide: "${l.text}"`)
  }
})

test('name is the big headline; no prices', () => {
  const lines = buildTicketLines({ ...base, customerName: 'Aina' })
  const big = lines.filter(l => l.size === 'big').map(l => l.text)
  assert.deepEqual(big, ['AINA'])
  assert.ok(!lines.some(l => /RM/.test(l.text)))
  assert.equal(lines[0].text, 'N-0031'.padEnd(COLS - ticketTime(base.timestamp).length) + ticketTime(base.timestamp))
})

test('falls back to order number without a name', () => {
  const big = buildTicketLines(base).filter(l => l.size === 'big').map(l => l.text)
  assert.deepEqual(big, ['#31'])
})

test('temperature tags and item count', () => {
  const texts = buildTicketLines(base).map(l => l.text)
  assert.ok(texts.some(t => t.startsWith('1x Latte') && t.endsWith('[ICED]')))
  assert.ok(texts.some(t => t.endsWith('[HOT]')))
  assert.ok(texts.at(-1)!.startsWith('4 items') && texts.at(-1)!.endsWith('#31'))
})

test('ascii only output', () => {
  assert.equal(toAscii('Café · Iced™'), 'Cafe - Iced')
  const bytes = encodeTicket(buildTicketLines({ ...base, customerName: '王小明 Ali' }))
  assert.ok(bytes.every(b => b < 0x80))
  assert.deepEqual([...bytes.slice(0, 2)], [0x1b, 0x40])
  assert.deepEqual([...bytes.slice(-3)], [0x1b, 0x64, 4])
})

test('wrap', () => {
  assert.deepEqual(wrap('aa bb cc', 5), ['aa bb', 'cc'])
  assert.deepEqual(wrap('abcdefgh', 3), ['abc', 'def', 'gh'])
})
