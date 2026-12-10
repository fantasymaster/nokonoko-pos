'use client'

import Link from 'next/link'
import { useSyncExternalStore } from 'react'
import { Printer } from 'lucide-react'
import type { CompletedOrder } from '@/lib/pos-types'
import {
  connectPrinter, getPrinterState, getServerPrinterState, hasPrinter, jobKey, printTicket, subscribePrinter,
} from '@/lib/bt-printer'

const BLUE = '#1A28FF'

export function usePrinter() {
  return useSyncExternalStore(subscribePrinter, getPrinterState, getServerPrinterState)
}

/** Header icon that opens the printer page; the dot shows whether it's connected. */
export function PrinterNavButton() {
  const { status } = usePrinter()
  const dot = status === 'connected' ? '#16A34A' : status === 'error' ? '#EF4444' : null
  const label = status === 'connected' ? 'Printer connected' : 'Printer settings'
  return (
    <Link
      href="/pos/printer"
      aria-label={label}
      title={label}
      className="relative w-11 h-11 flex items-center justify-center rounded-xl shrink-0 transition-opacity hover:opacity-70 active:scale-95"
      style={{ color: status === 'connected' ? BLUE : `${BLUE}70` }}
    >
      <Printer size={20} strokeWidth={2.25} />
      {dot && (
        <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full border-2" style={{ backgroundColor: dot, borderColor: '#F2EDE4' }} />
      )}
    </Link>
  )
}

/** Print / reprint the bar ticket for one order. */
export function PrintTicketButton({ order, className = '' }: { order: CompletedOrder; className?: string }) {
  const { status, jobs, error } = usePrinter()
  const job = jobs[jobKey(order)]

  if (status === 'unsupported') {
    return (
      <Link href="/pos/printer" className={`block text-center text-xs font-semibold py-2 ${className}`} style={{ color: `${BLUE}70` }}>
        Printing needs the Bluefy browser
      </Link>
    )
  }

  const onClick = async () => {
    if (!hasPrinter()) {
      await connectPrinter()
      if (!hasPrinter()) return
    }
    printTicket(order).catch(() => {})
  }

  const label =
    job === 'printing' || status === 'connecting' ? 'Printing…'
    : job === 'printed' ? 'Printed · Print again'
    : job === 'failed' ? "Couldn't print · Try again"
    : hasPrinter() ? 'Print ticket'
    : 'Connect printer and print'

  return (
    <div className={className}>
      <button
        type="button"
        onClick={onClick}
        disabled={job === 'printing'}
        className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl text-sm font-bold tracking-tight transition-all hover:opacity-80 active:scale-[0.98]"
        style={{ backgroundColor: `${BLUE}12`, color: job === 'failed' ? '#DC2626' : BLUE }}
      >
        <Printer size={16} strokeWidth={2.25} />
        {label}
      </button>
      {job === 'failed' && error && (
        <p className="text-[11px] text-center mt-1.5" style={{ color: '#DC2626' }}>{error}</p>
      )}
    </div>
  )
}
