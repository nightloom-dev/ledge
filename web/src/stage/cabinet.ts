// The machine itself: felt bed, lacquered sides, brass pusher and trim, the tray, the enamel sign.

import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { DEPTH, WIDTH } from '../game/index.ts'
import { BRASS, feltMap, INK, signMap, stripMap } from './textures.ts'

/** The shelf lies at height 0, centred: the back wall at BACK, the edge the coins fall from at EDGE. */
export const BACK = -DEPTH / 2
export const EDGE = DEPTH / 2
export const TRAY_FLOOR = -2.2
export const TRAY_FRONT = EDGE + 2.3
/** The board under the edge leans back by this angle, so that the plates on it face the player. */
export const APRON_SLOPE = 0.6
const SIDE = 0.45
const OUTER = WIDTH / 2 + SIDE
/** The housing the pusher comes out of: its front, its top, and how deep it is. */
const HOUSING = BACK - 0.55
const TOP = 1.9
const ROOM = 1.5
const FOOT = -7
/** The sign lies back on the housing, facing the player. */
const SIGN_SLOPE = 0.87

export const BOUNDS = [
  [3.3, TOP + 1.5 * Math.cos(SIGN_SLOPE) + 0.1, HOUSING - 0.14 - 1.5 * Math.sin(SIGN_SLOPE)], [OUTER, TOP, HOUSING - ROOM], [OUTER, TOP, HOUSING], [OUTER, 0.7, EDGE + 0.3],
  [OUTER, -1.2, EDGE + 1], [OUTER, -1.55, TRAY_FRONT + 0.2],
].flatMap(([x, y, z]) => [new THREE.Vector3(x, y, z), new THREE.Vector3(-x!, y, z)])

export interface Cabinet {
  readonly group: THREE.Group
  readonly apron: THREE.Group
  /** Puts the pusher face `face` coin diameters out at the middle, its right end `tilt` further than its left. */
  push(face: number, tilt: number): void
}

