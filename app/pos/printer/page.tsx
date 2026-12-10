'use client'

import { useState } from 'react'
import { usePrinter } from '@/components/printer-ui'
import {
  connectPrinter, disconnectPrinter, hasPrinter, jobKey, printTicket, setAutoPrint,
} from '@/lib/bt-printer'
import { sampleOrder } from '@/lib/print-ticket'
import type { CompletedOrder } from '@/lib/pos-types'

const BLUE = '#1A28FF'
const CREAM = '#F2EDE4'
const POS_URL = 'https://noko-pos.vercel.app/pos'

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-3xl p-6 sm:p-8" style={{ backgroundColor: 'white' }}>{children}</div>
}

export default function PrinterPage() {
  const p = usePrinter()
  const [test, setTest] = useState<CompletedOrder | null>(null)
  const [copied, setCopied] = useState(false)
  const testJob = test ? p.jobs[jobKey(test)] : undefined
  const connected = p.status === 'connected'

  const runTest = () => {
    const o = sampleOrder()
    setTest(o)
    printTicket(o).catch(() => {})
  }

  return (
    <div className="h-full overflow-y-auto" style={{ backgroundColor: CREAM }}>
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-8 space-y-4">
        <h1 className="text-2xl font-black tracking-[-0.03em]" style={{ color: BLUE }}>Printer</h1>

        {p.status === 'unsupported' ? (
          <Card>
            <p className="text-base font-black mb-2" style={{ color: BLUE }}>This browser can&apos;t use Bluetooth</p>
            <p className="text-sm leading-relaxed mb-4" style={{ color: `${BLUE}99` }}>
              Safari on iPad and iPhone doesn&apos;t allow Bluetooth printers. Install the free <b>Bluefy</b> browser
              from the App Store, then open the POS in it. Your orders stay in sync either way.
            </p>
            <div className="flex items-center gap-2 rounded-2xl px-4 py-3 mb-3" style={{ backgroundColor: `${BLUE}0d` }}>
              <code className="flex-1 text-sm font-bold truncate" style={{ color: BLUE }}>{POS_URL}</code>
              <button
                type="button"
                onClick={() => { navigator.clipboard?.writeText(POS_URL).then(() => setCopied(true)) }}
                className="text-sm font-bold px-3 py-2 rounded-xl"
                style={{ backgroundColor: BLUE, color: CREAM, minHeight: 44 }}
              >
                {copied ? 'Copied' : 'Copy link'}
              </button>
            </div>
            <a
              href="https://apps.apple.com/app/id1492822055"
              className="text-sm font-bold underline underline-offset-4"
              style={{ color: BLUE }}
            >
              Get Bluefy on the App Store
            </a>
          </Card>
        ) : (
          <>
            <Card>
              <div className="flex items-center gap-3 mb-5">
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: connected ? '#16A34A' : p.status === 'error' ? '#EF4444' : `${BLUE}30` }} />
                <div className="flex-1 min-w-0">
                  <p className="text-base font-black truncate" style={{ color: BLUE }}>
                    {connected ? p.deviceName
                      : p.status === 'connecting' ? 'Connecting…'
                      : hasPrinter() ? `${p.deviceName} (not connected)`
                      : 'No printer connected'}
                  </p>
                  {p.status === 'error' && p.error && <p className="text-xs mt-0.5" style={{ color: '#DC2626' }}>{p.error}</p>}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => connectPrinter()}
                  disabled={p.status === 'connecting'}
                  className="flex-1 py-3.5 rounded-2xl text-sm font-black tracking-tight transition-all hover:opacity-90 active:scale-[0.98]"
                  style={{ backgroundColor: BLUE, color: CREAM }}
                >
                  {hasPrinter() ? 'Choose another printer' : 'Connect printer'}
                </button>
                {hasPrinter() && (
                  <button
                    type="button"
                    onClick={runTest}
                    disabled={testJob === 'printing'}
                    className="flex-1 py-3.5 rounded-2xl text-sm font-black tracking-tight transition-all hover:opacity-80 active:scale-[0.98]"
                    style={{ backgroundColor: `${BLUE}12`, color: BLUE }}
                  >
                    {testJob === 'printing' ? 'Printing…' : testJob === 'printed' ? 'Printed · Test again' : testJob === 'failed' ? 'Failed · Try again' : 'Print test ticket'}
                  </button>
                )}
              </div>
              {hasPrinter() && (
                <button type="button" onClick={disconnectPrinter} className="mt-3 text-xs font-bold py-2" style={{ color: `${BLUE}60` }}>
                  Forget this printer
                </button>
              )}
            </Card>

            <Card>
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <span>
                  <span className="block text-base font-black" style={{ color: BLUE }}>Print ticket after each sale</span>
                  <span className="block text-sm mt-0.5" style={{ color: `${BLUE}80` }}>Prints the bar ticket as soon as you tap Charge.</span>
                </span>
                <input
                  type="checkbox"
                  checked={p.autoPrint}
                  onChange={e => setAutoPrint(e.target.checked)}
                  className="w-6 h-6 shrink-0"
                  style={{ accentColor: BLUE }}
                />
              </label>
            </Card>

            <Card>
              <p className="text-sm font-black mb-2" style={{ color: BLUE }}>If the printer isn&apos;t in the list</p>
              <ul className="text-sm leading-relaxed space-y-1.5 list-disc pl-5" style={{ color: `${BLUE}99` }}>
                <li>Turn the printer on and keep it close to the iPad.</li>
                <li>It may show up as &quot;BlueTooth Printer&quot;, &quot;POS-58&quot; or a similar name.</li>
                <li>If it&apos;s paired in the iPad&apos;s Bluetooth settings, forget it there first.</li>
                <li>Still missing? The printer may only use classic Bluetooth, which iPads can&apos;t print to from a browser.</li>
              </ul>
            </Card>
          </>
        )}
      </div>
    </div>
  )
}
