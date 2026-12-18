// Customer choices a product can offer: milk, espresso shot and sweetness.

/** Which choice groups a product offers (stored in menu_items.options). */
export interface ProductOptions {
  milk?: boolean
  sweet?: boolean
  /** Offers an extra espresso shot */
  shot?: boolean
  /** The milk the drink is made with. 'oat' drinks offer a free swap to fresh milk. */
  milkBase?: 'fresh' | 'oat'
  /** Extra RM for oat milk on fresh-milk drinks (default 2) */
  oatPrice?: number
}

export const DEFAULT_OAT_PRICE = 2

export interface Choice {
  id: string
  label: string
  /** Extra charge in RM */
  price: number
}

export interface ChoiceGroup {
  key: keyof ProductOptions
  title: string
  choices: Choice[]
  /** An add-on button the customer can tap on or off; nothing is picked by default. */
  toggle?: boolean
}

/** Milk choices for a product: its usual milk first, so it is the default. */
export function milkGroup(opts?: ProductOptions): ChoiceGroup {
  const choices: Choice[] = opts?.milkBase === 'oat'
    ? [{ id: 'oat', label: 'Oat milk', price: 0 }, { id: 'fresh', label: 'Fresh milk', price: 0 }]
    : [{ id: 'fresh', label: 'Fresh milk', price: 0 }, { id: 'oat', label: 'Oat milk', price: opts?.oatPrice ?? DEFAULT_OAT_PRICE }]
  return { key: 'milk', title: 'Milk', choices }
}

export const MILK: ChoiceGroup = milkGroup()

export const SWEET: ChoiceGroup = {
  key: 'sweet',
  title: 'Sweetness',
  choices: [
    { id: 'regular', label: 'Regular sweet', price: 0 },
    { id: 'less', label: 'Less sweet', price: 0 },
    { id: 'none', label: 'No sweetener', price: 0 },
  ],
}

export const SHOT_PRICE = 4

export const SHOT: ChoiceGroup = {
  key: 'shot',
  title: 'Espresso',
  toggle: true,
  choices: [{ id: 'extra', label: 'Extra Shot', price: SHOT_PRICE }],
}

export const CHOICE_GROUPS: ChoiceGroup[] = [MILK, SHOT, SWEET]

/** Groups this product offers, in display order. */
export const groupsFor = (opts?: ProductOptions): ChoiceGroup[] =>
  [opts?.milk ? milkGroup(opts) : null, opts?.shot ? SHOT : null, opts?.sweet ? SWEET : null].filter((g): g is ChoiceGroup => g !== null)

export const hasChoices = (opts?: ProductOptions) => groupsFor(opts).length > 0

/** Picked choice id per group key, e.g. { milk: 'oat', sweet: 'less' }. */
export type Picked = Partial<Record<keyof ProductOptions, string>>

/** First choice of each offered group (Fresh milk, Regular sweet); add-ons start off. */
export const defaultPicks = (opts?: ProductOptions): Picked =>
  Object.fromEntries(groupsFor(opts).filter(g => !g.toggle).map(g => [g.key, g.choices[0].id]))

function resolve(opts: ProductOptions | undefined, picked: Picked): Choice[] {
  return groupsFor(opts)
    .map(g => g.choices.find(c => c.id === picked[g.key]) ?? (g.toggle ? null : g.choices[0]))
    .filter((c): c is Choice => c !== null)
}

/** Labels to show on the order, receipt and ticket, e.g. ['Oat milk', 'Less sweet']. */
export const pickedLabels = (opts: ProductOptions | undefined, picked: Picked) =>
  resolve(opts, picked).map(c => c.label)

/** Extra RM for the picked choices. */
export const pickedExtra = (opts: ProductOptions | undefined, picked: Picked) =>
  resolve(opts, picked).reduce((s, c) => s + c.price, 0)

/** Stable key so the same drink with different choices gets its own cart line. */
export const pickedKey = (opts: ProductOptions | undefined, picked: Picked) =>
  resolve(opts, picked).map(c => c.id).join('+')

/** Reads the menu_items.options column, tolerating null or junk. */
export function parseOptions(v: unknown): ProductOptions | undefined {
  if (!v || typeof v !== 'object') return undefined
  const o = v as Record<string, unknown>
  const out: ProductOptions = {}
  if (o.milk === true) out.milk = true
  if (o.sweet === true) out.sweet = true
  if (o.shot === true) out.shot = true
  if (out.milk && o.milkBase === 'oat') out.milkBase = 'oat'
  if (out.milk && typeof o.oatPrice === 'number' && o.oatPrice >= 0 && o.oatPrice !== DEFAULT_OAT_PRICE) out.oatPrice = o.oatPrice
  return hasChoices(out) ? out : undefined
}

/** Reads order_items.options (an array of labels). */
export function parseLabels(v: unknown): string[] | undefined {
  return Array.isArray(v) && v.length && v.every(x => typeof x === 'string') ? (v as string[]) : undefined
}
