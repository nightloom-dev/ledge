// Renderer, lamp light and the camera that keeps the machine between the panels of the page.

import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

export interface View {
  readonly scene: THREE.Scene
  readonly canvas: HTMLCanvasElement
  /** Draws frames until nothing moves any more. */
  wake(): void
  /** `fn` runs before every frame and says whether it is still moving. */
  each(fn: (now: number, dt: number) => boolean): void
  /** A ray from the eye through a point of the browser window. */
  cast(clientX: number, clientY: number): THREE.Raycaster
  /** Where a point of the machine is in the browser window, in CSS pixels. */
  screen(point: THREE.Vector3): { x: number; y: number }
  /** Leans the camera a little towards the pointer; null lets it come back. */
  lean(clientX: number | null, clientY?: number): void
  dispose(): void
}

const TARGET = new THREE.Vector3(0, -0.5, 0.9)

/** `bounds` are the outermost points of the machine: the camera backs off until all of them fit. */
export function createView(host: HTMLElement, bounds: THREE.Vector3[], calm: boolean): View {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setClearColor(0, 0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1
  const canvas = renderer.domElement
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none'
  host.appendChild(canvas)

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.42
  pmrem.dispose()

  const lamp = new THREE.SpotLight('#ffe6c4', 470, 60, 0.52, 0.55, 1.6)
  lamp.position.set(-5.5, 16, 8.5)
  lamp.target.position.set(0, -1, 0.5)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(2048, 2048)
  lamp.shadow.bias = -0.0004
  lamp.shadow.normalBias = 0.02
  lamp.shadow.radius = 3
  lamp.shadow.camera.near = 6
  lamp.shadow.camera.far = 34
  const bulbs = new THREE.PointLight('#ffc878', 9, 9, 1.8)
  bulbs.position.set(0, 1.7, -2.9)
  scene.add(lamp, lamp.target, bulbs, new THREE.HemisphereLight('#bfe3d6', '#2b1d10', 0.3))

  const camera = new THREE.PerspectiveCamera(27, 1, 1, 200)
  const raycaster = new THREE.Raycaster()
  const point = new THREE.Vector3()
  const ndc = new THREE.Vector2()
  const sway = new THREE.Vector2()
  const swayTo = new THREE.Vector2()
  let pitch = 0.82
  let distance = 30

  const place = () => {
    camera.position.set(sway.x * 0.9, Math.sin(pitch) * distance + sway.y * 0.5, Math.cos(pitch) * distance).add(TARGET)
    camera.lookAt(TARGET)
    camera.updateMatrixWorld()
  }

  const fit = () => {
    const w = host.clientWidth
    const h = host.clientHeight
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(2, devicePixelRatio))
    renderer.setSize(w, h, false)
    // Room the page takes on a desktop: a panel on each side and a bar below. A phone gives the full width.
    const [left, right, top, bottom] = w >= 900 ? [290, 290, 10, 110] : [0, 0, 60, 130]
    const [safeW, safeH] = [w - left - right, h - top - bottom]
    pitch = safeH > safeW * 1.15 ? 1.02 : 0.82
    camera.aspect = w / h
    camera.clearViewOffset()
    camera.updateProjectionMatrix()
    const box = { x0: 0, x1: 0, y0: 0, y1: 0 }
    const measure = () => {
      place()
      box.x0 = box.y0 = Infinity
      box.x1 = box.y1 = -Infinity
      for (const corner of bounds) {
        point.copy(corner).project(camera)
        box.x0 = Math.min(box.x0, (point.x + 1) * w / 2)
        box.x1 = Math.max(box.x1, (point.x + 1) * w / 2)
        box.y0 = Math.min(box.y0, (1 - point.y) * h / 2)
        box.y1 = Math.max(box.y1, (1 - point.y) * h / 2)
      }
      return box.x1 - box.x0 <= safeW && box.y1 - box.y0 <= safeH
    }
    let [near, far] = [8, 140]
    for (let i = 0; i < 20; i++) {
      distance = (near + far) / 2
      if (measure()) far = distance
      else near = distance
    }
    distance = far
    measure()
    camera.setViewOffset(w, h, (box.x0 + box.x1) / 2 - (left + safeW / 2), (box.y0 + box.y1) / 2 - (top + safeH / 2), w, h)
    wake()
  }

  const tickers: ((now: number, dt: number) => boolean)[] = []
  let frame = 0
  let last = 0
  let awakeUntil = 0
  const draw = (now: number) => {
    const dt = Math.min(0.12, (now - last) / 1000)
    last = now
    let busy = now < awakeUntil
    for (const fn of tickers) busy = fn(now, dt) || busy
    if (sway.distanceToSquared(swayTo) > 1e-6) {
      sway.lerp(swayTo, Math.min(1, dt * 3.5))
      place()
      busy = true
    }
    renderer.render(scene, camera)
    frame = busy ? requestAnimationFrame(draw) : 0
  }
  function wake() {
    awakeUntil = performance.now() + 250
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
      scene.traverse(node => {
        if (!(node instanceof THREE.Mesh || node instanceof THREE.Sprite)) return
        node.geometry.dispose()
        for (const material of [node.material].flat() as THREE.Material[]) {
          for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose()
          material.dispose()
        }
      })
      scene.environment?.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}
