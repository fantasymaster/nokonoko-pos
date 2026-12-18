// Pure merge logic for orders kept in two places: this device's localStorage
// and Supabase. No React, no network, so it can be unit-tested on its own
// (scripts/test-order-sync.mts).
//
// The rule: never drop an order that exists on the device. Earlier versions
// replaced localStorage with Supabase's copy whenever Supabase had any rows,
// which wiped every sale made while offline or while the project was paused.

import type { CompletedOrder } from './pos-types'

export interface MergeResult {
  /** Every order to show and keep locally, newest first. */
  merged: CompletedOrder[]
  /** Orders Supabase is missing, or holds without their items: write these. */
  toUpload: CompletedOrder[]
  /** Orders cancelled on this device that still exist remotely. */
  toDeleteRemote: CompletedOrder[]
}

const time = (o: CompletedOrder) => new Date(o.timestamp).getTime()

/**
 * Sales records start here. Everything older was cleared on 18 Dec 2026 at the
 * owner's request: devices drop their copies and never send them back up.
 */
export const SALES_FROM = new Date('2026-12-18T00:00:00+08:00').getTime()

/**
 * Identifies one specific sale. Ids alone are reused (`N-<orderNumber>`, and the
 * next number is max + 1, so cancelling the newest order frees its id), so a
 * cancelled-orders list keyed by id would hide the next sale. Time is compared
 * in ms because Supabase returns `+00:00` where the device stored `Z`.
 */
export const saleKey = (o: CompletedOrder) => `${o.id}@${time(o)}`

/**
 * @param local   orders from this device's localStorage
 * @param remote  orders read from Supabase (items included)
 * @param deleted saleKey()s cancelled on this device; they stay gone on both sides
 * @param since   sales before this time (ms) are dropped on both sides
 */
export function mergeOrders(
  allLocal: CompletedOrder[],
  allRemote: CompletedOrder[],
  deleted: Set<string> = new Set(),
  since = -Infinity,
): MergeResult {
  const local = allLocal.filter(o => time(o) >= since)
  const remote = allRemote.filter(o => time(o) >= since)
  const byId = new Map<string, CompletedOrder>()
  const toUpload: CompletedOrder[] = []
  const toDeleteRemote: CompletedOrder[] = []

  for (const r of remote) {
    if (deleted.has(saleKey(r))) { toDeleteRemote.push(r); continue }
    byId.set(r.id, r)
  }

  const takenIds = new Set([...remote.map(r => r.id), ...local.map(l => l.id)])

  for (const l of local) {
    if (deleted.has(saleKey(l))) continue
    const r = byId.get(l.id)

    if (!r) {
      // Only on this device: keep it and send it up.
      byId.set(l.id, l)
      toUpload.push(l)
      continue
    }

    if (time(r) === time(l)) {
      // Same order on both sides. If the items insert failed after the order
      // insert succeeded, Supabase holds an empty order: trust the device.
      if (r.items.length === 0 && l.items.length > 0) {
        byId.set(l.id, l)
        toUpload.push(l)
      }
      continue
    }

    // Same id, different sale. Ids are `N-<orderNumber>`, so two devices (or a
    // device and the website) can collide. Keep both: the remote one keeps its
    // id, the local one gets a suffixed id and is uploaded as a new order.
    let id = `${l.id}-${time(l).toString(36)}`
    while (takenIds.has(id)) id += 'x'
    takenIds.add(id)
    const renamed = { ...l, id }
    byId.set(id, renamed)
    toUpload.push(renamed)
  }

  const merged = [...byId.values()].sort((a, b) => time(b) - time(a))
  return { merged, toUpload, toDeleteRemote }
}

export function nextOrderNumberFor(orders: CompletedOrder[]): number {
  return orders.reduce((m, o) => Math.max(m, o.orderNumber), 0) + 1
}
