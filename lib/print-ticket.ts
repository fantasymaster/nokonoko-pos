// Kitchen/bar ticket for 58 mm ESC/POS thermal printers (e.g. POS-5810DD).
// No prices: just who it's for and what to make.

import type { CompletedOrder } from './pos-types'

// The POS-5810DD clips the 32nd character, so stay inside 30.
export const COLS = 30 // characters per line at normal width on 58 mm paper

export type LineSize = 'normal' | 'tall' | 'big' | 'huge' // big = 2x width + height, huge = 3x
// Font A is 12 dots wide; Font B is the printer's smaller 9-dot font.
export type Font = 'A' | 'B'
export interface TicketLine {
  text: string
  size?: LineSize
  font?: Font
  bold?: boolean
  align?: 'left' | 'center'
}

const LINE_DOTS = COLS * 12
const MULT: Record<LineSize, number> = { normal: 1, tall: 1, big: 2, huge: 3 }
export const colsFor = (size: LineSize = 'normal', font: Font = 'A') =>
  Math.floor(LINE_DOTS / ((font === 'B' ? 9 : 12) * MULT[size]))

/** Printers here only know plain ASCII; map common symbols and drop the rest. */
export function toAscii(s: string): string {
  return s
    .replace(/[·•]/g, '-')
    .replace(/×/g, 'x')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/™/g, '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Word-wrap to `width`, breaking long words if they must. */
export function wrap(text: string, width: number): string[] {
  const out: string[] = []
  let line = ''
  for (let word of text.split(' ').filter(Boolean)) {
    while (word.length > width) {
      if (line) { out.push(line); line = '' }
      out.push(word.slice(0, width))
      word = word.slice(width)
    }
    if (!word) continue
    if (!line) line = word
    else if (line.length + 1 + word.length <= width) line += ' ' + word
    else { out.push(line); line = word }
  }
  if (line) out.push(line)
  return out.length ? out : ['']
}

const leftRight = (l: string, r: string, width = COLS) =>
  l + ' '.repeat(Math.max(1, width - l.length - r.length)) + r

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Thu 10 Dec 2:41pm" in the device's local time. */
export function ticketTime(iso: string): string {
  const d = new Date(iso)
  const h = d.getHours()
  const h12 = h % 12 === 0 ? 12 : h % 12
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${h12}:${mm}${h < 12 ? 'am' : 'pm'}`
}

export function buildTicketLines(order: CompletedOrder): TicketLine[] {
  const lines: TicketLine[] = []
  const dash = '-'.repeat(COLS)
  const id = toAscii(order.id)
  const when = ticketTime(order.timestamp)

  // Order number large so it can be matched to the order at a glance.
  lines.push({ text: id, size: id.length <= colsFor('big') ? 'big' : 'normal', bold: true }, { text: when })

  // The name is the headline; with no name, the order number is.
  const name = toAscii(order.customerName ?? '').toUpperCase()
  const headline = name || `#${order.orderNumber}`
  lines.push({ text: '' })
  // Triple size fits 10 characters a line; a longer single word drops to double size.
  const size: LineSize = headline.split(' ').every(w => w.length <= colsFor('huge')) ? 'huge' : 'big'
  for (const l of wrap(headline, colsFor(size))) lines.push({ text: l, size, bold: true, align: 'center' })
  lines.push({ text: '' }, { text: dash })

  // Items: the small font at double size keeps regular proportions, a bit smaller than Font A.
  const itemSize: LineSize = 'big'
  const itemFont: Font = 'B'
  const itemCols = colsFor(itemSize, itemFont)
  for (const item of order.items) {
    const qty = `${item.quantity}x `
    const tag = item.temperature ? `[${item.temperature.toUpperCase()}]` : ''
    const body = wrap(toAscii(item.displayName), itemCols - qty.length)
    const rows = body.map((b, i) => (i === 0 ? qty : ' '.repeat(qty.length)) + b)
    if (tag) {
      const last = rows.length - 1
      if (rows[last].length + 1 + tag.length <= itemCols) rows[last] = leftRight(rows[last], tag, itemCols)
      else rows.push(leftRight('', tag, itemCols))
    }
    for (const r of rows) lines.push({ text: r, size: itemSize, font: itemFont, bold: true })
    // Milk / sweetness under the drink, indented to line up with its name
    if (item.options?.length) {
      const indent = ' '.repeat(qty.length)
      for (const l of wrap(toAscii(item.options.join(', ')), COLS - indent.length)) lines.push({ text: indent + l, bold: true })
    }
  }

  const count = order.items.reduce((s, i) => s + i.quantity, 0)
  lines.push({ text: dash })
  const items = `${count} item${count === 1 ? '' : 's'}`
  lines.push({ text: order.orderNumber > 0 ? leftRight(items, `#${order.orderNumber}`) : items })
  return lines
}

const ESC = 0x1b
const GS = 0x1d
const SIZE_BYTE: Record<LineSize, number> = { normal: 0x00, tall: 0x01, big: 0x11, huge: 0x22 }

/** ESC/POS bytes for the ticket, ending with paper feed so it can be torn off. */
export function encodeTicket(lines: TicketLine[]): Uint8Array {
  const bytes: number[] = [ESC, 0x40] // initialise
  for (const line of lines) {
    bytes.push(ESC, 0x4d, line.font === 'B' ? 1 : 0)
    bytes.push(ESC, 0x61, line.align === 'center' ? 1 : 0)
    bytes.push(ESC, 0x45, line.bold ? 1 : 0)
    bytes.push(GS, 0x21, SIZE_BYTE[line.size ?? 'normal'])
    for (const ch of line.text) bytes.push(ch.charCodeAt(0) & 0x7f)
    bytes.push(0x0a)
  }
  bytes.push(GS, 0x21, 0, ESC, 0x45, 0, ESC, 0x61, 0, ESC, 0x4d, 0)
  bytes.push(ESC, 0x64, 4) // feed 4 lines
  return new Uint8Array(bytes)
}

export const sampleOrder = (): CompletedOrder => ({
  id: 'TEST',
  orderNumber: 0,
  customerName: 'Printer test',
  items: [
    { menuItemId: 't1', displayName: 'Matcha Latte', price: 0, quantity: 2 },
    { menuItemId: 't2', displayName: 'Latte', temperature: 'iced', price: 0, quantity: 1 },
    { menuItemId: 't3', displayName: 'Americano', temperature: 'hot', price: 0, quantity: 1 },
  ],
  subtotal: 0,
  total: 0,
  timestamp: new Date().toISOString(),
})
