// Everything here is painted by hand on a canvas: felt, enamel, and the helpers the coin mint uses.

import * as THREE from 'three'

export const INK = '#1b2a27'
export const CREAM = '#f3e9d2'
export const BRASS = '#c8963e'
export const FELT = '#1d5a4c'
export const RED = '#d8412f'
export const SLAB = '"Alfa Slab One", Georgia, "Times New Roman", serif'
export const SANS = '"Hanken Grotesk Variable", system-ui, -apple-system, "Segoe UI", sans-serif'

/** Whether the fonts of the page arrived after the first drawings were made. A canvas keeps the letters it was given, so those are drawn again. */
export const lateFonts: Promise<boolean> = Promise.all([`400 40px ${SLAB}`, `800 40px ${SANS}`].map(font => document.fonts.load(font))).then(found => found.flat().length > 0, () => false)

export function paint(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d', { willReadFrequently: true })!)
  return canvas
}

export function colourMap(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return map
}

/** A colour map with lettering, drawn again when the fonts arrive. */
function lettered(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = paint(width, height, draw)
  const map = colourMap(canvas)
  void lateFonts.then(late => {
    if (!late) return
    draw(canvas.getContext('2d')!)
    map.needsUpdate = true
  })
  return map
}

/** Reads a grey picture as heights (white is high) and returns the normal map of that relief. `dome` bulges the whole picture, so that a flat metal face does not mirror one patch of the room. */
export function normalMap(heights: HTMLCanvasElement, strength: number, dome = 0): THREE.CanvasTexture {
  const { width: w, height: h } = heights
  const src = heights.getContext('2d')!.getImageData(0, 0, w, h).data
  const at = (x: number, y: number) => src[(((y + h) % h) * w + ((x + w) % w)) * 4]! / 255
  const canvas = paint(w, h, g => {
    const out = g.createImageData(w, h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (at(x + 1, y) - at(x - 1, y)) * strength - dome * ((2 * x) / w - 1)
        const dy = (at(x, y + 1) - at(x, y - 1)) * strength - dome * ((2 * y) / h - 1)
        const scale = 127.5 / Math.hypot(dx, dy, 1)
        const i = (y * w + x) * 4
        out.data[i] = 127.5 - dx * scale
        out.data[i + 1] = 127.5 + dy * scale
        out.data[i + 2] = 127.5 + scale
        out.data[i + 3] = 255
      }
    }
    g.putImageData(out, 0, 0)
  })
  const map = new THREE.CanvasTexture(canvas)
  map.anisotropy = 8
  return map
}

/** Scatters short strokes, the way felt fibres and enamel specks lie. */
function speckle(g: CanvasRenderingContext2D, w: number, h: number, count: number, length: number, colours: string[]) {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * w
    const y = Math.random() * h
    const a = Math.random() * Math.PI
    g.strokeStyle = colours[i % colours.length]!
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + Math.cos(a) * length, y + Math.sin(a) * length)
    g.stroke()
  }
}

export function feltMap(): THREE.CanvasTexture {
  const map = colourMap(paint(256, 256, g => {
    g.fillStyle = FELT
    g.fillRect(0, 0, 256, 256)
    g.lineWidth = 1
    speckle(g, 256, 256, 5200, 3, ['rgba(255,255,255,.05)', 'rgba(0,0,0,.09)', 'rgba(120,220,180,.05)'])
  }))
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(5, 5)
  return map
}

function enamel(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = CREAM
  g.fillRect(0, 0, w, h)
  const shade = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, w * 0.62)
  shade.addColorStop(0, 'rgba(255,255,255,.18)')
  shade.addColorStop(1, 'rgba(150,110,50,.22)')
  g.fillStyle = shade
  g.fillRect(0, 0, w, h)
  g.lineWidth = 1.5
  speckle(g, w, h, 90, 1.5, ['rgba(60,45,20,.18)', 'rgba(255,255,255,.4)'])
}

/** The enamel board over the machine. */
export function signMap(): THREE.CanvasTexture {
  return lettered(1024, 204, g => {
    enamel(g, 1024, 204)
    g.strokeStyle = INK
    g.lineWidth = 5
    g.beginPath()
    g.roundRect(14, 14, 996, 176, 12)
    g.stroke()
    g.textAlign = 'center'
    g.textBaseline = 'alphabetic'
    g.font = `400 124px ${SLAB}`
    g.letterSpacing = '30px'
    g.fillStyle = RED
    g.fillText('LEDGE', 512 + 15 + 5, 133 + 5)
    g.fillStyle = INK
    g.fillText('LEDGE', 512 + 15, 133)
    g.font = `400 21px ${SLAB}`
    g.letterSpacing = '12px'
    g.fillText('PENNY FALLS', 512 + 6, 173)
    g.fillRect(150, 163, 190, 3)
    g.fillRect(684, 163, 190, 3)
  })
}

/** A long enamel strip with one line of small capitals. */
export function stripMap(text: string): THREE.CanvasTexture {
  return lettered(1024, 58, g => {
    enamel(g, 1024, 58)
    g.strokeStyle = INK
    g.lineWidth = 2
    g.strokeRect(5, 5, 1014, 48)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = INK
    g.font = `400 24px ${SLAB}`
    g.letterSpacing = '5px'
    g.fillText(text, 512 + 2, 31, 960)
  })
}
