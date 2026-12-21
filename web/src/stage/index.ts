// The 3D machine. Draws a table and a push, reports where the player points. Knows nothing about the chain.

import * as THREE from 'three'
import { faceAt, WIDTH, type Push, type Table } from '../game/index.ts'
import { BOUNDS, buildCabinet } from './cabinet.ts'
import { Shelf, type Put } from './coins.ts'
import { mint } from './mint.ts'
import { Plates } from './plates.ts'
import { watchPointer } from './pointer.ts'
import { createView } from './scene.ts'
import { Sound } from './sound.ts'
import { lateFonts } from './textures.ts'
import { Tumble } from './tumble.ts'

export interface StageEvents {
  /** The player points at the shelf (x in coin diameters, 0..10) or away from it. */
  aim(x: number | null): void
  /** The player clicked the shelf: drop a coin here. */
  drop(x: number): void
  /** The player clicked the plate of a slot, 0..7. */
  slot(slot: number): void
}

export interface Stage {
  /** Shows a table at rest. Coins that are new since the last call fall onto the shelf. */
  show(table: Table, me: string): void
  /** Plays a push. Resolves when the last coin has landed. `show` calls made meanwhile are kept until then, except slot plates. */
  play(push: Push, stepMs: number): Promise<void>
  /** Marks a plate as chosen, or none. */
  choose(slot: number | null): void
  /** Where the plate of a slot is in the browser window, in CSS pixels, for a panel next to it. */
  plate(slot: number): { x: number; y: number }
  /** Turns the sound off or back on. It starts on, and is heard from the player's first touch. */
  mute(on: boolean): void
  dispose(): void
}

interface Run { push: Push; stepMs: number; start: number; step: number; timer: number; done(): void }

/** The pusher goes back fast at first and never slower than this, in coin diameters per second: coins dropped early in a round must not land inside it. */
const RETREAT = 0.4
const TRAY_ROOM = 48

export function createStage(host: HTMLElement, events: StageEvents): Stage {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const view = createView(host, BOUNDS, calm)
  const cabinet = buildCabinet()
  const meshes = mint(128 + TRAY_ROOM)
  view.scene.add(cabinet.group, ...meshes)
  const plates = new Plates(cabinet.apron, view.scene)
  const shelf = new Shelf()
  const tumble = new Tumble(calm)
  const sound = new Sound()
  void lateFonts.then(() => view.wake())
  const unwatch = watchPointer(view, plates, { ...events, touched: () => sound.unlock() })

  const matrix = new THREE.Matrix4()
  const whole = new THREE.Vector3(1, 1, 1)
  const centre = new THREE.Vector3()
  const counts = [0, 0, 0]
  const put: Put = (kind, position, turn) => meshes[kind]!.setMatrixAt(counts[kind]!++, matrix.compose(position, turn, whole))
  const clink = (kind: number) => sound.clink(kind)

  const from = new Map<number, { x: number; y: number }>()
  let [face, tilt, faceTo, tiltTo] = [0, 0, 0, 0]
  let run: Run | null = null
  let queued: Table | null = null
  let played = -1
  let first = true

  function apply(table: Table) {
    // The chain may still be ticking through a push that has already been played here to its end.
    if (table.phase === 'pushing' && table.round === played) return
    shelf.set(table.coins, performance.now(), !calm, first ? 55 : 0)
    const step = table.phase === 'pushing' ? table.step : 0
    faceTo = faceAt(table, step, WIDTH / 2)
    tiltTo = step > 0 ? table.tilt : 0
    if (first) [face, tilt] = [faceTo, tiltTo]
    first = false
  }

  function enter(current: Run, step: number, now: number) {
    const { push } = current
    const won = new Map<number, number>()
    for (const fall of push.falls) {
      if (fall.step !== push.firstStep + step) continue
      tumble.tip(fall.coin)
      won.set(fall.slot, (won.get(fall.slot) ?? 0) + fall.coin.value)
    }
    for (const [slot, value] of won) plates.plus(slot, value)
    shelf.snapshot(from)
    shelf.set(push.frames[step]!, now, !calm)
  }

  function finish(current: Run) {
    if (run !== current) return
    run = null
    clearTimeout(current.timer)
    shelf.set(current.push.frames.at(-1)!, performance.now(), false)
    faceTo = face
    tiltTo = tilt
    if (queued) apply(queued)
    queued = null
    current.done()
    view.wake()
  }

  view.each((now, dt) => {
    const before = face
    let busy = false
    if (run) {
      const { push, stepMs } = run
      const steps = push.frames.length
      const at = (now - run.start) / stepMs
      while (run.step < Math.min(steps - 1, Math.floor(at))) enter(run, ++run.step, now)
      const frame = push.frames[run.step]
      if (frame) shelf.blend(from, frame, Math.min(1, at - run.step))
      const made = push.firstStep + Math.max(0, Math.min(at, steps))
      face = faceAt(push, made, WIDTH / 2)
      // The game tilts the pusher at once; here it swings in over the first step.
      tilt = push.tilt * Math.min(1, made)
      busy = true
      if (at >= steps && !tumble.falling) finish(run)
    } else {
      const pace = Math.max(RETREAT, Math.abs(faceTo - face) * 5) * dt
      face += Math.min(pace, Math.max(-pace, faceTo - face))
      tilt += Math.min(dt, Math.max(-dt, tiltTo - tilt))
    }
    cabinet.push(face, tilt)
    const moving = Math.abs(face - before) > 1e-5
    sound.rumble(moving)
    counts.fill(0)
    busy = shelf.write(put, now, clink) || busy
    busy = tumble.write(put, dt, clink) || busy
    meshes.forEach((mesh, kind) => {
      mesh.count = counts[kind]!
      mesh.instanceMatrix.needsUpdate = true
    })
    return plates.update(dt) || busy || moving
  })

  return {
    show(table, me) {
      plates.set(table.slots, me)
      if (run) queued = table
      else apply(table)
      view.wake()
    },
    play(push, stepMs) {
      if (run) finish(run)
      if (!push.frames.length) return Promise.resolve()
      played = push.round
      view.wake()
      return new Promise(done => {
        const current: Run = { push, stepMs, start: performance.now(), step: -1, done, timer: 0 }
        // A hidden tab draws no frames: the push still has to end, so that the page can go on.
        current.timer = window.setTimeout(() => finish(current), push.frames.length * stepMs + 1600)
        run = current
      })
    },
    choose(slot) {
      plates.choose(slot)
      view.wake()
    },
    plate: slot => view.screen(plates.centre(slot, centre)),
    mute: on => sound.mute(on),
    dispose() {
      if (run) clearTimeout(run.timer)
      unwatch()
      sound.close()
      view.dispose()
    },
  }
}
