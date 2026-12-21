// Eight plates under the edge, one per slot: who owns it, what it costs, and the "+N" that rises when it earns.

import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { colourOf, nameOf, SLOTS, WIDTH, type Slot } from '../game/index.ts'
import { BRASS, colourMap, CREAM, INK, lateFonts, paint, RED, SANS } from './textures.ts'

const [W, H] = [264, 224]
const RISE = 1.25

const light = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.56
}
const coins = (cents: number) => (cents / 100).toFixed(1).replace(/\.0$/, '')

function fitted(g: CanvasRenderingContext2D, text: string, size: number, weight: number, room: number) {
  g.font = `${weight} ${size}px ${SANS}`
  const wide = g.measureText(text).width
  if (wide > room) g.font = `${weight} ${Math.floor((size * room) / wide)}px ${SANS}`
}

function drawPlate(g: CanvasRenderingContext2D, slot: Slot, me: string) {
  const colour = slot.owner ? colourOf(slot.owner) : CREAM
  const ink = light(colour) ? INK : CREAM
  const yours = slot.owner === me
  g.letterSpacing = '0px'
  g.fillStyle = colour
  g.fillRect(0, 0, W, H)
  const gloss = g.createLinearGradient(0, 0, 0, H)
  gloss.addColorStop(0, 'rgba(255,255,255,.2)')
  gloss.addColorStop(0.5, 'rgba(255,255,255,0)')
  gloss.addColorStop(1, 'rgba(0,0,0,.16)')
  g.fillStyle = gloss
  g.fillRect(0, 0, W, H)
  if (yours) {
    g.fillStyle = RED
    g.fillRect(0, 0, W, 52)
    g.fillStyle = CREAM
    g.fillRect(0, 52, W, 4)
  }
  g.globalAlpha = 0.45
  g.strokeStyle = ink
  g.lineWidth = 3
  g.beginPath()
  g.roundRect(8, 8, W - 16, H - 16, 12)
  g.stroke()
  g.globalAlpha = 1
  g.textAlign = 'center'
  g.textBaseline = 'alphabetic'
  if (yours) {
    g.fillStyle = CREAM
    g.font = `800 31px ${SANS}`
    g.letterSpacing = '6px'
    g.fillText('YOURS', W / 2 + 3, 38)
    g.letterSpacing = '0px'
  }
  g.fillStyle = ink
  fitted(g, coins(slot.price), yours ? 112 : 132, 800, W - 40)
  g.fillText(coins(slot.price), W / 2, yours ? 148 : 124)
  const name = slot.owner ? nameOf(slot.owner) : 'for sale'
  fitted(g, name, 46, 700, W - 32)
  g.fillText(name, W / 2, yours ? 198 : 188)
}

function drawPlus(g: CanvasRenderingContext2D, amount: number, colour: string) {
  g.clearRect(0, 0, 192, 96)
  g.fillStyle = colour
  g.strokeStyle = CREAM
  g.lineWidth = 5
  g.beginPath()
  g.roundRect(10, 10, 172, 76, 38)
  g.fill()
  g.stroke()
  g.fillStyle = light(colour) ? INK : CREAM
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  fitted(g, `+${amount}`, 58, 800, 140)
  g.fillText(`+${amount}`, 96, 51)
}

interface PlateView { frame: THREE.Mesh; group: THREE.Group; canvas: HTMLCanvasElement; map: THREE.CanvasTexture; drawn: string; lift: number }
interface Plus { sprite: THREE.Sprite; canvas: HTMLCanvasElement; amount: number; t: number; from: THREE.Vector3 }

export class Plates {
  #plates: PlateView[] = []
  #pluses: Plus[] = []
  #frames: THREE.Mesh[]
  #slots: Slot[] = []
  #me = ''
  #hover: number | null = null
  #chosen: number | null = null
  #brass = new THREE.MeshStandardMaterial({ color: BRASS, metalness: 1, roughness: 0.25 })
  #picked = new THREE.MeshStandardMaterial({ color: CREAM, emissive: CREAM, emissiveIntensity: 0.55, roughness: 0.4 })

