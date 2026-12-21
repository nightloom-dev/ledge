import type { Feed, Table } from '../game/index.ts'

export type EntryKind = 'seat' | 'buy' | 'price' | 'drop' | 'won' | 'lost' | 'push'

/** One line of the activity list. `who` is a player key, `coins` how many were dropped, `signature` the latest transaction of this page behind it. */
export interface Entry { id: number; at: number; kind: EntryKind; text: string; who?: string; coins?: number; signature?: string }

/** `steps` counts the transactions that kept the table going, `step` is the latest that moved the pusher. */
export interface Checks { done: number; matched: number; lastRound: number | null; moves: number; lastMs: number | null; steps: number; step: string | null }

export interface HudProps {
  feed: Feed
  /** The table to show now: held back while a push is still playing. */
  table: Table
  /** Slot whose panel is open. */
  chosen: number | null
  onChoose(slot: number | null): void
  onDrop(x?: number): void
  onBuy(slot: number, max: number, ask: number): Promise<unknown>
  onReprice(slot: number, ask: number): Promise<unknown>
  /** Takes 20 more free coins after going broke. */
  onRefill(): void
  /** A drop is waiting for trading to open. */
  waiting: boolean
  muted: boolean
  onMute(): void
  plate(slot: number): { x: number; y: number }
  /** Newest first. */
  log: Entry[]
  checks: Checks
  /** Why the last move was turned down. */
  notice: string | null
}
