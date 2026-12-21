// Coins that left the shelf: they tip over the edge, tumble past the plates and come to rest in the tray.

import * as THREE from 'three'
import { DEPTH, WIDTH, type Coin } from '../game/index.ts'
import { EDGE, TRAY_FLOOR, TRAY_FRONT } from './cabinet.ts'
import type { Put } from './coins.ts'
import { kindOf, RADIUS, THICK } from './mint.ts'

interface Loose {
  kind: number
  position: THREE.Vector3
  speed: THREE.Vector3
  turn: THREE.Quaternion
  axis: THREE.Vector3
  spin: number
  angle: number
  yaw: number
  /** Seconds in the current state. */
  t: number
  from: number
  state: 'tipping' | 'falling' | 'bounced' | 'lying'
  /** How it will lie in the tray: its turn and the height of its middle. */
  rest: THREE.Quaternion
  lie: number
}

const TIP = 0.2
const GRAVITY = 34
const TRAY_ROOM = 44
const UP = new THREE.Vector3(0, 1, 0)
const q = new THREE.Quaternion()

export class Tumble {
  #loose: Loose[] = []
  #calm: boolean

  /** `calm` drops the spin and the bounce, for people who asked for less motion. */
  constructor(calm: boolean) {
    this.#calm = calm
  }

  /** A coin of the shelf goes over the edge. */
  tip(coin: Coin) {
    const kind = kindOf(coin.value)
    const yaw = Math.random() * Math.PI * 2
    this.#loose.push({
      kind, yaw, t: 0, from: coin.y - DEPTH, state: 'tipping', angle: 0,
      position: new THREE.Vector3(coin.x - WIDTH / 2, THICK[kind]! / 2, coin.y - DEPTH / 2),
      speed: new THREE.Vector3((Math.random() - 0.5) * 0.9, -1.2, 1.9 + Math.random() * 1.5),
      turn: new THREE.Quaternion().setFromAxisAngle(UP, yaw),
      axis: new THREE.Vector3(1, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5).normalize(),
      spin: this.#calm ? 0 : 8 + Math.random() * 6,
      rest: new THREE.Quaternion(),
      lie: 0,
    })
    const lying = this.#loose.findIndex(l => l.state === 'lying')
    if (this.#loose.length > TRAY_ROOM && lying >= 0) this.#loose.splice(lying, 1)
  }

  /** True while a coin is in the air. */
  get falling() {
    return this.#loose.some(l => l.state !== 'lying')
  }

  write(put: Put, dt: number, landed: (kind: number) => void): boolean {
    let busy = false
    for (const coin of this.#loose) {
      const { position, speed } = coin
      const half = THICK[coin.kind]! / 2
      coin.t += dt
      if (coin.state === 'tipping') {
        const f = Math.min(1, coin.t / TIP) ** 2
        position.z = EDGE + coin.from + (0.42 - coin.from) * f
        position.y = half - 0.2 * f
        coin.angle = this.#calm ? 0 : f
        coin.turn.setFromAxisAngle(coin.axis, coin.angle).multiply(q.setFromAxisAngle(UP, coin.yaw))
        if (coin.t >= TIP) coin.state = 'falling'
      } else if (coin.state !== 'lying') {
        speed.y -= GRAVITY * dt
        position.addScaledVector(speed, dt)
        coin.angle += coin.spin * dt
        if (position.z > TRAY_FRONT - 0.55) { position.z = TRAY_FRONT - 0.55; speed.z *= -0.3 }
        coin.turn.setFromAxisAngle(coin.axis, coin.angle).multiply(q.setFromAxisAngle(UP, coin.yaw))
        // How far the lowest point of the rim is under the middle of the coin, the way it is turned now.
        const upright = 1 - 2 * (coin.turn.x ** 2 + coin.turn.z ** 2)
        const floor = TRAY_FLOOR + this.#pile(coin)
        const reach = half * Math.abs(upright) + RADIUS * Math.sqrt(Math.max(0, 1 - upright ** 2))
        if (position.y <= floor + reach && speed.y < 0) {
          position.y = floor + reach
          landed(coin.kind)
          if (coin.state === 'falling' && !this.#calm) {
            coin.state = 'bounced'
            speed.set(speed.x * 0.5, 3.2, speed.z * 0.3)
            coin.spin *= 0.45
          } else {
            coin.state = 'lying'
            coin.t = 0
            const slant = floor > TRAY_FLOOR + 0.01 ? 0.1 + Math.random() * 0.15 : Math.random() * 0.03
            coin.rest.setFromAxisAngle(UP, coin.yaw).premultiply(q.setFromAxisAngle(coin.axis.set(Math.random() - 0.5, 0, Math.random() - 0.5).normalize(), slant))
            coin.lie = floor + half + RADIUS * Math.sin(slant)
          }
        }
      }
      if (coin.state !== 'lying') busy = true
      else if (coin.t < 0.4) {
        const k = Math.min(1, dt * 22)
        coin.turn.slerp(coin.rest, k)
        position.y += (coin.lie - position.y) * k
        busy = true
      }
      put(coin.kind, position, coin.turn)
    }
    return busy
  }

  /** How high the coins already lying under this spot are stacked. */
  #pile(coin: Loose): number {
    let height = 0
    for (const other of this.#loose) {
      if (other.state !== 'lying') continue
      const d2 = (other.position.x - coin.position.x) ** 2 + (other.position.z - coin.position.z) ** 2
      if (d2 < 0.75) height = Math.max(height, other.position.y - TRAY_FLOOR + THICK[other.kind]! / 2)
    }
    return height
  }
}
