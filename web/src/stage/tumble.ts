// Coins that left the shelf: they tip over the edge, slide off, and clap down into the drawer of their slot.

import * as THREE from 'three'
import { DEPTH, SLOTS, WIDTH, type Coin } from '../game/index.ts'
import { DRAWER, DRAWER_FLOOR, EDGE, TRAY } from './sizes.ts'
import { toneOf, yawOf, type Put } from './coins.ts'
import { kindOf, RADIUS, THICK } from './mint.ts'
import type { Lie } from './rest.ts'

/** What is drawn of a coin: its middle, and how far it leans to the player and to the side. */
interface Pose { x: number; y: number; z: number; lean: number; roll: number }

interface Loose {
  id: number
  value: number
  kind: number
  slot: number
  yaw: number
  x: number
  y: number
  z: number
  /** What it still stands above the shelf when it goes, because it lay on other coins. */
  lift: number
  /** How far its middle has slid past the edge, along the coin, and how fast. */
  past: number
  slide: number
  /** How far it leans over towards the player, and how fast. It comes to rest leaning by `rest`. */
  lean: number
  spin: number
  rest: number
  vy: number
  vz: number
  /** How high the pile under it is: it follows the pile, which changes a whole coin at a time. */
  under: number
  /** How hard the slope of the drawer draws it to its place: it grows in the air. */
  pull: number
  /** What it was drawn off from here when it left the shelf, how fast that changed, and how long ago that was. */
  gap: Pose
  rush: Pose
  age: number
  state: 'tipping' | 'falling' | 'rocking' | 'lying'
}

const GRAVITY = 24
const STEP = 1 / 240
/** How fast a coin forgets how it lay on the shelf, a second. */
const FORGETS = 16
/** How fast a coin follows a pile that sinks under it, a second. */
const SINKS = 22
const POSE = ['x', 'y', 'z', 'lean', 'roll'] as const
/** Coins in a drawer may stand this high; what lies lowest makes room for the next one. */
const DRAWER_ROOM = 0.66
/** A heavy coin takes its time. */
const PACE = [1, 0.94, 0.8] as const

const [COS, SIN] = [Math.cos(TRAY), Math.sin(TRAY)]
const [UP, ACROSS, ALONG] = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)]
const STILL: Pose = { x: 0, y: 0, z: 0, lean: 0, roll: 0 }
const position = new THREE.Vector3()
const turn = new THREE.Quaternion()
const own = new THREE.Quaternion()

/** How far the lowest point of a coin is under its middle, when it leans by `a` against what it falls on. */
const reach = (thick: number, a: number) => (thick / 2) * Math.abs(Math.cos(a)) + RADIUS * Math.abs(Math.sin(a))

export class Tumble {
  #loose: Loose[] = []
  #calm: boolean

  /** `calm` drops the turns and the rebound, for people who asked for less motion. */
  constructor(calm: boolean) {
    this.#calm = calm
  }

  /** A coin of the shelf goes over the edge, from where it is drawn, into the drawer of `slot`. */
  tip(coin: Coin, slot: number, lie: Lie & { vx?: number; vy?: number }) {
    const kind = kindOf(coin.value)
    const yaw = yawOf(coin.id)
    // A coin turns right over only if its number can still be read then.
    const over = !this.#calm && Math.abs(yaw + 0.2) < 0.22
    const loose: Loose = {
      id: coin.id, value: coin.value, kind, slot, yaw, x: lie.x - WIDTH / 2, y: 0, z: 0, lift: lie.lift,
      past: Math.min(0.3, Math.max(0.03, lie.y - DEPTH)), slide: 1.1, lean: Math.max(0, -lie.sy), spin: 0.4,
      rest: over ? Math.PI + TRAY : TRAY, vy: 0, vz: 0, under: 0, pull: 0, gap: { ...STILL }, rush: { ...STILL }, age: 0, state: 'tipping',
    }
    loose.under = this.#pile(loose)
    this.#edge(loose)
    // It goes on from exactly where it was drawn, as fast as it was drawn moving.
    const ahead = { ...loose }
    this.#step(ahead, STEP, () => {})
    const drawn: Pose = { x: loose.x, y: lie.thick / 2 + lie.lift, z: lie.y - DEPTH / 2, lean: Math.atan(-lie.sy), roll: Math.atan(lie.sx) }
    const speed: Pose = { ...STILL, x: lie.vx ?? 0, z: lie.vy ?? 0 }
    for (const key of lie.thick ? POSE : []) {
      const [at, next] = key === 'roll' ? [0, 0] : [loose[key], ahead[key]]
      loose.gap[key] = drawn[key] - at
      loose.rush[key] = speed[key] / PACE[kind]! - (next - at) / STEP
    }
    this.#loose.push(loose)
  }

