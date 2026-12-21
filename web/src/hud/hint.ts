// The one line under the machine: what is worth doing right now.

import { COIN, DEPTH, seatOf, slotAt, SLOTS, WIDTH, type Coin, type Table } from '../game/index.ts'
import { GIFT } from './compare.ts'
import { coins } from './money.ts'

/** A coin counts for a slot from this many rows before the edge, and the closer the more: the regulars reckon the same way. */
const NEAR = 3

const above = (table: Table, slot: number) => table.coins.filter(c => slotAt(c.x) === slot)
/** Coins in the front row above a slot: the ones the next push can take. */
export const atEdge = (table: Table, slot: number) => above(table, slot).filter(c => c.y > DEPTH - 1)
const worth = (table: Table, slot: number) =>
  above(table, slot).reduce((sum, c) => sum + (c.value * Math.max(0, c.y - DEPTH + NEAR)) / NEAR, 0)
/** The coin above a slot that is worth talking about. */
const best = (table: Table, slot: number) => above(table, slot).filter(c => c.y > DEPTH - NEAR - 1)
  .reduce<Coin | undefined>((a, b) => (!a || b.value > a.value || (b.value === a.value && b.y > a.y) ? b : a), undefined)

/** What the player can spend: a newcomer at the practice table gets the gift on the first move. */
export const purseOf = (table: Table, me: string) => seatOf(table, me)?.cents ?? (table.practice ? GIFT : 0)

/** Where the button drops: behind a slot of the player, or behind the best coin. */
export function dropSpot(table: Table, me: string): number {
  const mine = table.slots.flatMap((s, i) => (s.owner === me ? [i] : []))
  const slot = mine[Math.floor(Math.random() * mine.length)]
  const prize = table.coins.reduce<Coin | undefined>((a, b) => (!a || b.value > a.value || (b.value === a.value && b.y > a.y) ? b : a), undefined)
  const middle = slot === undefined ? prize?.x ?? WIDTH / 2 : ((slot + 0.5) * WIDTH) / SLOTS
  return Math.min(WIDTH - 0.5, Math.max(0.5, middle + Math.random() * 1.2 - 0.6))
}

/** `coin` is the value of the coin the line is about, `offer` a slot the player can buy right now. */
export interface Hint { text: string; coin?: number; offer?: number }

/** The slot that promises the most for its price, among those the purse can pay. */
export function offer(table: Table, me: string): number | undefined {
  const purse = purseOf(table, me)
  const open = table.slots.flatMap((s, i) => (s.owner !== me && s.price <= purse ? [i] : []))
  const promise = (i: number) => (worth(table, i) + 0.5) / table.slots[i]!.price
  return open.length ? open.reduce((a, b) => (promise(b) > promise(a) ? b : a)) : undefined
}

export function hint(table: Table, me: string): Hint {
  const state = closed(table) ?? broke(table, me)
  if (state) return { text: state }

  const big = table.slots.flatMap((s, i) => (s.owner === me ? [[i, best(table, i)] as const] : [])).find(([, c]) => c && c.value > 1 && c.y > DEPTH - 1.5)
  if (big) return { text: `A ${big[1]!.value} ${reach(big[1]!)} your slot ${big[0] + 1}.`, coin: big[1]!.value }

  const slot = offer(table, me)
  if (slot === undefined) {
    return table.slots.every(s => s.owner === me) ? { text: 'The whole edge is yours. Drop a coin to push the pile on.' }
      : { text: `Every slot costs more than your ${coins(purseOf(table, me))} right now. Drop a coin to push the pile on.` }
  }
  const coin = best(table, slot)
  if (coin && coin.value > 1) return { text: `A ${coin.value} ${reach(coin)} slot ${slot + 1}.`, coin: coin.value, offer: slot }
  if (!table.slots[slot]!.owner) return { text: `Slot ${slot + 1} is free. Take it and keep every coin that falls past it.`, offer: slot }
  const front = atEdge(table, slot).length
  return { text: front > 1 ? `${front} coins are about to fall past slot ${slot + 1}.` : `Slot ${slot + 1} is cheap for what lies above it.`, coin: 1, offer: slot }
}

const reach = ({ y }: Coin) => {
  const rows = Math.round(DEPTH - y)
  return rows < 1 ? 'is about to fall past' : `is ${rows === 1 ? 'one row' : `${rows} rows`} from the edge at`
}

function closed({ phase }: Table): string | null {
  if (phase === 'pushing') return 'What falls past a slot goes to its owner.'
  return phase === 'drawing' ? 'Trading is closed. A random draw sets how far the pusher goes.' : null
}

function broke(table: Table, me: string): string | null {
  const seat = seatOf(table, me)
  if (!seat || seat.cents >= COIN) return null
  return table.slots.some(s => s.owner === me) ? 'You are out of coins. Your slots still earn until the rent is due.'
    : table.practice ? 'You are out of coins. Take 20 more, they are free.' : 'You are out of coins.'
}
