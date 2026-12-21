// The rollup counts slots, the page counts milliseconds. This turns one into the other,
// and decides when this page should push the table on.

import type { Phase } from '../game/table.ts'

/** Slot length seen on the MagicBlock devnet rollup, used until enough has been seen to measure it. */
const GUESS_MS = 10

export class SlotClock {
  ms = GUESS_MS
  #ref: { slot: number; at: number } | null = null
  #marks: { slot: number; at: number }[] = []

  get known() { return this.#ref !== null }

  /** The current slot, as far as this page can tell. */
  now(at: number) {
    return this.#ref ? this.#ref.slot + Math.floor((at - this.#ref.at) / this.ms) : 0
  }

  /** A slot number that arrived at local time `at`. */
  saw(slot: number, at: number) {
    const guess = this.now(at)
    // Far off: the computer slept or the network was gone. Start measuring again.
    if (this.#ref && Math.abs(slot - guess) > 300) [this.#ref, this.#marks] = [null, []]
    // News that runs ahead of the guess was delayed the least; an old reference drifts, so it is replaced too.
    if (!this.#ref || slot >= guess || at - this.#ref.at > 2000) this.#ref = { slot, at }
    const last = this.#marks.at(-1)
    if (!last || at - last.at >= 500) this.#marks.push({ slot, at })
    if (this.#marks.length > 20) this.#marks.shift()
    const first = this.#marks[0]!
    if (at - first.at >= 1000 && slot > first.slot) this.ms = Math.min(500, Math.max(2, (at - first.at) / (slot - first.slot)))
  }
}

/** The last move this page sent to keep the table going. `done` is when the rollup answered. */
export interface Sent { deadline: number; at: number; done: number | null }

/**
 * There is no server: every open page moves the table on once a deadline has passed.
 * `overdue` is milliseconds since the deadline, `jitter` a random wait so that pages do not all send at once.
 * The same move is not sent again while it is on its way, unless 600 ms have passed.
 */
export function nextMove(table: { phase: Phase; deadline: number }, overdue: number, sent: Sent | null, at: number, jitter: number, hidden: boolean): 'close' | 'tick' | null {
  if (hidden || overdue < jitter) return null
  // After the answer the new table needs a moment to arrive.
  if (sent && sent.deadline === table.deadline && at - sent.at < 600 && (sent.done === null || at - sent.done < 100)) return null
  return table.phase === 'pushing' ? 'tick' : 'close'
}
