import type { Feed, Table } from '../game/index.ts'

export type EntryKind = 'seat' | 'buy' | 'price' | 'drop' | 'won' | 'lost' | 'push' | 'holds'

/** One line of the activity list. `who` is a player key, `from` the seller, `coins` how many were dropped or won, `signature` the latest transaction of this page behind it. */
export interface Entry { id: number; at: number; kind: EntryKind; text: string; who?: string; from?: string; slot?: number; coins?: number; signature?: string }

/** A push that is over: the worth that fell past each slot, and what the comparison with the chain said. */
export interface Pushed {
  /** Number of the push, the same as the round of the table after it. */
  round: number
  won: number[]
  /** How many coins were compared and whether each lay where the replay had put it. Null when this page was not there to replay it. */
  check: { coins: number; ok: boolean } | null
}

/** Transactions of one push that this page has sent: the request for the draw, the last step, and how many steps. */
export interface Links { draw?: string; push?: string; steps: number }

/** A move of this page that the rollup has confirmed. */
export interface Sent { kind: EntryKind; signature: string; ms: number }

/** Moves made while trading was closed. They go out when it opens. */
export interface Waiting { drop?: number; buy?: Offer }
/** Buys `slot` for at most `max` cents and asks `ask` for it. */
export interface Offer { slot: number; max: number; ask: number }

export interface HudProps {
  feed: Feed
  /** The table to show now: held back while a push is still playing. */
  table: Table
  /** Slot whose panel is open. */
  chosen: number | null
  onChoose(slot: number | null): void
  onDrop(x?: number): void
  onBuy(offer: Offer): Promise<unknown>
  onReprice(slot: number, ask: number): Promise<unknown>
  /** Takes back a buy that waits for trading to open. */
  onCancel(): void
  /** Takes 20 more free coins after going broke. */
  onRefill(): void
  waiting: Waiting
  /** Moves that are on their way to the rollup. */
  flying: number
  /** The last confirmed move, for a moment after it. */
  receipt: Sent | null
  /** What has just happened to the player, for a moment after it. */
  moment: Entry | null
  /** Why the last move was turned down. */
  notice: string | null
  muted: boolean
  onMute(): void
  /** Newest first. */
  log: Entry[]
  /** Newest first. */
  pushes: Pushed[]
  links: ReadonlyMap<number, Links>
  /** When the table was last heard of, on the clock of `performance.now()`. */
  heard: number
}
