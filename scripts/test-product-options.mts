import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultPicks, groupsFor, parseOptions, pickedExtra, pickedKey, pickedLabels } from '../lib/product-options.ts'

test('fresh-milk drink: oat is extra, default RM2', () => {
  const o = { milk: true, sweet: true }
  assert.deepEqual(pickedLabels(o, defaultPicks(o)), ['Fresh milk', 'Regular sweet'])
  assert.equal(pickedExtra(o, { milk: 'oat' }), 2)
})

test('custom oat price (Americano +RM3)', () => {
  const o = parseOptions({ milk: true, sweet: true, oatPrice: 3 })
  assert.equal(pickedExtra(o, { milk: 'oat', sweet: 'less' }), 3)
})

test('oat-milk drink: oat is default, fresh is a free swap', () => {
  const o = parseOptions({ milk: true, sweet: true, milkBase: 'oat', oatPrice: 3 })!
  assert.deepEqual(pickedLabels(o, defaultPicks(o)), ['Oat milk', 'Regular sweet'])
  assert.equal(pickedExtra(o, { milk: 'fresh' }), 0)
  assert.equal(pickedExtra(o, { milk: 'oat' }), 0)
  assert.notEqual(pickedKey(o, { milk: 'oat' }), pickedKey(o, { milk: 'fresh' }))
})

test('sweetness only', () => {
  const o = parseOptions({ sweet: true })
  assert.deepEqual(groupsFor(o).map(g => g.key), ['sweet'])
})

test('parseOptions drops junk and milk settings without milk', () => {
  assert.equal(parseOptions(null), undefined)
  assert.equal(parseOptions({ milkBase: 'oat' }), undefined)
  assert.deepEqual(parseOptions({ sweet: true, milkBase: 'oat', oatPrice: 9 }), { sweet: true })
  assert.deepEqual(parseOptions({ milk: true, oatPrice: 2 }), { milk: true })
})

test('extra espresso shot: an off-by-default +RM4 add-on', () => {
  const o = parseOptions({ milk: true, sweet: true, shot: true })!
  assert.deepEqual(groupsFor(o).map(g => g.key), ['milk', 'shot', 'sweet'])
  assert.deepEqual(pickedLabels(o, defaultPicks(o)), ['Fresh milk', 'Regular sweet'])
  assert.equal(pickedExtra(o, defaultPicks(o)), 0)
  assert.deepEqual(pickedLabels(o, { shot: 'extra' }), ['Fresh milk', 'Extra Shot', 'Regular sweet'])
  assert.deepEqual(groupsFor(o)[1].choices.map(c => c.label), ['Extra Shot'])
  assert.equal(pickedExtra(o, { milk: 'oat', shot: 'extra' }), 6)
  assert.notEqual(pickedKey(o, { shot: 'extra' }), pickedKey(o, {}))
})
