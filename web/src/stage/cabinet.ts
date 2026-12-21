// The machine as one moulded object: two rounded cheeks, a dark shelf, the hopper the pusher comes out of, and room for eight drawers.

import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { SLOTS, WIDTH } from '../game/index.ts'
import { letters } from './letters.ts'
import { lit } from './material.ts'
import { BACK, BAR, BASE, DRAWER, DRAWER_FLOOR, EDGE, FRONT, HOPPER, LID, LIP, MOUTH, OUTER, REAR, ROOM, SIDE, SLOT, TOP, WALL } from './sizes.ts'
import { GRAPHITE, INK, lateFonts, printed, SANS, SHELL } from './textures.ts'

export interface Cabinet {
  readonly group: THREE.Group
  /** Puts the pusher face `face` coin diameters out at the middle, its right end `tilt` further than its left. */
  push(face: number, tilt: number): void
}

/** A closed outline in the z/y plane; every corner is rounded by its third number. */
function outline(corners: [number, number, number][]): THREE.Shape {
  const shape = new THREE.Shape()
  corners.forEach(([z, y, r], i) => {
    const corner = new THREE.Vector2(z, y)
    const towards = (j: number) => {
      const [oz, oy] = corners[(j + corners.length) % corners.length]!
      const way = new THREE.Vector2(oz, oy).sub(corner)
      return corner.clone().add(way.setLength(Math.min(r, way.length() / 2)))
    }
    const [a, b] = [towards(i - 1), towards(i + 1)]
    if (i) shape.lineTo(a.x, a.y)
    else shape.moveTo(a.x, a.y)
    shape.quadraticCurveTo(z, y, b.x, b.y)
  })
  shape.closePath()
  return shape
}

/** An extruded shape shows every strip it is made of: this rounds them off and leaves only its two big sides flat. */
function smooth(shape: THREE.BufferGeometry): THREE.BufferGeometry {
  const sides = shape.getAttribute('normal').clone()
  const soft = toCreasedNormals(shape, 0.7)
  for (let i = 0; i < sides.count; i++) if (Math.abs(sides.getX(i)) > 0.999) soft.getAttribute('normal').setXYZ(i, sides.getX(i), 0, 0)
  return soft
}

const satin = (color: string, roughness = 0.52, grain = 0.12) => lit(new THREE.MeshStandardMaterial({ color, roughness }), 'machine', grain)
/** A flat piece of the shell with something printed on it. Not a transparent sheet: letters mixed with the plastic look alike in every kind of frame. */
const print = (width: number, height: number, draw: (g: CanvasRenderingContext2D) => void) => lit(new THREE.MeshStandardMaterial({
  map: printed(width, height, g => { g.fillStyle = SHELL; g.fillRect(0, 0, width, height); g.fillStyle = INK; draw(g) }),
  roughness: 0.52, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
}), 'machine', 0.12)

