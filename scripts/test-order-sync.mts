// node --experimental-strip-types --test scripts/test-order-sync.mts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeOrders, nextOrderNumberFor, saleKey } from '../lib/order-sync.ts'
import type { CompletedOrder } from '../lib/pos-types.ts'

const order = (id: string, n: number, ts: string, items = 1, price = 10): CompletedOrder => ({
  id, orderNumber: n, timestamp: ts, subtotal: price * items, total: price * items,
  items: Array.from({ length: items }, (_, i) => ({
    menuItemId: `m${i}`, displayName: `Item ${i}`, price, quantity: 1,
  })),
})
const ids = (os: CompletedOrder[]) => os.map(o => o.id)

test('the paused-database case: device-only sales are kept and queued for upload', () => {
  const remote = [order('N-0001', 1, '2026-09-01T10:00:00+00:00'), order('N-0002', 2, '2026-09-02T10:00:00+00:00')]
  const local = [
    order('N-0001', 1, '2026-09-01T10:00:00.000Z'),   // same sale, other timestamp format
    order('N-0002', 2, '2026-09-02T10:00:00.000Z'),
    order('N-0003', 3, '2026-11-20T10:00:00.000Z'),   // sold while paused
    order('N-0004', 4, '2026-12-01T10:00:00.000Z'),
  ]
  const r = mergeOrders(local, remote)
  assert.deepEqual(ids(r.merged), ['N-0004', 'N-0003', 'N-0002', 'N-0001'])
  assert.deepEqual(ids(r.toUpload), ['N-0003', 'N-0004'])
  assert.equal(nextOrderNumberFor(r.merged), 5)
})

test('old bug regression: one remote order never wipes a long local history', () => {
  const local = Array.from({ length: 50 }, (_, i) =>
    order(`N-${String(i + 1).padStart(4, '0')}`, i + 1, new Date(Date.UTC(2026, 9, 1, 0, i)).toISOString()))
  const remote = [order('W-1', 51, '2026-12-09T00:00:00Z')]
  const r = mergeOrders(local, remote)
  assert.equal(r.merged.length, 51)
  assert.equal(r.toUpload.length, 50)
})

test('empty remote (fresh or just-resumed project): everything uploads', () => {
  const local = [order('N-0001', 1, '2026-10-01T00:00:00Z')]
  const r = mergeOrders(local, [])
  assert.deepEqual(ids(r.merged), ['N-0001'])
  assert.deepEqual(ids(r.toUpload), ['N-0001'])
})

test('website orders that only exist remotely are shown and not re-uploaded', () => {
  const r = mergeOrders([], [order('NOKO-260913-KM4Y', 22, '2026-09-12T17:59:43.449+00:00', 3)])
  assert.deepEqual(ids(r.merged), ['NOKO-260913-KM4Y'])
  assert.equal(r.toUpload.length, 0)
})

test('order saved remotely without its items: device copy wins and re-uploads', () => {
  const remote = [{ ...order('N-0007', 7, '2026-10-07T00:00:00+00:00'), items: [] }]
  const local = [order('N-0007', 7, '2026-10-07T00:00:00.000Z', 2)]
  const r = mergeOrders(local, remote)
  assert.equal(r.merged[0].items.length, 2)
  assert.deepEqual(ids(r.toUpload), ['N-0007'])
})

test('same id, different sale: both kept, local one renamed and uploaded', () => {
  const remote = [order('N-0010', 10, '2026-10-10T09:00:00+00:00', 1, 20)]
  const local = [order('N-0010', 10, '2026-11-01T15:30:00.000Z', 1, 13)]
  const r = mergeOrders(local, remote)
  assert.equal(r.merged.length, 2)
  assert.ok(r.merged.some(o => o.id === 'N-0010' && o.total === 20), 'remote keeps its id')
  const renamed = r.merged.find(o => o.id !== 'N-0010')!
  assert.match(renamed.id, /^N-0010-[0-9a-z]+$/)
  assert.equal(renamed.total, 13)
  assert.deepEqual(ids(r.toUpload), [renamed.id])
  // Re-merging after the upload is stable: nothing new to send
  const again = mergeOrders(r.merged, [...remote, renamed])
  assert.equal(again.toUpload.length, 0)
  assert.equal(again.merged.length, 2)
})

