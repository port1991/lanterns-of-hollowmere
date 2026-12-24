// materials.js — photographic CC0 PBR detail (Poly Haven) for the ground, a shared palette of
// architecture materials, and the sunset HDRI used for image-based lighting.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const TEX = './assets/textures/';
const TEXTURES = {
  grass: 'leafy_grass', dry: 'sparse_grass', dirt: 'stony_dirt_path', sand: 'damp_beach_sand',
  rock: 'cliff_side', moss: 'mossy_rock', planks: 'weathered_planks', roof: 'clay_roof_tiles_02',
};

export async function loadTextures(onProgress = () => {}) {
  const loader = new THREE.TextureLoader();
  const out = {};
  const jobs = [];
  for (const [key, file] of Object.entries(TEXTURES)) {
    for (const [suffix, map, srgb] of [['', 'diff', true], ['N', 'nor', false]]) {
      jobs.push(loader.loadAsync(`${TEX}${file}_${map}.jpg`).then((t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        out[key + suffix] = t;
      }));
    }
  }
  let done = 0;
  await Promise.all(jobs.map((j) => j.then(() => onProgress(++done / jobs.length))));
  return out;
}

export async function loadEnvironment(renderer, scene) {
  try {
    const hdr = await new HDRLoader().loadAsync(TEX + 'sunset_1k.hdr');
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromEquirectangular(hdr).texture;
    hdr.dispose();
    pmrem.dispose();
  } catch (error) {
    // the hemisphere light alone still gives a complete picture
    console.info('Environment lighting unavailable', error);
  }
}

// Ground: four photographic layers blended by the splat attribute. The photos contribute grain and
// contrast while the vertex colours keep control of the biome palette.
export function terrainMaterial(tex) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    const maps = { tGrass: tex.grass, tDry: tex.dry, tDirt: tex.dirt, tSand: tex.sand, tRock: tex.rock, tGrassN: tex.grassN, tDirtN: tex.dirtN, tRockN: tex.rockN };
    for (const [name, value] of Object.entries(maps)) shader.uniforms[name] = { value };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 splat;
