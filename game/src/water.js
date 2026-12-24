// water.js — the animated sea and the upland mere. One shader serves both: rolling waves,
// rippled normals, a fresnel mirror of the live sky, sun glitter, depth tint and shoreline foam
// read from the terrain height map.
import * as THREE from 'three';
import { SKY_GLSL } from './sky.js';
import { buildHeightTexture, GRID_CELLS, GRID_STEP, MERE, SEA_LEVEL, WORLD_HALF } from './terrain.js';

const vertexShader = `
uniform float uTime;
uniform float uSwell;
uniform sampler2D tHeight;
varying vec3 vWorld;
varying float vCrest;
#include <fog_pars_vertex>
float bedHeight(vec2 p) {
  if (max(abs(p.x), abs(p.y)) > ${WORLD_HALF.toFixed(1)}) return -14.0;
  return texture2D(tHeight, ((p + ${WORLD_HALF.toFixed(1)}) / ${GRID_STEP.toFixed(4)} + 0.5) / ${(GRID_CELLS + 1).toFixed(1)}).r;
}
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec2 p = world.xz;
  float w = sin(dot(p, vec2(0.052, 0.031)) + uTime * 0.95) * 0.42
          + sin(dot(p, vec2(-0.035, 0.083)) + uTime * 1.25) * 0.26
          + sin(dot(p, vec2(0.13, -0.09)) + uTime * 1.9) * 0.11;
  // swell dies down in the shallows
  float calm = smoothstep(0.0, 6.0, world.y - bedHeight(p));
  world.y += w * uSwell * mix(0.18, 1.0, calm);
  vCrest = w;
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const fragmentShader = `
uniform float uTime;
uniform float uSwell;
uniform float uRipple;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform float uDaylight;
uniform sampler2D tHeight;
varying vec3 vWorld;
varying float vCrest;
${SKY_GLSL}
#ifdef USE_FOG
  #define hazeTint fogHazeTint
