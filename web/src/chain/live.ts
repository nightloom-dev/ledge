// The table as the rollup has it: a subscription for speed, a poll in case the socket dies.

import { readTable, TABLE_BYTES, type Table } from '../game/table.ts'
import { SlotClock } from './clock.ts'
import { Connection, type PublicKey } from './moves.ts'
import { within } from './send.ts'

const POLL_MS = 2000
/** Slots arrive all the time; this much silence means the socket is gone. Doubles while it stays gone. */
const SILENCE_MS = 3000

export class LiveTable {
  connection!: Connection
  latest: { table: Table; bytes: Uint8Array } | null = null
  readonly clock = new SlotClock()
  readonly watchers = new Set<() => void>()
  #endpoint: string
  #address: PublicKey
  #ids: [account: number, slot: number] | null = null
  #slot = 0
  #heard = 0
  #silence = SILENCE_MS
  #timer: ReturnType<typeof setTimeout> | undefined
  #polling = false
  #stopped = false
  #wake = () => { void this.#poll() }

  constructor(endpoint: string, address: PublicKey) {
    this.#endpoint = endpoint
    this.#address = address
    this.#subscribe()
    void this.#poll()
    globalThis.addEventListener?.('online', this.#wake)
    globalThis.document?.addEventListener('visibilitychange', this.#wake)
  }

  stop() {
    this.#stopped = true
    clearTimeout(this.#timer)
    this.#unsubscribe()
    globalThis.removeEventListener?.('online', this.#wake)
    globalThis.document?.removeEventListener('visibilitychange', this.#wake)
  }

  #subscribe() {
    this.#unsubscribe()
    const local = /^https?:\/\/(localhost|127\.0\.0\.1)\b/.test(this.#endpoint)
    // A local validator keeps its socket on the next port, which the library works out by itself.
    const connection = this.connection = new Connection(this.#endpoint, { commitment: 'processed', ...(!local && { wsEndpoint: this.#endpoint.replace(/^http/, 'ws') }) })
    this.#heard = performance.now()
    this.#ids = [
      connection.onAccountChange(this.#address, (info, context) => this.#take(info.data, Number(context.slot)), 'processed'),
      connection.onSlotChange(({ slot }) => {
        this.#silence = SILENCE_MS
        this.#heard = performance.now()
        this.clock.saw(Number(slot), this.#heard)
      }),
    ]
  }

  #unsubscribe() {
    if (!this.#ids) return
    this.connection.removeAccountChangeListener(this.#ids[0]).catch(() => {})
    this.connection.removeSlotChangeListener(this.#ids[1]).catch(() => {})
    this.#ids = null
  }

  async #poll() {
    if (this.#polling || this.#stopped) return
    this.#polling = true
    clearTimeout(this.#timer)
    try {
      const { value, context } = await within(4000, this.connection.getAccountInfoAndContext(this.#address, 'processed'))
      this.clock.saw(Number(context.slot), performance.now())
      if (value) this.#take(value.data, Number(context.slot))
    } catch { /* the next poll tries again */ }
    this.#polling = false
    if (this.#stopped) return
    if (performance.now() - this.#heard > this.#silence) {
      this.#silence = Math.min(30_000, this.#silence * 2)
      this.#subscribe()
    }
    this.#timer = setTimeout(this.#wake, POLL_MS)
  }

  /** Newest wins. The account holds 8 bytes of discriminator, the game, then what only the program needs. */
  #take(data: Uint8Array, slot: number) {
    if (this.#stopped || data.length < 8 + TABLE_BYTES || slot < this.#slot) return
    this.#slot = slot
    const bytes = new Uint8Array(data.subarray(8, 8 + TABLE_BYTES))
    const before = this.latest?.bytes
    if (before && bytes.every((byte, i) => byte === before[i])) return
    this.latest = { table: readTable(bytes), bytes }
    for (const fn of this.watchers) fn()
  }
}
