// Turns a word in the font of the page into solid letters: the word is drawn, its outline traced, and the outline extruded.

import * as THREE from 'three'
import { paint, SANS } from './textures.ts'

type Spot = [number, number]

/** Which way the outline runs through a cell of four pixels, from side to side: 0 top, 1 right, 2 bottom, 3 left. Ink stays on the left. */
const WAYS: Record<number, Spot[]> = {
  1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]],
  8: [[2, 3]], 9: [[2, 0]], 10: [[0, 1], [2, 3]], 11: [[2, 1]], 12: [[1, 3]], 13: [[1, 0]], 14: [[0, 3]],
}

/** The closed outlines of everything drawn on a canvas, to a fraction of a pixel. */
function trace(canvas: HTMLCanvasElement): Spot[][] {
  const { width: w, height: h } = canvas
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, w, h)
  const ink = (x: number, y: number) => data[(y * w + x) * 4 + 3]! / 255 - 0.5
  const next = new Map<number, number>()
  const spot = new Map<number, Spot>()
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const [a, b, c, d] = [ink(x, y), ink(x + 1, y), ink(x + 1, y + 1), ink(x, y + 1)]
    const ways = WAYS[(a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (d > 0 ? 8 : 0)]
    if (!ways) continue
    const edges = [(y * w + x) * 2, (y * w + x + 1) * 2 + 1, ((y + 1) * w + x) * 2, (y * w + x) * 2 + 1]
    const spots: Spot[] = [[x + a / (a - b), y], [x + 1, y + b / (b - c)], [x + d / (d - c), y + 1], [x, y + a / (a - d)]]
    for (const [from, to] of ways) {
      next.set(edges[from]!, edges[to]!)
      spot.set(edges[from]!, spots[from]!)
    }
  }
  const loops: Spot[][] = []
  while (next.size) {
    const loop: Spot[] = []
    let at = next.keys().next().value!
    while (next.has(at)) {
      loop.push(spot.get(at)!)
      const to = next.get(at)!
      next.delete(at)
      at = to
    }
    loops.push(loop)
  }
  return loops
}

/** Drops the points of an open line that lie closer than `most` to the line without them. */
function plain(line: Spot[], most: number): Spot[] {
  const [a, b] = [line[0]!, line.at(-1)!]
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  let [far, at] = [0, 0]
  for (let i = 1; i < line.length - 1; i++) {
    const [x, y] = [line[i]![0] - a[0], line[i]![1] - a[1]]
    const along = Math.min(1, Math.max(0, (x * dx + y * dy) / (dx * dx + dy * dy || 1)))
    const off = Math.hypot(x - along * dx, y - along * dy)
    if (off > far) [far, at] = [off, i]
  }
  return far <= most ? [a, b] : [...plain(line.slice(0, at + 1), most).slice(0, -1), ...plain(line.slice(at), most)]
}

const size = (loop: Spot[]) => loop.reduce((sum, [x, y], i) => { const [u, v] = loop[(i + 1) % loop.length]!; return sum + x * v - u * y }, 0) / 2

/** Letters `high` units from baseline to ascender, lying on their back at the origin: baseline along x, first letter at 0. */
export function letters(text: string, high: number, tall: number, bevel: number): THREE.BufferGeometry {
  const px = 300
  const canvas = paint(Math.ceil(text.length * px * 0.8), Math.ceil(px * 1.5), g => {
    g.font = `800 ${px}px ${SANS}`
    g.letterSpacing = '-6px'
    g.fillText(text, 10, px)
  })
  const scale = high / (px * 0.72)
  const loops = trace(canvas).map(loop => {
    const half = loop.length >> 1
    const few = [...plain(loop.slice(0, half + 1), 0.4).slice(0, -1), ...plain([...loop.slice(half), loop[0]!], 0.4).slice(0, -1)]
    // Drawing cuts every corner by a pixel: two points that close would turn the bevel inside out.
    return few.filter(([x, y], i) => { const [u, v] = few[(i + 1) % few.length]!; return Math.hypot(u - x, v - y) > 2.5 })
  }).filter(loop => loop.length > 3)
  const ring = (loop: Spot[]) => loop.map(([x, y]) => new THREE.Vector2((x - 10) * scale, (px - y) * scale))
  const outer = Math.sign(size(loops.reduce((a, b) => Math.abs(size(a)) > Math.abs(size(b)) ? a : b)))
  const shapes = loops.filter(l => Math.sign(size(l)) === outer).map(loop => ({ loop, shape: new THREE.Shape(ring(loop)) }))
  for (const hole of loops.filter(l => Math.sign(size(l)) !== outer)) {
    const [x, y] = hole[0]!
    const around = shapes.find(({ loop }) => {
      const [xs, ys] = [loop.map(p => p[0]), loop.map(p => p[1])]
      return x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys)
    })
    around?.shape.holes.push(new THREE.Path(ring(hole)))
  }
  return new THREE.ExtrudeGeometry(shapes.map(s => s.shape), { depth: tall - bevel, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 1 }).rotateX(-Math.PI / 2)
}
