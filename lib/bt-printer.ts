// Bluetooth (BLE) thermal printer via Web Bluetooth.
// Works in Chrome on Android/desktop and in the Bluefy browser on iPad/iPhone.
// Safari has no Web Bluetooth, so there printing reports "unsupported".

import type { CompletedOrder } from './pos-types'
import { buildTicketLines, encodeTicket } from './print-ticket'

// GATT services that cheap ESC/POS printers commonly expose. With
// acceptAllDevices, a page may only open services listed here.
const PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '0000ae00-0000-1000-8000-00805f9b34fb',
  '0000af30-0000-1000-8000-00805f9b34fb',
]

const LS_DEVICE = 'noko_printer_device_v1'
const LS_AUTOPRINT = 'noko_autoprint_v1'
const CHUNK = 100

export type PrinterStatus = 'unsupported' | 'idle' | 'connecting' | 'connected' | 'error'
export type JobStatus = 'printing' | 'printed' | 'failed'

export interface PrinterState {
  status: PrinterStatus
  deviceName?: string
  error?: string
  autoPrint: boolean
  jobs: Record<string, JobStatus>
}

let device: BluetoothDevice | null = null
let writer: BluetoothRemoteGATTCharacteristic | null = null
let queue: Promise<unknown> = Promise.resolve()

const SERVER_STATE: PrinterState = { status: 'idle', autoPrint: true, jobs: {} }
let state: PrinterState | null = null
const listeners = new Set<() => void>()

export const bluetoothSupported = () =>
  typeof navigator !== 'undefined' && !!navigator.bluetooth

function initial(): PrinterState {
  let autoPrint = true
  try { autoPrint = localStorage.getItem(LS_AUTOPRINT) !== '0' } catch {}
  return { status: bluetoothSupported() ? 'idle' : 'unsupported', autoPrint, jobs: {} }
}

function set(patch: Partial<PrinterState>) {
  state = { ...getPrinterState(), ...patch }
  listeners.forEach(l => l())
}

export function getPrinterState(): PrinterState {
  if (typeof window === 'undefined') return SERVER_STATE
  if (!state) state = initial()
  return state
}
export const getServerPrinterState = () => SERVER_STATE
export function subscribePrinter(fn: () => void) {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export const jobKey = (o: Pick<CompletedOrder, 'id' | 'timestamp'>) => `${o.id}@${o.timestamp}`

export function setAutoPrint(on: boolean) {
  try { localStorage.setItem(LS_AUTOPRINT, on ? '1' : '0') } catch {}
  set({ autoPrint: on })
}

function onDisconnected() {
  writer = null
  if (getPrinterState().status === 'connected') set({ status: 'idle' })
}

async function openWriter(d: BluetoothDevice): Promise<BluetoothRemoteGATTCharacteristic> {
  if (!d.gatt) throw new Error('This device has no Bluetooth services.')
  const server = d.gatt.connected ? d.gatt : await d.gatt.connect()
  const services = await server.getPrimaryServices()
  for (const svc of services) {
    let chars: BluetoothRemoteGATTCharacteristic[] = []
    try { chars = await svc.getCharacteristics() } catch { continue }
    const c = chars.find(ch => ch.properties.writeWithoutResponse || ch.properties.write)
    if (c) return c
  }
  throw new Error("Connected, but this device doesn't accept print data. Is it the printer?")
}

function adoptDevice(d: BluetoothDevice) {
  if (device && device !== d) device.removeEventListener('gattserverdisconnected', onDisconnected)
  device = d
  d.addEventListener('gattserverdisconnected', onDisconnected)
  try { localStorage.setItem(LS_DEVICE, d.id) } catch {}
}

/** Shows the browser's device picker. Must run from a tap. */
export async function connectPrinter(): Promise<void> {
  if (!bluetoothSupported()) { set({ status: 'unsupported' }); return }
  set({ status: 'connecting', error: undefined })
  try {
    const d = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: PRINTER_SERVICES })
    adoptDevice(d)
    writer = await openWriter(d)
    set({ status: 'connected', deviceName: d.name || 'Printer', error: undefined })
  } catch (e) {
    const err = e as DOMException
    if (err?.name === 'NotFoundError') set({ status: writer && device?.gatt?.connected ? 'connected' : 'idle', error: undefined }) // picker closed
    else set({ status: 'error', error: err?.message || String(e) })
  }
}

/** After a reload, reconnect to the printer chosen before, where the browser allows it. */
export async function restorePrinter(): Promise<void> {
  if (!bluetoothSupported() || device) return
  const bt = navigator.bluetooth as Bluetooth & { getDevices?: () => Promise<BluetoothDevice[]> }
  if (!bt.getDevices) return
  try {
    const saved = localStorage.getItem(LS_DEVICE)
    const d = (await bt.getDevices()).find(x => x.id === saved)
    if (!d) return
    adoptDevice(d)
    set({ deviceName: d.name || 'Printer' })
    writer = await openWriter(d)
    set({ status: 'connected', error: undefined })
  } catch { /* stays idle; Print will retry */ }
}

export function disconnectPrinter() {
  device?.removeEventListener('gattserverdisconnected', onDisconnected)
  device?.gatt?.disconnect()
  device = null
  writer = null
  try { localStorage.removeItem(LS_DEVICE) } catch {}
  set({ status: bluetoothSupported() ? 'idle' : 'unsupported', deviceName: undefined, error: undefined })
}

/** True when a printer has been picked this session (it may need reconnecting). */
export const hasPrinter = () => device !== null

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

async function send(bytes: Uint8Array) {
  if (!device) throw new Error('Connect the printer first.')
  if (!writer || !device.gatt?.connected) {
    set({ status: 'connecting' })
    writer = await openWriter(device)
    set({ status: 'connected', deviceName: device.name || 'Printer', error: undefined })
  }
  const w = writer
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const part = bytes.slice(i, i + CHUNK)
    if (w.properties.writeWithoutResponse) {
      await w.writeValueWithoutResponse(part)
      await sleep(20) // cheap printers drop data if flooded
    } else {
      await w.writeValueWithResponse(part)
    }
  }
}

/** Prints the bar ticket for an order. Jobs run one at a time. */
export function printTicket(order: CompletedOrder): Promise<void> {
  const key = jobKey(order)
  set({ jobs: { ...getPrinterState().jobs, [key]: 'printing' } })
  const job = queue.then(() => send(encodeTicket(buildTicketLines(order))))
  queue = job.catch(() => {})
  return job.then(
    () => { set({ jobs: { ...getPrinterState().jobs, [key]: 'printed' } }) },
    (e: unknown) => {
      const msg = e instanceof Error ? e.message : String(e)
      set({ status: device?.gatt?.connected ? 'connected' : 'error', error: msg, jobs: { ...getPrinterState().jobs, [key]: 'failed' } })
      throw e
    },
  )
}
