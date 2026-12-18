'use client'

import { useEffect, useState } from 'react'
import type { MenuItem, Temperature } from '@/lib/pos-types'
import { defaultPicks, groupsFor, pickedExtra, type Picked } from '@/lib/product-options'

const BLUE = '#1A28FF'
const CREAM = '#F2EDE4'

/** Asks for hot/iced, milk and sweetness before a drink goes into the order. */
export function ChoicesSheet({ item, onAdd, onClose }: {
  item: MenuItem
  onAdd: (picked: Picked, temp?: Temperature) => void
  onClose: () => void
}) {
  const [picked, setPicked] = useState<Picked>(() => defaultPicks(item.options))
  const [temp, setTemp] = useState<Temperature | undefined>(item.hasTemperature ? 'iced' : undefined)
  const base = item.hasTemperature ? (temp === 'hot' ? item.hotPrice! : item.icedPrice!) : item.fixedPrice!
  const temps: { id: Temperature; label: string; price: number }[] = item.hasTemperature
    ? [{ id: 'hot', label: 'Hot', price: item.hotPrice! }, { id: 'iced', label: 'Iced', price: item.icedPrice! }]
    : []
  const price = base + pickedExtra(item.options, picked)
  const name = item.modifier ? `${item.name} ${item.modifier}` : item.name

  // Escape closes it, like tapping outside
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-6"
      style={{ backgroundColor: 'rgba(26,40,255,0.12)', backdropFilter: 'blur(6px)' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Choices for ${name}`}
        className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl shadow-2xl"
        style={{ backgroundColor: 'white' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between px-7 pt-7 pb-4 border-b" style={{ borderColor: `${BLUE}10` }}>
          <h2 className="text-xl font-black tracking-tight leading-tight" style={{ color: BLUE }}>{name}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 flex items-center justify-center rounded-full text-lg font-black shrink-0"
            style={{ backgroundColor: `${BLUE}10`, color: BLUE }}
          >×</button>
        </div>

        <div className="px-7 py-5 space-y-5">
          {temps.length > 0 && (
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest mb-2" style={{ color: `${BLUE}60` }}>Temperature</p>
              <div className="flex gap-2" role="radiogroup" aria-label="Temperature">
                {temps.map(t => {
                  const on = temp === t.id
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setTemp(t.id)}
                      className="flex-1 px-2 py-3 rounded-xl text-sm font-bold border-2 transition-all active:scale-[0.98] leading-tight"
                      style={{
                        borderColor: on ? BLUE : `${BLUE}20`,
                        backgroundColor: on ? BLUE : 'transparent',
                        color: on ? CREAM : `${BLUE}80`,
                        minHeight: 52,
                      }}
                    >
                      {t.label}
                      <span className="block text-[11px] font-semibold mt-0.5" style={{ opacity: 0.8 }}>RM{t.price}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          {groupsFor(item.options).map(g => (
            <div key={g.key}>
              <p className="text-[11px] font-bold uppercase tracking-widest mb-2" style={{ color: `${BLUE}60` }}>{g.title}</p>
              <div className="flex gap-2" role={g.toggle ? 'group' : 'radiogroup'} aria-label={g.title}>
                {g.choices.map(c => {
                  const on = picked[g.key] === c.id
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role={g.toggle ? undefined : 'radio'}
                      aria-checked={g.toggle ? undefined : on}
                      aria-pressed={g.toggle ? on : undefined}
                      onClick={() => setPicked(p => ({ ...p, [g.key]: g.toggle && on ? undefined : c.id }))}
                      className="flex-1 px-2 py-3 rounded-xl text-sm font-bold border-2 transition-all active:scale-[0.98] leading-tight"
                      style={{
                        borderColor: on ? BLUE : `${BLUE}20`,
                        backgroundColor: on ? BLUE : 'transparent',
                        color: on ? CREAM : `${BLUE}80`,
                        minHeight: 52,
                      }}
                    >
                      {c.label}
                      {c.price > 0 && <span className="block text-[11px] font-semibold mt-0.5" style={{ opacity: 0.8 }}>+RM{c.price}</span>}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="px-7 pb-7">
          <button
            type="button"
            data-sound="add"
            onClick={() => onAdd(picked, temp)}
            className="w-full py-4 rounded-2xl text-base font-black tracking-tight transition-all hover:opacity-90 active:scale-[0.98]"
            style={{ backgroundColor: BLUE, color: CREAM }}
          >
            Add to order · RM{price}
          </button>
        </div>
      </div>
    </div>
  )
}
