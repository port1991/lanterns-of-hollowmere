// sky.js — sky dome, sun, stars, clouds, lights and fog, all driven by one `dusk` value.
// 0 is golden hour, about 0.5 is sunset and 1 is lantern-lit night. The expedition nudges dusk
// forward as relays are lit, so the island darkens while the lanterns take over.
//
// The sky and the fog are both authored directly in display colour, so distant land dissolves
// into exactly the colour of the horizon behind it.
import * as THREE from 'three';
import { clamp, damp, lerp } from './noise.js';

const SUN_AZIMUTH = new THREE.Vector2(-0.55, -0.77).normalize();

// Horizon haze warms towards the sun. Shared by the dome, the fog and the water.
export const HAZE_GLSL = `
vec3 hazeTint(vec3 base, vec3 dir) {
  vec2 flatDir = normalize(dir.xz + vec2(1e-5));
  float toSun = max(dot(flatDir, vec2(${SUN_AZIMUTH.x.toFixed(5)}, ${SUN_AZIMUTH.y.toFixed(5)})), 0.0);
  return mix(base, base * vec3(1.13, 0.94, 0.74) + vec3(0.05, 0.015, 0.0), toSun * toSun * toSun);
}`;

// Replace three's fog with height fog: thick in the valleys and over the sea, thin on the ridges.
export function installFog() {
  THREE.ShaderChunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying vec3 vFogRay;
#endif`;
  THREE.ShaderChunk.fog_vertex = `
#ifdef USE_FOG
  vFogRay = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying vec3 vFogRay;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  ${HAZE_GLSL}
  float fogAmount() {
    #ifdef FOG_EXP2
      float dist = length(vFogRay);
      float fall = 0.03;
      float ry = vFogRay.y * fall;
      float integral = abs(ry) < 0.001 ? 1.0 : (1.0 - exp(-ry)) / ry;
      float low = exp(-fall * max(cameraPosition.y - 4.0, 0.0)) * min(integral, 6.0);
      float optical = dist * fogDensity * (0.72 + 0.55 * low);
      return 1.0 - exp(-optical * optical);
    #else
      return smoothstep(fogNear, fogFar, length(vFogRay));
    #endif
  }
#endif`;
  THREE.ShaderChunk.fog_fragment = `
#ifdef USE_FOG
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeTint(fogColor, vFogRay), fogAmount());
#endif`;
}

// Colours of the sky by direction, without sun disc or clouds: also what the water reflects.
export const SKY_GLSL = `
uniform vec3 uZenith;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunGlow;
${HAZE_GLSL}
vec3 skyGradient(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 col = mix(hazeTint(uHorizon, d), uMid, smoothstep(0.015, 0.26, h));
  col = mix(col, uZenith, smoothstep(0.16, 0.8, h));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunGlow * (pow(sd, 6.0) * 0.16 + pow(sd, 28.0) * 0.26);
  return col;
}`;

