// The game crate in WebAssembly: replays pushes that happened on chain, and runs a table without a chain for tests.

import { PUSH_STEPS, readTable, slotAt, TABLE_BYTES, type Coin, type Table } from './table.ts'

/** One coin going over the edge: at which step, where, and past which slot. */
export interface Fall { step: number; coin: Coin; slot: number }

/** A whole push, worked out ahead: coins after every step from the current one to the last. */
export interface Push {
  round: number
  firstStep: number
  reach: number
  tilt: number
  frames: Coin[][]
  falls: Fall[]
  /** What the table must look like once the chain is done. */
  end: Uint8Array
}

/** Reasons a move is turned down, in the order of `Refused` in crates/game/src/rules.rs. */
export const REASONS = ['closed', 'table-full', 'no-seat', 'no-such-slot', 'too-poor', 'too-expensive', 'bad-price', 'already-yours', 'not-yours', 'shelf-full', 'too-early', 'cash-table', 'practice-table', 'broken'] as const
export type Reason = (typeof REASONS)[number]

interface Exports {
  memory: WebAssembly.Memory
  table_ptr(): number
  table_len(): number
  bytes_ptr(): number
  set(open: number, step: number, hopper: number): void
  join(): number
  drop_coin(now: number, x: number): number
  buy(now: number, slot: number, max: number, ask: number): number
  reprice(now: number, slot: number, ask: number): number
  close(now: number): number
  land(now: number): number
  tick(): number
}

export class Engine {
  readonly wasm: Exports

  constructor(wasm: Exports) {
    if (wasm.table_len() !== TABLE_BYTES) throw new Error(`table is ${wasm.table_len()} bytes, expected ${TABLE_BYTES}`)
    this.wasm = wasm
  }

  static async load(source: BufferSource | Promise<Response>): Promise<Engine> {
    const module = source instanceof Promise ? await WebAssembly.instantiateStreaming(source) : await WebAssembly.instantiate(source)
    return new Engine(module.instance.exports as unknown as Exports)
  }

  get bytes(): Uint8Array {
    return new Uint8Array(this.wasm.memory.buffer, this.wasm.table_ptr(), TABLE_BYTES)
  }

  /** Sets the 32 bytes that the next call reads: a player key or a random draw. */
  give(bytes: Uint8Array): this {
    new Uint8Array(this.wasm.memory.buffer, this.wasm.bytes_ptr(), 32).set(bytes)
    return this
  }

  /** Plays a push to its end from a table in the `pushing` phase, the way the program will. */
  replay(start: Uint8Array): Push {
    this.bytes.set(start)
    const table = readTable(this.bytes)
    const push: Push = { round: table.round, firstStep: table.step, reach: table.reach, tilt: table.tilt, frames: [], falls: [], end: start }
    let { coins: before, won } = table
    for (let step = table.step; step < PUSH_STEPS; step++) {
      this.wasm.tick()
      const now = readTable(this.bytes)
      const there = new Map(now.coins.map(c => [c.id, c]))
      // The last step refills the shelf: a new coin may get the place, and so the id, of one that has just fallen.
      const gone = before.filter(c => { const n = there.get(c.id); return n?.value !== c.value || n.y < c.y - 1 })
      // Near a border the place before the step does not tell the slot, so the falls follow what the program paid.
      const due = now.won.map((sum, i) => sum - won[i]!)
      const pay = (coin: Coin, slot: number) => {
        if (!(due[slot]! >= coin.value)) return false
        due[slot]! -= coin.value
        return push.falls.push({ step, coin, slot }) > 0
      }
      for (const coin of gone.filter(c => !pay(c, slotAt(c.x)))) {
        const near = slotAt(coin.x)
        if (!pay(coin, near - 1) && !pay(coin, near + 1)) push.falls.push({ step, coin, slot: near })
      }
      push.frames.push(now.coins)
      ;({ coins: before, won } = now)
    }
    push.end = this.bytes.slice()
    return push
  }

  read(): Table {
    return readTable(this.bytes)
  }
}
