// The table as the program stores it. Offsets follow crates/game/src/table.rs; test/game.test.ts keeps them honest.

export const TABLE_BYTES = 3432
export const WIDTH = 10
export const DEPTH = 8.25
export const SLOTS = 8
export const PUSH_STEPS = 18
/** Money is counted in cents: 100 cents are one coin. */
export const COIN = 100

const UNIT = 1024
const [SLOT_AT, SEAT_AT, SHELF_AT] = [104, 232, 2792]
const [SLOT_BYTES, SEAT_BYTES, SEATS, COINS] = [16, 40, 64, 128]

export type Phase = 'open' | 'drawing' | 'pushing'

/** Position in coin diameters: x from the left wall, y from the back wall to the edge at DEPTH. */
export interface Coin { id: number; x: number; y: number; value: number }

/** A piece of the edge. `price` is what the owner asks, `owner` a player key or null. Money in cents. */
export interface Slot { price: number; paid: number; earned: number; owner: string | null }

export interface Seat { key: string; cents: number; active: number }

export interface Table {
  issued: number
  hopper: number
  /** Chain slot at which the phase may move on. */
  deadline: number
  round: number
  openSlots: number
  stepSlots: number
  practice: boolean
  phase: Phase
  step: number
  drops: number
  /** How far the pusher goes in this push and how much further its right end is than its left, in coin diameters. */
  reach: number
  tilt: number
  draw: string
  /** Coins that fell past each slot in the last push. */
  won: number[]
  slots: Slot[]
  seats: Seat[]
  coins: Coin[]
}

export const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')

export function readTable(bytes: Uint8Array): Table {
  const view = new DataView(bytes.buffer, bytes.byteOffset, TABLE_BYTES)
  const u32 = (at: number) => view.getUint32(at, true)
  const u64 = (at: number) => Number(view.getBigUint64(at, true))
  const key = (seat: number) => hex(bytes.subarray(SEAT_AT + seat * SEAT_BYTES, SEAT_AT + seat * SEAT_BYTES + 32))
  const seats: Seat[] = []
  for (let i = 0; i < SEATS; i++) {
    const at = SEAT_AT + i * SEAT_BYTES
    if (/[^0]/.test(key(i))) seats.push({ key: key(i), cents: u32(at + 32), active: u32(at + 36) })
  }
  const slots = Array.from({ length: SLOTS }, (_, i): Slot => {
    const at = SLOT_AT + i * SLOT_BYTES
    const owner = view.getUint8(at + 12)
    return { price: u32(at), paid: u32(at + 4), earned: u32(at + 8), owner: owner === 255 ? null : key(owner) }
  })
  const coins: Coin[] = []
  for (let id = 0; id < COINS; id++) {
    const value = view.getUint8(SHELF_AT + COINS * 4 + id)
    if (value) coins.push({ id, value, x: view.getInt16(SHELF_AT + id * 2, true) / UNIT, y: view.getInt16(SHELF_AT + COINS * 2 + id * 2, true) / UNIT })
  }
  return {
    issued: u64(0), hopper: u64(8), deadline: u64(16), round: u32(24),
    openSlots: view.getUint16(28, true), stepSlots: view.getUint16(30, true),
    practice: view.getUint8(32) === 1, phase: (['open', 'drawing', 'pushing'] as const)[view.getUint8(33)] ?? 'open',
    step: view.getUint8(34), drops: view.getUint8(35),
    reach: view.getInt16(36, true) / UNIT, tilt: view.getInt16(38, true) / UNIT,
    draw: hex(bytes.subarray(40, 72)), won: Array.from({ length: SLOTS }, (_, i) => u32(72 + i * 4)), slots, seats, coins,
  }
}

/** Seat of a player, or undefined when the player has not sat down. */
export const seatOf = (table: Table, key: string) => table.seats.find(s => s.key === key)

/** The pusher face at `x` after `step` steps have been made (0 = back at rest). */
export const faceAt = (table: Pick<Table, 'reach' | 'tilt'>, step: number, x: number) =>
  step <= 0 ? 0 : (table.reach * Math.min(step, 14)) / 14 + (table.tilt * (x - WIDTH / 2)) / WIDTH

/** Rent per round for a slot at this asking price, in cents. */
export const rentOf = (price: number) => Math.floor((price * 4) / 100)

export const slotAt = (x: number) => Math.min(SLOTS - 1, Math.max(0, Math.floor((x * SLOTS) / WIDTH)))

/** Cents as coins: 640 is "6.4", 2000 is "20", 26 is "0.26". */
export function coins(cents: number): string {
  const amount = cents / COIN
  const digits = cents > 0 && cents < COIN ? 2 : 1
  return amount.toLocaleString('en-US', { maximumFractionDigits: digits })
}
