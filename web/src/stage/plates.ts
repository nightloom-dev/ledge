// Eight drawers under the edge, one per slot, moulded in the colour of the owner. In front of each stands a key with the price on it.

import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { coins, nameOf, SLOTS, WIDTH, type Slot } from '../game/index.ts'
import { DRAWER, DRAWER_FLOOR, EDGE, KEY, KEY_SLOPE, TRAY } from './sizes.ts'
import { cap } from './loft.ts'
import { lit } from './material.ts'
import { colourMap, INK, lateFonts, paint, plastic, printOn, SANS } from './textures.ts'

const [W, H] = [320, 392]
const WIDE = WIDTH / SLOTS
const GAP = 0.09
const TALL = 0.36
/** Which way a key moves when it is pressed, and where the middle of its face is, seen from the back edge of the drawer's floor. */
const OUT = new THREE.Vector3(0, Math.sin(KEY_SLOPE), Math.cos(KEY_SLOPE))
const FOOT = new THREE.Vector3(0, 0.62 - (KEY / 2 - 0.12) * Math.cos(KEY_SLOPE), DRAWER + (KEY / 2 - 0.12) * Math.sin(KEY_SLOPE)).addScaledVector(OUT, -0.17)
/** A sale: the key jumps out, turns over in the air and comes down in the new colour. */
const FLIP = 0.56
/** How long "+N" is in the air, and how long it waits for the coin to be seen. */
const [RISE, WAIT] = [1.2, 0.16]

function fitted(g: CanvasRenderingContext2D, text: string, size: number, weight: number, room: number) {
  g.font = `${weight} ${size}px ${SANS}`
  const wide = g.measureText(text).width
  if (wide > room) g.font = `${weight} ${Math.floor((size * room) / wide)}px ${SANS}`
}

function drawKey(g: CanvasRenderingContext2D, slot: Slot, me: string) {
  const colour = plastic(slot.owner, me)
  g.fillStyle = colour
  g.fillRect(0, 0, W, H)
  g.textAlign = 'center'
  g.textBaseline = 'alphabetic'
  const price = coins(slot.price)
  const print = printOn(colour)
  // The print is thick enough to have an edge.
  const letter = (text: string, x: number, y: number, ink: string) => {
    g.fillStyle = print === INK ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.28)'
    g.fillText(text, x + 1.5, y + 3)
    g.fillStyle = ink
    g.fillText(text, x, y)
  }
  g.letterSpacing = '-5px'
  fitted(g, price, 184, 800, W - 78)
  letter(price, W / 2 - 2, 214, print)
  g.letterSpacing = '0px'
  const name = slot.owner === null ? 'take it' : slot.owner === me ? 'yours' : nameOf(slot.owner)
  fitted(g, name, 78, slot.owner === null ? 800 : 700, W - 60)
  letter(name, W / 2, 312, slot.owner === null ? '#c53d06' : print)
}

function drawPlus(g: CanvasRenderingContext2D, amount: number, colour: string) {
  g.clearRect(0, 0, 192, 112)
  g.fillStyle = '#ffffff'
  g.beginPath()
  g.roundRect(6, 6, 180, 100, 30)
  g.fill()
  g.fillStyle = colour
  g.beginPath()
  g.roundRect(14, 14, 164, 84, 23)
  g.fill()
  g.fillStyle = printOn(colour)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  fitted(g, `+${amount}`, 70, 800, 146)
  g.fillText(`+${amount}`, 96, 60)
}

/** The tub behind a key, with the back edge of its floor's shadow at the origin. */
function tub(): THREE.BufferGeometry {
  const w = WIDE - GAP
  const [wall, high] = [0.08, 0.54]
  const deep = DRAWER / Math.cos(TRAY)
  const floor = new RoundedBoxGeometry(w - 0.02, 0.08, deep, 1, 0.02).translate(0, -0.04, -deep / 2).rotateX(TRAY).translate(0, 0, DRAWER)
  const sides = [-1, 1].map(x => new RoundedBoxGeometry(wall, high, DRAWER, 3, 0.035).translate(x * (w - wall) / 2, high / 2 - 0.04, DRAWER / 2))
  const back = new RoundedBoxGeometry(w, high, wall, 3, 0.035).translate(0, high / 2 - 0.04, wall / 2)
  return mergeGeometries([floor, back, ...sides])
}

