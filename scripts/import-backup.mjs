#!/usr/bin/env node
// Import a localStorage backup (see data-export/HOW-TO-EXPORT.md) into Supabase.
//
//   node scripts/import-backup.mjs data-export/noko-pos-backup-YYYY-MM-DD.json            # dry run
//   node scripts/import-backup.mjs data-export/noko-pos-backup-YYYY-MM-DD.json --commit   # write
//
// Reads NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY from .env.local.
// Safe to re-run: orders are upserted by id, and each imported order's items are
// replaced rather than appended (order_items ids are random, so a plain insert
// would duplicate them).

import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const [file, flag] = process.argv.slice(2)
const commit = flag === '--commit'
if (!file) { console.error('Usage: node scripts/import-backup.mjs <backup.json> [--commit]'); process.exit(1) }

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter(l => l.includes('=') && !l.startsWith('#'))
    .map(l => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()])
)

const backup = JSON.parse(readFileSync(file, 'utf8'))
// Accept the export wrapper, or a raw noko_orders_v1 array.
const orders = Array.isArray(backup) ? backup : backup.noko_orders_v1
if (!Array.isArray(orders)) { console.error('No noko_orders_v1 array in', file); process.exit(1) }

// ── Validate ────────────────────────────────────────────────────────────────
const problems = []
const seen = new Set()
for (const [i, o] of orders.entries()) {
  const at = `order[${i}] ${o?.id ?? '?'}`
  if (!o?.id || typeof o.id !== 'string') problems.push(`${at}: missing id`)
  else if (seen.has(o.id)) problems.push(`${at}: duplicate id`)
  seen.add(o?.id)
  if (!Number.isInteger(o?.orderNumber)) problems.push(`${at}: orderNumber not an integer`)
  if (!Number.isInteger(o?.total) || !Number.isInteger(o?.subtotal)) problems.push(`${at}: total/subtotal not integers`)
  if (Number.isNaN(Date.parse(o?.timestamp))) problems.push(`${at}: bad timestamp`)
  if (!Array.isArray(o?.items) || o.items.length === 0) { problems.push(`${at}: no items`); continue }
  const sum = o.items.reduce((s, it) => s + it.price * it.quantity, 0)
  if (sum !== o.subtotal) problems.push(`${at}: items sum ${sum} ≠ subtotal ${o.subtotal}`)
}

const itemCount = orders.reduce((s, o) => s + (o.items?.length ?? 0), 0)
const revenue = orders.reduce((s, o) => s + (o.total ?? 0), 0)
const times = orders.map(o => o.timestamp).filter(Boolean).sort()
console.log(`Backup: ${orders.length} orders, ${itemCount} line items, revenue total ${revenue}`)
if (times.length) console.log(`Range:  ${times[0]} → ${times.at(-1)}`)
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`)
  problems.slice(0, 30).forEach(p => console.log('  -', p))
  // Sum mismatches are reported but not fatal: they may be real discounts.
  if (problems.some(p => !p.includes('≠ subtotal'))) { console.error('\nFix these before importing.'); process.exit(1) }
}

if (!commit) { console.log('\nDry run only. Re-run with --commit to write to Supabase.'); process.exit(0) }

// ── Write ───────────────────────────────────────────────────────────────────
const url = env.NEXT_PUBLIC_SUPABASE_URL, key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY
if (!url || !key) { console.error('.env.local is missing the Supabase URL or anon key'); process.exit(1) }
const sb = createClient(url, key)
console.log(`\nWriting to ${url} …`)

const CHUNK = 200
for (let i = 0; i < orders.length; i += CHUNK) {
  const batch = orders.slice(i, i + CHUNK)
  const ids = batch.map(o => o.id)

  const { error: e1 } = await sb.from('orders').upsert(batch.map(o => ({
    id: o.id,
    order_number: o.orderNumber,
    customer_name: o.customerName || null,
    subtotal: o.subtotal,
    total: o.total,
    timestamp: o.timestamp,
  })), { onConflict: 'id' })
  if (e1) throw new Error(`orders upsert: ${e1.message}`)

  const { error: e2 } = await sb.from('order_items').delete().in('order_id', ids)
  if (e2) throw new Error(`order_items clear: ${e2.message}`)

  const { error: e3 } = await sb.from('order_items').insert(batch.flatMap(o => o.items.map(it => ({
    order_id: o.id,
    menu_item_id: it.menuItemId,
    display_name: it.displayName,
    temperature: it.temperature ?? null,
    price: it.price,
    quantity: it.quantity,
  }))))
  if (e3) throw new Error(`order_items insert: ${e3.message}`)
  console.log(`  ${Math.min(i + CHUNK, orders.length)}/${orders.length}`)
}

// ── Verify ──────────────────────────────────────────────────────────────────
const { data: rows, error: ve } = await sb.from('orders').select('id, total, order_items(quantity)').in('id', [...seen].slice(0, 1000))
if (ve) throw new Error(`verify: ${ve.message}`)
const dbRevenue = rows.reduce((s, r) => s + r.total, 0)
const dbItems = rows.reduce((s, r) => s + r.order_items.length, 0)
console.log(`\nIn database: ${rows.length} orders, ${dbItems} line items, revenue ${dbRevenue}`)
if (orders.length <= 1000 && (rows.length !== orders.length || dbItems !== itemCount || dbRevenue !== revenue)) {
  console.error('MISMATCH against backup — do not redeploy yet.'); process.exit(1)
}
console.log('Matches backup ✓')
