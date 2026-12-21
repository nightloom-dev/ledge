// The table on the MagicBlock devnet rollup, seen and played from this page.

import type { Engine } from '../game/engine.ts'
import type { Feed, Receipt } from '../game/feed.ts'
import { hex, seatOf } from '../game/table.ts'
import { CashDesk } from './cash.ts'
import { nextMove, type Sent } from './clock.ts'
import { playerKey } from './key.ts'
import { LiveTable } from './live.ts'
import * as move from './moves.ts'
import type { Keypair, PublicKey, TransactionInstruction } from './moves.ts'
import { Sender } from './send.ts'

export const ROLLUP = 'https://devnet-eu.magicblock.app'

/** `?rpc=` may point only at this computer or at MagicBlock. */
export function endpointFrom(rpc: string | null): string {
  try {
    const url = new URL(rpc ?? '')
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    if ((local && /^https?:$/.test(url.protocol)) || (url.protocol === 'https:' && url.hostname.endsWith('.magicblock.app'))) return url.origin
  } catch { /* not an address */ }
  return ROLLUP
}

/** `?table=`, the practice table 1 by default. */
export const tableFrom = (id: string | null) => (id && /^[1-9]\d{0,14}$/.test(id) ? Number(id) : 1)

export class ChainFeed implements Feed {
  readonly me: string
  cash?: CashDesk
  /** Hears about every move sent to keep the table going; for timing from the terminal. */
  onKept: ((move: 'close' | 'tick', receipt: Receipt, sentAt: number) => void) | null = null
  #key: Keypair
  #table: PublicKey
  #identity: PublicKey
  #live: LiveTable
  #sender = new Sender()
  #sent: Sent | null = null
  #jitter = 0
  #timer: ReturnType<typeof setInterval>

  static async open({ endpoint, table, key }: { endpoint: string; table: number; key: Keypair }) {
    return new ChainFeed(endpoint, key, await move.tableAddress(table), await move.identityAddress())
  }

  private constructor(endpoint: string, key: Keypair, table: PublicKey, identity: PublicKey) {
    this.#key = key
    this.#table = table
    this.#identity = identity
    this.me = hex(key.publicKey.toBytes())
    this.#live = new LiveTable(endpoint, table)
    this.#timer = setInterval(() => this.#keepMoving(), 10)
  }

  /** Opens the cash desk once the table has shown that it plays for SOL. */
  withCash() {
    this.cash ??= new CashDesk(this.#key, this.#table, {
      changed: () => { for (const fn of this.#live.watchers) fn() },
      rollup: instruction => this.#send(instruction),
      seated: () => this.latest !== null && seatOf(this.latest.table, this.me) !== undefined,
    })
  }

  get latest() { return this.#live.latest }

  get stepMs() { return (this.latest?.table.stepSlots ?? 11) * this.#live.clock.ms }

  left() {
    const { clock, latest } = this.#live
    return latest && clock.known ? Math.max(0, (latest.table.deadline - clock.now(performance.now())) * clock.ms) : 0
  }

  watch(fn: () => void) {
    this.#live.watchers.add(fn)
    return () => { this.#live.watchers.delete(fn) }
  }

  stop() {
    clearInterval(this.#timer)
    this.#live.stop()
  }

  join() { return this.#send(move.join(this.#key.publicKey, this.#table)) }
  drop(x: number) { return this.#seated(move.dropCoin(this.#key.publicKey, this.#table, x)) }
  buy(slot: number, max: number, ask: number) { return this.#seated(move.buy(this.#key.publicKey, this.#table, slot, max, ask)) }
  reprice(slot: number, ask: number) { return this.#send(move.reprice(this.#key.publicKey, this.#table, slot, ask)) }

  /** Takes a seat in the same transaction when the player has none yet. */
  #seated(action: TransactionInstruction) {
    const seated = this.latest && seatOf(this.latest.table, this.me)
    return this.#send(...(seated ? [action] : [move.join(this.#key.publicKey, this.#table), action]))
  }

  #send(...moves: TransactionInstruction[]) {
    return this.#sender.send(this.#live.connection, this.#key, moves)
  }

  #keepMoving() {
    const { clock, latest } = this.#live
    if (!latest || !clock.known) return
    const at = performance.now()
    const overdue = (clock.now(at) - latest.table.deadline) * clock.ms
    const next = nextMove(latest.table, overdue, this.#sent, at, this.#jitter, globalThis.document?.hidden ?? false)
    if (!next) return
    const sent: Sent = this.#sent = { deadline: latest.table.deadline, at, done: null }
    this.#jitter = Math.random() * 30
    void this.#send(next === 'tick' ? move.tick(this.#table) : move.close(this.#key.publicKey, this.#table, this.#identity)).then(receipt => {
      sent.done = performance.now()
      this.onKept?.(next, receipt, at)
    })
  }
}

export async function connect(_engine: Engine): Promise<Feed> {
  const query = new URLSearchParams(globalThis.location?.search)
  const feed = await ChainFeed.open({ endpoint: endpointFrom(query.get('rpc')), table: tableFrom(query.get('table')), key: await playerKey() })
  const first = feed.watch(() => {
    if (!feed.latest) return
    first()
    if (!feed.latest.table.practice) feed.withCash()
  })
  return feed
}
