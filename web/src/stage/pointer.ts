// What the player points at: a key, or a place on the shelf. A coin waits in the slot of the lid above that place, and light marks where it will land.

import * as THREE from 'three'
import { DEPTH, WIDTH } from '../game/index.ts'
import { toneOf, type Put } from './coins.ts'
import { aim } from './material.ts'
import type { Plates } from './plates.ts'
import type { View } from './scene.ts'
import { BACK, BAR, HOPPER, SLOT, TOP } from './sizes.ts'

export interface PointerEvents {
  aim(x: number | null): void
  drop(x: number): void
  slot(slot: number): void
  /** The first touch of the page, when sound may start. */
  touched(): void
  /** A key goes down, or comes back up. */
  pressed(down: boolean): void
}

export interface Pointer {
  /** Draws the coin that waits in the slot. True while it moves. */
  write(put: Put, dt: number): boolean
  stop(): void
}

/** How far the middle of the waiting coin stands over the lid, and how deep it is once it has gone in. */
const [OUT, IN] = [0.24, -0.5]
const STANDING = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2)

/** Listens on the canvas of `view`. */
export function watchPointer(view: View, plates: Plates, events: PointerEvents): Pointer {
  let aimed: number | null = null
  let pressed: number | null = null
  let height = IN
  /** Seconds until the next coin comes up after one has been dropped. */
  let wait = 0
  const hit = new THREE.Vector3()
  const place = new THREE.Vector3()
  const felt = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.1)

  /** The slot or the shelf position under a point of the window. Pointing at the housing behind the shelf counts as the shelf. */
  const find = (e: MouseEvent): { slot: number } | { x: number } | null => {
    const raycaster = view.cast(e.clientX, e.clientY)
    const slot = plates.hit(raycaster)
    if (slot !== null) return { slot }
    if (!raycaster.ray.intersectPlane(felt, hit)) return null
    const y = hit.z - BACK
    if (Math.abs(hit.x) > WIDTH / 2 + 0.2 || y < -3.4 || y > DEPTH) return null
    return { x: Math.min(WIDTH - 0.5, Math.max(0.5, hit.x + WIDTH / 2)) }
  }

  const press = (slot: number | null) => {
    if (slot === pressed) return
    plates.press(slot)
    events.pressed(slot !== null)
    pressed = slot
    view.wake()
  }
  const point = (e: PointerEvent) => {
    const at = find(e)
    const x = at && 'x' in at ? at.x : null
    const slot = at && 'slot' in at ? at.slot : null
    plates.hover(e.pointerType === 'mouse' ? slot : null)
    if (pressed !== null && slot !== pressed) press(null)
    if (x !== null || aimed !== null) events.aim(x)
    if (x !== null) place.x = x - WIDTH / 2
    aimed = x
    view.canvas.style.cursor = at ? 'pointer' : ''
    if (e.pointerType === 'mouse') view.lean(e.clientX, e.clientY)
    else view.wake()
  }
  const down = (e: PointerEvent) => {
    events.touched()
    const at = find(e)
    if (at && 'slot' in at) press(at.slot)
  }
  const up = () => press(null)
  const leave = () => {
    press(null)
    plates.hover(null)
    if (aimed !== null) events.aim(null)
    aimed = null
    view.lean(null)
  }
  const click = (e: MouseEvent) => {
    const at = find(e)
    if (!at) return
    if ('slot' in at) return events.slot(at.slot)
    wait = 0.5
    events.drop(at.x)
  }

  const listeners = { pointermove: point, pointerdown: down, pointerup: up, pointercancel: leave, pointerleave: leave, click } as const
  for (const [name, fn] of Object.entries(listeners)) view.canvas.addEventListener(name, fn as EventListener)
  return {
    write(put, dt) {
      wait = Math.max(0, wait - dt)
      const to = aimed !== null && !wait ? OUT : IN
      height += (to - height) * (1 - Math.exp(-dt * (to === IN ? 26 : 16)))
      const moving = Math.abs(to - height) > 2e-3
      if (!moving) height = to
      const shown = (height - IN) / (OUT - IN)
      aim.value.set(place.x, BACK + 0.75, shown ** 2)
      if (shown > 0.01) put(0, place.setY(TOP + height).setZ(HOPPER - BAR - SLOT / 2), STANDING, toneOf(1))
      return moving || wait > 0
    },
    stop() {
      for (const [name, fn] of Object.entries(listeners)) view.canvas.removeEventListener(name, fn as EventListener)
    },
  }
}
