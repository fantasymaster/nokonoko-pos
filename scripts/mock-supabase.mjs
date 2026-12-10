// Minimal PostgREST stand-in for testing noko-pos sync (never the real DB).
// Run: node scripts/mock-supabase.mjs, then start the app with
// NEXT_PUBLIC_SUPABASE_URL=http://localhost:54329. Keeps tables in scripts/mock-db.json,
// logs every write, exposes GET /__state for assertions.
import http from 'node:http'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
const FILE = new URL('./mock-db.json', import.meta.url)

const db = {
  orders: [
    { id: 'N-0001', order_number: 1, customer_name: null, subtotal: 28, total: 28, timestamp: '2026-09-01T10:00:00+00:00' },
    { id: 'NOKO-260913-KM4Y', order_number: 22, customer_name: 'Web · Self Pick-up', subtotal: 48, total: 48, timestamp: '2026-09-12T17:59:43.449+00:00' },
  ],
  order_items: [
    { order_id: 'N-0001', menu_item_id: 'matcha-latte', display_name: 'Matcha Latte', temperature: 'iced', price: 14, quantity: 2 },
    { order_id: 'NOKO-260913-KM4Y', menu_item_id: 'americano', display_name: 'Iced Americano', temperature: 'iced', price: 9, quantity: 1 },
    { order_id: 'NOKO-260913-KM4Y', menu_item_id: 'matcha-strawberry', display_name: 'Strawberry Matcha', temperature: null, price: 39, quantity: 1 },
  ],
  menu_items: [],
}
const log = []
if (existsSync(FILE)) Object.assign(db, JSON.parse(readFileSync(FILE, 'utf8')))
const save = () => writeFileSync(FILE, JSON.stringify(db))

function filters(sp) {
  const f = []
  for (const [k, v] of sp) {
    if (['select', 'order', 'on_conflict', 'columns', 'limit'].includes(k)) continue
    const m = v.match(/^(eq|in)\.(.*)$/)
    if (!m) continue
    const vals = m[1] === 'in' ? m[2].replace(/^\(|\)$/g, '').split(',').map(s => s.replace(/^"|"$/g, '')) : [m[2]]
    f.push(row => vals.some(x => k === 'timestamp' ? new Date(row[k]).getTime() === new Date(x).getTime() : String(row[k]) === x))
  }
  return row => f.every(fn => fn(row))
}

http.createServer(async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': '*' }
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/__state') { res.writeHead(200, { ...cors, 'content-type': 'application/json' }); return res.end(JSON.stringify({ db, log }, null, 1)) }
  const table = url.pathname.replace('/rest/v1/', '')
  if (!db[table]) { res.writeHead(404, cors); return res.end('{}') }
  if (req.method !== 'GET') res.on('finish', save)
  let body = ''
  for await (const c of req) body += c
  const json = body ? JSON.parse(body) : null
  const match = filters(url.searchParams)
  const send = (data, code = 200) => { res.writeHead(code, { ...cors, 'content-type': 'application/json' }); res.end(JSON.stringify(data)) }

  if (req.method === 'GET') {
    let rows = db[table].filter(match)
    if (table === 'orders') rows = rows.map(o => ({ ...o, order_items: db.order_items.filter(i => i.order_id === o.id) }))
    return send(rows)
  }
  if (req.method === 'POST') {
    const rows = Array.isArray(json) ? json : [json]
    const upsert = (req.headers.prefer || '').includes('merge-duplicates')
    for (const r of rows) {
      const i = table === 'order_items' ? -1 : db[table].findIndex(x => x.id === r.id)
      if (i >= 0 && !upsert) { log.push({ op: 'insert-conflict', table, id: r.id }); return send({ message: 'duplicate key', code: '23505' }, 409) }
      if (i >= 0) db[table][i] = { ...db[table][i], ...r }; else db[table].push(r)
      log.push({ op: upsert ? 'upsert' : 'insert', table, id: r.id ?? r.order_id })
    }
    return send((req.headers.prefer || '').includes('return=representation') ? rows : null, 201)
  }
  if (req.method === 'PATCH') {
    db[table].filter(match).forEach(r => Object.assign(r, json)); log.push({ op: 'update', table, q: url.search })
    return send(null, 204)
  }
  if (req.method === 'DELETE') {
    const gone = db[table].filter(match)
    db[table] = db[table].filter(r => !match(r))
    if (table === 'orders') db.order_items = db.order_items.filter(i => !gone.some(g => g.id === i.order_id))
    log.push({ op: 'delete', table, q: decodeURIComponent(url.search), removed: gone.length })
    return send((req.headers.prefer || '').includes('return=representation') ? gone : null, 200)
  }
  send({}, 405)
}).listen(54329, () => console.log('mock supabase on :54329'))
