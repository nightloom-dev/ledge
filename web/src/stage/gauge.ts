// The instrument on the lid: a model of the pusher over a scale in coins. It shows what the draw decided before the pusher does it.

import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { lit } from './material.ts'
import { printed, SANS, SHELL } from './textures.ts'

const [WIDE, DEEP, ROUND] = [2.95, 1, 0.14]
/** One coin on the scale, where the scale starts, and where the model runs. */
const COIN = 0.32
const [ZERO, MIDDLE, BAR] = [-DEEP / 2 + 0.17, -0.02, 1.1]
/** Pixels of the print to a hundredth of a coin diameter. */
const FINE = 2

function scale(g: CanvasRenderingContext2D) {
  g.scale(FINE, FINE)
  g.fillStyle = '#26272b'
  g.fillRect(0, 0, 400, 200)
  g.translate(50 * WIDE + 2, 50 * DEEP + 2)
  const [left, right, zero, coin] = [100 * (MIDDLE - BAR / 2) - 5, 100 * (MIDDLE + BAR / 2) + 5, 100 * ZERO, 100 * COIN]
  g.fillStyle = 'rgba(255,255,255,0.62)'
  for (const coins of [0, 1, 2]) g.fillRect(left, zero + coins * coin - 1.2, right - left, 2.4)
  g.fillStyle = '#ffffff'
  g.textBaseline = 'middle'
  g.font = `800 32px ${SANS}`
  g.fillText('This', 15 - 50 * WIDE, -14)
  g.fillText('push', 15 - 50 * WIDE, 15)
  g.font = `700 24px ${SANS}`
  g.fillText('1 coin', right + 7, zero + coin)
  g.fillText('2 coins', right + 7, zero + 2 * coin)
}

export class Gauge {
  readonly group = new THREE.Group()
  #bar: THREE.Mesh
  /** How far the model is out at its middle and how much further at its right end, in coins, each with its speed. */
  #at = { reach: 0, tilt: 0 }
  #speed = { reach: 0, tilt: 0 }
  #to = { reach: 0, tilt: 0 }
  #drawing = false
  #t = 0
  #calm: boolean

  constructor(calm: boolean) {
    this.#calm = calm
    const outline = <T extends THREE.Path>(path: T, by: number): T => {
      const [w, h, r] = [WIDE / 2 + by, DEEP / 2 + by, ROUND + by]
      return path.moveTo(w, h - r).absarc(w - r, h - r, r, 0, Math.PI / 2, false).absarc(r - w, h - r, r, Math.PI / 2, Math.PI, false)
        .absarc(r - w, r - h, r, Math.PI, Math.PI * 1.5, false).absarc(w - r, r - h, r, Math.PI * 1.5, Math.PI * 2, false) as T
    }
    const rim = outline(new THREE.Shape(), 0.05)
    rim.holes.push(outline(new THREE.Path(), 0))
    const shell = lit(new THREE.MeshStandardMaterial({ color: SHELL, roughness: 0.5 }), 'machine', 0.08)
    const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(rim, { depth: 0.03, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 3, curveSegments: 8 }).rotateX(-Math.PI / 2), shell)
    const face = new THREE.Mesh(new THREE.PlaneGeometry(WIDE + 0.04, DEEP + 0.04).rotateX(-Math.PI / 2), lit(new THREE.MeshStandardMaterial({ roughness: 0.6 }), 'machine', 0.05))
    face.material.map = printed((WIDE + 0.04) * 100 * FINE, (DEEP + 0.04) * 100 * FINE, scale)
    face.position.y = 0.004
    this.#bar = new THREE.Mesh(new RoundedBoxGeometry(BAR, 0.1, 0.12, 3, 0.035).translate(0, 0.06, -0.06), shell)
    for (const mesh of [frame, face, this.#bar]) mesh.receiveShadow = true
    frame.castShadow = this.#bar.castShadow = true
    this.group.add(frame, face, this.#bar)
    this.update(0)
  }

  /** Whether there is anything to draw for. */
  get moving() { return this.#drawing || this.#to.reach !== this.#at.reach || this.#to.tilt !== this.#at.tilt }

  /** The draw is on its way: the model hunts up and down. */
  hunt() { this.#drawing = true }

  /** Points at a push, or with nothing goes back to rest. */
  aim(reach = 0, tilt = 0) {
    this.#drawing = false
    this.#to = { reach, tilt }
  }

  /** True while the model is moving. */
  update(dt: number): boolean {
    if (this.#drawing && !this.#calm) {
      this.#t += dt
      // Two swings that never meet the same way twice, within what a draw can give.
      this.#to = { reach: 1.38 + 0.5 * Math.sin(this.#t * 7.3), tilt: 0.39 * Math.sin(this.#t * 11.9 + 1) }
    }
    let busy = this.#drawing && !this.#calm
    for (const key of ['reach', 'tilt'] as const) {
      const [to, at, speed] = [this.#to[key], this.#at[key], this.#speed[key]]
      if (Math.abs(to - at) < 2e-3 && Math.abs(speed) < 2e-2) {
        this.#at[key] = to
        this.#speed[key] = 0
        continue
      }
      busy = true
      for (let left = dt; left > 0; left -= 1 / 240) {
        const h = Math.min(left, 1 / 240)
        this.#speed[key] += ((this.#to[key] - this.#at[key]) * 260 - this.#speed[key] * (this.#calm ? 34 : 17)) * h
        this.#at[key] += this.#speed[key] * h
      }
    }
    this.#bar.position.set(MIDDLE, 0, ZERO + this.#at.reach * COIN)
    this.#bar.rotation.y = -Math.atan((this.#at.tilt * COIN) / BAR)
    return busy
  }
}
