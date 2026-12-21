// How a coin comes to rest on whatever lies under it. The rules of the game are flat; this gives the pile its height.

import { DEPTH, WIDTH } from '../game/index.ts'
import { RADIUS } from './mint.ts'

/** A coin as it lies: its middle, how high its underside is there, and how its plane rises along x and y. */
export interface Lie { x: number; y: number; thick: number; lift: number; sx: number; sy: number }

/** Closer than this, two coins lie on one another; further apart they lie side by side, however little room the rules leave them. */
export const STACKED = 0.72
/** No coin leans steeper than this. */
const STEEPEST = 0.24

/** Points of a coin that may touch something: its rim and a ring half way in. */
const FEET = Array.from({ length: 18 }, (_, i) => {
  const [r, turn] = i < 12 ? [RADIUS * 0.96, (i / 12) * Math.PI * 2] : [RADIUS * 0.5, ((i - 11.5) / 6) * Math.PI * 2]
  return { x: r * Math.cos(turn), y: r * Math.sin(turn) }
})

/** Every three feet that can carry a coin, because its middle is between them, with the share of the weight on each. */
const TRIPODS = FEET.flatMap((a, i) => FEET.slice(i + 1).flatMap((b, j) => FEET.slice(i + j + 2).flatMap((c, k) => {
  const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)
  if (Math.abs(area) < 1e-3) return []
  const [u, v, w] = [(b.x * c.y - c.x * b.y) / area, (c.x * a.y - a.x * c.y) / area, (a.x * b.y - b.x * a.y) / area]
  return Math.min(u, v, w) < -1e-6 ? [] : [{ i, j: i + j + 1, k: i + j + k + 2, u, v, w, area }]
})))

const heights = new Float32Array(FEET.length)

/**
 * Lays `coin` on the coins in `under`: gravity pulls its middle as low as they let it.
 * The lowest pose is the plane through the three supports that hold the middle highest.
 */
export function settle(coin: Lie, under: readonly Lie[]) {
  coin.lift = coin.sx = coin.sy = 0
  if (!under.length) return
  FEET.forEach((foot, i) => {
    let high = 0
    for (const other of under) {
      const [dx, dy] = [coin.x + foot.x - other.x, coin.y + foot.y - other.y]
      if (dx * dx + dy * dy < RADIUS * RADIUS) high = Math.max(high, other.lift + other.thick + other.sx * dx + other.sy * dy)
    }
    heights[i] = high
  })
  let best = -1
  for (const { i, j, k, u, v, w, area } of TRIPODS) {
    const [p, q, r] = [heights[i]!, heights[j]!, heights[k]!]
    const lift = u * p + v * q + w * r
    if (lift < best - 1e-4) continue
    const [a, b, c] = [FEET[i]!, FEET[j]!, FEET[k]!]
    const sx = ((q - p) * (c.y - a.y) - (r - p) * (b.y - a.y)) / area
    const sy = ((r - p) * (b.x - a.x) - (q - p) * (c.x - a.x)) / area
    if (lift < best + 1e-4 && Math.hypot(sx, sy) >= Math.hypot(coin.sx, coin.sy)) continue
    best = Math.max(best, lift)
    Object.assign(coin, { lift, sx, sy })
  }
  const steep = Math.hypot(coin.sx, coin.sy)
  if (steep > STEEPEST) {
    coin.sx *= STEEPEST / steep
    coin.sy *= STEEPEST / steep
  }
  // Whatever the supports missed between them still must not cut into the coin.
  FEET.forEach((foot, i) => { coin.lift = Math.max(coin.lift, heights[i]! - foot.x * coin.sx - foot.y * coin.sy) })
}

/** Layers of a pile, lowest first: `level[i]` is how many coins deep the one at `i` lies on others. */
export function part(spots: readonly { x: number; y: number }[], level: readonly number[], back: number) {
  // The rules let coins side by side overlap a little: those of one layer are moved apart by eye, a hair each.
  const room = RADIUS * 2 + 0.008
  for (let round = 0; round < 6; round++) {
    for (let i = 0; i < spots.length; i++) {
      const a = spots[i]!
      for (let j = 0; j < i; j++) {
        if (level[i] !== level[j]) continue
        const b = spots[j]!
        const [dx, dy] = [a.x - b.x, a.y - b.y]
        const d2 = dx * dx + dy * dy
        if (d2 >= room * room || d2 < 1e-6) continue
        const d = Math.sqrt(d2)
        const push = ((room - d) / d) * 0.45
        a.x += dx * push
        a.y += dy * push
        b.x -= dx * push
        b.y -= dy * push
      }
    }
    for (const spot of spots) {
      spot.x = Math.min(WIDTH - RADIUS - 0.02, Math.max(RADIUS + 0.02, spot.x))
      spot.y = Math.min(DEPTH + 0.2, Math.max(back + RADIUS, spot.y))
    }
  }
}
