// Strikes the three coins: a gold 1, an emerald-rimmed 5 and the ruby 20. Faces are painted, then pressed into relief.

import * as THREE from 'three'
import { colourMap, CREAM, lateFonts, normalMap, paint, SLAB } from './textures.ts'

/** Thickness of a coin by kind, in coin diameters. */
export const THICK = [0.15, 0.15, 0.3] as const
export const RADIUS = 0.492
export const kindOf = (value: number) => (value >= 20 ? 2 : value >= 5 ? 1 : 0)

const S = 256
const C = S / 2
const GOLD = '#f6c851'
const PALE = '#ffeaa8'
const LABEL = ['1', '5', '20'] as const
const grey = (v: number) => `rgb(${v},${v},${v})`
/** Roughness goes to green and metalness to blue, where the material reads them. */
const surface = (rough: number, metal: number) => `rgb(0,${Math.round(rough * 255)},${metal * 255})`

type G = CanvasRenderingContext2D

function disc(g: G, r: number, style: string | CanvasGradient, x = C, y = C) {
  g.fillStyle = style
  g.beginPath()
  g.arc(x, y, r * C, 0, Math.PI * 2)
  g.fill()
}

function ring(g: G, inner: number, outer: number, style: string) {
  g.strokeStyle = style
  g.lineWidth = (outer - inner) * C
  g.beginPath()
  g.arc(C, C, ((inner + outer) / 2) * C, 0, Math.PI * 2)
  g.stroke()
}

function beads(g: G, r: number, count: number, size: number, style: string) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2
    disc(g, size, style, C + Math.cos(a) * r * C, C + Math.sin(a) * r * C)
  }
}

function inlays(g: G, inner: number, outer: number, style: string) {
  g.strokeStyle = style
  g.lineWidth = (outer - inner) * C
  for (let i = 0; i < 6; i++) {
    g.beginPath()
    g.arc(C, C, ((inner + outer) / 2) * C, (i / 6) * Math.PI * 2 - 0.17, (i / 6) * Math.PI * 2 + 0.17)
    g.stroke()
  }
}

function numeral(g: G, kind: number, style: string, outline?: string) {
  g.font = `400 ${[150, 118, 104][kind]}px ${SLAB}`
  g.textAlign = 'center'
  g.textBaseline = 'alphabetic'
  const box = g.measureText(LABEL[kind]!)
  const y = C + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2
  if (outline) {
    g.strokeStyle = outline
    g.lineWidth = 7
    g.lineJoin = 'round'
    g.strokeText(LABEL[kind]!, C, y)
  }
  g.fillStyle = style
  g.fillText(LABEL[kind]!, C, y)
}

/** Three passes over the same drawing: what colour it is, how high it stands, how it shines. */
const FACES: ((g: G, pass: 'colour' | 'height' | 'surface') => void)[] = [
  (g, pass) => {
    const pick = (colour: string, height: number, rough: number) => (pass === 'colour' ? colour : pass === 'height' ? grey(height) : surface(rough, 1))
    disc(g, 1, pick(GOLD, 235, 0.22))
    disc(g, 0.86, pick('#dcab3c', 95, 0.34))
    ring(g, 0.78, 0.81, pick(GOLD, 170, 0.25))
    beads(g, 0.69, 32, 0.03, pick(GOLD, 200, 0.22))
    numeral(g, 0, pick(PALE, 245, 0.16))
  },
  (g, pass) => {
    const metal = (colour: string, height: number) => (pass === 'colour' ? colour : pass === 'height' ? grey(height) : surface(0.24, 1))
    const glaze = (colour: string, height: number) => (pass === 'colour' ? colour : pass === 'height' ? grey(height) : surface(0.2, 0))
    disc(g, 1, metal(GOLD, 230))
    ring(g, 0.6, 0.9, glaze('#0b8f69', 120))
    inlays(g, 0.6, 0.9, glaze(CREAM, 130))
    ring(g, 0.55, 0.6, metal(GOLD, 215))
    disc(g, 0.55, glaze(CREAM, 110))
    numeral(g, 1, glaze('#0a6a4f', 150))
  },
  (g, pass) => {
    const metal = (colour: string, height: number) => (pass === 'colour' ? colour : pass === 'height' ? grey(height) : surface(0.2, 1))
    disc(g, 1, metal(GOLD, 240))
    beads(g, 0.9, 44, 0.03, metal(PALE, 255))
    if (pass === 'colour') {
      const ruby = g.createRadialGradient(C - 22, C - 26, 6, C, C, 0.8 * C)
      ruby.addColorStop(0, '#ff5a6c')
      ruby.addColorStop(0.5, '#cf1b34')
      ruby.addColorStop(1, '#7c0b1c')
      disc(g, 0.8, ruby)
    } else disc(g, 0.8, pass === 'height' ? grey(70) : surface(0.1, 0))
    ring(g, 0.77, 0.81, metal(PALE, 200))
    numeral(g, 2, metal(PALE, 250), pass === 'colour' ? '#5c0713' : undefined)
  },
]

