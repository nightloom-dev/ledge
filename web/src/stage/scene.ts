// Renderer, studio light and the long lens that keeps the machine between the panels of the page.

import * as THREE from 'three'
import { Light, room } from './light.ts'
import { Still } from './still.ts'

export interface View {
  readonly scene: THREE.Scene
  readonly canvas: HTMLCanvasElement
  /** Something changed: draws frames until nothing moves any more, then the still picture. */
  wake(): void
  /** Lays the shadow of everything in the scene on the table. Once, when the machine stands. */
  ground(): void
  /** `fn` runs before every frame and says whether it is still moving. */
  each(fn: (now: number, dt: number) => boolean): void
  /** A ray from the eye through a point of the browser window. */
  cast(clientX: number, clientY: number): THREE.Raycaster
  /** Where a point of the machine is in the browser window, in CSS pixels. */
  screen(point: THREE.Vector3): { x: number; y: number }
  /** Moves the camera a little closer for as long as something is going on. */
  breathe(closer: boolean): void
  /** Leans the camera a little towards the pointer; null lets it come back. */
  lean(clientX: number | null, clientY?: number): void
  dispose(): void
}

const TARGET = new THREE.Vector3(0, -0.5, 0.6)
/** How far the camera stands to the right of the machine. */
const YAW = 0.21
const PITCH = 0.8
/** How much closer the camera comes while something is going on. */
const BREATH = 0.026

/** What a side column of the page takes, with its margins: the same sum as --side in tokens.css. */
const beside = (w: number) => Math.min(300, Math.max(248, w * 0.19)) + 34

