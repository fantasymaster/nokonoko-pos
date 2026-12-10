import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildTicketLines, encodeTicket, toAscii, wrap, colsFor, ticketTime } from '../lib/print-ticket.ts'

const base = {
  id: 'N-0031', orderNumber: 31, subtotal: 59, total: 59,
  timestamp: '2026-12-10T14:41:00',
  items: [
    { menuItemId: 'a', displayName: 'Matcha Latte', price: 15, quantity: 2 },
    { menuItemId: 'b', displayName: 'Latte', temperature: 'iced' as const, price: 14, quantity: 1 },
    { menuItemId: 'c', displayName: 'Coconut Matcha Cloud Extra Long Name Here', temperature: 'hot' as const, price: 17, quantity: 1 },
  ],
}


test('every line fits the paper', () => {
  for (const order of [{ ...base, customerName: 'Nurul Aina binti Abdullah' }, base, { ...base, id: 'NOKO-261003-6DNQ', customerName: 'Web · Self Pick-up' }]) {
    for (const l of buildTicketLines(order)) assert.ok(l.text.length <= colsFor(l.size, l.font), `too wide: "${l.text}"`)
  }
})

test('name is the big headline; no prices', () => {
  const lines = buildTicketLines({ ...base, customerName: 'Aina' })
  const big = lines.filter(l => l.size === 'huge').map(l => l.text)
  assert.deepEqual(big, ['AINA'])
  assert.ok(!lines.some(l => /RM/.test(l.text)))
  assert.deepEqual([lines[0].text, lines[0].size, lines[1].text], ['N-0031', 'big', ticketTime(base.timestamp)])
})

test('falls back to order number without a name', () => {
  const big = buildTicketLines(base).filter(l => l.size === 'huge').map(l => l.text)
  assert.deepEqual(big, ['#31'])
})

test('long names wrap at triple size; an over-long word drops to double', () => {
  const two = buildTicketLines({ ...base, customerName: 'Muhammad Amirul' }).filter(l => l.size === 'huge').map(l => l.text)
  assert.deepEqual(two, ['MUHAMMAD', 'AMIRUL'])
  const long = buildTicketLines({ ...base, customerName: 'Christopher' }).filter(l => l.size === 'big' && l.align === 'center').map(l => l.text)
  assert.deepEqual(long, ['CHRISTOPHER'])
})

test('huge size byte is 3x width and height', () => {
  const bytes = [...encodeTicket([{ text: 'A', size: 'huge' }])]
  const i = bytes.findIndex((b, j) => b === 0x1d && bytes[j + 1] === 0x21)
  assert.equal(bytes[i + 2], 0x22)
})

test('temperature tags and item count', () => {
  const texts = buildTicketLines(base).map(l => l.text)
  assert.ok(texts.some(t => t.startsWith('1x Latte') && t.endsWith('[ICED]')))
  assert.ok(buildTicketLines(base).filter(l => /^\d+x /.test(l.text)).every(l => l.font === 'B' && l.size === 'big'))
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

test('choices print under the drink', () => {
  const lines = buildTicketLines({ ...base, items: [{ menuItemId: 'm', displayName: 'Matcha Latte', temperature: 'iced' as const, price: 17, quantity: 1, options: ['Oat milk', 'Less sweet'] }] })
  const i = lines.findIndex(l => l.text.startsWith('1x Matcha Latte'))
  const j = lines.findIndex(l => l.text === '   Oat milk, Less sweet')
  assert.ok(i >= 0 && j > i && j <= i + 2, 'options follow the drink and its tag')
  for (const l of lines) assert.ok(l.text.length <= colsFor(l.size, l.font))
})