  /** True while a coin is in the air. */
  get falling() {
    return this.#loose.some(l => l.state !== 'lying')
  }

  /** Where a coin is that hangs on the edge. */
  #edge(coin: Loose) {
    const half = THICK[coin.kind]! / 2
    coin.y = coin.lift + half * Math.cos(coin.lean) - coin.past * Math.sin(coin.lean)
    coin.z = EDGE + half * Math.sin(coin.lean) + coin.past * Math.cos(coin.lean)
  }

  /** The rim hits first: that throws the coin back, or right over. */
  #land(coin: Loose, landed: (coin: Loose) => void) {
    landed(coin)
    Object.assign(coin, { state: 'rocking', spin: coin.rest > 2 ? Math.max(9, coin.spin) : this.#calm ? 0 : -2.5, vy: this.#calm ? 0 : 1.5 })
  }

  #step(coin: Loose, h: number, landed: (coin: Loose) => void) {
    const half = THICK[coin.kind]! / 2
    coin.age += h
    coin.under += (this.#pile(coin) - coin.under) * 20 * h
    const pile = coin.under
    coin.x += (((coin.slot + 0.5) * WIDTH) / SLOTS - WIDTH / 2 + ((coin.id % 7) - 3) * 0.008 - coin.x) * 11 * h
    if (coin.state === 'tipping') {
      // The edge carries it: its weight turns it, and the more it leans the faster it slides.
      coin.spin += (GRAVITY * coin.past * Math.cos(coin.lean)) / (RADIUS ** 2 / 4 + coin.past ** 2) * h
      coin.lean += coin.spin * h
      coin.slide += 0.8 * GRAVITY * Math.sin(coin.lean) * h
      coin.past += coin.slide * h
      coin.lift *= 1 - 12 * h
      const [y, z] = [coin.y, coin.z]
      this.#edge(coin)
      // The further it is out, the more it lies on what is in the drawer already, and slides over it.
      const out = Math.min(1, Math.max(coin.past / (RADIUS * 0.92), coin.lean / 1.25))
      const sunk = out * (pile + reach(half * 2, coin.lean - TRAY)) - (coin.z - EDGE - DRAWER) * SIN - (coin.y - DRAWER_FLOOR) * COS
      if (sunk > 0) {
        coin.y += sunk * COS
        coin.z += sunk * SIN
      }
      if (out < 1) return
      if (sunk > 0) this.#land(coin, landed)
      else Object.assign(coin, { state: 'falling', vy: (coin.y - y) / h, vz: (coin.z - z) / h })
      return
    }
    // The floor of a drawer slopes towards the player: `along` is down the slope, `above` straight off it.
    const [dy, dz] = [coin.y - DRAWER_FLOOR, coin.z - EDGE - DRAWER]
    let [along, above] = [dz * COS - dy * SIN, dz * SIN + dy * COS]
    const floor = pile + reach(half * 2, coin.lean - TRAY)
    coin.vy -= GRAVITY * h
    if (coin.state === 'falling') {
      coin.lean += coin.spin * h
      along += (coin.vz * COS - coin.vy * SIN) * h
      above += (coin.vz * SIN + coin.vy * COS) * h
      if (above <= floor) this.#land(coin, landed)
    } else {
      const way = coin.rest - coin.lean
      coin.spin += Math.sign(way) * 70 * h
      const next = coin.lean + coin.spin * h
      // It claps down flat, and once more, softly.
      if (Math.sign(coin.rest - next) !== Math.sign(way)) {
        coin.lean = coin.rest
        if (Math.abs(coin.spin) < 2.2 || this.#calm) Object.assign(coin, { state: 'lying', vy: 0, vz: 0 })
        else coin.spin *= -0.24
      } else coin.lean = next
      above += coin.vy * h
    }
    const stop = -0.68 - 0.45 * Math.max(0, pile + half - 0.2)
    coin.pull += (14 - coin.pull) * 18 * h
    along += (stop - along) * coin.pull * h
    if (coin.state === 'lying') this.#sink(coin.slot)
    above = Math.max(above, pile + reach(half * 2, coin.lean - TRAY))
    coin.y = DRAWER_FLOOR + above * COS - along * SIN
    coin.z = EDGE + DRAWER + above * SIN + along * COS
  }

  /** Moves every loose coin on by `dt` and draws it; `landed` is told when one hits its drawer. True while any is still moving. */
  write(put: Put, dt: number, landed: (coin: Loose) => void): boolean {
    let busy = false
    for (const coin of [...this.#loose]) {
      for (let left = dt * PACE[coin.kind]!; left > 0 && coin.state !== 'lying'; left -= STEP) {
        this.#step(coin, Math.min(left, STEP), landed)
        busy = true
      }
    }
    for (const coin of this.#loose) {
      if (coin.state === 'lying') {
        // What lay under it may have gone: it settles.
        const half = THICK[coin.kind]! / 2
        const above = this.#pile(coin) + half
        const along = -0.68 - 0.45 * Math.max(0, above - 0.2)
        const [y, z] = [DRAWER_FLOOR + above * COS - along * SIN, EDGE + DRAWER + above * SIN + along * COS]
        if (Math.abs(y - coin.y) + Math.abs(z - coin.z) > 1e-3) busy = true
        // A damped spring: it sets out and stops softly.
        const [near, dy, dz] = [Math.exp(-dt * SINKS), coin.y - y, coin.z - z]
        const [py, pz] = [coin.vy + SINKS * dy, coin.vz + SINKS * dz]
        Object.assign(coin, { y: y + (dy + py * dt) * near, z: z + (dz + pz * dt) * near, vy: (coin.vy - SINKS * py * dt) * near, vz: (coin.vz - SINKS * pz * dt) * near })
      }
      const off = (key: keyof Pose) => (coin.gap[key] + (coin.rush[key] + FORGETS * coin.gap[key]) * coin.age) * Math.exp(-FORGETS * coin.age)
      turn.setFromAxisAngle(ACROSS, coin.lean + off('lean')).multiply(own.setFromAxisAngle(UP, coin.yaw)).premultiply(own.setFromAxisAngle(ALONG, off('roll')))
      put(coin.kind, position.set(coin.x + off('x'), coin.y + off('y'), coin.z + off('z')), turn, toneOf(coin.id))
    }
    return busy
  }

  /** How high the coins stand that landed in this drawer before `coin`. */
  #pile(coin: Loose): number {
    let high = 0
    for (const other of this.#loose) {
      if (other === coin) break
      if (other.slot === coin.slot && (other.state === 'lying' || other.state === 'rocking')) high += THICK[other.kind]!
    }
    return high
  }

  /** Takes the lowest coins out of a drawer that is too full. */
  #sink(slot: number) {
    const lying = this.#loose.filter(l => l.slot === slot && l.state === 'lying')
    let high = lying.reduce((sum, l) => sum + THICK[l.kind]!, 0)
    for (const low of lying.slice(0, -1)) {
      if (high <= DRAWER_ROOM) return
      high -= THICK[low.kind]!
      this.#loose.splice(this.#loose.indexOf(low), 1)
    }
  }
}
