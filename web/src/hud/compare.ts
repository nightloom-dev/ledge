// What happened between two tables that follow each other. The chain sends tables, not events.

import { COIN, isRegular, nameOf, seatOf, type Table } from '../game/index.ts'
import { coins, list, plural } from './money.ts'
import type { Entry } from './types.ts'

export type News = Omit<Entry, 'id' | 'at' | 'signature'>

/** What a practice table gives to a newcomer. */
export const GIFT = 20 * COIN
/** Share of a sale that goes back to the shelf. */
export const feeOf = (price: number) => Math.floor((price * 5) / 100)

export const dropped = (who: string, n: number): News => ({ kind: 'drop', who, coins: n, text: n === 1 ? 'dropped a coin' : `dropped ${n} coins` })

/** Whether `now` is a late answer from before `then`. A table that was set up anew starts far back, and counts as newer. */
export function isLate(now: Table, then: Table): boolean {
  const at = (t: Table) => t.round * 100 + { open: 0, drawing: 1, pushing: 2 + t.step }[t.phase]
  return at(now) < at(then) && then.round - now.round <= 1
}

/** Who owns the edge, for a page that has just opened. */
export function holders(table: Table, me: string): News[] {
  const owned = new Map<string, number[]>()
  table.slots.forEach(({ owner }, i) => { if (owner) owned.set(owner, [...owned.get(owner) ?? [], i]) })
  const free = table.slots.flatMap(({ owner }, i) => (owner ? [] : [i]))
  const news = [...owned].map(([who, slots]): News => {
    const cheapest = slots.reduce((a, b) => (table.slots[b]!.price < table.slots[a]!.price ? b : a))
    const asks = `${slots.length > 1 ? 'from' : 'for'}\u00a0${coins(table.slots[cheapest]!.price)}`
    return { kind: 'holds', who, slot: cheapest, text: who === me ? `hold ${list('slot', slots)}` : `holds ${list('slot', slots)}, yours ${asks}` }
  })
  // The last one ends up on top.
  if (free.length) {
    const all = free.length === table.slots.length
    news.push({ kind: 'holds', slot: free[0]!, text: `${all ? 'Every slot is' : `${list('Slot', free)} ${free.length > 1 ? 'are' : 'is'}`} free, 1\u00a0coin${free.length > 1 ? ' each' : ''}` })
  }
  return news
}

/** Oldest first. `me` is written as "you". */
export function compare(before: Table, after: Table, me: string): News[] {
  if (after.round === before.round) return trades(before, after, me)
  // The regulars make their moves together with the last step of the push.
  return [...settled(before, after, me), ...lostSlots(before, after), ...purchases(before, after, me)]
}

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
    } else if (slot.price !== old.price) {
      move(slot.owner, -loweringCosts(old.price, slot.price))
      prices.push({ kind: 'price', who: slot.owner, slot: i, text: `set slot ${i + 1} to ${coins(slot.price)}` })
    }
  })

  let drops = after.drops - before.drops
  for (const { key, cents } of after.seats) {
    const old = seatOf(before, key)
    const change = cents - (old?.cents ?? (after.practice ? GIFT : cents)) - (traded.get(key) ?? 0)
    if (!old) news.push({ kind: 'seat', who: key, text: after.practice ? 'sat down with 20 free coins' : `sat down with ${plural(Math.round(cents / COIN), 'coin')}` })
    else if (change >= COIN) news.push({ kind: 'seat', who: key, text: 'took 20 more free coins' })
    if (change < 0 && drops > 0) {
      const n = Math.min(drops, Math.round(-change / COIN))
      drops -= n
      if (n) news.push(dropped(key, n))
    }
  }
  return [...news, ...purchases(before, after, me), ...prices]
}

/** What an owner pays at once for asking less than before, in cents. */
export const loweringCosts = (from: number, to: number) => Math.floor((Math.max(0, from - to) * 4) / 100)

const purchases = (before: Table, after: Table, me: string): News[] => after.slots.flatMap((slot, i) => {
  const seller = before.slots[i]?.owner
  if (!slot.owner || slot.owner === seller) return []
  const from = seller ? ` from ${seller === me ? 'you' : nameOf(seller)}` : ''
  return [{ kind: 'buy' as const, who: slot.owner, slot: i, ...(seller && { from: seller }), text: `bought slot ${i + 1}${from} for\u00a0${coins(slot.paid)}` }]
})

/** One line for everybody else, one for the player. */
function settled(before: Table, after: Table, me: string): News[] {
  const paid = new Map<string | null, number>()
  const mine: number[] = []
  before.slots.forEach(({ owner }, i) => {
    const won = after.won[i] ?? 0
    if (!won) return
    paid.set(owner, (paid.get(owner) ?? 0) + won)
    if (owner === me) mine.push(i)
  })
  if (!paid.size) return [{ kind: 'push', text: `Push ${after.round}: nothing fell` }]
  const others = [...paid].filter(([owner]) => owner !== me).sort((a, b) => b[1] - a[1])
    .map(([owner, won]) => `${owner ? nameOf(owner) : 'free\u00a0slots'}\u00a0+${won}`)
  const news: News[] = others.length ? [{ kind: 'push', text: `Push ${after.round}: ${others.join(', ')}` }] : []
  if (mine.length) news.push({ kind: 'won', who: me, slot: mine[0]!, coins: paid.get(me)!, text: `won ${paid.get(me)} past ${list('slot', mine)}` })
  return news
}

/** A regular may also give a slot up for a better one, and the table does not say which it was. */
function lostSlots(before: Table, after: Table): News[] {
  return before.slots.flatMap((slot, i) => slot.owner && !after.slots[i]?.owner
    ? [{ kind: 'lost' as const, who: slot.owner, slot: i, text: isRegular(slot.owner) ? `gave up slot ${i + 1}, it is free now` : `could not pay the rent and lost slot ${i + 1}` }] : [])
}
