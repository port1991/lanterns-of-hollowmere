// audio.js — every sound is synthesised with Web Audio: gusting wind, breaking waves near the coast,
// gulls and songbirds, crickets at dusk, an engine that follows revs and load, footsteps by
// surface, and pentatonic lantern chimes. Starts only after a user gesture.
import { clamp } from './noise.js';

const VOLUME = 0.7;
const SCALE = [392, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5]; // G pentatonic with a bright top

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.birdTimer = 2; this.gullTimer = 4; this.waveTimer = 0; this.twinkleTimer = 3;
    this.gear = 0; this.revs = 0;
  }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : VOLUME;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14; limiter.ratio.value = 5;
    this.master.connect(limiter).connect(ctx.destination);
    this.white = this.noise(3, 0);
    this.brown = this.noise(4, 0.985);

    // a generated impulse response gives chimes and birds an open-air tail
    const tail = ctx.createBuffer(2, ctx.sampleRate * 2.6, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = tail.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.2;
    }
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = tail;
    const wet = ctx.createGain();
    wet.gain.value = 0.32;
    this.reverb.connect(wet).connect(this.master);

    // two wind voices: a low body and a whistling edge that opens up with altitude and speed
    this.windLow = this.loop(this.brown, 'lowpass', 320, 0.4, 0.3);
    this.windHigh = this.loop(this.white, 'bandpass', 900, 1.6, 0.0);
    this.surf = this.loop(this.brown, 'lowpass', 520, 0.3, 0.0);
    this.lapping = this.loop(this.white, 'bandpass', 1500, 0.8, 0.0);
    this.tyres = this.loop(this.white, 'bandpass', 700, 0.7, 0.0);
    this.skid = this.loop(this.white, 'bandpass', 1900, 5, 0.0);
    this.buildCrickets();
    this.buildEngine();
  }

  noise(seconds, smoothing) {
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * seconds, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let v = 0, peak = 0.001;
    for (let i = 0; i < d.length; i++) {
      v = v * smoothing + (Math.random() * 2 - 1) * (1 - smoothing);
      d[i] = v; peak = Math.max(peak, Math.abs(v));
    }
    // crossfade the ends so the loop has no click
    const fade = Math.floor(this.ctx.sampleRate * 0.1);
    for (let i = 0; i < fade; i++) { const k = i / fade; d[i] = d[i] * k + d[d.length - fade + i] * (1 - k); }
    for (let i = 0; i < d.length; i++) d[i] /= peak;
    return buf;
  }
  loop(buffer, type, frequency, q, gain) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer; src.loop = true;
    src.loopEnd = buffer.duration - 0.1;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type; filter.frequency.value = frequency; filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(this.master);
    src.start(0, Math.random() * 2);
    return { filter, gain: g };
  }
  glide(param, value, time = 0.15) { param.setTargetAtTime(value, this.ctx.currentTime, time); }

  buildCrickets() {
    const ctx = this.ctx, out = ctx.createGain();
    out.gain.value = 0;
    for (const [f, rate] of [[4300, 17], [4720, 21]]) {
      const o = ctx.createOscillator(), trill = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
      o.frequency.value = f; lfo.type = 'square'; lfo.frequency.value = rate;
      trill.gain.value = 0.5; depth.gain.value = 0.5;
      lfo.connect(depth).connect(trill.gain);
      o.connect(trill).connect(out);
      o.start(); lfo.start();
    }
    out.connect(this.master);
    this.crickets = out;
  }

  // Engine: saw and pulse an octave apart, a firing-order rumble, and a filter that opens with load.
  buildEngine() {
    const ctx = this.ctx;
    const voices = [['sawtooth', 1, 0.5], ['square', 0.5, 0.34], ['triangle', 2.01, 0.24]].map(([type, ratio, level]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; g.gain.value = level;
      o.connect(g); o.start();
      return { o, g, ratio };
    });
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 300; filter.Q.value = 2.2;
    const chug = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain(), gain = ctx.createGain();
    chug.gain.value = 0.75; depth.gain.value = 0.25; gain.gain.value = 0;
    lfo.connect(depth).connect(chug.gain); lfo.start();
    for (const v of voices) v.g.connect(filter);
    filter.connect(chug).connect(gain).connect(this.master);
    this.engine = { voices, filter, lfo, gain };
  }

  // Called every frame with everything the soundscape depends on.
  update(dt, s) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const gust = 0.55 + 0.3 * Math.sin(t * 0.21) + 0.15 * Math.sin(t * 0.57 + 2);
    const high = clamp((s.altitude - 10) / 50, 0, 1), rush = clamp(s.speed / 28, 0, 1);
    this.glide(this.windLow.gain.gain, (0.1 + high * 0.14 + rush * 0.16) * (0.6 + gust * 0.6), 0.4);
    this.glide(this.windLow.filter.frequency, 220 + gust * 160 + high * 120 + rush * 300, 0.4);
    this.glide(this.windHigh.gain.gain, (0.004 + high * 0.016 + rush * 0.024) * gust, 0.4);
    this.glide(this.windHigh.filter.frequency, 650 + gust * 700 + rush * 500, 0.5);
    this.glide(this.crickets.gain, clamp(s.dusk - 0.25, 0, 1) * 0.013 * (1 - s.coast * 0.7) * (1 - rush), 1);

    // each wave is one long swell of filtered noise: build, break, hiss back down the sand
    this.waveTimer -= dt;
    if (this.waveTimer <= 0) {
      this.waveTimer = 4.4 + Math.random() * 2.6;
      this.swell(s.coast);
    }
    this.glide(this.lapping.gain.gain, s.lake * 0.012 * (1 + Math.sin(t * 2.1) * 0.6), 0.2);

    this.birdTimer -= dt;
    if (this.birdTimer <= 0) {
      this.birdTimer = 1.8 + Math.random() * 5 + s.dusk * 9;
      if (s.coast < 0.6 && s.dusk < 0.8) this.songbird(1 - s.coast);
    }
    this.gullTimer -= dt;
    if (this.gullTimer <= 0) {
      this.gullTimer = 3.5 + Math.random() * 7;
      if (s.coast > 0.25 && s.dusk < 0.75) this.gull(s.coast);
    }
    this.twinkleTimer -= dt;
    if (this.twinkleTimer <= 0) {
      this.twinkleTimer = 0.9 + Math.random() * 2.6;
      if (s.lantern > 0.05) this.bell(SCALE[3 + Math.floor(Math.random() * 5)] * 2, t, 1.6, 0.018 * s.lantern, Math.random() * 1.6 - 0.8);
    }
    this.updateEngine(dt, s.drive);
  }

  swell(strength) {
    if (strength < 0.03) { this.glide(this.surf.gain.gain, 0.0, 1); return; }
    const t = this.ctx.currentTime, g = this.surf.gain.gain, f = this.surf.filter.frequency;
    g.cancelScheduledValues(t); f.cancelScheduledValues(t);
    g.setTargetAtTime(0.3 * strength, t, 0.9); f.setTargetAtTime(1500, t + 0.6, 0.7);
    g.setTargetAtTime(0.05 * strength, t + 2.1, 1.0); f.setTargetAtTime(380, t + 2.3, 0.9);
  }

  // drive: null on foot, otherwise { speed, throttle, slip, road, airborne }
  updateEngine(dt, drive) {
    const e = this.engine;
    if (!drive) {
      this.glide(e.gain.gain, 0, 0.12); this.glide(this.tyres.gain.gain, 0, 0.1); this.glide(this.skid.gain.gain, 0, 0.1);
      this.revs = 0.15;
      return;
    }
    const v = Math.abs(drive.speed), load = Math.abs(drive.throttle);
    // four imaginary gears: the revs climb, drop back at each change and flare in the air
    const gears = [0, 7, 14, 21, 40];
    let gear = 0;
    while (gear < 3 && v > gears[gear + 1] + (gear >= this.gear ? 0.6 : -0.6)) gear++;
    if (gear > this.gear) this.revs *= 0.72;
    this.gear = gear;
    const goal = clamp(0.16 + ((v - gears[gear]) / (gears[gear + 1] - gears[gear])) * 0.7 + load * 0.16 + (drive.airborne ? 0.25 * load : 0), 0.12, 1.1);
    this.revs += (goal - this.revs) * (1 - Math.exp(-7 * dt));
    const f = 38 + this.revs * 92 + gear * 5;
    for (const voice of e.voices) this.glide(voice.o.frequency, f * voice.ratio, 0.04);
    this.glide(e.lfo.frequency, f / 4, 0.05);
    this.glide(e.filter.frequency, 210 + this.revs * 650 + load * 620, 0.07);
    this.glide(e.gain.gain, 0.045 + this.revs * 0.05 + load * 0.045, 0.07);
    this.glide(this.tyres.gain.gain, drive.airborne ? 0 : clamp(v / 26, 0, 1) * (drive.road ? 0.05 : 0.085), 0.08);
    this.glide(this.tyres.filter.frequency, (drive.road ? 900 : 420) + v * 22, 0.1);
    this.glide(this.skid.gain.gain, drive.airborne ? 0 : clamp((Math.abs(drive.slip) - 2.2) / 8, 0, 1) * 0.12, 0.05);
  }

  // ---------------------------------------------------------------- one-shots
  voice(type, freq, at, length, peak, { attack = 0.01, pan = 0, to = null, wet = 0 } = {}) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
    o.type = type; o.frequency.setValueAtTime(freq, at);
    if (to) o.frequency.exponentialRampToValueAtTime(to, at + length);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    p.pan.value = clamp(pan, -1, 1);
    o.connect(g).connect(p).connect(this.master);
    if (wet) { const send = ctx.createGain(); send.gain.value = wet; p.connect(send).connect(this.reverb); }
    o.start(at); o.stop(at + length + 0.05);
    return o;
  }
  burst(at, length, type, frequency, q, peak, attack = 0.004) {
    const ctx = this.ctx, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.white;
    f.type = type; f.frequency.value = frequency; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    src.connect(f).connect(g).connect(this.master);
    src.start(at, Math.random() * 2, length + 0.05);
  }
  // Struck glass: inharmonic partials that die away at different rates.
  bell(freq, at, length, peak, pan = 0) {
    for (const [ratio, level, life] of [[1, 1, 1], [2.76, 0.4, 0.55], [5.4, 0.18, 0.3], [0.5, 0.25, 1.1]]) {
      this.voice('sine', freq * ratio, at, length * life, peak * level, { attack: 0.004, pan, wet: 0.9 });
    }
  }
  songbird(level) {
    const t = this.ctx.currentTime, pan = Math.random() * 1.8 - 0.9, base = 2300 + Math.random() * 1700, style = Math.floor(Math.random() * 3);
    const notes = style === 2 ? 7 : 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < notes; i++) {
      const at = t + i * (style === 2 ? 0.075 : 0.17), f = base * (style === 1 ? 1 - i * 0.09 : 1 + (i % 2) * 0.18);
      this.voice('sine', f, at, style === 2 ? 0.06 : 0.13, 0.028 * level, { pan, to: f * (style === 0 ? 1.45 : 0.82), wet: 0.6 });
    }
  }
  gull(level) {
    const t = this.ctx.currentTime, pan = Math.random() * 1.6 - 0.8, cries = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < cries; i++) {
      const at = t + i * 0.34;
      const o = this.voice('sawtooth', 980, at, 0.3, 0.013 * level, { attack: 0.05, pan, wet: 0.7 });
      o.frequency.linearRampToValueAtTime(1420 - i * 60, at + 0.09);
      o.frequency.exponentialRampToValueAtTime(760, at + 0.3);
    }
  }
  footstep(run, surface) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = (run ? 1.35 : 1) * (0.85 + Math.random() * 0.3);
    if (surface === 'wood') { this.voice('triangle', 130 + Math.random() * 40, t, 0.11, 0.13 * k, { to: 70 }); this.burst(t, 0.05, 'bandpass', 900, 1.5, 0.07 * k); }
    else if (surface === 'water') this.burst(t, 0.24, 'bandpass', 1300 + Math.random() * 500, 0.8, 0.12 * k, 0.03);
    else if (surface === 'sand') this.burst(t, 0.16, 'bandpass', 2300, 0.6, 0.05 * k, 0.025);
    else { this.burst(t, 0.08, 'lowpass', 480 + Math.random() * 160, 0.8, 0.17 * k); this.burst(t + 0.025, 0.07, 'highpass', 2600, 0.5, 0.018 * k); }
  }
  thud(strength) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = clamp(strength / 12, 0.1, 1);
    this.voice('sine', 95, t, 0.22, 0.32 * k, { to: 42 });
    this.burst(t, 0.13, 'lowpass', 620, 0.7, 0.22 * k);
  }
  chime() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.9, 'bandpass', 1800, 0.6, 0.07, 0.3); // the lantern catching light
    [0, 2, 4, 5, 7].forEach((n, i) => this.bell(SCALE[n], t + 0.18 + i * 0.13, 2.2, 0.085, (i - 2) * 0.25));
  }
  pickup() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [4, 5, 7].forEach((n, i) => this.bell(SCALE[n] * 1.5, t + i * 0.08, 1.2, 0.06));
  }
  discover() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const f of [196, 293.66, 392]) this.voice('triangle', f, t, 2.6, 0.06, { attack: 0.5, wet: 0.8 });
    [2, 4, 5].forEach((n, i) => this.bell(SCALE[n], t + 0.3 + i * 0.2, 1.8, 0.06));
  }
  fanfare() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [[196, 246.94, 392], [220, 329.63, 440], [246.94, 392, 587.33], [196, 392, 783.99]].forEach((chord, i) => {
      for (const f of chord) this.voice('triangle', f, t + i * 0.75, i === 3 ? 4 : 1.3, 0.075, { attack: 0.12, wet: 0.8 });
    });
    for (let i = 0; i < 14; i++) this.bell(SCALE[(i * 3) % 8] * (i > 8 ? 2 : 1), t + i * 0.21, 1.8, 0.05, Math.sin(i));
  }
  door() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.07, 'bandpass', 1100, 2, 0.16); this.voice('triangle', 150, t + 0.02, 0.12, 0.18, { to: 80 });
  }
  click() { if (this.ctx) this.voice('sine', 880, this.ctx.currentTime, 0.12, 0.07, { to: 1175 }); }
  paper() { if (this.ctx) { const t = this.ctx.currentTime; this.burst(t, 0.2, 'highpass', 2400, 0.4, 0.05, 0.07); this.burst(t + 0.13, 0.16, 'highpass', 3200, 0.4, 0.04, 0.04); } }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.glide(this.master.gain, this.muted ? 0 : VOLUME, 0.05);
    return this.muted;
  }
}
