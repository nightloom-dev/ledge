// Sends the player's moves. A player without a seat gets one on the way, so nobody has to sign up.

import { type Feed, type Receipt } from '../game/index.ts'
import type { EntryKind } from './types.ts'

type Refusal = Extract<Receipt, { ok: false }>['reason']

const WORDS: Record<Refusal, string> = {
  closed: 'Trading had just closed. Try again in the next round.',
  'table-full': 'All 64 seats are taken. One frees up when a player stays quiet for a while.',
  'no-seat': 'Your seat went to someone else. Try again to take a new one.',
  'no-such-slot': 'There is no such slot.',
  'too-poor': 'You do not have enough coins for that.',
  'too-expensive': 'The price went up before your offer arrived.',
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

export interface Sent { kind: EntryKind; signature: string; ms: number }

export class Moves {
  #feed: Feed
  #sent: (move: Sent) => void
  #refused: (why: string) => void

  constructor(feed: Feed, sent: (move: Sent) => void, refused: (why: string) => void) {
    this.#feed = feed
    this.#sent = sent
    this.#refused = refused
  }

  drop(x: number) { return this.#send('drop', () => this.#feed.drop(x)) }
  buy(slot: number, max: number, ask: number) { return this.#send('buy', () => this.#feed.buy(slot, max, ask)) }
  reprice(slot: number, ask: number) { return this.#send('price', () => this.#feed.reprice(slot, ask)) }
  join() { return this.#send('seat', () => this.#feed.join()) }

  async #send(kind: EntryKind, move: () => Promise<Receipt>): Promise<Receipt> {
    const answer = () => move().catch((): Receipt => ({ ok: false, reason: 'offline' }))
    let receipt = await answer()
    if (!receipt.ok && receipt.reason === 'no-seat' && kind !== 'seat') {
      await this.join()
      receipt = await answer()
    }
    if (receipt.ok) this.#sent({ kind, ...receipt })
    else this.#refused(WORDS[receipt.reason])
    return receipt
  }
}
