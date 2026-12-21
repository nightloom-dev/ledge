// Where the parts of the machine are, in coin diameters. x runs to the right, y up, z towards the player; the origin is the middle of the shelf.

import { DEPTH, WIDTH } from '../game/index.ts'

/** The shelf lies at height 0, centred: the back wall at BACK, the edge the coins fall from at EDGE. */
export const BACK = -DEPTH / 2
export const EDGE = DEPTH / 2
/** The drawers under the edge: how deep they are, where their floor lies, and how far the keys on their fronts lean back. */
export const DRAWER = 1.16
export const DRAWER_FLOOR = -1.12
/** The floor of a drawer slopes down to the player by this much, so that what it caught can be seen over the key. */
export const TRAY = 0.36
export const KEY_SLOPE = 0.6
export const KEY = 1.42
/** The bottom of the machine, and the table it stands on with its rubber feet. */
export const BASE = -2.25
export const GROUND = BASE - 0.13

export const SIDE = 0.62
/** The inner edge of a cheek stands up as a lip. */
export const LIP = 0.13
export const OUTER = WIDTH / 2 + SIDE
export const WALL = 0.5
/** The hopper: its front, its top, how deep it is. The pusher rests inside and never comes out whole. */
export const HOPPER = BACK - 0.22
export const TOP = 1.35
export const ROOM = 1.9
export const REAR = HOPPER - ROOM
export const FRONT = EDGE + 2.85
/** The slot for the coins in the lid: a gap between the lid and the bar in front of it. */
export const [BAR, SLOT] = [0.27, 0.2]
/** How high the bar ends over the shelf. */
export const MOUTH = 0.84
/** The middle of the lid. */
export const LID = REAR + (ROOM - BAR - SLOT) / 2

/** The outermost points of the machine. */
export const BOUNDS = [
  [OUTER, TOP, REAR], [OUTER, TOP, HOPPER], [OUTER, GROUND, REAR], [OUTER, WALL, EDGE], [OUTER, -0.9, FRONT], [OUTER, GROUND, FRONT],
].flatMap(([x, y, z]) => [[x, y, z], [-x!, y, z]] as [number, number, number][])