varying vec4 vSplat;
varying vec3 vGround;
varying vec3 vGroundN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vSplat = splat;
vGround = transformed;
vGroundN = normal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tGrass, tDry, tDirt, tSand, tRock, tGrassN, tDirtN, tRockN;
varying vec4 vSplat;
varying vec3 vGround;
varying vec3 vGroundN;
float gHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float gNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 cliffSample(sampler2D t, float s) {
  vec3 w = pow(abs(normalize(vGroundN)), vec3(3.0));
  w /= w.x + w.y + w.z;
  return texture2D(t, vGround.zy * s).rgb * w.x + texture2D(t, vGround.xz * s).rgb * w.y + texture2D(t, vGround.xy * s).rgb * w.z;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec2 g = vGround.xz;
  float dist = length(vViewPosition);
  // two scales of the same photo hide the tiling
  float patches = gNoise(g * 0.045);
  vec3 lawn = mix(texture2D(tGrass, g * 0.24).rgb, texture2D(tGrass, g.yx * 0.067).rgb, 0.4);
  vec3 straw = texture2D(tDry, g * 0.19).rgb;
  vec3 grass = mix(lawn, straw, smoothstep(0.45, 0.8, patches) * 0.6);
  vec3 dirt = mix(texture2D(tDirt, g * 0.17).rgb, texture2D(tDirt, g.yx * 0.05).rgb, 0.3);
  vec3 sand = texture2D(tSand, g * 0.13).rgb;
  vec3 rock = mix(cliffSample(tRock, 0.085), cliffSample(tRock, 0.021), 0.35);
  // let stones and gravel poke through at the borders between layers
  vec4 w = vSplat;
  float grain = gNoise(g * 1.7) - 0.5;
  w.y = clamp(w.y + grain * 0.55 * w.y * (1.0 - w.y) * 4.0, 0.0, 1.0);
  w.w = clamp(w.w + grain * 0.5 * w.w * (1.0 - w.w) * 4.0, 0.0, 1.0);
  w /= w.x + w.y + w.z + w.w;
  vec3 photo = grass * w.x + dirt * w.y + sand * w.z + rock * w.w;
  const vec3 LUMA = vec3(0.299, 0.587, 0.114);
  // average brightness of each source photo, so only the deviation modulates the palette
  float mean = dot(vec4(0.105, 0.20, 0.30, 0.17), w);
  float contrast = clamp(dot(photo, LUMA) / mean, 0.25, 2.2);
  float detail = mix(0.85, 0.35, smoothstep(60.0, 420.0, dist));
  vec3 chroma = photo / max(dot(photo, LUMA), 0.02);
  vec3 hue = mix(vec3(1.0), chroma, 0.22 + 0.2 * (w.y + w.w));
  float macro = 0.88 + 0.24 * gNoise(g * 0.018 + 7.0);
  diffuseColor.rgb *= mix(1.0, contrast, detail) * hue * macro;
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float fade = 1.0 - smoothstep(25.0, 170.0, length(vViewPosition));
  if (fade > 0.0) {
    vec3 bumps = texture2D(tGrassN, vGround.xz * 0.24).xyz * (vSplat.x + vSplat.z * 0.5)
      + texture2D(tDirtN, vGround.xz * 0.17).xyz * (vSplat.y + vSplat.z * 0.5)
      + cliffSample(tRockN, 0.085) * vSplat.w;
    bumps = bumps * 2.0 - 1.0;
    vec3 tilt = vec3(bumps.x, 0.0, -bumps.y) * (0.55 + vSplat.w * 0.5) * fade;
    normal = normalize(normal + mat3(viewMatrix) * tilt);
  }
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.42, vSplat.z * (1.0 - smoothstep(0.1, 0.9, vGround.y)));`);
  };
  return mat;
}

// Architecture palette. Every entry uses vertex colours so the builder can vary each plank and stone.
export class MaterialLibrary {
  constructor(tex) {
    const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...o });
    const photo = (key, color, o = {}) => std({ map: tex[key], normalMap: tex[key + 'N'], color, ...o });
    const plaster = (color) => std({ color, normalMap: tex.sandN, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.95 });
    this.entries = {
      cream: plaster('#efe2c4'), rose: plaster('#dba78a'), sky: plaster('#a9c3c6'), ochre: plaster('#dcb469'), white: plaster('#f4efe6'), red: plaster('#b8392c'),
      planks: photo('planks', '#e6d3b4'), timber: photo('planks', '#8b6a4a'), dark: photo('planks', '#5b4636'), painted: photo('planks', '#7fa3a0'),
      clay: photo('roof', '#f0a688'), slate: photo('roof', '#8d9fb0'), thatch: photo('dry', '#f2cf7f', { roughness: 1 }),
      stone: photo('moss', '#d9d2c4', { roughness: 0.95 }), granite: photo('rock', '#c9c3bb', { roughness: 0.95 }), mossy: photo('moss', '#a9bd80', { roughness: 1 }),
      iron: std({ color: '#3b4148', metalness: 0.65, roughness: 0.5 }), steel: std({ color: '#b4bec6', metalness: 0.75, roughness: 0.34 }),
      brass: std({ color: '#d2a04a', metalness: 0.8, roughness: 0.32 }), rope: std({ color: '#b3905e', roughness: 1 }),
      canvas: std({ color: '#f1e6cc', roughness: 0.95, side: THREE.DoubleSide }), banner: std({ color: '#cf4a2a', roughness: 0.9, side: THREE.DoubleSide }),
      teal: std({ color: '#2f7f86', roughness: 0.7 }), hay: photo('dry', '#ffd56b', { roughness: 1 }), leaf: std({ color: '#5f8f3c', roughness: 1 }), petal: std({ color: '#ffffff', roughness: 0.9 }),
      solar: std({ color: '#1b3a72', metalness: 0.55, roughness: 0.2 }), enamel: std({ color: '#e7ecee', metalness: 0.15, roughness: 0.35 }),
      window: std({ color: '#ffd891', emissive: '#ff9f3a', emissiveIntensity: 0.6, roughness: 0.4 }),
      glass: std({ color: '#cfe6ee', transparent: true, opacity: 0.32, roughness: 0.08, metalness: 0.2, depthWrite: false }),
    };
  }
  get(key) {
    if (!this.entries[key]) {
      if (!key.startsWith('#')) throw new Error(`unknown material ${key}`);
      this.entries[key] = new THREE.MeshStandardMaterial({ color: key, vertexColors: true, roughness: 0.8 });
    }
    return this.entries[key];
  }
  // Windows burn brighter as the evening closes in.
  setDusk(dusk) { this.entries.window.emissiveIntensity = 0.35 + dusk * 1.5; }
}
