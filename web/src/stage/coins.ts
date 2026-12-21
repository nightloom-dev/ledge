// The coins lying on the shelf: where each one is, how it leans on a coin under it, how a new one falls in.

import * as THREE from 'three'
import { DEPTH, WIDTH, type Coin } from '../game/index.ts'
import { kindOf, THICK } from './mint.ts'

/** Writes one coin into the instanced meshes. */
export type Put = (kind: number, position: THREE.Vector3, turn: THREE.Quaternion) => void

interface Piece {
  id: number
  value: number
  x: number
  y: number
  yaw: number
  /** Order of arrival: a later coin lies on top of an earlier one. */
  born: number
  /** When it starts to fall in, in ms; 0 once it lies still. */
  since: number
  /** Whether its landing has been heard. */
  rang: boolean
  lift: number
}

const FALL = 0.36
const BOUNCE = 0.2
const position = new THREE.Vector3()
const turn = new THREE.Quaternion()
const lean = new THREE.Quaternion()
const axis = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)
// Coins under the one being placed: direction to each, distance, and how high its top stands.
const under = { x: new Float32Array(16), y: new Float32Array(16), d: new Float32Array(16), h: new Float32Array(16) }

export class Shelf {
  #pieces = new Map<number, Piece>()
  #order: Piece[] = []
  #born = 0

  /** Makes the shelf hold exactly these coins. With `falling`, new ones drop in from above; `spread` staggers them by depth, in ms. */
  set(coins: readonly Coin[], now: number, falling: boolean, spread = 0) {
    const kept = new Set<number>()
    for (const coin of coins) {
      kept.add(coin.id)
      const old = this.#pieces.get(coin.id)
      if (old && old.value === coin.value && Math.hypot(old.x - coin.x, old.y - coin.y) < 2.5) {
        old.x = coin.x
        old.y = coin.y
        continue
      }
      const since = falling ? now + (spread ? coin.y * spread + Math.random() * 140 : 0) : 0
      this.#pieces.set(coin.id, { ...coin, yaw: Math.random() - 0.5, born: this.#born++, since, rang: false, lift: 0 })
    }
    for (const id of this.#pieces.keys()) if (!kept.has(id)) this.#pieces.delete(id)
    this.#order = [...this.#pieces.values()].sort((a, b) => a.born - b.born)
  }

  /** Where every coin is now, to start a step of a push from. */
  snapshot(into: Map<number, { x: number; y: number }>) {
    into.clear()
    for (const piece of this.#order) into.set(piece.id, { x: piece.x, y: piece.y })
  }

  /** Moves the coins a part `f` of the way from `from` to `to`. Coins that were not in `from` stay where `to` has them. */
  blend(from: Map<number, { x: number; y: number }>, to: readonly Coin[], f: number) {
    for (const coin of to) {
      const piece = this.#pieces.get(coin.id)
      const start = from.get(coin.id)
      if (!piece || !start || piece.since) continue
      piece.x = start.x + (coin.x - start.x) * f
      piece.y = start.y + (coin.y - start.y) * f
    }
  }

  /** Draws the coins; `landed` is told about every coin that has just hit the felt. True while any is still falling. */
  write(put: Put, now: number, landed: (kind: number) => void): boolean {
    let busy = false
    for (let i = 0; i < this.#order.length; i++) {
      const piece = this.#order[i]!
      const kind = kindOf(piece.value)
      let height = 0
      if (piece.since) {
        const t = (now - piece.since) / 1000
        if (t < 0) { busy = true; continue }
        if (t >= FALL + BOUNCE) piece.since = 0
        else {
          busy = true
          const up = (t - FALL) / BOUNCE
          height = t < FALL ? 3 * (1 - (t / FALL) ** 2) : 0.2 * 4 * up * (1 - up)
          if (t >= FALL && !piece.rang) { landed(kind); piece.rang = true }
        }
      }
      // ponytail: every coin is checked against every earlier one; a grid would do if the shelf ever held far more than 128.
      let count = 0
      let [tx, ty, steepest] = [0, 0, 0]
      for (let j = 0; j < i && count < 16; j++) {
        const other = this.#order[j]!
        const dx = other.x - piece.x
        const dy = other.y - piece.y
        const d2 = dx * dx + dy * dy
        if (d2 >= 0.94 || d2 < 1e-6 || other.since) continue
        const d = Math.sqrt(d2)
        const h = (THICK[kindOf(other.value)]! + other.lift) * Math.min(1, (0.97 - d) / 0.07)
        // A coin whose middle is over the other one lies flat on it; further out it leans on its rim.
        const angle = Math.asin(Math.min(0.7, h / d)) * Math.min(1, Math.max(0, (d - 0.3) / 0.25))
        under.x[count] = dx / d
        under.y[count] = dy / d
        under.d[count] = d
        under.h[count] = h
        tx += (dx / d) * angle
        ty += (dy / d) * angle
        steepest = Math.max(steepest, angle)
        count++
      }
      const length = Math.hypot(tx, ty)
      const angle = Math.min(length, steepest)
      let lift = 0.5 * Math.sin(angle)
      for (let k = 0; k < count; k++) {
        const along = length > 1e-6 ? (under.x[k]! * tx + under.y[k]! * ty) / length : 0
        lift = Math.max(lift, under.h[k]! - (under.d[k]! - 0.5) * along * Math.tan(angle))
      }
      piece.lift = lift
      turn.setFromAxisAngle(UP, piece.yaw)
      if (angle > 1e-4) turn.premultiply(lean.setFromAxisAngle(axis.set(-ty / length, 0, tx / length), angle))
      if (height > 0.3) turn.premultiply(lean.setFromAxisAngle(axis.set(Math.cos(piece.yaw), 0, Math.sin(piece.yaw)), height * 0.16))
      put(kind, position.set(piece.x - WIDTH / 2, THICK[kind]! / 2 + lift + height, piece.y - DEPTH / 2), turn)
    }
    return busy
  }
}
