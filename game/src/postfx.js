// postfx.js — lightweight 2-pass bloom + cinematic color grading over the main framebuffer.
// Preserves native MSAA, exact sky/fog colour matching, and zero external dependencies.
import * as THREE from 'three';

const FULLSCREEN_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const BRIGHT_FRAG = `
uniform sampler2D uSrc;
uniform float uThreshold;
uniform float uDusk;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(uSrc, vUv).rgb;
  float mx = max(c.r, max(c.g, c.b));
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // Favor luminous lanterns/fire/sun (warm) and arch/stone runes (cyan/violet)
  float warm = max(0.0, c.r - c.b) * 0.16;
  float rune = max(0.0, c.g + c.b - c.r * 1.4) * 0.12;
  float energy = max(mx, luma) + warm + rune;
  float soft = smoothstep(uThreshold, uThreshold + 0.20, energy);
  vec3 outCol = c * soft * (1.0 + uDusk * 0.45);
  gl_FragColor = vec4(outCol, 1.0);
}`;

const BLUR_FRAG = `
uniform sampler2D uSrc;
uniform vec2 uStep;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D(uSrc, vUv).rgb * 0.227027;
  sum += (texture2D(uSrc, vUv + uStep * 1.384615).rgb + texture2D(uSrc, vUv - uStep * 1.384615).rgb) * 0.316216;
  sum += (texture2D(uSrc, vUv + uStep * 3.230769).rgb + texture2D(uSrc, vUv - uStep * 3.230769).rgb) * 0.070270;
  gl_FragColor = vec4(sum, 1.0);
}`;

const COMPOSITE_FRAG = `
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomStrength;
uniform float uDusk;
varying vec2 vUv;
void main() {
  vec3 col = texture2D(uScene, vUv).rgb;
  vec3 bloom = texture2D(uBloom, vUv).rgb;
  // Soft screen-like bloom add so bright highlights stay creamy instead of clipping harshly
  col = col + bloom * uBloomStrength * (1.0 - col * 0.52);

  // Subtle cinematic vibrance + S-curve contrast lift
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, 1.12 + uDusk * 0.06);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.14);

  // Gentle warm-highlight / cool-shadow split-tone
  vec3 shadowTint = mix(vec3(0.95, 0.98, 1.05), vec3(0.88, 0.93, 1.12), uDusk);
  vec3 highTint = mix(vec3(1.04, 1.01, 0.96), vec3(1.08, 0.99, 0.92), uDusk);
  col *= mix(shadowTint, highTint, smoothstep(0.18, 0.78, luma));

  // Subtle optical vignette
  vec2 d = (vUv - 0.5) * vec2(1.15, 1.0);
  col *= 1.0 - dot(d, d) * 0.22;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

export class PostFX {
  constructor(renderer) {
    this.renderer = renderer;
    this.width = 1;
    this.height = 1;
    this.sceneTex = null;
    this.rtA = null;
    this.rtB = null;
    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geo = new THREE.PlaneGeometry(2, 2);

    this.brightMat = new THREE.ShaderMaterial({
      uniforms: { uSrc: { value: null }, uThreshold: { value: 0.72 }, uDusk: { value: 0 } },
      vertexShader: FULLSCREEN_VERT, fragmentShader: BRIGHT_FRAG, depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { uSrc: { value: null }, uStep: { value: new THREE.Vector2() } },
      vertexShader: FULLSCREEN_VERT, fragmentShader: BLUR_FRAG, depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: { uScene: { value: null }, uBloom: { value: null }, uBloomStrength: { value: 0.52 }, uDusk: { value: 0 } },
      vertexShader: FULLSCREEN_VERT, fragmentShader: COMPOSITE_FRAG, depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.quad = new THREE.Mesh(geo, this.compMat);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    this.resize();
  }

  resize() {
    const size = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(size);
    const w = Math.max(2, Math.floor(size.x));
    const h = Math.max(2, Math.floor(size.y));
    if (w === this.width && h === this.height && this.sceneTex) return;
    this.width = w;
    this.height = h;
    if (this.sceneTex) this.sceneTex.dispose();
    if (this.rtA) this.rtA.dispose();
    if (this.rtB) this.rtB.dispose();

    this.sceneTex = new THREE.FramebufferTexture(w, h);
    this.sceneTex.minFilter = THREE.LinearFilter;
    this.sceneTex.magFilter = THREE.LinearFilter;
    this.sceneTex.generateMipmaps = false;

    const bw = Math.max(2, Math.floor(w / 4));
    const bh = Math.max(2, Math.floor(h / 4));
    const opts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false };
    this.rtA = new THREE.WebGLRenderTarget(bw, bh, opts);
    this.rtB = new THREE.WebGLRenderTarget(bw, bh, opts);
  }

  render(scene, camera, dusk = 0) {
    this.resize();
    const r = this.renderer;
    r.setRenderTarget(null);
    r.render(scene, camera);
    r.copyFramebufferToTexture(this.sceneTex);

    const bw = this.rtA.width, bh = this.rtA.height;
    // 1. Bright-pass extract into rtA
    this.brightMat.uniforms.uSrc.value = this.sceneTex;
    this.brightMat.uniforms.uThreshold.value = 0.84 - dusk * 0.11;
    this.brightMat.uniforms.uDusk.value = dusk;
    this.quad.material = this.brightMat;
    r.setRenderTarget(this.rtA);
    r.render(this.quadScene, this.quadCam);

    // 2. Two iterations of separable Gaussian blur for wide creamy lantern glow
    this.quad.material = this.blurMat;
    for (let pass = 0; pass < 2; pass++) {
      const spread = pass === 0 ? 1.0 : 2.2;
      this.blurMat.uniforms.uSrc.value = this.rtA.texture;
      this.blurMat.uniforms.uStep.value.set(spread / bw, 0);
      r.setRenderTarget(this.rtB);
      r.render(this.quadScene, this.quadCam);

      this.blurMat.uniforms.uSrc.value = this.rtB.texture;
      this.blurMat.uniforms.uStep.value.set(0, spread / bh);
      r.setRenderTarget(this.rtA);
      r.render(this.quadScene, this.quadCam);
    }

    // 3. Composite bloom + filmic polish back to main framebuffer
    this.compMat.uniforms.uScene.value = this.sceneTex;
    this.compMat.uniforms.uBloom.value = this.rtA.texture;
    this.compMat.uniforms.uBloomStrength.value = 0.32 + dusk * 0.22;
    this.compMat.uniforms.uDusk.value = dusk; this.compMat.uniforms.uBloomStrength.value = 0.26 + dusk * 0.36;
    this.quad.material = this.compMat;
    r.setRenderTarget(null);
    r.render(this.quadScene, this.quadCam);
  }
}
