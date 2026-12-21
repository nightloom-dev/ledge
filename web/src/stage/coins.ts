// The coins lying on the shelf: where each one is, what it lies on, how a new one falls in.

import * as THREE from 'three'
import { DEPTH, WIDTH, type Coin } from '../game/index.ts'
import { kindOf, RADIUS, THICK } from './mint.ts'
import { part, settle, STACKED, type Lie } from './rest.ts'

/** Writes one coin into the instanced meshes. `tone` is how light its plastic came out, around 1. */
export type Put = (kind: number, position: THREE.Vector3, turn: THREE.Quaternion, tone: number) => void

/** The camera stands a little to the right of the machine: turned by this much, a number looks upright. */
export const UPRIGHT = 0.2
/** Every coin is turned its own way, but no number further than this from upright. */
export const yawOf = (id: number) => UPRIGHT + (((id * 0.6180339887 + 0.21) % 1) - 0.5) * 1.05
/** No two castings are quite the same shade. */
export const toneOf = (id: number) => 0.95 + ((id * 0.7548776662) % 1) * 0.1

interface Piece extends Lie {
  id: number
  value: number
  kind: number
  /** Where the rules have it; `x` and `y` are where it is drawn. */
  at: { x: number; y: number }
  /** Order of arrival: a later coin lies on top of an earlier one. */
  born: number
  /** When it starts to fall in, in ms; 0 once it lies still. */
  since: number
  /** Whether it slides out of the hopper over the pusher, or drops from above. */
  slides: boolean
  /** Whether its landing has been heard. */
  rang: boolean
  /** The pose the pile gives it; that pose without its jumps, which is what is drawn; and how fast the second changes. */
  goal: Lie
  soft: Lie
  rate: Record<(typeof LIE)[number], number>
  /** How fast it is drawn moving, in coins a second. */
  vx: number
  vy: number
}

const LIE = ['x', 'y', 'lift', 'sx', 'sy'] as const
/** How fast a coin follows the pile, a second. */
const FOLLOWS = 30
const FALL = 0.36
const BOUNCE = 0.15
/** A coin dropped into the machine slides out under the bar on top of the pusher, this high above the shelf, and falls off its front. */
const SLIDE = 0.4
const HIGH = 0.6
const position = new THREE.Vector3()
const turn = new THREE.Quaternion()
const lean = new THREE.Quaternion()
const normal = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)

export class Shelf {
  #pieces = new Map<number, Piece>()
  #order: Piece[] = []
  #born = 0
  #last = 0
  /** Pairs that lie on one another, as `upper * 256 + lower`: a pair lets go later than it takes hold. */
  #pairs = new Set<number>()
  #moved = true

