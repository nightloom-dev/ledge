// How the page sees a table, wherever it lives. `chain` provides the real one, `LocalFeed` one without a chain.

import type { Reason } from './engine.ts'
import type { Table } from './table.ts'

/** What became of a move. `signature` is the transaction, `ms` the time until the rollup confirmed it. */
export type Receipt = { ok: true; signature: string; ms: number } | { ok: false; reason: Reason | 'offline' }

export interface Feed {
  /** The player's key, in hex. */
  readonly me: string
  /** Latest table and its raw bytes; null until the first one arrives. */
  readonly latest: { table: Table; bytes: Uint8Array } | null
  /** Milliseconds until the current phase may move on. */
  left(): number
  /** Length of one push step in milliseconds. */
  readonly stepMs: number
  /** Called on every change of the table. Returns a function that stops it. */
  watch(fn: () => void): () => void
  /** Takes a seat, or refills it with free coins after going broke. */
  join(): Promise<Receipt>
  /** Drops one coin at `x`, in coin diameters from the left wall. */
  drop(x: number): Promise<Receipt>
  /** Buys a slot for at most `max` cents and offers it on at `ask` cents. */
  buy(slot: number, max: number, ask: number): Promise<Receipt>
  reprice(slot: number, ask: number): Promise<Receipt>
}
