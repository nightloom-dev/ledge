// The colours of the toy and the helpers that print on it.

import '@fontsource-variable/gabarito/wght.css'
import * as THREE from 'three'

export { INK, MINE, plastic, printOn } from '../game/index.ts'

export const SHELL = '#f1efeb'
export const GRAPHITE = '#43444a'
export const SANS = '"Gabarito Variable", system-ui, -apple-system, "Segoe UI", sans-serif'

/** Whether the fonts of the page arrived after the first drawings were made. A canvas keeps the letters it was given, so those are drawn again. */
export const lateFonts: Promise<boolean> = document.fonts.load(`800 40px ${SANS}`).then(found => found.length > 0, () => false)

export function paint(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  return canvas
}

export function colourMap(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return map
}

/** Something printed: drawn now, and again when the fonts arrive. */
export function printed(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = paint(width, height, g => { g.save(); draw(g); g.restore() })
  const map = colourMap(canvas)
  void lateFonts.then(late => {
    if (!late) return
    const g = canvas.getContext('2d')!
    g.clearRect(0, 0, width, height)
    g.save()
    draw(g)
    g.restore()
    map.needsUpdate = true
  })
  return map
}