export function buildCabinet(): Cabinet {
  const group = new THREE.Group()
  const shell = satin(SHELL)
  const dark = satin(GRAPHITE, 0.48, 0.1)
  const bed = lit(new THREE.MeshStandardMaterial({ color: GRAPHITE, roughness: 0.42 }), 'shelf', 0.1)

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, casts = true) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = casts
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }

  const cheek = (up: number, inset: number) => outline([
    [REAR - 0.1 + inset, BASE, 0.35], [REAR - 0.1 + inset, TOP + 0.1 + up, 0.75], [HOPPER + 0.5, TOP + 0.1 + up, 0.9], [HOPPER + 1.5, WALL + up, 1],
    [EDGE + 0.75, WALL + up, 0.8], [FRONT - inset, -1.25 + up, 0.8], [FRONT - inset, BASE, 0.35],
  ])
  const slab = (shape: THREE.Shape, wide: number, bevel: number) =>
    smooth(new THREE.ExtrudeGeometry(shape, { depth: wide - 2 * bevel, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 14 })
      .translate(0, 0, bevel).rotateY(-Math.PI / 2).translate(wide, 0, 0))
  const [side, lip] = [slab(cheek(0, 0), SIDE - LIP, 0.12), slab(cheek(0.055, 0.03), LIP, 0.035)]
  add(side, shell, -OUTER, 0, 0)
  add(side, shell, OUTER - SIDE + LIP, 0, 0)
  add(lip, shell, -OUTER + SIDE - LIP, 0, 0)
  add(lip, shell, OUTER - SIDE, 0, 0)
  const rubber = satin('#26272b', 0.8)
  for (const x of [-1, 1]) for (const z of [REAR + 0.55, FRONT - 0.75]) {
    add(new THREE.CylinderGeometry(0.4, 0.36, 0.2, 28), rubber, x * (OUTER - 0.62), BASE - 0.03, z)
  }

  // Everything between the cheeks, cut from one profile: under the shelf, down into the drawers, out over the chin.
  const chin = FRONT - 0.12
  const body = outline([
    [REAR, BASE, 0.01], [REAR, -0.12, 0.01], [EDGE - 0.02, -0.12, 0.01], [EDGE - 0.02, DRAWER_FLOOR - 0.06, 0.01],
    [EDGE + DRAWER + 0.02, DRAWER_FLOOR - 0.06, 0.01], [EDGE + DRAWER + 0.42, -1.86, 0.02], [chin, -1.86, 0.16], [chin, BASE, 0.1],
  ])
  add(new THREE.ExtrudeGeometry(body, { depth: WIDTH, bevelEnabled: false }).rotateY(-Math.PI / 2), shell, WIDTH / 2, 0, 0)
  add(new RoundedBoxGeometry(WIDTH, 0.16, EDGE - REAR + 0.05, 4, 0.07), bed, 0, -0.08, (EDGE + REAR + 0.05) / 2)

  // The hopper: a lid with the name of the toy, a bar in front of it, and between them the slot the coins go in by.
  const lidRoom = ROOM - BAR - SLOT
  const high = TOP - 0.62
  add(new RoundedBoxGeometry(WIDTH + 0.02, high, lidRoom, 5, 0.07), shell, 0, TOP - high / 2, LID)
  // The bar leaves a mouth over the pusher, wide enough for a coin that lies on it.
  add(new RoundedBoxGeometry(WIDTH + 0.02, TOP - MOUTH, BAR, 5, 0.09), shell, 0, (TOP + MOUTH) / 2, HOPPER - BAR / 2)
  add(new THREE.BoxGeometry(WIDTH, 0.3, SLOT + 0.1), satin('#17181b', 0.9), 0, TOP - 0.3, HOPPER - BAR - SLOT / 2, false)
  add(new THREE.BoxGeometry(WIDTH, 0.7, 0.1), satin('#1f2024', 0.9), 0, 0.35, HOPPER - 1.1, false)
  const name = add(new THREE.BufferGeometry(), satin(INK, 0.42, 0.05), -4.74, TOP - 0.004, LID + 0.4)
  void lateFonts.then(() => { name.geometry = letters('Ledge', 0.98, 0.075, 0.018) })
  const words = add(new THREE.PlaneGeometry(2.4, 1.1), print(480, 220, g => {
    g.textBaseline = 'alphabetic'
    g.font = `700 62px ${SANS}`
    g.textAlign = 'right'
    g.fillText('Own the edge.', 470, 98)
    g.fillText('Keep what falls.', 470, 170)
  }), 3.55, TOP + 0.001, LID, false)
  words.rotation.x = -Math.PI / 2

  // The dark recess the drawers slide out of.
  add(new THREE.BoxGeometry(WIDTH, 1.02, 0.06), dark, 0, DRAWER_FLOOR + 0.45, EDGE - 0.01, false)

  // Under every key the number of its slot, and what the keys are for.
  const foot = add(new THREE.PlaneGeometry(WIDTH, 0.66), print(2000, 132, g => {
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = `700 60px ${SANS}`
    for (let i = 0; i < SLOTS; i++) g.fillText(String(i + 1), (i + 0.5) * (2000 / SLOTS), 34)
    g.font = `700 54px ${SANS}`
    g.fillText('Every slot is for sale. Press its key, then name your own price.', 1000, 102)
  }), 0, -1.859, FRONT - 0.12 - 0.5, false)
  foot.rotation.x = -Math.PI / 2

  const pusher = add(new RoundedBoxGeometry(WIDTH - 0.04, 0.58, 2.5, 5, 0.12).translate(0, 0.3, -1.25), satin('#c4c2be', 0.5), 0, 0, BACK)
  return {
    group,
    push(face, tilt) {
      pusher.position.z = BACK + face
      pusher.rotation.y = -Math.atan(tilt / WIDTH)
    },
  }
}