export function buildCabinet(): Cabinet {
  const group = new THREE.Group()
  const brass = new THREE.MeshStandardMaterial({ color: BRASS, metalness: 1, roughness: 0.26 })
  const lacquer = new THREE.MeshStandardMaterial({ color: INK, roughness: 0.7, envMapIntensity: 0.35 })
  const felt = new THREE.MeshStandardMaterial({ map: feltMap(), roughness: 1 })
  // Enamel is kept dull here: a gloss would throw the lamp straight back and wash out the lettering.
  const enamel = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, roughness: 0.72, envMapIntensity: 0.2 })
  const baize = new THREE.MeshStandardMaterial({ map: felt.map, color: '#93a8a0', roughness: 1 })

  const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], x: number, y: number, z: number, casts = true) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = casts
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }

  // Bed and body in one block: felt on top, lacquer on the front below the plates.
  const deep = EDGE - HOUSING + ROOM
  add(group, new THREE.BoxGeometry(WIDTH, -FOOT, deep), [lacquer, lacquer, felt, lacquer, lacquer, lacquer], 0, FOOT / 2, EDGE - deep / 2, false)
  add(group, new THREE.CylinderGeometry(0.05, 0.05, WIDTH, 12), brass, 0, -0.05, EDGE, false).rotation.z = Math.PI / 2

  // The side of an arcade cabinet, drawn from the back foot round to the front foot.
  const outline = new THREE.Shape([
    [HOUSING - ROOM, FOOT], [HOUSING - ROOM, TOP], [HOUSING, TOP], [HOUSING + 0.5, 1.15], [EDGE + 0.3, 0.7],
    [EDGE + 1, -1.2], [TRAY_FRONT + 0.2, -1.55], [TRAY_FRONT + 0.2, FOOT],
  ].map(([z, y]) => new THREE.Vector2(z, y)))
  const side = new THREE.ExtrudeGeometry(outline, { depth: SIDE - 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }).rotateY(-Math.PI / 2)
  add(group, side, lacquer, -WIDTH / 2 - 0.03, 0, 0)
  add(group, side, lacquer, OUTER - 0.03, 0, 0)
  const [run, fall] = [EDGE + 0.3 - HOUSING - 0.5, 0.45]
  const rail = new RoundedBoxGeometry(0.13, 0.09, Math.hypot(run, fall), 2, 0.04)
  for (const x of [-1, 1]) add(group, rail, brass, x * (WIDTH / 2 + SIDE / 2), 0.925 + 0.04, (HOUSING + 0.5 + EDGE + 0.3) / 2).rotation.x = Math.atan(fall / run)

  const cap = new RoundedBoxGeometry(SIDE + 0.04, 0.07, ROOM + 0.04, 2, 0.03)
  for (const x of [-1, 1]) add(group, cap, brass, x * (WIDTH / 2 + SIDE / 2), TOP + 0.02, HOUSING - ROOM / 2)

  // The housing, with a row of bulbs on its face and the sign on top.
  add(group, new THREE.BoxGeometry(WIDTH, TOP - 0.74, ROOM), lacquer, 0, (TOP + 0.74) / 2, HOUSING - ROOM / 2)
  add(group, new THREE.BoxGeometry(WIDTH, 0.07, 0.05), brass, 0, 0.79, HOUSING + 0.02, false)
  add(group, new THREE.BoxGeometry(WIDTH, 0.07, 0.09), brass, 0, TOP + 0.01, HOUSING + 0.01, false)
  add(group, new THREE.PlaneGeometry(7.2, 0.4), enamel(stripMap('DROP A COIN  \u2022  OWN THE EDGE  \u2022  KEEP WHAT FALLS')), 0, 1.1, HOUSING + 0.012, false)
  const glow = new THREE.MeshBasicMaterial({ color: '#ffd9a0' })
  const bulb = new THREE.SphereGeometry(0.08, 16, 10)
  const cup = new THREE.TorusGeometry(0.095, 0.025, 8, 20)
  for (let i = 0; i < 11; i++) {
    add(group, bulb, glow, (i - 5) * 0.9, 1.58, HOUSING + 0.03, false)
    add(group, cup, brass, (i - 5) * 0.9, 1.58, HOUSING + 0.01, false)
  }
  const sign = new THREE.Group()
  sign.position.set(0, TOP + 0.03, HOUSING - 0.14)
  sign.rotation.x = -SIGN_SLOPE
  add(sign, new RoundedBoxGeometry(6.6, 1.5, 0.16, 3, 0.06), brass, 0, 0.75, 0)
  add(sign, new THREE.PlaneGeometry(6.36, 1.27), enamel(signMap()), 0, 0.75, 0.085, false)
  group.add(sign)

  const pusher = add(group, new RoundedBoxGeometry(WIDTH - 0.02, 0.7, 2.6, 3, 0.05).translate(0, 0.35, -1.3), brass, 0, 0, BACK)
  const rivet = new THREE.SphereGeometry(0.045, 10, 6)
  for (let i = 0; i < 12; i++) add(pusher, rivet, brass, (i - 5.5) * 0.82, 0.7, -0.2, false)

  const apron = new THREE.Group()
  apron.position.set(0, -0.1, EDGE + 0.02)
  apron.rotation.x = -APRON_SLOPE
  add(apron, new THREE.BoxGeometry(WIDTH, 1.16, 0.08), lacquer, 0, -0.58, 0)
  group.add(apron)

  add(group, new THREE.BoxGeometry(WIDTH, 0.1, TRAY_FRONT - EDGE), baize, 0, TRAY_FLOOR - 0.05, (EDGE + TRAY_FRONT) / 2, false)
  add(group, new THREE.BoxGeometry(WIDTH, TRAY_FLOOR + 0.55 - FOOT, 0.2), lacquer, 0, (TRAY_FLOOR + 0.55 + FOOT) / 2, TRAY_FRONT + 0.1)
  add(group, new RoundedBoxGeometry(WIDTH, 0.08, 0.26, 2, 0.03), brass, 0, TRAY_FLOOR + 0.57, TRAY_FRONT + 0.1)

  return {
    group,
    apron,
    push(face, tilt) {
      pusher.position.z = BACK + face
      pusher.rotation.y = -Math.atan(tilt / WIDTH)
    },
  }
}
