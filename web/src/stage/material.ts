// What everything on the stage is made of: plastic with a fine grain, whose every point knows how much of the room it can see.

import * as THREE from 'three'
import { DRAWER, EDGE, HOPPER, TOP, WALL } from './sizes.ts'
import { paint } from './textures.ts'

/** 1 while a frame is one of the many that add up to a still picture; see still.ts. */
export const still = { value: 0 }
/** A ring of light on the shelf: where it is (x, z) and how bright. It shows where a coin will land. */
export const aim = { value: new THREE.Vector3() }

/** Bumps finer than a coin's rim, as normals (red, green) and a height (blue) that varies the gloss. It tiles. */
const grain = { value: grainMap(256) }

function grainMap(size: number): THREE.Texture {
  const heights = new Float32Array(size * size)
  // Blurred noise: every bump is about three texels wide.
  for (let i = 0; i < size * size * 0.5; i++) {
    const [cx, cy, up] = [Math.floor(Math.random() * size), Math.floor(Math.random() * size), Math.random() - 0.5]
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
      const at = ((cy + y + size) % size) * size + ((cx + x + size) % size)
      heights[at] = heights[at]! + up * Math.exp(-(x * x + y * y) / 2)
    }
  }
  const at = (x: number, y: number) => heights[((y + size) % size) * size + ((x + size) % size)]!
  const map = new THREE.CanvasTexture(paint(size, size, g => {
    const image = g.createImageData(size, size)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const values = [at(x - 1, y) - at(x + 1, y), at(x, y - 1) - at(x, y + 1), at(x, y)]
      values.forEach((v, c) => { image.data[(y * size + x) * 4 + c] = 128 + v * 70 })
      image.data[(y * size + x) * 4 + 3] = 255
    }
    g.putImageData(image, 0, 0)
  }))
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.anisotropy = 4
  return map
}

const PLACE = /* glsl */`
  varying vec3 vOwn;
  varying vec3 vPlace;
`
const GRAIN = /* glsl */`
  #include <normal_fragment_maps>
  if (rough > 0.0) {
    vec3 facing = abs(cross(dFdx(vOwn), dFdy(vOwn)));
    vec2 at = facing.y > max(facing.x, facing.z) ? vOwn.xz : facing.x > facing.z ? vOwn.zy : vOwn.xy;
    vec3 bump = texture2D(grain, at * 0.9).xyz * 2.0 - 1.0;
    normal = normalize(normal + vec3(bump.xy, 0.0) * rough);
    roughnessFactor = clamp(roughnessFactor + bump.z * rough * 0.5, 0.05, 1.0);
  }
`
/** One look into a shadow map. Many of these add up to a soft shadow, so a frame of a still picture needs no more. */
const TAP = /* glsl */`
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    float tap(sampler2DShadow map, float bias, vec4 at) {
      vec3 p = at.xyz / at.w;
      return min(p.x, p.y) < 0.0 || max(p.x, p.y) > 1.0 ? 1.0 : texture(map, vec3(p.xy, p.z + bias));
    }
  #endif
`
/** How much of the room a point sees past a long wall `d` away that stands `h` higher. */
const PAST = 'float past(float d, float h) { return h <= 0.0 ? 1.0 : 0.5 + 0.5 * max(d, 0.0) / sqrt(d * d + h * h); }'
const n = (value: number) => value.toFixed(3)

/**
 * What hides the room from a point, for frames in motion, which cannot afford to look: a formula for each kind of part.
 * `up` is how far the surface faces the ceiling. The sums are made to agree with what the still picture finds out.
 */