function faceMaterial(kind: number): THREE.MeshStandardMaterial {
  const draw = FACES[kind]!
  const material = new THREE.MeshStandardMaterial({ envMapIntensity: 1.7 })
  const strike = () => {
    const heights = paint(S, S, g => { g.fillStyle = grey(95); g.fillRect(0, 0, S, S); draw(g, 'height') })
    const soft = paint(S, S, g => { g.filter = 'blur(1.4px)'; g.drawImage(heights, 0, 0) })
    for (const old of [material.map, material.normalMap, material.roughnessMap]) old?.dispose()
    material.map = colourMap(paint(S, S, g => { g.fillStyle = GOLD; g.fillRect(0, 0, S, S); draw(g, 'colour') }))
    material.normalMap = normalMap(soft, 6, 0.3)
    material.roughnessMap = material.metalnessMap = new THREE.CanvasTexture(paint(S, S, g => { g.fillStyle = surface(0.25, 1); g.fillRect(0, 0, S, S); draw(g, 'surface') }))
  }
  strike()
  void lateFonts.then(late => { if (late) strike() })
  if (kind === 2) {
    // Keeps the ruby red in the shade of the pusher, where a gem would still catch some light.
    material.emissiveMap = colourMap(paint(S, S, g => { g.fillStyle = '#000'; g.fillRect(0, 0, S, S); disc(g, 0.77, '#c8142c') }))
    material.emissive.set('#ffffff')
    material.emissiveIntensity = 0.3
  }
  return material
}

function sideMaterial(kind: number): THREE.MeshStandardMaterial {
  if (kind === 1) {
    const stripes = colourMap(paint(240, 4, g => {
      g.fillStyle = '#0b8f69'
      g.fillRect(0, 0, 240, 4)
      g.fillStyle = CREAM
      for (let i = 0; i < 6; i++) g.fillRect(i * 40 + 13, 0, 14, 4)
    }))
    return new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.3, metalness: 0 })
  }
  const reeds = normalMap(paint(64, 4, g => {
    for (let x = 0; x < 64; x += 8) {
      const ridge = g.createLinearGradient(x, 0, x + 8, 0)
      ridge.addColorStop(0, '#000')
      ridge.addColorStop(0.5, '#fff')
      ridge.addColorStop(1, '#000')
      g.fillStyle = ridge
      g.fillRect(x, 0, 8, 4)
    }
  }), 2.5)
  reeds.wrapS = THREE.RepeatWrapping
  reeds.repeat.set(16, 1)
  return new THREE.MeshStandardMaterial({ color: GOLD, roughness: 0.26, metalness: 1, normalMap: reeds, envMapIntensity: 1.5 })
}

/** One instanced mesh per kind of coin, each with room for `capacity` coins. */
export function mint(capacity: number): THREE.InstancedMesh[] {
  return THICK.map((thick, kind) => {
    const face = faceMaterial(kind)
    // Turned so that the numeral stands upright for a player in front of the machine.
    const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(RADIUS, RADIUS, thick, 48).rotateY(Math.PI / 2), [sideMaterial(kind), face, face], capacity)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.count = 0
    return mesh
  })
}
