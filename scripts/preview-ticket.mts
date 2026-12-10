// Renders bar tickets from lib/print-ticket.ts into data-export/ticket-preview.html
// Run: node --experimental-strip-types --no-warnings scripts/preview-ticket.mts
import { writeFileSync, mkdirSync } from 'node:fs'
import { buildTicketLines, COLS } from '../lib/print-ticket.ts'

const at = '2026-12-10T14:41:00'
const items = [
  { menuItemId: 'a', displayName: 'Matcha Latte', price: 0, quantity: 2 },
  { menuItemId: 'b', displayName: 'Latte', temperature: 'iced' as const, price: 0, quantity: 1 },
  { menuItemId: 'c', displayName: 'Americano', temperature: 'hot' as const, price: 0, quantity: 1 },
]
const samples = [
  ['Short name', { id: 'N-0031', orderNumber: 31, customerName: 'Aina', items }],
  ['Long name wraps', { id: 'N-0033', orderNumber: 33, customerName: 'Muhammad Amirul', items: items.slice(0, 2) }],
  ['No name entered', { id: 'N-0034', orderNumber: 34, items: items.slice(1) }],
  ['With milk and sweetness', { id: 'N-0035', orderNumber: 35, customerName: 'Aina', items: [
    { menuItemId: 'g', displayName: 'Matcha Latte', temperature: 'iced' as const, price: 0, quantity: 1, options: ['Oat milk', 'Less sweet'] },
    { menuItemId: 'h', displayName: 'Latte', temperature: 'hot' as const, price: 0, quantity: 2, options: ['Fresh milk', 'No sweetener'] },
    { menuItemId: 'i', displayName: 'Americano', temperature: 'iced' as const, price: 0, quantity: 1 },
  ] }],
  ['Your test order', { id: 'N-0006', orderNumber: 6, customerName: 'Thea', items: [
    { menuItemId: 'd', displayName: 'Iced Matcha (no milk)', price: 0, quantity: 1 },
    { menuItemId: 'e', displayName: 'Coconut Matcha Cloud', price: 0, quantity: 4 },
    { menuItemId: 'f', displayName: 'Strawberry Oatmilk', price: 0, quantity: 1 },
  ] }],
] as const

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const scale = { normal: [1, 1], tall: [1, 2], big: [2, 2], huge: [3, 3] } as const
const CW = 9 // px per character at normal size

const tickets = samples.map(([label, o]) => {
  const rows = buildTicketLines({ subtotal: 0, total: 0, timestamp: at, ...o }).map(l => {
    const [mx, my] = scale[l.size ?? 'normal']
    const [fx, fy] = l.font === 'B' ? [9 / 12, 17 / 24] : [1, 1] // Font B is 9x17 dots vs 12x24
    const sx = mx * fx, sy = my * fy
    return `<div class="row ${l.align === 'center' ? 'c' : ''}" style="height:${Math.round(20 * sy)}px;font-weight:${l.bold ? 700 : 400}"><span style="transform:scale(${sx},${sy})">${esc(l.text) || '&nbsp;'}</span></div>`
  }).join('')
  return `<figure><figcaption>${label}</figcaption><div class="paper">${rows}</div></figure>`
}).join('')

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>nokonoko bar ticket preview</title><style>
body{margin:0;background:#ece8e1;font-family:-apple-system,system-ui,sans-serif;padding:32px 16px}
h1{font-size:18px;font-weight:600;text-align:center;color:#1A28FF;margin:0 0 4px}
p{text-align:center;color:#666;font-size:13px;margin:0 0 28px}
main{display:flex;flex-wrap:wrap;gap:32px;justify-content:center;align-items:flex-start}
figure{margin:0}figcaption{text-align:center;font-size:13px;color:#555;margin-bottom:8px}
.paper{background:#fff;width:${COLS * CW}px;padding:18px 14px 56px;box-shadow:0 1px 3px rgba(0,0,0,.12)}
.row{font:15px/20px ui-monospace,Menlo,monospace;letter-spacing:${CW - 9}px;color:#111;white-space:pre}
.row span{display:inline-block;transform-origin:left top}.row.c{text-align:center}.row.c span{transform-origin:center top}
</style></head><body><h1>Bar ticket preview · 58 mm</h1><p>Rendered from the POS printing code. Letter shapes on paper follow the printer's own font.</p><main>${tickets}</main></body></html>`

mkdirSync('data-export', { recursive: true })
writeFileSync('data-export/ticket-preview.html', html)
console.log('wrote data-export/ticket-preview.html')