interface Key {
  group: THREE.Group
  tub: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  cap: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  canvas: HTMLCanvasElement
  drawn: string
  owner: string | null
  /** What to draw once the key shows its edge to the player. */
  next: Slot | null
  /** Seconds into a sale, or -1. */
  flip: number
  /** How far the key stands out of its place, and how fast that changes; how far the drawer is pulled out. */
  out: number
  speed: number
  pulled: number
}
interface Plus { sprite: THREE.Sprite; canvas: HTMLCanvasElement; amount: number; t: number; rise: number; from: THREE.Vector3 }

export class Plates {
  #keys: Key[] = []
  #pluses: Plus[] = []
  #bodies: THREE.Mesh[]
  #slots: Slot[] = []
  #me = ''
  #hover: number | null = null
  #pressed: number | null = null
  #chosen: number | null = null
  #calm: boolean

  constructor(scene: THREE.Scene, calm: boolean) {
    this.#calm = calm
    const [tubShape, capShape] = [tub(), cap(WIDE - GAP, KEY, 0.17, TALL, { taper: 0.035, edge: 0.075, dish: 0.045 })]
    for (let i = 0; i < SLOTS; i++) {
      const group = new THREE.Group()
      group.position.set((i + 0.5) * WIDE - WIDTH / 2, DRAWER_FLOOR, EDGE)
      const canvas = paint(W, H, () => {})
      const tub = new THREE.Mesh(tubShape, lit(new THREE.MeshStandardMaterial({ roughness: 0.45 }), 'tub', 0.08))
      const cap = new THREE.Mesh(capShape, lit(new THREE.MeshStandardMaterial({ map: colourMap(canvas), roughness: 0.38 }), 'key', 0.06))
      for (const mesh of [tub, cap]) mesh.castShadow = mesh.receiveShadow = true
      cap.rotation.x = -KEY_SLOPE
      cap.position.copy(FOOT)
      group.add(tub, cap)
      scene.add(group)
      this.#keys.push({ group, tub, cap, canvas, drawn: '', owner: null, next: null, flip: -1, out: 0, speed: 0, pulled: 0 })

      const plus = paint(192, 112, () => {})
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: colourMap(plus), transparent: true, depthTest: false, toneMapped: false }))
      sprite.renderOrder = 10
      sprite.visible = false
      scene.add(sprite)
      this.#pluses.push({ sprite, canvas: plus, amount: 0, t: 0, rise: 0, from: new THREE.Vector3() })
    }
    this.#bodies = this.#keys.flatMap(k => [k.cap, k.tub])
    void lateFonts.then(() => { this.#keys.forEach((key, i) => { const slot = this.#slots[i]; if (slot) this.#print(key, slot) }) })
  }

  #print(key: Key, slot: Slot) {
    drawKey(key.canvas.getContext('2d')!, slot, this.#me)
    key.cap.material.map!.needsUpdate = true
    key.tub.material.color.set(plastic(slot.owner, this.#me))
  }

  /** Puts the owners and the prices on the keys. True if any of them changed. */
  set(slots: Slot[], me: string): boolean {
    const first = !this.#slots.length
    this.#slots = slots
    this.#me = me
    let changed = false
    slots.forEach((slot, i) => {
      const key = this.#keys[i]
      const drawn = `${slot.owner}|${slot.price}|${slot.owner === me}`
      if (!key || key.drawn === drawn) return
      key.drawn = drawn
      changed = true
      if (!first && !this.#calm && key.owner !== slot.owner) {
        key.next = slot
        key.flip = Math.max(0, key.flip)
      } else if (key.next) key.next = slot
      else this.#print(key, slot)
      key.owner = slot.owner
    })
    return changed
  }

  hover(slot: number | null) { this.#hover = slot }

  /** A finger goes down on a key, or lets go. */
  press(slot: number | null) { this.#pressed = slot }

  choose(slot: number | null) { this.#chosen = slot }

  /** The slot whose key or drawer the ray meets, if any. */
  hit(raycaster: THREE.Raycaster): number | null {
    const found = raycaster.intersectObjects(this.#bodies, false)[0]
    return found ? this.#bodies.indexOf(found.object as THREE.Mesh) >> 1 : null
  }

  /** The corners of the face of a key and its middle, last. */
  face(slot: number): THREE.Vector3[] {
    const key = this.#keys[slot]!
    key.cap.updateWorldMatrix(true, false)
    const [x, y] = [(WIDE - GAP) / 2, KEY / 2]
    return [[-x, -y], [x, -y], [x, y], [-x, y], [0, 0]].map(([a, b]) => new THREE.Vector3(a, b, TALL).applyMatrix4(key.cap.matrixWorld))
  }

  /** A slot has just caught a coin worth `amount`. */
  plus(slot: number, amount: number) {
    const [key, plus, owner] = [this.#keys[slot], this.#pluses[slot], this.#slots[slot]?.owner]
    if (!key || !plus) return
    if (!this.#calm) key.speed -= Math.min(2.6, 1.2 + amount * 0.1)
    if (!owner) return
    if (!plus.sprite.visible) Object.assign(plus, { amount: 0, t: -WAIT, rise: 0 })
    plus.amount += amount
    plus.t = Math.min(plus.t, 0)
    drawPlus(plus.canvas.getContext('2d')!, plus.amount, plastic(owner, this.#me))
    plus.sprite.material.map!.needsUpdate = true
    plus.from.copy(key.group.position).add(FOOT)
    plus.sprite.visible = true
  }

  update(dt: number): boolean {
    let busy = false
    this.#keys.forEach((key, i) => {
      const chosen = i === this.#chosen
      const out = i === this.#pressed ? -0.17 : chosen ? -0.1 : i === this.#hover ? 0.1 : 0
      if (Math.abs(out - key.out) > 1e-3 || Math.abs(key.speed) > 1e-2) {
        // A spring, in steps short enough to stay calm.
        for (let left = dt; left > 0; left -= 1 / 240) {
          const step = Math.min(left, 1 / 240)
          key.speed += ((out - key.out) * 900 - key.speed * (this.#calm ? 60 : 26)) * step
          key.out += key.speed * step
        }
        busy = true
      } else [key.out, key.speed] = [out, 0]
      const pulled = chosen ? 0.3 : 0
      if (Math.abs(pulled - key.pulled) > 1e-3) {
        key.pulled += (pulled - key.pulled) * Math.min(1, dt * 14)
        busy = true
      }
      let [jump, turned] = [0, 0]
      if (key.flip >= 0) {
        key.flip += dt
        const f = Math.min(1, key.flip / FLIP)
        jump = Math.sin(Math.PI * f) * 0.9
        turned = f * f * (3 - 2 * f)
        // Seen from its edge the key may change its colour.
        if (turned > 0.25 && key.next) { this.#print(key, key.next); key.next = null }
        if (f >= 1) { key.flip = -1; key.speed = -1.6 }
        busy = true
      }
      key.group.position.set(key.group.position.x, DRAWER_FLOOR + key.pulled * 0.3, EDGE + key.pulled)
      key.cap.position.copy(FOOT).addScaledVector(OUT, Math.max(-0.17, key.out) + jump)
      key.cap.rotation.x = -KEY_SLOPE - turned * Math.PI * 2
    })
    for (const plus of this.#pluses) {
      if (!plus.sprite.visible) continue
      plus.t += dt
      const f = plus.t / RISE
      const size = 0.6 + 0.4 * Math.min(1, Math.max(0, plus.t / 0.12))
      if (plus.t > 0) plus.rise += (1 - plus.rise) * Math.min(1, dt * 4.5)
      plus.sprite.position.copy(plus.from)
      plus.sprite.position.y += 1.5 + plus.rise * 1.15
      plus.sprite.position.z += 0.4
      plus.sprite.scale.set(1.1 * size, 0.64 * size, 1)
      plus.sprite.material.opacity = f < 0 ? 0 : Math.min(1, (1 - f) * 3)
      if (f >= 1) plus.sprite.visible = false
      busy = true
    }
    return busy
  }
}