const domeVertex = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position.z = gl_Position.w * 0.99999;
}`;

const domeFragment = `
uniform float uTime;
uniform float uStars;
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
varying vec3 vDir;
${SKY_GLSL}
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = r * p * 2.07 + 11.3; a *= 0.5; }
  return v;
}
float cumulus(vec2 p) {
  float warp = fbm(p * 0.6 + 3.0);
  return fbm(p + vec2(warp * 0.9, warp * 0.5));
}
void main() {
  vec3 d = normalize(vDir);
  vec3 col = skyGradient(d);
  float sd = max(dot(d, uSunDir), 0.0);

  if (uStars > 0.01 && d.y > 0.0) {
    vec2 g = d.xz / (1.0 + d.y) * 190.0;
    vec2 cell = floor(g);
    float seed = hash(cell);
    vec2 offset = vec2(hash(cell + 7.1), hash(cell + 3.7)) * 0.7 + 0.15;
    float spark = smoothstep(0.14, 0.0, length(fract(g) - offset)) * step(0.93, seed);
    float twinkle = 0.65 + 0.35 * sin(uTime * (1.0 + seed * 3.0) + seed * 80.0);
    col += vec3(0.85, 0.9, 1.0) * spark * twinkle * uStars * smoothstep(0.02, 0.3, d.y);
    vec3 moonDir = normalize(vec3(0.50, 0.46, 0.62));
    float md = dot(d, moonDir);
    float shade = 0.82 + 0.18 * noise(d.xy * 90.0);
    col = mix(col, vec3(0.97, 0.95, 0.86) * shade, smoothstep(0.99945, 0.99955, md) * uStars);
    col += vec3(0.45, 0.52, 0.7) * pow(max(md, 0.0), 220.0) * 0.35 * uStars;
  }

  // the sun: a crisp disc inside a soft corona
  col = min(col, vec3(1.0)) + uSunGlow * pow(sd, 900.0) * 0.35;
  col = mix(col, vec3(1.0, 0.99, 0.92), smoothstep(0.99955, 0.99972, sd) * step(-0.01, d.y));

  if (d.y > 0.005) {
    // high streaks of cirrus
    vec2 hi = d.xz / (d.y + 0.25);
    float cirrus = fbm(vec2(hi.x * 0.9 + hi.y * 0.5, hi.y * 3.4) + uTime * 0.004);
    col = mix(col, uCloudLit, smoothstep(0.52, 0.85, cirrus) * 0.38 * smoothstep(0.03, 0.35, d.y));
    // drifting cumulus, shaded by comparing density one step towards the sun
    vec2 uv = d.xz / (d.y + 0.11) * 0.85 + vec2(uTime * 0.007, uTime * 0.003);
    float c = cumulus(uv);
    float toward = cumulus(uv + normalize(uSunDir.xz) * 0.16);
    float cover = smoothstep(0.50, 0.68, c) * smoothstep(0.015, 0.17, d.y);
    float lit = clamp(0.55 + (c - toward) * 3.2, 0.0, 1.0);
    vec3 cloud = mix(uCloudShade, uCloudLit, lit);
    cloud += uSunGlow * pow(sd, 9.0) * 0.35 * (1.0 - cover * 0.6);
    col = mix(col, cloud, cover * 0.92);
  }
  col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;

// Key moments of the evening; every value is interpolated between neighbours.
const KEYS = [
  { at: 0, zenith: '#0f4ea8', mid: '#5ea8e8', horizon: '#cfe8f9', glow: '#ffe4ad', lit: '#ffffff', shade: '#9db4cc',
    sunLight: '#fff4de', sun: 4.5, hemiSky: '#98ccf8', hemiGround: '#4a5442', hemi: 0.78, env: 0.30, elevation: 0.62, exposure: 0.94, stars: 0, density: 0.00095 },
  { at: 0.36, zenith: '#1d3c7a', mid: '#cf7478', horizon: '#ffaa58', glow: '#ff742e', lit: '#ffd29a', shade: '#6e527a',
    sunLight: '#ffa456', sun: 4.1, hemiSky: '#9e96d6', hemiGround: '#443648', hemi: 0.70, env: 0.24, elevation: 0.20, exposure: 0.98, stars: 0.14, density: 0.00125 },
  { at: 0.68, zenith: '#091742', mid: '#23366e', horizon: '#754e66', glow: '#e87644', lit: '#8d74a2', shade: '#24234a',
    sunLight: '#a6b4ea', sun: 1.9, hemiSky: '#5c78c8', hemiGround: '#20223a', hemi: 0.68, env: 0.16, elevation: 0.16, exposure: 1.05, stars: 0.78, density: 0.00142 },
  { at: 1, zenith: '#060f26', mid: '#172852', horizon: '#454870', glow: '#6e3a34', lit: '#535b84', shade: '#18203c',
    sunLight: '#8ca8e4', sun: 1.35, hemiSky: '#5472ba', hemiGround: '#1b2136', hemi: 0.70, env: 0.11, elevation: 0.28, exposure: 1.06, stars: 1, density: 0.00155 },
];
const COLOR_FIELDS = ['zenith', 'mid', 'horizon', 'glow', 'lit', 'shade', 'sunLight', 'hemiSky', 'hemiGround'];
// Sky colours stay in display space; light colours go through normal colour management.
for (const k of KEYS) for (const f of COLOR_FIELDS) {
  const linear = f === 'sunLight' || f.startsWith('hemi');
  k[f] = new THREE.Color().setStyle(k[f], linear ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace);
}

export class Sky {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.dusk = 0;
    this.targetDusk = 0;
    this.sunDir = new THREE.Vector3();
    this.uniforms = {
      uTime: { value: 0 }, uStars: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uZenith: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
      uSunGlow: { value: new THREE.Color() }, uCloudLit: { value: new THREE.Color() }, uCloudShade: { value: new THREE.Color() },
    };
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: domeVertex, fragmentShader: domeFragment,
      side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(100, 40, 24), material);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 1; // after opaque geometry, so hidden sky costs nothing
    this.dome.name = 'sky';
    scene.add(this.dome);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    const s = 95, cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -s; cam.right = cam.top = s;
    cam.near = 1; cam.far = 700;
    this.shadowTexel = (s * 2) / 4096;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.06;
    this.sun.shadow.intensity = 1.0;
    scene.add(this.hemi, this.sun, this.sun.target);
    scene.fog = new THREE.FogExp2(0xffffff, 0.0013);
    this.apply(0);
  }

  setDusk(value, immediate = false) {
    this.targetDusk = clamp(value, 0, 1);
    if (immediate) this.apply(this.targetDusk);
  }

  apply(dusk) {
    this.dusk = dusk;
    let i = 0;
    while (i < KEYS.length - 2 && dusk > KEYS[i + 1].at) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const t = clamp((dusk - a.at) / (b.at - a.at), 0, 1);
    const mix = (name, out) => out.copy(a[name]).lerp(b[name], t);
    const num = (name) => lerp(a[name], b[name], t);
    const u = this.uniforms;
    mix('zenith', u.uZenith.value); mix('mid', u.uMid.value); mix('horizon', u.uHorizon.value);
    mix('glow', u.uSunGlow.value); mix('lit', u.uCloudLit.value); mix('shade', u.uCloudShade.value);
    u.uStars.value = num('stars');
    // the visible sun sinks below the sea at night while the key light becomes moonlight
    const visible = dusk < 0.5 ? lerp(0.42, 0.11, dusk * 2) : lerp(0.11, -0.2, (dusk - 0.5) * 2);
    const flat = Math.sqrt(1 - visible * visible);
    u.uSunDir.value.set(SUN_AZIMUTH.x * flat, visible, SUN_AZIMUTH.y * flat);
    const e = num('elevation');
    this.sunDir.set(SUN_AZIMUTH.x * Math.sqrt(1 - e * e), e, SUN_AZIMUTH.y * Math.sqrt(1 - e * e));
    mix('sunLight', this.sun.color); this.sun.intensity = num('sun');
    mix('hemiSky', this.hemi.color); mix('hemiGround', this.hemi.groundColor); this.hemi.intensity = num('hemi');
    this.scene.environmentIntensity = num('env');
    // fog is composited after colour conversion, so hand it the display value unconverted
    const h = u.uHorizon.value;
    this.scene.fog.color.setRGB(h.r, h.g, h.b, THREE.SRGBColorSpace);
    this.scene.fog.density = num('density');
    this.renderer.toneMappingExposure = num('exposure');
  }

  update(dt, time, focus) {
    this.uniforms.uTime.value = time;
    if (Math.abs(this.targetDusk - this.dusk) > 0.0005) this.apply(damp(this.dusk, this.targetDusk, 0.35, dt));
    // snap the shadow frustum to whole texels so edges do not shimmer while moving
    const q = this.shadowTexel * 16;
    const target = this.sun.target.position;
    target.set(Math.round(focus.x / q) * q, Math.round(focus.y / q) * q, Math.round(focus.z / q) * q);
    this.sun.position.copy(target).addScaledVector(this.sunDir, 320);
    this.sun.target.updateMatrixWorld();
  }
}
