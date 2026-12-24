// audio.js — fully procedural Web Audio: wind ambience, surf, birdsong,
// footsteps, engine, chimes and discovery stingers. Starts only after a user gesture.

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
  }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.6;
    this.master.connect(ctx.destination);

    // wind: filtered noise
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    const wind = ctx.createBufferSource();
    wind.buffer = buf; wind.loop = true;
    const wf = ctx.createBiquadFilter();
    wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.6;
    const wg = ctx.createGain(); wg.gain.value = 0.08;
    wind.connect(wf).connect(wg).connect(this.master);
    wind.start();
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08;
    const lfoG = ctx.createGain(); lfoG.gain.value = 180;
    lfo.connect(lfoG).connect(wf.frequency); lfo.start();

    // surf: slow amplitude-modulated low noise
    const surf = ctx.createBufferSource();
    surf.buffer = buf; surf.loop = true;
    const sf = ctx.createBiquadFilter(); sf.type = 'lowpass'; sf.frequency.value = 600;
    this.surfGain = ctx.createGain(); this.surfGain.gain.value = 0.0;
    const swell = ctx.createOscillator(); swell.frequency.value = 0.12;
    const swellG = ctx.createGain(); swellG.gain.value = 0.05;
    swell.connect(swellG).connect(this.surfGain.gain); swell.start();
    surf.connect(sf).connect(this.surfGain).connect(this.master);
    surf.start();
    this.surfBase = ctx.createConstantSource ? ctx.createConstantSource() : null;
    if (this.surfBase) { this.surfBase.offset.value = 0.06; this.surfBase.connect(this.surfGain.gain); this.surfBase.start(); }

    // engine
    const eng = ctx.createOscillator(); eng.type = 'sawtooth'; eng.frequency.value = 50;
    const eng2 = ctx.createOscillator(); eng2.type = 'square'; eng2.frequency.value = 25;
    const ef = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 380;
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    eng.connect(ef); eng2.connect(ef);
    ef.connect(this.engineGain).connect(this.master);
    eng.start(); eng2.start();
    this.engine = { eng, eng2 };

    this.scheduleBirds();
  }
  scheduleBirds() {
    if (!this.ctx) return;
    const delay = 2500 + Math.random() * 5000;
    setTimeout(() => {
      if (!this.muted) this.bird();
      this.scheduleBirds();
    }, delay);
  }
  bird() {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime;
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      const f = 2200 + Math.random() * 1600;
      o.frequency.setValueAtTime(f, t + i * 0.12);
      o.frequency.exponentialRampToValueAtTime(f * 1.4, t + i * 0.12 + 0.06);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + i * 0.12);
      g.gain.exponentialRampToValueAtTime(0.05, t + i * 0.12 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + 0.1);
      o.connect(g).connect(this.master);
      o.start(t + i * 0.12); o.stop(t + i * 0.12 + 0.12);
    }
  }
  setEngine(speed, active) {
    if (!this.engine) return;
    const s = Math.abs(speed);
    this.engine.eng.frequency.setTargetAtTime(45 + s * 5.5, this.ctx.currentTime, 0.08);
    this.engine.eng2.frequency.setTargetAtTime(22 + s * 2.7, this.ctx.currentTime, 0.08);
    this.engineGain.gain.setTargetAtTime(active ? 0.05 + Math.min(s / 30, 1) * 0.06 : 0, this.ctx.currentTime, 0.1);
  }
  setSurf(near) {
    if (!this.surfBase) return;
    this.surfBase.offset.setTargetAtTime(near ? 0.09 : 0.015, this.ctx.currentTime, 0.5);
  }
  footstep(run) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = run ? 900 : 600;
    const g = ctx.createGain();
    g.gain.setValueAtTime(run ? 0.18 : 0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + 0.1);
  }
  tone(freq, start, dur, vol = 0.15, type = 'sine') {
    const ctx = this.ctx; if (!ctx) return;
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(this.master);
    o.start(start); o.stop(start + dur + 0.05);
  }
  chime() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [659, 784, 988, 1319].forEach((f, i) => this.tone(f, t + i * 0.11, 0.6, 0.14, 'triangle'));
  }
  discover() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523, 659, 784].forEach((f, i) => this.tone(f, t + i * 0.14, 0.9, 0.12));
  }
  fanfare() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, t + i * 0.16, 0.8, 0.15, 'triangle'));
  }
  click() {
    if (!this.ctx) return;
    this.tone(880, this.ctx.currentTime, 0.12, 0.08);
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.6, this.ctx.currentTime, 0.05);
    return this.muted;
  }
}
