// The picture of a machine at rest: many frames, each with the lamp, the sky and the lens moved a little, added up on the GPU.

import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { adder, spread, type Light } from './light.ts'

const FRAMES = 56
/** Room around the machine for what leans out of its box, in CSS pixels. */
const MARGIN = 26

export class Still {
  #renderer: THREE.WebGLRenderer
  #scene: THREE.Scene
  #floor: THREE.Scene
  #camera: THREE.PerspectiveCamera
  #light: Light
  /** The last ordinary frame, one frame of the still picture, and the sum of those so far. All show only the machine. */
  #live = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })
  #one = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
  #sum = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
  #add = new FullScreenQuad(adder(this.#one.texture, 1))
  #show = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { live: { value: this.#live.texture }, sum: { value: this.#sum.texture }, count: { value: 1 }, part: { value: 0 } },
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D live; uniform sampler2D sum; uniform float count; uniform float part; varying vec2 at;
      void main() {
        vec4 light = part < 1.0 ? texture2D(live, at) : vec4(0.0);
        if (part > 0.0) light = mix(light, texture2D(sum, at) / count, part);
        if (light.a < 0.002) discard;
        gl_FragColor = vec4(light.rgb / light.a, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // Half a step of noise hides the steps of a screen with 256 shades.
        gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
        gl_FragColor = vec4(gl_FragColor.rgb * light.a, light.a);
      }`,
    depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  }))
  #count = 0
  /** How many frames of the still picture this GPU draws between two refreshes of the screen: found by trying. */
  #pace = 2
  /** How fine ordinary frames are, 1 for every pixel of the screen. */
  #fine = 1
  /** Where on the canvas the machine is drawn, in CSS pixels. */
  #box = { x: 0, y: 0, w: 1, h: 1 }

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, floor: THREE.Scene, camera: THREE.PerspectiveCamera, light: Light) {
    this.#renderer = renderer
    this.#scene = scene
    this.#floor = floor
    this.#camera = camera
    this.#light = light
  }

  /** The machine takes `w` by `h` CSS pixels. Only that part of the canvas is ever drawn in full. */
  resize(w: number, h: number) {
    const ratio = this.#renderer.getPixelRatio()
    const [wide, high] = [Math.ceil((w + 2 * MARGIN) * ratio), Math.ceil((h + 2 * MARGIN) * ratio)]
    Object.assign(this.#box, { w: wide / ratio, h: high / ratio })
    for (const target of [this.#one, this.#sum]) target.setSize(wide, high)
    this.#live.setSize(Math.round(wide * this.#fine), Math.round(high * this.#fine))
  }

  /** The GPU cannot keep up: from now on a frame in motion has fewer pixels. The still picture stays as fine as the screen. */
  coarser() {
    this.#fine = Math.max(0.67, this.#fine * 0.82)
    this.#live.setSize(Math.round(this.#one.width * this.#fine), Math.round(this.#one.height * this.#fine))
  }

  /** Draws the machine into `target`, moved by a part of a pixel. */
  #draw(target: THREE.WebGLRenderTarget, dx = 0, dy = 0) {
    const [camera, { x, y, w, h }, ratio] = [this.#camera, this.#box, this.#renderer.getPixelRatio()]
    const { fullWidth, fullHeight, offsetX, offsetY, width, height } = camera.view!
    camera.setViewOffset(fullWidth, fullHeight, offsetX + x + dx / ratio, offsetY + y + dy / ratio, w, h)
    this.#renderer.setRenderTarget(target)
    this.#renderer.render(this.#scene, camera)
    camera.setViewOffset(fullWidth, fullHeight, offsetX, offsetY, width, height)
  }

  /** Puts the picture so far on the canvas, over the shadow on the table. */
  #put() {
    const [renderer, { x, y, w, h }, { width, height }] = [this.#renderer, this.#box, this.#camera.view!]
    const { uniforms } = this.#show.material as THREE.ShaderMaterial
    const done = this.#count / FRAMES
    uniforms.count!.value = Math.max(1, this.#count)
    uniforms.part!.value = done * done * (3 - 2 * done)
    renderer.setRenderTarget(null)
    renderer.render(this.#floor, this.#camera)
    renderer.autoClear = false
    renderer.setViewport(x, height - y - h, w, h)
    this.#show.render(renderer)
    renderer.setViewport(0, 0, width, height)
    renderer.autoClear = true
  }

  /** One ordinary frame, for a scene in motion. `x` and `y` are the middle of the machine on the canvas. */
  live(x: number, y: number) {
    const ratio = this.#renderer.getPixelRatio()
    this.#box.x = Math.round((x - this.#box.w / 2) * ratio) / ratio
    this.#box.y = Math.round((y - this.#box.h / 2) * ratio) / ratio
    this.#count = 0
    this.#draw(this.#live)
    this.#put()
  }

  /** Nothing has moved since the last ordinary frame: adds some more to the still picture and shows it. False once it is complete. */
  step(late: boolean): boolean {
    if (this.#count >= FRAMES) return false
    this.#pace = late ? Math.max(1, this.#pace / 2) : Math.min(8, this.#pace + 0.1)
    const renderer = this.#renderer
    if (!this.#count) {
      renderer.setRenderTarget(this.#sum)
      renderer.clear()
    }
    for (let i = 1; i <= this.#pace && this.#count < FRAMES; i++, this.#count++) {
      const [x, y] = spread(this.#count, 0.31)
      this.#light.sample(this.#count)
      this.#draw(this.#one, (x - 0.5) * 1.1, (y - 0.5) * 1.1)
      renderer.setRenderTarget(this.#sum)
      renderer.autoClear = false
      this.#add.render(renderer)
      renderer.autoClear = true
    }
    this.#light.middle()
    this.#put()
    return true
  }

  dispose() {
    for (const target of [this.#live, this.#one, this.#sum]) target.dispose()
    for (const quad of [this.#add, this.#show]) { quad.material.dispose(); quad.dispose() }
  }
}
