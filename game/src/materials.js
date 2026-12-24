// materials.js — photographic CC0 PBR detail (Poly Haven) layered over the
// procedural biome colours: terrain splat blending, landmark surface textures,
// and the sunset HDRI used for image-based lighting.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const TEX = './assets/textures/';

function load(loader, name, srgb) {
  const t = loader.load(TEX + name);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export async function loadTextures() {
  const loader = new THREE.TextureLoader();
  const names = {
    grass: 'leafy_grass', dry: 'sparse_grass', dirt: 'stony_dirt_path', sand: 'damp_beach_sand',
    rock: 'cliff_side', mossrock: 'mossy_rock', planks: 'weathered_planks', roof: 'clay_roof_tiles_02',
  };
  const out = {};
  for (const [k, n] of Object.entries(names)) {
    out[k] = load(loader, `${n}_diff.jpg`, true);
    out[k + 'N'] = load(loader, `${n}_nor.jpg`, false);
  }
  // wait until every texture has decoded so the first frame is complete
  await Promise.all(Object.values(out).map((t) => new Promise((res) => {
    if (t.image && t.image.width) return res();
    const iv = setInterval(() => { if (t.image && t.image.width) { clearInterval(iv); res(); } }, 30);
    setTimeout(() => { clearInterval(iv); res(); }, 8000);
  })));
  return out;
}

export async function loadEnvironment(renderer, scene) {
  try {
    const hdr = await new HDRLoader().loadAsync(TEX + 'sunset_1k.hdr');
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromEquirectangular(hdr).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.55;
    hdr.dispose();
    pmrem.dispose();
    return env;
  } catch (e) {
    return null;
  }
}

// Terrain: blend four detail textures by the splat attribute, modulate the
// vertex biome colour, and add normal detail with distance fade.
export function applyTerrainDetail(mesh, tex) {
  const mat = mesh.material;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tGrass = { value: tex.grass };
    shader.uniforms.tDirt = { value: tex.dirt };
    shader.uniforms.tSand = { value: tex.sand };
    shader.uniforms.tRock = { value: tex.rock };
    shader.uniforms.tGrassN = { value: tex.grassN };
    shader.uniforms.tDirtN = { value: tex.dirtN };
    shader.uniforms.tRockN = { value: tex.rockN };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 splat; varying vec4 vSplat; varying vec3 vTerrPos; varying vec3 vTerrN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vSplat = splat; vTerrPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vTerrN = normalize(normalMatrix * normal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tGrass; uniform sampler2D tDirt; uniform sampler2D tSand; uniform sampler2D tRock;
uniform sampler2D tGrassN; uniform sampler2D tDirtN; uniform sampler2D tRockN;
varying vec4 vSplat; varying vec3 vTerrPos; varying vec3 vTerrN;
vec3 triSample(sampler2D t, vec3 p, vec3 n, float s) {
  vec3 an = abs(n); an /= (an.x + an.y + an.z);
  return texture2D(t, p.zy * s).rgb * an.x + texture2D(t, p.xz * s).rgb * an.y + texture2D(t, p.xy * s).rgb * an.z;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float dist = length(cameraPosition - vTerrPos);
  float fade = 1.0 - smoothstep(120.0, 520.0, dist);
  vec3 n = normalize(vTerrN);
  vec3 g = triSample(tGrass, vTerrPos, n, 0.22);
  vec3 g2 = texture2D(tGrass, vTerrPos.xz * 0.031).rgb;
  g = mix(g, g * 0.55 + g2 * 0.45, 0.5);
  vec3 d = texture2D(tDirt, vTerrPos.xz * 0.16).rgb;
  vec3 s = texture2D(tSand, vTerrPos.xz * 0.14).rgb;
  vec3 r = triSample(tRock, vTerrPos, n, 0.09);
  vec3 detail = g * vSplat.x + d * vSplat.y + s * vSplat.z + r * vSplat.w;
  // normalise detail luminance so biome tint stays in control
  float lum = dot(detail, vec3(0.299, 0.587, 0.114));
  vec3 modulate = detail / max(lum, 0.02);
  modulate = mix(vec3(1.0), modulate, 0.85);
  float shade = mix(1.0, 0.45 + lum * 2.0, 0.75);
  vec3 tinted = diffuseColor.rgb * modulate * shade;
  // let photographic colour show through on roads, sand and rock
  vec3 photo = mix(diffuseColor.rgb, detail * 1.25, 0.8);
  float photoW = clamp(vSplat.y * 0.85 + vSplat.z * 0.7 + vSplat.w * 0.7, 0.0, 0.85);
  vec3 result = mix(tinted, photo, photoW);
  diffuseColor.rgb = mix(diffuseColor.rgb, result, 0.55 + 0.45 * fade);
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float dist = length(cameraPosition - vTerrPos);
  float fade = 1.0 - smoothstep(40.0, 260.0, dist);
  vec3 nDet = texture2D(tGrassN, vTerrPos.xz * 0.22).xyz * vSplat.x
            + texture2D(tDirtN, vTerrPos.xz * 0.16).xyz * vSplat.y
            + texture2D(tGrassN, vTerrPos.xz * 0.14).xyz * vSplat.z
            + texture2D(tRockN, vTerrPos.xz * 0.09).xyz * vSplat.w;
  nDet = nDet * 2.0 - 1.0;
  normal = normalize(normal + vec3(nDet.x, nDet.y, 0.0) * 0.35 * fade);
}`);
  };
  mat.customProgramCacheKey = () => 'terrain-splat-v1';
  mat.needsUpdate = true;
}

// Apply a repeating photo texture to meshes whose material colour matches a predicate.
export function textureLandmarks(root, tex) {
  root.traverse((o) => {
    if (!o.isMesh || !o.material || !o.material.color) return;
    const m = o.material;
    const c = m.color;
    const geo = o.geometry;
    const isBox = geo.type === 'BoxGeometry';
    // roofs: reddish / brown roof colours get clay tiles
    const hex = c.getHexString();
    if (['8e3b2f', '6b3e2a', '7a3b2e', '4b3b2a', '3f5d73'].includes(hex)) {
      m.map = tex.roof; m.normalMap = tex.roofN; m.normalScale = new THREE.Vector2(0.8, 0.8);
      if (hex === '3f5d73' || hex === '4b3b2a') m.color.set('#b9b1a6');
      else m.color.set('#f0d8cc');
    } else if (['7a5a38', '8a6239', '8a6a45'].includes(hex) && isBox) {
      m.map = tex.planks; m.normalMap = tex.planksN;
      m.color.set('#e8dcc8');
    } else if (['9b9186', '7d746a', '8f8a80', '8d8278', '8d867c'].includes(hex)) {
      m.map = tex.mossrock; m.normalMap = tex.mossrockN;
      m.color.set('#e0dcd2');
    } else if (['d9c7a3', 'c9b48e', 'e2d3b0', 'bfa77f', '9a8464', 'e6dcc6', 'e8dcc2', 'd6c4a0'].includes(hex)) {
      m.map = tex.planks;
      m.color.multiplyScalar(1.25);
    }
    if (m.map) {
      // box UVs are 0..1 per face; scale by world size for consistent texel density
      const p = o.geometry.parameters || {};
      const sx = Math.max(p.width || 2, p.depth || 2, 1) / 2.5;
      const sy = Math.max(p.height || 2, p.depth || 2, 1) / 2.5;
      if (isBox && !m.userData.clonedMap) {
        m.map = m.map.clone(); m.map.repeat.set(Math.max(1, sx), Math.max(1, sy)); m.map.needsUpdate = true;
        if (m.normalMap) { m.normalMap = m.normalMap.clone(); m.normalMap.repeat.copy(m.map.repeat); m.normalMap.needsUpdate = true; }
        m.userData.clonedMap = true;
      }
    }
    m.needsUpdate = true;
  });
}
