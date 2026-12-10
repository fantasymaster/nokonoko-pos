// Customer choices a product can offer: milk and sweetness.

/** Which choice groups a product offers (stored in menu_items.options). */
export interface ProductOptions {
  milk?: boolean
  sweet?: boolean
}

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
}

export const MILK: ChoiceGroup = {
  key: 'milk',
  title: 'Milk',
  choices: [
    { id: 'fresh', label: 'Fresh milk', price: 0 },
    { id: 'oat', label: 'Oat milk', price: 2 },
  ],
}

export const SWEET: ChoiceGroup = {
  key: 'sweet',
  title: 'Sweetness',
  choices: [
    { id: 'regular', label: 'Regular sweet', price: 0 },
    { id: 'less', label: 'Less sweet', price: 0 },
    { id: 'none', label: 'No sweetener', price: 0 },
  ],
}

export const CHOICE_GROUPS: ChoiceGroup[] = [MILK, SWEET]

/** Groups this product offers, in display order. */
export const groupsFor = (opts?: ProductOptions) => CHOICE_GROUPS.filter(g => opts?.[g.key])

export const hasChoices = (opts?: ProductOptions) => groupsFor(opts).length > 0

/** Picked choice id per group key, e.g. { milk: 'oat', sweet: 'less' }. */
export type Picked = Partial<Record<keyof ProductOptions, string>>

/** First choice of each offered group (Fresh milk, Regular sweet). */
export const defaultPicks = (opts?: ProductOptions): Picked =>
  Object.fromEntries(groupsFor(opts).map(g => [g.key, g.choices[0].id]))

function resolve(opts: ProductOptions | undefined, picked: Picked): Choice[] {
  return groupsFor(opts).map(g => g.choices.find(c => c.id === picked[g.key]) ?? g.choices[0])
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
  return hasChoices(out) ? out : undefined
}

/** Reads order_items.options (an array of labels). */
export function parseLabels(v: unknown): string[] | undefined {
  return Array.isArray(v) && v.length && v.every(x => typeof x === 'string') ? (v as string[]) : undefined
}
