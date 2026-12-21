// What the player points at: a plate, or a place on the shelf, where a ghost coin shows the drop.

import * as THREE from 'three'
import { DEPTH, WIDTH } from '../game/index.ts'
import { BACK } from './cabinet.ts'
import { RADIUS, THICK } from './mint.ts'
import type { Plates } from './plates.ts'
import type { View } from './scene.ts'
import { CREAM } from './textures.ts'

export interface PointerEvents {
  aim(x: number | null): void
  drop(x: number): void
  slot(slot: number): void
  /** The first touch of the page, when sound may start. */
  touched(): void
}

/** Listens on the canvas of `view`. Returns a function that stops it. */
export function watchPointer(view: View, plates: Plates, events: PointerEvents): () => void {
  const ghost = new THREE.Group()
  const coin = new THREE.Mesh(
    new THREE.CylinderGeometry(RADIUS, RADIUS, THICK[0], 40),
    new THREE.MeshStandardMaterial({ color: '#ffcc6e', metalness: 1, roughness: 0.3, transparent: true, opacity: 0.62 }),
  )
  coin.position.y = 0.78
  const chute = new THREE.Mesh(new THREE.BoxGeometry(0.022, 2.6, 0.022), new THREE.MeshBasicMaterial({ color: CREAM, transparent: true, opacity: 0.8 }))
  chute.position.y = 1.3
  ghost.add(coin, chute)
  ghost.position.z = BACK + 0.62
  ghost.visible = false
  view.scene.add(ghost)

  let aimed: number | null = null
  const hit = new THREE.Vector3()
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

  const point = (e: PointerEvent) => {
    const at = find(e)
    const x = at && 'x' in at ? at.x : null
    plates.hover(at && 'slot' in at ? at.slot : null)
    ghost.visible = x !== null
    if (x !== null) ghost.position.x = x - WIDTH / 2
    if (x !== null || aimed !== null) events.aim(x)
    aimed = x
    view.canvas.style.cursor = at ? 'pointer' : ''
    if (e.pointerType === 'mouse') view.lean(e.clientX, e.clientY)
    else view.wake()
  }
  const leave = () => {
    plates.hover(null)
    ghost.visible = false
    if (aimed !== null) events.aim(null)
    aimed = null
    view.lean(null)
  }
  const click = (e: MouseEvent) => {
    const at = find(e)
    if (!at) return
    if ('slot' in at) events.slot(at.slot)
    else events.drop(at.x)
  }

  const { canvas } = view
  canvas.addEventListener('pointermove', point)
  canvas.addEventListener('pointerdown', events.touched)
  canvas.addEventListener('pointerleave', leave)
  canvas.addEventListener('click', click)
  return () => {
    canvas.removeEventListener('pointermove', point)
    canvas.removeEventListener('pointerdown', events.touched)
    canvas.removeEventListener('pointerleave', leave)
    canvas.removeEventListener('click', click)
  }
}