  /** `apron` is the leaning board the plates sit on; the "+N" marks float free in `scene`. */
  constructor(apron: THREE.Object3D, scene: THREE.Scene) {
    const wide = WIDTH / SLOTS
    const frame = new RoundedBoxGeometry(wide - 0.07, 1.02, 0.09, 3, 0.04)
    const face = new THREE.PlaneGeometry(wide - 0.17, 0.92)
    for (let i = 0; i < SLOTS; i++) {
      const group = new THREE.Group()
      group.position.set((i + 0.5) * wide - WIDTH / 2, -0.59, 0.07)
      const canvas = paint(W, H, () => {})
      const map = colourMap(canvas)
      const body = new THREE.Mesh(frame, this.#brass)
      body.castShadow = body.receiveShadow = true
      const label = new THREE.Mesh(face, new THREE.MeshStandardMaterial({ map, roughness: 0.72, envMapIntensity: 0.2 }))
      label.position.z = 0.047
      label.receiveShadow = true
      group.add(body, label)
      apron.add(group)
      this.#plates.push({ frame: body, group, canvas, map, drawn: '', lift: 0 })

      const plus = paint(192, 96, () => {})
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: colourMap(plus), transparent: true, depthTest: false }))
      sprite.renderOrder = 10
      sprite.visible = false
      scene.add(sprite)
      this.#pluses.push({ sprite, canvas: plus, amount: 0, t: 0, from: new THREE.Vector3() })
    }
    this.#frames = this.#plates.map(p => p.frame)
    void lateFonts.then(() => {
      for (const plate of this.#plates) plate.drawn = ''
      this.set(this.#slots, this.#me)
    })
  }

  set(slots: Slot[], me: string) {
    this.#slots = slots
    this.#me = me
    slots.forEach((slot, i) => {
      const plate = this.#plates[i]
      const key = `${slot.owner}|${slot.price}|${slot.owner === me}`
      if (!plate || plate.drawn === key) return
      plate.drawn = key
      drawPlate(plate.canvas.getContext('2d')!, slot, me)
      plate.map.needsUpdate = true
    })
  }

  hover(slot: number | null) { this.#hover = slot }

  choose(slot: number | null) {
    this.#chosen = slot
    this.#plates.forEach((plate, i) => { plate.frame.material = i === slot ? this.#picked : this.#brass })
  }

  /** The slot whose plate the ray meets, if any. */
  hit(raycaster: THREE.Raycaster): number | null {
    const found = raycaster.intersectObjects(this.#frames, false)[0]
    return found ? this.#frames.indexOf(found.object as THREE.Mesh) : null
  }

  centre(slot: number, into: THREE.Vector3): THREE.Vector3 {
    return this.#plates[slot]?.group.getWorldPosition(into) ?? into
  }

  /** A slot with an owner has just earned `amount`. */
  plus(slot: number, amount: number) {
    const owner = this.#slots[slot]?.owner
    const plus = this.#pluses[slot]
    if (!owner || !plus) return
    plus.amount = plus.sprite.visible ? plus.amount + amount : amount
    plus.t = 0
    drawPlus(plus.canvas.getContext('2d')!, plus.amount, colourOf(owner))
    plus.sprite.material.map!.needsUpdate = true
    this.centre(slot, plus.from)
    plus.sprite.visible = true
  }

  update(dt: number): boolean {
    let busy = false
    this.#plates.forEach((plate, i) => {
      const to = i === this.#chosen ? 0.16 : i === this.#hover ? 0.08 : 0
      if (Math.abs(to - plate.lift) < 1e-3) return
      plate.lift += (to - plate.lift) * Math.min(1, dt * 14)
      plate.group.position.z = 0.07 + plate.lift
      plate.group.position.y = -0.59 + plate.lift * 0.35
      busy = true
    })
    for (const plus of this.#pluses) {
      if (!plus.sprite.visible) continue
      plus.t += dt
      const f = plus.t / RISE
      const pop = Math.min(1, plus.t / 0.12)
      plus.sprite.position.copy(plus.from).y += 0.75 + (1 - (1 - Math.min(1, f)) ** 3) * 1.1
      plus.sprite.position.z += 0.4
      plus.sprite.scale.set(1.5 * (0.6 + 0.4 * pop), 0.75 * (0.6 + 0.4 * pop), 1)
      plus.sprite.material.opacity = Math.min(1, (1 - f) * 3)
      if (f >= 1) plus.sprite.visible = false
      busy = true
    }
    return busy
  }
}
