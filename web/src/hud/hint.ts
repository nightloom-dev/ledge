// The one line under the machine: what matters on the shelf right now.

import { COIN, DEPTH, seatOf, slotAt, WIDTH, type Coin, type Table } from '../game/index.ts'

const NAMES: Record<number, string> = { 5: 'emerald', 20: 'ruby' }

/** The most valuable coin, and of several the one nearest to the edge. */
export const target = (table: Table): Coin | undefined =>
  table.coins.reduce<Coin | undefined>((best, c) =>
    !best || c.value > best.value || (c.value === best.value && c.y > best.y) ? c : best, undefined)

/** Coins in the front row above a slot: the ones the next push can take. */
export const atEdge = (table: Table, slot: number) => table.coins.filter(c => slotAt(c.x) === slot && c.y > DEPTH - 1)

/** Where the button drops: behind a slot of the player, or behind the best coin. */
export function dropSpot(table: Table, me: string): number {
  const mine = table.slots.flatMap((s, i) => (s.owner === me ? [i] : []))
  const slot = mine[Math.floor(Math.random() * mine.length)]
  const middle = slot === undefined ? target(table)?.x ?? WIDTH / 2 : ((slot + 0.5) * WIDTH) / table.slots.length
  return Math.min(WIDTH - 0.5, Math.max(0.5, middle + Math.random() * 1.2 - 0.6))
}

/** `offer` is the slot the line is about, when the player could buy it. */
export interface Hint { text: string; offer?: { slot: number; price: number } }

export function hint(table: Table, me: string, waiting: boolean): Hint {
  const best = target(table)
  const text = state(table, me, waiting)
  if (text) return { text }
  if (!best) return { text: 'The shelf is empty. Drop a coin to start a pile.' }
  const slot = slotAt(best.x)
  const { price, owner } = table.slots[slot]!
  const what = NAMES[best.value] ? `The ${NAMES[best.value]}, worth ${best.value},` : 'The coin nearest to the edge'
  const rows = Math.round(DEPTH - best.y)
  const where = rows < 1 ? `is about to fall past slot ${slot + 1}.` : `is ${rows === 1 ? 'one row' : `${rows} rows`} from the edge at slot ${slot + 1}.`
  if (owner === me) return { text: `${what} ${where} That slot is yours.` }
  return { text: `${what} ${where}`, offer: { slot, price } }
}

/** What stops or outweighs trading right now, if anything. */
function state(table: Table, me: string, waiting: boolean): string | null {
  if (waiting) return 'Your coin drops as soon as trading opens.'
  if (table.phase === 'pushing') return 'The pusher is moving. Coins that fall go to the owners of the slots.'
  if (table.phase === 'drawing') return 'Trading is closed. A random draw decides how far the pusher goes.'
  const seat = seatOf(table, me)
  const owns = table.slots.some(s => s.owner === me)
  if (seat && seat.cents < COIN) {
    return owns ? 'You are out of coins. Your slots still earn, until the rent is due.' : 'You are out of coins. Take 20 more, they are free.'
  }
  return null
}
