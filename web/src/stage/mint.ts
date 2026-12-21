// Moulds the three coins: thick discs with a raised rim and a number cut into them. A 1 is white, a 5 yellow, a 20 blue, twice as thick and polished.

import * as THREE from 'three'
import { lit } from './material.ts'
import { INK, printed, SANS } from './textures.ts'

/** Thickness of a coin by kind, in coin diameters. */
export const THICK = [0.2, 0.25, 0.4] as const
/** A little under half a diameter, so that neighbours keep a gap of shadow between them. */
export const RADIUS = 0.468
export const kindOf = (value: number) => (value >= 20 ? 2 : value >= 5 ? 1 : 0)

const S = 256
const LOOK = [
  { label: '1', size: 176, inner: 0.77, rim: '#f6f3ee', face: '#e3dfd8', print: INK, notches: 0 },
  { label: '5', size: 156, inner: 0.72, rim: '#ffbf0d', face: '#ffd84f', print: INK, notches: 10 },
  { label: '20', size: 126, inner: 0.74, rim: '#1238cf', face: '#2458f5', print: '#ffffff', notches: 12 },
] as const

/** Seen from above, the picture covers the coin: rim, sunk face, number. The light in it comes from the upper left, like the lamp. */
const face = (kind: number) => printed(S, S, g => {
  const { label, size, inner, rim, face, print, notches } = LOOK[kind]!
  const middle = S / 2
  const r = inner * middle
  const across = (stops: [number, string][], reach: number) => {
    const gradient = g.createLinearGradient(middle - reach, middle - reach, middle + reach, middle + reach)
    for (const [at, colour] of stops) gradient.addColorStop(at, colour)
    return gradient
  }
  const ring = (radius: number, width: number, style: string | CanvasGradient) => {
    g.strokeStyle = style
    g.lineWidth = width
    g.beginPath()
    g.arc(middle, middle, radius, 0, Math.PI * 2)
    g.stroke()
  }
  g.fillStyle = rim
  g.fillRect(0, 0, S, S)
  // Marks pressed into the rim: ten on a 5, twelve white ones on a 20.
  for (let i = 0; i < notches; i++) {
    g.save()
    g.translate(middle, middle)
    g.rotate(((i + 0.5) / notches) * Math.PI * 2)
    g.fillStyle = kind === 2 ? '#ffffff' : '#c98a00'
    g.beginPath()
    if (kind === 2) g.roundRect(r + 9, -9, middle - r, 18, 5)
    else g.roundRect(r + 11, -3.5, middle - r, 7, 3)
    g.fill()
    g.restore()
  }
  g.fillStyle = face
  g.beginPath()
  g.arc(middle, middle, r, 0, Math.PI * 2)
  g.fill()
  // The step down from the rim: in shadow towards the lamp, lit on the far side.
  ring(r - 7, 14, across([[0, 'rgba(20,12,0,0.30)'], [0.42, 'rgba(20,12,0,0.05)'], [0.6, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0.35)']], r * 0.72))
  ring(r, 4, across([[0, 'rgba(20,12,0,0.55)'], [0.5, 'rgba(20,12,0,0.12)'], [0.62, 'rgba(255,255,255,0.2)'], [1, 'rgba(255,255,255,0.95)']], r * 0.72))
  g.font = `800 ${size}px ${SANS}`
  g.letterSpacing = '-5px'
  g.textAlign = 'center'
  g.textBaseline = 'alphabetic'
  const box = g.measureText(label)
  const [x, y] = [middle + (box.actualBoundingBoxLeft - box.actualBoundingBoxRight) / 2, middle + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2]
  // Cut into the plastic: the far wall of the cut catches the light, the near one is dark.
  g.fillStyle = kind === 2 ? 'rgba(150,180,255,0.9)' : 'rgba(255,255,255,0.95)'
  g.fillText(label, x + 3, y + 3.5)
  g.fillStyle = kind === 2 ? 'rgba(4,16,90,0.75)' : 'rgba(60,40,10,0.35)'
  g.fillText(label, x - 2, y - 2.5)
  g.fillStyle = print
  g.fillText(label, x, y)
})

function mould(thick: number): THREE.BufferGeometry {
  const [h, r, round] = [thick / 2, RADIUS, 0.05]
  // From the middle of the top outwards to the side; the bottom mirrors it. A coin is 45 pixels wide on the screen:
  // the step inside the rim is painted, for triangles smaller than a pixel cost more than anything else here.
  const half: [number, number][] = [[0, h], [r - round - 0.002, h], [r - round, h], [r - round * 0.29, h - round * 0.29], [r, h - round]]
  // The picture turns over half way down the side: two points close together keep it off the side.
  half.push([r, 0.002])
  const points = [...half.map(([x, y]) => new THREE.Vector2(x, -y)), ...half.toReversed().map(([x, y]) => new THREE.Vector2(x, y))]
  const shape = new THREE.LatheGeometry(points, 32)
  const at = shape.getAttribute('position')
  const uv = shape.getAttribute('uv')
  for (let i = 0; i < at.count; i++) uv.setXY(i, 0.5 + at.getX(i) / (2 * r), 0.5 - (Math.sign(at.getY(i)) * at.getZ(i)) / (2 * r))
  return shape
}

/** One instanced mesh per kind of coin, each with room for `capacity` coins. `shade` throws their shadow. */
export function mint(capacity: number): THREE.InstancedMesh[] {
  return THICK.map((thick, kind) => {
    const material = kind === 2
      ? new THREE.MeshPhysicalMaterial({ map: face(kind), roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.12 })
      : new THREE.MeshStandardMaterial({ map: face(kind), roughness: kind ? 0.3 : 0.36 })
    const mesh = new THREE.InstancedMesh(mould(thick), lit(material, 'coin'), capacity)
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3)
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    // First of all, for they hide most of the shelf.
    mesh.renderOrder = -1
    mesh.count = 0
    return mesh
  })
}

/** A plain cylinder in the place of every coin of `mesh`, to throw its shadow at a tenth of the work. Give it the same `count`. */
export function shade(mesh: THREE.InstancedMesh, kind: number): THREE.InstancedMesh {
  const caster = new THREE.InstancedMesh(new THREE.CylinderGeometry(RADIUS, RADIUS, THICK[kind]!, 24), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), 0)
  caster.instanceMatrix = mesh.instanceMatrix
  caster.castShadow = true
  caster.frustumCulled = false
  return caster
}