#endif
#include <fog_pars_fragment>
#undef hazeTint
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// value noise with its analytic gradient in yz
vec3 noised(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
  return vec3(a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y,
    du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx));
}
float bedHeight(vec2 p) {
  if (max(abs(p.x), abs(p.y)) > ${WORLD_HALF.toFixed(1)}) return -14.0;
  return texture2D(tHeight, ((p + ${WORLD_HALF.toFixed(1)}) / ${GRID_STEP.toFixed(4)} + 0.5) / ${(GRID_CELLS + 1).toFixed(1)}).r;
}
void main() {
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  vec2 p = vWorld.xz;

  // three drifting octaves of ripples, faded with distance to avoid sparkle noise
  vec2 g = noised(p * 0.22 + vec2(uTime * 0.35, uTime * 0.18)).yz * 0.55;
  g += noised(p * 0.61 + vec2(-uTime * 0.55, uTime * 0.42)).yz * 0.42 * (1.0 - smoothstep(120.0, 500.0, dist));
  vec3 fine = noised(p * 1.9 + vec2(uTime * 0.9, -uTime * 1.1));
  g += fine.yz * 0.26 * (1.0 - smoothstep(30.0, 160.0, dist));
  vec3 N = normalize(vec3(-g.x * uRipple, 1.0, -g.y * uRipple));

  float depth = max(vWorld.y - bedHeight(p), 0.0);
  float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 mirror = skyGradient(R);
  vec3 body = mix(uShallow, uDeep, 1.0 - exp(-depth * 0.26)) * uDaylight;
  // light scattering through the crests facing the sun
  body += uShallow * uDaylight * max(vCrest, 0.0) * uSwell * 0.22;
  vec3 col = mix(body, mirror, clamp(fresnel * 0.9, 0.0, 0.92));

  // glitter road towards the sun
  vec3 H = normalize(uSunDir + V);
  float nh = max(dot(N, H), 0.0);
  float sunUp = smoothstep(-0.02, 0.1, uSunDir.y);
  col += uSunGlow * (pow(nh, 420.0) * 1.9 + pow(nh, 60.0) * 0.20) * sunUp;

  // foam: a lacy line at the waterline and two wave bands rolling in behind it
  float lace = noised(p * 1.25 + vec2(uTime * 0.12, -uTime * 0.1)).x * 0.6 + fine.x * 0.4;
  float shore = (1.0 - smoothstep(0.0, 0.3, depth - lace * 0.22)) * smoothstep(0.2, 0.6, lace + 0.12);
  float phase = depth * 1.9 + uTime * 0.75 + noised(p * 0.09).x * 5.0;
  float band = smoothstep(0.78, 1.0, sin(phase)) * smoothstep(2.8, 0.4, depth) * smoothstep(0.38, 0.62, lace);
  float cap = smoothstep(0.52, 0.75, vCrest * uSwell) * smoothstep(0.55, 0.8, lace) * 0.4;
  float foam = clamp(shore * 0.85 + band * 0.75 * uSwell + cap, 0.0, 1.0);
  col = mix(col, vec3(0.96, 0.97, 0.94) * mix(0.45, 1.0, uDaylight), foam);

  float alpha = clamp(smoothstep(0.0, 2.6, depth) * 0.55 + 0.38 + fresnel * 0.4 + foam * 0.5, 0.0, 0.97);
  alpha *= smoothstep(0.0, 0.07, depth);
  gl_FragColor = vec4(col, alpha);
  #include <fog_fragment>
}`;

function waterMaterial(sky, heightMap, options) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      ...sky.uniforms, // shared by reference: the water always mirrors the current sky
      tHeight: { value: heightMap },
      uSwell: { value: options.swell },
      uRipple: { value: options.ripple },
      uShallow: { value: new THREE.Color().setStyle(options.shallow, THREE.LinearSRGBColorSpace) },
      uDeep: { value: new THREE.Color().setStyle(options.deep, THREE.LinearSRGBColorSpace) },
      uDaylight: { value: 1 },
    },
    vertexShader, fragmentShader, transparent: true, depthWrite: false, fog: true, toneMapped: false,
  });
}

// A plane whose vertices bunch up around the viewer, so waves stay detailed near the camera.
function warpedPlane(half, segments) {
  const geo = new THREE.PlaneGeometry(2, 2, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  const warp = (v) => Math.sign(v) * (Math.abs(v) * 0.08 + Math.pow(Math.abs(v), 3) * 0.92) * half;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, warp(p.getX(i)), 0, warp(p.getZ(i)));
  return geo;
}

export class Water {
  constructor(scene, sky) {
    this.sky = sky;
    const heightMap = buildHeightTexture();
    this.sea = new THREE.Mesh(warpedPlane(3600, 180), waterMaterial(sky, heightMap, {
      swell: 1, ripple: 0.36, shallow: '#3fb3a8', deep: '#0f4a68',
    }));
    this.sea.position.y = SEA_LEVEL - 0.15;
    this.sea.frustumCulled = false;
    this.sea.name = 'sea';

    const disc = new THREE.RingGeometry(0.01, MERE.r * 1.14, 72, 24);
    disc.rotateX(-Math.PI / 2);
    this.mere = new THREE.Mesh(disc, waterMaterial(sky, heightMap, {
      swell: 0.12, ripple: 0.16, shallow: '#4fae9c', deep: '#174f63',
    }));
    this.mere.position.set(MERE.x, MERE.level, MERE.z);
    this.mere.name = 'mere';
    this.sea.renderOrder = 2;
    this.mere.renderOrder = 3;
    scene.add(this.sea, this.mere);
  }
  update(camera) {
    this.sea.position.x = camera.position.x;
    this.sea.position.z = camera.position.z;
    const daylight = 1 - this.sky.dusk * 0.72;
    this.sea.material.uniforms.uDaylight.value = daylight;
    this.mere.material.uniforms.uDaylight.value = daylight;
  }
}