/** `bounds` are the outermost points of the machine: the camera backs off until all of them fit. */
export function createView(host: HTMLElement, bounds: readonly [number, number, number][], calm: boolean): View {
  const renderer = new THREE.WebGLRenderer({ alpha: true, powerPreference: 'high-performance' })
  renderer.setClearColor(0, 0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1
  const canvas = renderer.domElement
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y'
  host.appendChild(canvas)

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(room(), 0.03).texture
  scene.environmentIntensity = 0.82
  pmrem.dispose()

  const light = new Light(scene)
  const camera = new THREE.PerspectiveCamera(13, 1, 10, 400)
  /** The table under the machine: drawn first, so that the machine can be drawn alone. */
  const floor = new THREE.Scene()
  const picture = new Still(renderer, scene, floor, camera, light)
  const raycaster = new THREE.Raycaster()
  const point = new THREE.Vector3()
  const ndc = new THREE.Vector2()
  const sway = new THREE.Vector2()
  const swayTo = new THREE.Vector2()
  let pitch = PITCH
  let distance = 60
  let [close, closeTo] = [0, 0]
  /** Where the frame lies on the endless picture, and how far above its middle the machine ends, in CSS pixels. */
  let [frameY, above] = [0, 0]

  const place = () => {
    const [yaw, up, nearer] = [YAW + sway.x * 0.03, pitch + sway.y * 0.015, BREATH * close * close * (3 - 2 * close)]
    camera.position.set(Math.sin(yaw) * Math.cos(up), Math.sin(up), Math.cos(yaw) * Math.cos(up)).multiplyScalar(distance * (1 - nearer)).add(TARGET)
    camera.lookAt(TARGET)
    camera.updateMatrixWorld()
    if (!camera.view) return
    // The machine grows downwards, so that its header stays in the window.
    camera.view.offsetY = frameY - nearer * above
    camera.updateProjectionMatrix()
  }

  /** The size of the canvas and the box around the machine on it, in CSS pixels. */
  let [w, h] = [0, 0]
  const box = { x0: 0, x1: 0, y0: 0, y1: 0 }
  const measure = () => {
    box.x0 = box.y0 = Infinity
    box.x1 = box.y1 = -Infinity
    for (const corner of bounds) {
      point.set(...corner).project(camera)
      box.x0 = Math.min(box.x0, (point.x + 1) * w / 2)
      box.x1 = Math.max(box.x1, (point.x + 1) * w / 2)
      box.y0 = Math.min(box.y0, (1 - point.y) * h / 2)
      box.y1 = Math.max(box.y1, (1 - point.y) * h / 2)
    }
  }

  const fit = () => {
    [w, h] = [host.clientWidth, host.clientHeight]
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(2, devicePixelRatio))
    renderer.setSize(w, h, false)
    // Room the page takes on a desktop: a panel on each side and a console below. On a phone only the purse lies over the machine.
    const [left, right, top, bottom] = w >= 900 ? [beside(w) - 20, beside(w) - 20, 4, 136] : [5, 5, 56, 6]
    const [safeW, safeH] = [w - left - right, h - top - bottom]
    pitch = safeH > safeW * 1.15 ? 1.02 : PITCH
    camera.aspect = w / h
    camera.clearViewOffset()
    camera.updateProjectionMatrix()
    const held = close
    close = 0
    let [near, far] = [20, 300]
    for (let i = 0; i < 20; i++) {
      distance = (near + far) / 2
      place()
      measure()
      if (box.x1 - box.x0 <= safeW && box.y1 - box.y0 <= safeH) far = distance
      else near = distance
    }
    distance = far
    place()
    measure()
    frameY = (box.y0 + box.y1) / 2 - (top + safeH / 2)
    above = h / 2 - box.y0
    camera.setViewOffset(w, h, (box.x0 + box.x1) / 2 - (left + safeW / 2), frameY, w, h)
    close = held
    place()
    picture.resize(box.x1 - box.x0, box.y1 - box.y0)
    wake()
  }

  const tickers: ((now: number, dt: number) => boolean)[] = []
  let frame = 0
  let last = 0
  let changed = true
  /** Rises when more than one frame in five of a scene in motion comes late. */
  let late = 0
  const live = () => {
    measure()
    picture.live((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2)
  }
  const draw = (now: number) => {
    const spent = now - last
    const dt = Math.min(0.12, spent / 1000)
    last = now
    let busy = changed
    changed = false
    for (const fn of tickers) busy = fn(now, dt) || busy
    if (sway.distanceToSquared(swayTo) > 2e-5) {
      sway.lerp(swayTo, Math.min(1, dt * 5))
      place()
      busy = true
    }
    if (close !== closeTo) {
      close += Math.min(dt / 1.1, Math.max(-dt / 1.1, closeTo - close))
      place()
      busy = true
    }
    if (busy) {
      late = Math.max(0, late + (spent > 21 && spent < 200 ? 4 : -1))
      if (late > 40) {
        late = 0
        picture.coarser()
      }
      live()
    } else if (!picture.step(spent > 21)) {
      frame = 0
      return
    }
    frame = requestAnimationFrame(draw)
  }
  function wake() {
    changed = true
    if (frame) return
    last = performance.now()
    frame = requestAnimationFrame(draw)
  }

  const watcher = new ResizeObserver(fit)
  watcher.observe(host)
  fit()

  return {
    scene,
    canvas,
    wake,
    ground() {
      floor.add(light.ground(renderer, scene, 40))
      wake()
    },
    each: fn => { tickers.push(fn) },
    cast(clientX, clientY) {
      const rect = canvas.getBoundingClientRect()
      ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2)
      raycaster.setFromCamera(ndc, camera)
      return raycaster
    },
    screen(at) {
      const rect = canvas.getBoundingClientRect()
      point.copy(at).project(camera)
      return { x: rect.left + ((point.x + 1) * rect.width) / 2, y: rect.top + ((1 - point.y) * rect.height) / 2 }
    },
    breathe(closer) {
      closeTo = closer && !calm ? 1 : 0
      wake()
    },
    lean(clientX, clientY = 0) {
      if (calm) return
      if (clientX === null) swayTo.set(0, 0)
      else {
        const rect = canvas.getBoundingClientRect()
        swayTo.set(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2)
      }
      wake()
    },
    dispose() {
      cancelAnimationFrame(frame)
      watcher.disconnect()
      for (const part of [scene, floor]) part.traverse(node => {
        if (!(node instanceof THREE.Mesh || node instanceof THREE.Sprite)) return
        node.geometry.dispose()
        for (const material of [node.material].flat() as THREE.Material[]) {
          for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose()
          material.dispose()
        }
      })
      scene.environment?.dispose()
      picture.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}