const HIDDEN = {
  /** The shell and the shelf: the hopper behind and the cheeks beside them. Under the keys the chin is dark. */
  machine: `
    float behind = vPlace.z < ${n(EDGE)} ? past(vPlace.z - ${n(HOPPER)}, ${n(TOP)} - vPlace.y) : past(vPlace.z - ${n(EDGE + DRAWER + 0.62)}, -0.75 - vPlace.y);
    float beside = past(5.0 - abs(vPlace.x), (vPlace.z < ${n(EDGE)} ? ${n(WALL)} : ${n(WALL)} - 0.62 * (vPlace.z - ${n(EDGE)})) - vPlace.y);
    open = abs(vPlace.x) > 5.01 || vPlace.y > ${n(TOP - 0.1)} ? 1.0 : mix(mix(0.8, 1.0, smoothstep(0.0, 0.5, vPlace.y)), behind * beside, up);`,
  /** Coins shade each other's sides, and each other's gaps on the shelf. */
  coin: 'open = mix(mix(0.4, 0.95, smoothstep(-0.12, 0.12, vOwn.y)), past(vPlace.z - (-4.35), 1.3 - vPlace.y), up);',
  shelf: `open = 0.74 * past(vPlace.z - ${n(HOPPER)}, ${n(TOP)} - vPlace.y) * past(5.0 - abs(vPlace.x), ${n(WALL)});`,
  /** The tub behind a key: four walls, the one at the back as high as the shelf. */
  tub: `
    float deep = 0.5 - vOwn.y;
    open = mix(mix(0.5, 1.0, smoothstep(0.0, 0.4, vOwn.y)), past(0.5 - abs(vOwn.x), deep) * past(vOwn.z - 0.08, deep + 0.8) * past(${n(DRAWER)} - vOwn.z, deep), up);`,
  key: 'open = mix(mix(0.55, 1.0, smoothstep(0.0, 0.3, vOwn.z)), 1.0, up);',
}

/** The light of the room reaches a point only from where it can see the room. A still picture tries one direction per frame. */
const open = (hidden: keyof typeof HIDDEN) => /* glsl */`
  float open = 1.0;
  float up = dot(geometryNormal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  if (still > 0.5) {
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
      float seen = tap(directionalShadowMap[1], directionalLightShadows[1].shadowBias, vDirectionalShadowCoord[1]);
      open = 0.1 + 0.9 * seen * max(0.0, dot(geometryNormal, directionalLights[1].direction)) * 4.0 / (1.0 + max(-0.4, up));
    #endif
  } else {
    up = clamp(up, 0.0, 1.0);
    ${HIDDEN[hidden]}
    open = 0.1 + 0.9 * open;
  }
  // The soft box stands close: what lies nearer to it, at the upper left, is lighter.
  float near = 1.0 + 0.13 * clamp(dot(vPlace.xz, vec2(-0.55, -0.83)) / 6.5, -1.3, 1.3);
  reflectedLight.directDiffuse *= near;
  reflectedLight.directSpecular *= near;
  reflectedLight.indirectDiffuse *= open * near;
  reflectedLight.indirectSpecular *= mix(1.0, open, 0.75);
  ${hidden === 'coin' || hidden === 'shelf' ? `float ring = aim.z * smoothstep(0.075, 0.045, abs(distance(vPlace.xz, aim.xy) - 0.5)) * step(vPlace.y, 1.2) * smoothstep(0.3, 0.8, up);
  reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, vec3(1.0, 0.107, 0.012), ring);
  reflectedLight.indirectDiffuse *= 1.0 - ring;` : ''}
`

/** Teaches a material the grain and the open sky. `rough` is how deep the grain is, `hidden` which part of the machine it is on. */
export function lit<T extends THREE.MeshStandardMaterial>(material: T, hidden: keyof typeof HIDDEN = 'machine', rough = 0): T {
  material.customProgramCacheKey = () => hidden
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { still, aim, grain, rough: { value: rough } })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PLACE}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = position;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvPlace = worldPosition.xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PLACE}\nuniform float still;\nuniform vec3 aim;\nuniform float rough;\nuniform sampler2D grain;`)
      .replace('#include <normal_fragment_maps>', GRAIN)
      // Only the lamp shines directly: the second light is the sky, and only its shadow is used.
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('i < NUM_DIR_LIGHTS', 'i < 1')
        .replace('? getShadow( directionalShadowMap[ i ]', '? still > 0.5 ? tap( directionalShadowMap[ i ], directionalLightShadow.shadowBias, vDirectionalShadowCoord[ i ] ) : getShadow( directionalShadowMap[ i ]'))
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${TAP}\n${PAST}`)
      .replace('#include <aomap_fragment>', open(hidden))
  }
  return material
}