test('cancelled on device: hidden locally and deleted remotely', () => {
  const o = order('N-0005', 5, '2026-10-05T00:00:00.000Z')
  const remote = [{ ...o, timestamp: '2026-10-05T00:00:00+00:00' }]
  const r = mergeOrders([o], remote, new Set([saleKey(o)]))
  assert.equal(r.merged.length, 0)
  assert.equal(r.toUpload.length, 0)
  assert.deepEqual(ids(r.toDeleteRemote), ['N-0005'])
})

test('a cancelled id that gets reused by a new sale is not hidden', () => {
  const cancelled = order('N-0030', 30, '2026-12-01T10:00:00.000Z')
  const reused = order('N-0030', 30, '2026-12-01T10:05:00.000Z')
  const r = mergeOrders([reused], [], new Set([saleKey(cancelled)]))
  assert.deepEqual(ids(r.merged), ['N-0030'])
  assert.deepEqual(ids(r.toUpload), ['N-0030'])
})

test('nothing is ever dropped: every non-cancelled local sale survives', () => {
  // Randomised: overlapping ids, matching and non-matching timestamps
  for (let run = 0; run < 200; run++) {
    const rnd = (n: number) => Math.floor(Math.random() * n)
    const mk = () => order(`N-${rnd(15)}`, rnd(15), new Date(Date.UTC(2026, 10, 1, rnd(4))).toISOString(), 1 + rnd(3))
    const uniq = (os: CompletedOrder[]) => os.filter((o, i, a) => a.findIndex(x => x.id === o.id) === i)
    const local = uniq(Array.from({ length: rnd(10) }, mk))
    // Remote = some of the same sales (synced earlier, as Supabase would echo
    // them back: other timestamp format) plus sales from elsewhere, whose ids
    // may collide with local ones at different times.
    const echoed = local.filter(() => Math.random() < 0.5)
      .map(o => ({ ...o, timestamp: o.timestamp.replace('.000Z', '+00:00') }))
    const others = Array.from({ length: rnd(8) }, mk)
      .filter(o => !local.some(l => l.id === o.id && new Date(l.timestamp).getTime() === new Date(o.timestamp).getTime()))
    const remote = uniq([...echoed, ...others])
    const r = mergeOrders(local, remote)
    const sales = new Set(r.merged.map(o => `${new Date(o.timestamp).getTime()}|${o.total}|${o.orderNumber}`))
    for (const l of local) assert.ok(sales.has(`${new Date(l.timestamp).getTime()}|${l.total}|${l.orderNumber}`), 'local sale lost')
    for (const x of remote) assert.ok(sales.has(`${new Date(x.timestamp).getTime()}|${x.total}|${x.orderNumber}`), 'remote sale lost')
    assert.equal(new Set(ids(r.merged)).size, r.merged.length, 'duplicate ids in merged')
  }
})

test('sales before the cut-off are dropped on both sides and never re-uploaded', () => {
  const since = new Date('2026-12-18T00:00:00+08:00').getTime()
  const oldLocal = order('N-0005', 5, '2026-12-10T05:00:00.000Z', 1)
  const oldRemote = order('NOKO-260916-Z5DG', 15, '2026-09-16T05:00:00.000+00:00', 1)
  const today = order('N-0040', 23, '2026-12-18T05:55:01.832Z', 1)
  const r = mergeOrders([oldLocal, today], [oldRemote], new Set(), since)
  assert.deepEqual(r.merged.map(o => o.id), ['N-0040'])
  assert.deepEqual(r.toUpload.map(o => o.id), ['N-0040'])
  assert.deepEqual(r.toDeleteRemote, [])
})
