// The studio: a big soft box at the upper left, a pale room around it, and the shadow both leave on the table.

import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { GROUND } from './sizes.ts'
import { lit, still } from './material.ts'

/** From the upper left, so that every shadow on the page falls to the lower right, like those of the panels. */
const LAMP = new THREE.Vector3(-9, 16, 6)
/** Half the width of the soft box. */
const SPREAD = 1.9

/** Points that fill the unit square evenly however many of them are used. */
export const spread = (i: number, from = 0.5): [number, number] => [(from + i * 0.7548776662466927) % 1, (from + i * 0.5698402909980532) % 1]

/** What the plastic mirrors: a pale room with one big soft box overhead, a strip on each side and a table under it. */
export function room(): THREE.Scene {
  const scene = new THREE.Scene()
  const walls = ['#a5a3a0', '#a5a3a0', '#b4b2ae', '#8a8378', '#a5a3a0', '#8f8d8a'].map(color => new THREE.MeshBasicMaterial({ color, side: THREE.BackSide }))
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(40, 24, 40), walls))
  const lamp = (w: number, h: number, x: number, y: number, z: number, power: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(power, power, power * 0.985), side: THREE.DoubleSide }))
    mesh.position.set(x, y, z)
    mesh.lookAt(0, 0, 0)
    scene.add(mesh)
  }
  lamp(16, 9, -4, 11, -6, 2.6)
  lamp(5, 12, -18, 3, 4, 3)
  lamp(3, 12, 18, 2, -4, 2)
  return scene
}

export class Light {
  readonly lamp = new THREE.DirectionalLight('#fffaf3', 2.8)
  /** Has no light of its own: its shadow map tells what the room cannot reach from one direction. */
  readonly #sky = new THREE.DirectionalLight('#000000', 1)

  constructor(scene: THREE.Scene) {
    const { shadow } = this.lamp
    this.lamp.castShadow = this.#sky.castShadow = true
    shadow.mapSize.set(1536, 1536)
    shadow.bias = -0.0004
    shadow.normalBias = 0.022
    Object.assign(shadow.camera, { left: -10, right: 10, top: 9.5, bottom: -9.5, near: 4, far: 36 })
    const sky = this.#sky.shadow
    sky.mapSize.set(1024, 1024)
    sky.bias = -0.0006
    sky.normalBias = 0.03
    sky.autoUpdate = false
    sky.needsUpdate = true
    Object.assign(sky.camera, { left: -9.5, right: 9.5, top: 9.5, bottom: -9.5, near: 2, far: 38 })
    this.#sky.position.set(0, 20, 1)
    this.middle()
    scene.add(this.lamp, this.#sky)
  }

  /** The lamp as one point with a blurred shadow, for a frame in which something moves. */
  middle() {
    this.lamp.position.copy(LAMP)
    this.lamp.shadow.radius = 3.4
    still.value = 0
  }

  /** The lamp and the sky as seen by frame `i` of a still picture. */
  sample(i: number) {
    const [a, b] = spread(i, 0.13)
    const [r, turn] = [Math.sqrt(a) * SPREAD, b * Math.PI * 2]
    // A disc across the way to the machine.
    const { x, y, z } = LAMP
    const flat = Math.hypot(x, z)
    const [u, v] = [r * Math.cos(turn), r * Math.sin(turn)]
    const length = LAMP.length()
    this.lamp.position.set(x + (z / flat) * u - (x * y) / (flat * length) * v, y + (flat / length) * v, z - (x / flat) * u - (z * y) / (flat * length) * v)
    const [up, round] = spread(i)
    const out = Math.sqrt(1 - up * up)
    this.#sky.position.set(out * Math.cos(round * Math.PI * 2), Math.max(0.05, up), out * Math.sin(round * Math.PI * 2)).multiplyScalar(20)
    this.#sky.shadow.needsUpdate = true
    still.value = 1
  }

  /** The shadow of the machine on the table, worked out once: only the machine throws it, and that stands still. */
  ground(renderer: THREE.WebGLRenderer, scene: THREE.Scene, frames: number): THREE.Mesh {
    const [w, d] = [30, 30]
    const size = 768
    const plane = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2)
    const receiver = new THREE.Mesh(plane, lit(new THREE.MeshStandardMaterial({ roughness: 1 })))
    receiver.position.set(2.5, GROUND, 0)
    receiver.receiveShadow = true
    scene.add(receiver)
    // The camera hangs a hair over the table, under the machine: it sees nothing but the table.
    const camera = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0, 0.1)
    camera.position.copy(receiver.position).y += 0.05
    camera.rotation.x = -Math.PI / 2
    const half = { type: THREE.HalfFloatType, depthBuffer: false }
    const [one, sum] = [new THREE.WebGLRenderTarget(size, size, half), new THREE.WebGLRenderTarget(size, size, half)]
    const add = new FullScreenQuad(adder(one.texture, 1 / frames))
    renderer.setRenderTarget(sum)
    renderer.clear()
    for (let i = 0; i < frames; i++) {
      this.sample(i)
      renderer.setRenderTarget(one)
      renderer.render(scene, camera)
      renderer.setRenderTarget(sum)
      renderer.autoClear = false
      add.render(renderer)
      renderer.autoClear = true
    }
    renderer.setRenderTarget(null)
    this.middle()
    scene.remove(receiver)
    receiver.material.dispose()
    one.dispose()
    add.dispose()
    const mesh = new THREE.Mesh(plane, new THREE.ShaderMaterial({
      uniforms: { sum: { value: sum.texture } }, transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // The corner of the table lies in full light: everything is measured against it. The page mixes colours the way screens do, hence the power.
      fragmentShader: `
        uniform sampler2D sum; varying vec2 at;
        void main() {
          float seen = texture2D(sum, at).g / texture2D(sum, vec2(0.03, 0.03)).g;
          vec2 edge = smoothstep(0.5, 0.42, abs(at - 0.5));
          gl_FragColor = vec4(0.022, 0.014, 0.009, clamp(1.0 - pow(seen, 0.4545), 0.0, 1.0) * edge.x * edge.y);
        }`,
    }))
    mesh.position.copy(receiver.position)
    return mesh
  }
}

/** Adds a picture to the one already there. */
export const adder = (map: THREE.Texture, weight: number) => new THREE.ShaderMaterial({
  uniforms: { map: { value: map }, weight: { value: weight } },
  vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: 'uniform sampler2D map; uniform float weight; varying vec2 at; void main() { gl_FragColor = min(texture2D(map, at), 8.0) * weight; }',
  depthTest: false, depthWrite: false, transparent: true,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
})
