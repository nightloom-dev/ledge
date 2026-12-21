// Skins a stack of rounded rectangles: the shape of everything that came out of a mould with soft edges.

import * as THREE from 'three'

/** One outline of the stack: its size, the radius of its corners, its height. */
export interface Ring { w: number; h: number; r: number; z: number }

/** The rings go from the bottom up and then inwards over the top; the last one is closed. Pictures lie flat over the widest ring. */
export function loft(rings: readonly Ring[], corner = 6): THREE.BufferGeometry {
  const around = 4 * (corner + 1)
  const at: number[] = []
  const uv: number[] = []
  const index: number[] = []
  const [W, H] = [Math.max(...rings.map(ring => ring.w)), Math.max(...rings.map(ring => ring.h))]
  const point = (x: number, y: number, z: number) => {
    at.push(x, y, z)
    uv.push(x / W + 0.5, y / H + 0.5)
  }
  for (const { w, h, r, z } of rings) {
    for (let c = 0; c < 4; c++) {
      const [cx, cy] = [(c === 0 || c === 3 ? 1 : -1) * (w / 2 - r), (c < 2 ? 1 : -1) * (h / 2 - r)]
      for (let i = 0; i <= corner; i++) {
        const a = (c + i / corner) * (Math.PI / 2)
        point(cx + Math.cos(a) * r, cy + Math.sin(a) * r, z)
      }
    }
  }
  for (let k = 0; k + 1 < rings.length; k++) {
    for (let i = 0; i < around; i++) {
      const [a, b] = [k * around + i, k * around + ((i + 1) % around)]
      index.push(a, b, b + around, a, b + around, a + around)
    }
  }
  const last = (rings.length - 1) * around
  point(0, 0, rings.at(-1)!.z)
  for (let i = 0; i < around; i++) index.push(last + i, last + ((i + 1) % around), last + around)
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  shape.setIndex(index)
  shape.computeVertexNormals()
  return shape
}

/** A cap that stands `tall` high: sides that lean in by `taper`, an edge rounded by `edge`, a top hollowed by `dish`. */
export function cap(w: number, h: number, r: number, tall: number, { taper = 0.03, edge = 0.06, dish = 0 } = {}, corner = 6): THREE.BufferGeometry {
  // The underside, then the sides from the same outline again, so that the edge between them is sharp.
  const rings: Ring[] = [{ w: 0.02, h: 0.02, r: 0.004, z: 0 }, { w, h, r, z: 0 }, { w, h, r, z: 0 }]
  const inset = (by: number, z: number) => rings.push({ w: w - 2 * by, h: h - 2 * by, r: Math.max(0.004, r - by), z })
  for (let i = 0; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2)
    inset(taper + edge * (1 - Math.cos(a)), tall - edge + Math.sin(a) * edge)
  }
  const lip = taper + edge
  const most = Math.min(w, h) / 2 - lip
  for (const f of [0.05, 0.16, 0.32, 0.55, 0.8]) inset(lip + most * f, tall - dish * (1 - (1 - f) ** 2) )
  const shape = loft(rings, corner)
  // The picture is on the face only.
  const uv = shape.getAttribute('uv')
  for (let i = 0; i < 8 * (corner + 1); i++) uv.setXY(i, 0.02, 0.02)
  // The hollow is one smooth bowl, whatever triangles it is made of.
  const [at, normal] = [shape.getAttribute('position'), shape.getAttribute('normal')]
  const way = new THREE.Vector3()
  for (let i = 9 * 4 * (corner + 1); i < at.count; i++) {
    way.set((-8 * dish * at.getX(i)) / w ** 2, (-8 * dish * at.getY(i)) / h ** 2, 1).normalize()
    normal.setXYZ(i, way.x, way.y, way.z)
  }
  return shape
}
