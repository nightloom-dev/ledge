// Sends the player's moves. A player without a seat gets one on the way, so nobody has to sign up.

import { type Feed, type Receipt } from '../game/index.ts'
import type { EntryKind, Offer, Sent } from './types.ts'

type Refusal = Extract<Receipt, { ok: false }>['reason']

const WORDS: Record<Refusal, string> = {
  closed: 'Trading had just closed. Try again in the next round.',
  'table-full': 'All 64 seats are taken. One frees up when a player stays quiet for a while.',
  'no-seat': 'Your seat went to someone else. Try again to take a new one.',
  'no-such-slot': 'There is no such slot.',
  'too-poor': 'You do not have enough coins for that.',
  'too-expensive': 'The price went up before your offer arrived. Nothing was paid.',
  'bad-price': 'A price is between 1 and 10,000 coins.',
  'already-yours': 'That slot is already yours.',
  'not-yours': 'Someone has just bought that slot from you.',
  'shelf-full': 'Enough coins for this round. Drop more after the push.',
  'too-early': 'Too early. Try again in a moment.',
  'cash-table': 'This table is played for devnet SOL. Pay in at the top right to sit down.',
  'practice-table': 'This is a practice table.',
  broken: 'The program refused: the money would not add up.',
  offline: 'No answer from the network. Try again.',
}

/** What the page wants to hear about its moves. */
export interface Ears {
  flying(change: 1 | -1): void
  sent(move: Sent): void
  refused(why: string): void
}

export class Moves {
  #feed: Feed
  #ears: Ears

  constructor(feed: Feed, ears: Ears) {
    this.#feed = feed
    this.#ears = ears
  }

  drop(x: number) { return this.#send('drop', () => this.#feed.drop(x)) }
  buy({ slot, max, ask }: Offer) { return this.#send('buy', () => this.#feed.buy(slot, max, ask)) }
  reprice(slot: number, ask: number) { return this.#send('price', () => this.#feed.reprice(slot, ask)) }
  join() { return this.#send('seat', () => this.#feed.join()) }

  async #send(kind: EntryKind, move: () => Promise<Receipt>): Promise<Receipt> {
    const answer = () => move().catch((): Receipt => ({ ok: false, reason: 'offline' }))
    this.#ears.flying(1)
    let receipt = await answer()
    if (!receipt.ok && receipt.reason === 'no-seat' && kind !== 'seat') {
      await this.join()
      receipt = await answer()
    }
    this.#ears.flying(-1)
    if (receipt.ok) this.#ears.sent({ kind, signature: receipt.signature, ms: receipt.ms })
    else this.#ears.refused(WORDS[receipt.reason])
    return receipt
  }
}
