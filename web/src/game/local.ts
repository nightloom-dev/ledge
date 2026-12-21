// A table that lives in this page only: the same rules, no chain. For tests and for working on the page.

import { Engine, REASONS } from './engine.ts'
import type { Feed, Receipt } from './feed.ts'
import { hex, readTable, type Table } from './table.ts'

const SLOT_MS = 10
const [OPEN, STEP] = [500, 11]

export class LocalFeed implements Feed {
  readonly stepMs = STEP * SLOT_MS
  latest: { table: Table; bytes: Uint8Array } | null = null
  readonly me: string
  #engine: Engine
  #key: Uint8Array
  #watchers = new Set<() => void>()
  #born = performance.now()

  constructor(engine: Engine, key = crypto.getRandomValues(new Uint8Array(32))) {
    this.#engine = engine
    this.#key = key
    this.me = hex(key)
    engine.give(crypto.getRandomValues(new Uint8Array(32))).wasm.set(OPEN, STEP, 200)
    this.#seatNeighbours()
    this.#changed()
    setInterval(() => this.#beat(), 40)
  }

  get #now() { return Math.floor((performance.now() - this.#born) / SLOT_MS) }

  left() { return Math.max(0, ((this.latest?.table.deadline ?? 0) - this.#now) * SLOT_MS) }

  watch(fn: () => void) {
    this.#watchers.add(fn)
    return () => { this.#watchers.delete(fn) }
  }

  join() { return this.#move(w => w.join()) }
  drop(x: number) { return this.#move(w => w.drop_coin(this.#now, Math.round(x * 1024))) }
  buy(slot: number, max: number, ask: number) { return this.#move(w => w.buy(this.#now, slot, max, ask)) }
  reprice(slot: number, ask: number) { return this.#move(w => w.reprice(this.#now, slot, ask)) }

  async #move(call: (wasm: Engine['wasm']) => number, key = this.#key): Promise<Receipt> {
    if (this.latest) this.#engine.bytes.set(this.latest.bytes)
    const code = call(this.#engine.give(key).wasm)
    if (code) return { ok: false, reason: REASONS[code - 1] ?? 'broken' }
    this.#changed()
    return { ok: true, signature: 'local', ms: 0 }
  }

  /** A few earlier players, so that some slots already have an owner. */
  #seatNeighbours() {
    const wasm = this.#engine.wasm
    for (const [slot, ask] of [[2, 640], [4, 220], [7, 970]] as const) {
      this.#engine.give(crypto.getRandomValues(new Uint8Array(32)))
      wasm.join()
      wasm.buy(-1, slot, 100, ask)
    }
  }

  #beat() {
    const { table, bytes } = this.latest!
    if (this.#now < table.deadline) return
    this.#engine.bytes.set(bytes)
    if (table.phase === 'open') this.#engine.wasm.close(this.#now)
    else if (table.phase === 'drawing') this.#engine.give(crypto.getRandomValues(new Uint8Array(32))).wasm.land(this.#now)
    else this.#engine.wasm.tick()
    if (table.phase === 'open') new DataView(this.#engine.bytes.buffer, this.#engine.bytes.byteOffset).setBigUint64(16, BigInt(this.#now + 30), true)
    this.#changed()
  }

  #changed() {
    const bytes = this.#engine.bytes.slice()
    this.latest = { table: readTable(bytes), bytes }
    for (const fn of this.#watchers) fn()
  }
}
