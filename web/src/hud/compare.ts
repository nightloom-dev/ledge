// What happened between two tables that follow each other. The chain sends tables, not events.

import { COIN, nameOf, seatOf, type Table } from '../game/index.ts'
import { coins, plural } from './money.ts'
import type { Entry } from './types.ts'

export type News = Pick<Entry, 'kind' | 'text' | 'who' | 'coins'>

/** What a practice table gives to a newcomer. */
export const GIFT = 20 * COIN
/** Share of a sale that goes back to the shelf. */
const feeOf = (price: number) => Math.floor((price * 5) / 100)

export const dropped = (who: string, n: number): News => ({ kind: 'drop', who, coins: n, text: n === 1 ? 'dropped a coin' : `dropped ${n} coins` })

/** Oldest first. `me` is written as "you". */
export function compare(before: Table, after: Table, me: string): News[] {
  if (after.round === before.round) return trades(before, after, me)
  // The regulars make their moves together with the last step of the push.
  return [...settled(before, after, me), ...lostSlots(before, after), ...purchases(before, after, me)]
}

/** What a newcomer finds: who owns the edge. */
export const opening = (table: Table, me: string) =>
  table.slots.flatMap((slot, i): News[] => slot.owner
    ? [{ kind: 'price', who: slot.owner, text: `${slot.owner === me ? 'own' : 'owns'} slot ${i + 1}, for sale at ${coins(slot.price)}` }] : [])

function trades(before: Table, after: Table, me: string): News[] {
  const news: News[] = []
  const prices: News[] = []
  /** What each player's money changed by because of slots alone. */
  const traded = new Map<string, number>()
  const move = (key: string, cents: number) => traded.set(key, (traded.get(key) ?? 0) + cents)

  after.slots.forEach((slot, i) => {
    const old = before.slots[i]
    if (!old || !slot.owner) return
    if (slot.owner !== old.owner) {
      move(slot.owner, -slot.paid)
      if (old.owner) move(old.owner, slot.paid - feeOf(slot.paid))
    } else if (slot.price !== old.price) prices.push({ kind: 'price', who: slot.owner, text: `set slot ${i + 1} to ${coins(slot.price)}` })
  })

  let drops = after.drops - before.drops
  for (const { key, cents } of after.seats) {
    const old = seatOf(before, key)
    const change = cents - (old?.cents ?? (after.practice ? GIFT : cents)) - (traded.get(key) ?? 0)
    if (!old) news.push({ kind: 'seat', who: key, text: after.practice ? 'sat down with 20 free coins' : `sat down with ${plural(Math.round(cents / COIN), 'coin')}` })
    else if (change > 0) news.push({ kind: 'seat', who: key, text: 'took 20 more free coins' })
    if (change < 0 && drops > 0) {
      const n = Math.min(drops, Math.round(-change / COIN))
      drops -= n
      if (n) news.push(dropped(key, n))
    }
  }
  return [...news, ...purchases(before, after, me), ...prices]
}

const purchases = (before: Table, after: Table, me: string): News[] => after.slots.flatMap((slot, i) => {
  const seller = before.slots[i]?.owner
  if (!slot.owner || slot.owner === seller) return []
  const from = seller ? ` from ${seller === me ? 'you' : nameOf(seller)}` : ''
  return [{ kind: 'buy' as const, who: slot.owner, text: `bought slot ${i + 1}${from} for\u00a0${coins(slot.paid)}` }]
})

/** One line for everybody else, one for the player. */
function settled(before: Table, after: Table, me: string): News[] {
  const paid = new Map<string | null, number>()
  const mine: number[] = []
  before.slots.forEach(({ owner }, i) => {
    const won = after.won[i] ?? 0
    if (!won) return
    paid.set(owner, (paid.get(owner) ?? 0) + won)
    if (owner === me) mine.push(i + 1)
  })
  if (!paid.size) return [{ kind: 'push', text: `Push ${after.round}: nothing fell` }]
  const others = [...paid].filter(([owner]) => owner !== me).sort((a, b) => b[1] - a[1])
    .map(([owner, won]) => `${owner ? nameOf(owner) : 'free slots'}\u00a0+${won}`)
  const news: News[] = others.length ? [{ kind: 'push', text: `Push ${after.round}: ${others.join(', ')}` }] : []
  if (mine.length) news.push({ kind: 'won', who: me, text: `won ${plural(paid.get(me)!, 'coin')} past slot ${mine.join(' and ')}` })
  return news
}

function lostSlots(before: Table, after: Table): News[] {
  return before.slots.flatMap((slot, i) => slot.owner && !after.slots[i]?.owner
    ? [{ kind: 'lost' as const, who: slot.owner, text: `could not pay the rent and lost slot ${i + 1}` }] : [])
}