  /** Makes the shelf hold exactly these coins. With `falling`, new ones drop in from above; `spread` staggers them by depth, in ms. True if anything changed. */
  set(coins: readonly Coin[], now: number, falling: boolean, spread = 0): boolean {
    let changed = false
    const kept = new Set<number>()
    for (const coin of coins) {
      kept.add(coin.id)
      const old = this.#pieces.get(coin.id)
      if (old && old.value === coin.value && Math.hypot(old.at.x - coin.x, old.at.y - coin.y) < 2.5) {
        changed ||= old.at.x !== coin.x || old.at.y !== coin.y
        old.at.x = coin.x
        old.at.y = coin.y
        continue
      }
      changed = true
      const kind = kindOf(coin.value)
      const lie = { x: coin.x, y: coin.y, thick: THICK[kind]!, lift: 0, sx: 0, sy: 0 }
      const since = falling ? now + (spread ? coin.y * spread + Math.random() * 140 : 0) : 0
      this.#pieces.set(coin.id, { ...lie, goal: { ...lie }, soft: { ...lie }, rate: { x: 0, y: 0, lift: 0, sx: 0, sy: 0 }, vx: 0, vy: 0, id: coin.id, value: coin.value, kind, at: { x: coin.x, y: coin.y }, born: this.#born++, since, slides: !spread && coin.y < 1.6, rang: false })
    }
    for (const id of this.#pieces.keys()) if (!kept.has(id)) changed = this.#pieces.delete(id)
    this.#order = [...this.#pieces.values()].sort((a, b) => a.born - b.born)
    this.#moved ||= changed
    return changed
  }

  /** Where every coin is now, to start a step of a push from. */
  snapshot(into: Map<number, { x: number; y: number }>) {
    into.clear()
    for (const { id, at } of this.#order) into.set(id, { ...at })
  }

  /** Moves the coins a part `f` of the way from `from` to `to`. Coins that were not in `from` stay where `to` has them. */
  blend(from: Map<number, { x: number; y: number }>, to: readonly Coin[], f: number) {
    for (const coin of to) {
      const piece = this.#pieces.get(coin.id)
      const start = from.get(coin.id)
      if (!piece || !start) continue
      piece.at.x = start.x + (coin.x - start.x) * f
      piece.at.y = start.y + (coin.y - start.y) * f
    }
    this.#moved = true
  }

  /** Where a coin is drawn, for one that is about to leave the shelf. */
  find = (id: number): (Lie & { vx: number; vy: number }) | undefined => this.#pieces.get(id)

  /** Works out who lies on whom and how, those still in the air as if they had landed. */
  #arrange(back: number) {
    const order = this.#order
    const pairs = new Set<number>()
    const level: number[] = []
    order.forEach((piece, i) => {
      level[i] = 0
      for (let j = 0; j < i; j++) {
        const other = order[j]!
        const code = piece.id * 256 + other.id
        const near = this.#pairs.has(code) ? STACKED + 0.06 : STACKED
        if (Math.hypot(piece.at.x - other.at.x, piece.at.y - other.at.y) >= near) continue
        pairs.add(code)
        level[i] = Math.max(level[i]!, level[j]! + 1)
      }
    })
    this.#pairs = pairs
    const goals = order.map(({ goal, at }) => Object.assign(goal, at))
    part(goals, level, back)
    // From the lowest layer up, so that everything under a coin already lies still.
    for (const i of [...order.keys()].sort((a, b) => level[a]! - level[b]!)) {
      const goal = goals[i]!
      settle(goal, goals.filter((other, j) => level[j]! < level[i]! && Math.hypot(other.x - goal.x, other.y - goal.y) < RADIUS * 2))
    }
  }

  /** The pose of a coin on its way in, `t` seconds after it set out. False once it lies still. */
  #fall(piece: Piece, t: number, back: number, landed: (piece: Piece) => void): boolean {
    const { soft, slides } = piece
    const long = slides ? SLIDE : FALL
    const { lift, sx, sy } = soft
    Object.assign(piece, soft)
    // It slides out fast and runs out as it settles, so that it never stops dead.
    const start = -0.62
    const way = soft.y - start
    if (slides) piece.y = start + way * (1 - (1 - Math.min(1, t / (long + BOUNCE))) ** 2)
    if (t >= long && !piece.rang) { landed(piece); piece.rang = true }
    if (t >= long + BOUNCE) return false
    if (t >= long) {
      const up = (t - long) / BOUNCE
      piece.lift += (slides ? 0.07 : 0.13) * 4 * up * (1 - up)
    } else if (slides) {
      // Half way over the front of the pusher it tips off.
      const over = Math.min(0.8, Math.max(0, (back + 0.05 - start) / Math.max(0.2, way)))
      const tips = (long + BOUNCE) * (1 - Math.sqrt(1 - over))
      const off = Math.max(0, (t - tips) / (long - tips))
      piece.lift = HIGH + (lift - HIGH) * off ** 2
      piece.sx = sx * off
      piece.sy = sy * off - 0.75 * Math.sin(Math.PI * off)
    } else {
      piece.lift += 3 * (1 - (t / long) ** 2)
      piece.sy = 0.35 * (1 - (t / long) ** 3)
    }
    return true
  }

  /** Draws the coins, none of them behind the pusher face at `back`; `landed` is told about every coin that has just hit the shelf. True while any is still moving. */
  write(put: Put, now: number, back: number, landed: (piece: Piece) => void): boolean {
    const dt = Math.min(0.1, (now - this.#last) / 1000)
    this.#last = now
    let busy = false
    if (this.#moved) this.#arrange(back)
    this.#moved = false
    const near = Math.exp(-dt * FOLLOWS)
    for (const piece of this.#order) {
      const { goal, soft, rate, x, y } = piece
      for (const key of LIE) {
        // A damped spring: it sets out and stops softly.
        const way = soft[key] - goal[key]
        const push = rate[key] + FOLLOWS * way
        soft[key] = goal[key] + (way + push * dt) * near
        rate[key] = (rate[key] - FOLLOWS * push * dt) * near
        if (Math.abs(way) < 4e-4 && Math.abs(rate[key]) < 8e-3) [soft[key], rate[key]] = [goal[key], 0]
        else busy = true
      }
      if (piece.since) {
        busy = true
        const t = (now - piece.since) / 1000
        if (t < 0) continue
        if (!this.#fall(piece, t, back, landed)) piece.since = 0
      } else Object.assign(piece, soft)
      if (dt) [piece.vx, piece.vy] = [(piece.x - x) / dt, (piece.y - y) / dt]
      turn.setFromAxisAngle(UP, yawOf(piece.id))
      if (piece.sx || piece.sy) turn.premultiply(lean.setFromUnitVectors(UP, normal.set(-piece.sx, 1, -piece.sy).normalize()))
      put(piece.kind, position.set(piece.x - WIDTH / 2, piece.thick / 2 + piece.lift + (piece.id % 5) * 0.0015, piece.y - DEPTH / 2), turn, toneOf(piece.id))
    }
    return busy
  }
}
