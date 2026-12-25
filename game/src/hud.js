// hud.js — everything drawn over the world: expedition tracker, compass ribbon, objective marker,
// speed gauge, prompts, banners, toasts, fades and the chart's side panel.
import * as THREE from 'three';
import { angleDelta, clamp, damp } from './noise.js';
import { EXPEDITION } from './quests.js';
import { drawIcon } from './map.js';
import { groundHeight, LANDMARKS, landmarkById } from './terrain.js';
import { remainingDistance } from './route.js';

const $ = (id) => document.getElementById(id);
const SERIF = '"Palatino Linotype", Palatino, Georgia, serif';
const LANTERN_SVG = '<path class="frame" d="M9 3h6M12 3V1M7 7h10l2 4v11l-2 4H7l-2-4V11z"/><path class="flame" d="M12 11c3 4 3.4 6 3.4 7.6a3.4 3.4 0 0 1-6.8 0C8.6 17 9 15 12 11z"/>';

export const formatDist = (d) => (d >= 1000 ? `${(d / 1000).toFixed(2)} km` : `${Math.round(d)} m`);

// Match a canvas' backing store to its CSS size and the display's pixel ratio.
export function fitCanvas(canvas, width = canvas.clientWidth, height = canvas.clientHeight) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(width * ratio)), h = Math.max(1, Math.round(height * ratio));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return ratio;
}
function setText(el, text) { if (el.textContent !== text) el.textContent = text; }

export class Hud {
  constructor({ quiet = false } = {}) {
    this.quiet = quiet; // staged screenshots suppress banners
    this.bannerTimer = 0; this.toastTimer = 0; this.slowTimer = 0;
    this.needle = 0;
    this.promptHtml = null;
    this.projected = new THREE.Vector3();
    this.marker = { x: 0, y: 0, ready: false };
    const pips = $('pips');
    this.pips = EXPEDITION.map((step) => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 30');
      svg.setAttribute('class', 'pip');
      svg.innerHTML = `<title>${step.short}</title>${LANTERN_SVG}`;
      pips.appendChild(svg);
      return svg;
    });
  }

  show() {
    $('hud').classList.remove('hidden');
    $('title').classList.add('leaving');
    setTimeout(() => $('title').classList.add('hidden'), this.quiet ? 0 : 750);
  }
  loading(text, fraction) {
    setText($('loading-text'), text);
    $('loading-fill').style.width = `${Math.round(fraction * 100)}%`;
  }
  ready() { $('loading').classList.add('hidden'); $('play').disabled = false; }

  // ---------------------------------------------------------------- transient feedback
  banner(eyebrow, title, sub = '', seconds = 4) {
    if (this.quiet) return;
    const el = $('banner');
    $('banner-eyebrow').textContent = eyebrow; $('banner-title').textContent = title; $('banner-sub').textContent = sub;
    el.classList.add('hidden'); el.classList.remove('leaving');
    void el.offsetWidth; // restart the entrance animation
    el.classList.remove('hidden');
    this.bannerTimer = seconds;
  }
  toast(text, seconds = 1.8) {
    if (this.quiet) return;
    $('toast').textContent = text;
    $('toast').classList.remove('hidden');
    this.toastTimer = seconds;
  }
  celebrate() {
    for (const [id, name] of [['flash', 'on'], ['tracker', 'bump']]) {
      const el = $(id);
      el.classList.remove(name); void el.offsetWidth;
      if (!this.quiet) el.classList.add(name);
    }
  }
  // Dip to dark, run `during` while nothing is visible, and come back.
  fade(during) {
    if (this.quiet) { during(); return; }
    $('fade').classList.add('on');
    setTimeout(() => { during(); $('fade').classList.remove('on'); }, 330);
  }
  prompt(html) {
    if (html === this.promptHtml) return;
    this.promptHtml = html;
    const el = $('prompt');
    el.classList.add('hidden');
    if (!html) return;
    el.innerHTML = html;
    void el.offsetWidth;
    el.classList.remove('hidden');
  }
  toggleHints() { $('controls').classList.toggle('hidden'); }

  // ---------------------------------------------------------------- tracker
  tracker(quest, route, player, bonusCount) {
    const step = quest.current, target = quest.target;
    const done = quest.completed.size;
    setText($('progress-text'), `${done} / ${EXPEDITION.length}`);
    this.pips.forEach((pip, i) => {
      pip.classList.toggle('done', quest.completed.has(EXPEDITION[i].id));
      pip.classList.toggle('next', !quest.finished && i === quest.step);
    });
    setText($('tracker-eyebrow'), quest.waypoint ? 'CUSTOM WAYPOINT' : quest.finished ? 'EXPEDITION COMPLETE' : 'LANTERN EXPEDITION');
    let title, hint;
    if (quest.waypoint) { title = 'Reach your waypoint'; hint = step ? `Expedition: ${step.verb}` : 'Press C to clear the waypoint.'; }
    else if (!step) { title = 'Hollowmere shines again'; hint = `Free roam: ${quest.lanterns} of ${bonusCount} bonus lanterns recovered. Press T to change the time of day.`; }
    else { title = step.verb; hint = step.hint; }
    setText($('tracker-title'), title);
    setText($('tracker-hint'), hint);
    setText($('tracker-dist'), target && route
      ? `${target.name}: ${formatDist(remainingDistance(route, player.x, player.z))} by road`
      : `Landmarks charted: ${quest.discovered.size} of ${LANDMARKS.length}`);
  }

  // ---------------------------------------------------------------- compass
  // Headings follow the world: north is -z. `facing` is the direction the camera looks in.
  compass(facing, quest, player, time) {
    const canvas = $('compass-canvas');
    const ratio = fitCanvas(canvas), ctx = canvas.getContext('2d');
    const W = canvas.width / ratio, H = canvas.height / ratio, mid = W / 2, band = 36;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const ribbon = ctx.createLinearGradient(0, 0, W, 0);
    for (const [s, a] of [[0, 0], [0.14, 0.62], [0.5, 0.74], [0.86, 0.62], [1, 0]]) ribbon.addColorStop(s, `rgba(18,21,30,${a})`);
    ctx.fillStyle = ribbon; ctx.fillRect(0, 2, W, band);
    const hair = ctx.createLinearGradient(0, 0, W, 0);
    for (const [s, a] of [[0, 0], [0.2, 0.7], [0.8, 0.7], [1, 0]]) hair.addColorStop(s, `rgba(245,207,124,${a})`);
    ctx.fillStyle = hair; ctx.fillRect(0, 2, W, 1); ctx.fillRect(0, band + 1, W, 1);

    const perRadian = W / 2.5;
    const place = (heading) => mid - angleDelta(facing, heading) * perRadian;
    const fade = (x) => clamp((mid - Math.abs(x - mid)) / (W * 0.16), 0, 1);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let deg = 0; deg < 360; deg += 5) {
      const x = place(Math.PI - (deg * Math.PI) / 180), a = fade(x);
      if (a <= 0) continue;
      const name = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[deg];
      ctx.globalAlpha = a;
      if (name) {
        const major = name.length === 1;
        ctx.font = `${major ? '700 18px' : '600 12px'} ${SERIF}`;
        ctx.fillStyle = deg === 0 ? '#ff8a62' : major ? '#fff4dc' : '#e9d3a2';
        ctx.fillText(name, x, 17);
      } else if (deg % 15 === 0) {
        ctx.font = `9.5px ${SERIF}`; ctx.fillStyle = 'rgba(255,244,220,0.6)'; ctx.fillText(String(deg), x, 15);
      }
      ctx.fillStyle = 'rgba(245,207,124,0.85)';
      const tick = name ? 7 : deg % 15 === 0 ? 5 : 3;
      ctx.fillRect(x - 0.5, band - tick, 1, tick);
    }
    // charted landmarks ride the ribbon as small engravings
    for (const l of LANDMARKS) {
      if (!quest.discovered.has(l.id) || (quest.target && quest.target.id === l.id)) continue;
      if (Math.hypot(l.x - player.x, l.z - player.z) < 25) continue;
      const x = place(Math.atan2(l.x - player.x, l.z - player.z)), a = fade(x);
      if (a <= 0) continue;
      ctx.globalAlpha = a * 0.9;
      drawIcon(ctx, l.kind, x, band + 11, 6.5, quest.completed.has(l.id) ? '#ffd98a' : '#fff4dc', 0.24);
    }
    const t = quest.target;
    if (t) {
      const raw = place(Math.atan2(t.x - player.x, t.z - player.z)), x = clamp(raw, 30, W - 30);
      const colour = t.custom ? '#7fd0ff' : '#ffc857', pulse = 1 + Math.sin(time * 4) * 0.1;
      ctx.globalAlpha = 1;
      ctx.fillStyle = colour; ctx.shadowColor = colour; ctx.shadowBlur = 9;
      ctx.beginPath();
      if (raw === x) { ctx.moveTo(x, band - 7 * pulse); ctx.lineTo(x + 6 * pulse, band + 2); ctx.lineTo(x, band + 11 * pulse); ctx.lineTo(x - 6 * pulse, band + 2); }
      else { const s = Math.sign(raw - x); ctx.moveTo(x + s * 11 * pulse, band / 2 + 2); ctx.lineTo(x, band / 2 - 5); ctx.lineTo(x, band / 2 + 9); }
      ctx.closePath(); ctx.fill();
      ctx.shadowColor = '#000'; ctx.shadowBlur = 4;
      ctx.font = `600 12px ${SERIF}`; ctx.fillStyle = '#fff4dc';
      ctx.fillText(formatDist(Math.hypot(t.x - player.x, t.z - player.z)), clamp(x, 30, W - 30), band + 17);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff4dc'; ctx.beginPath(); ctx.moveTo(mid, 9); ctx.lineTo(mid - 5, 1); ctx.lineTo(mid + 5, 1); ctx.closePath(); ctx.fill();
  }

  // ---------------------------------------------------------------- objective marker
  objective(quest, player, camera, dt) {
    const el = $('objective-marker'), t = quest.target;
    const d = t ? Math.hypot(t.x - player.x, t.z - player.z) : 0;
    if (!t || d < 14) { el.classList.add('hidden'); this.marker.ready = false; return; }
    const W = window.innerWidth, H = window.innerHeight, v = this.projected;
    v.set(t.x, Math.max(groundHeight(t.x, t.z), 0) + (t.custom ? 5 : 9), t.z).project(camera);
    const behind = v.z > 1;
    let x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
    if (behind) { x = W - x; y = H * 0.6; x = x < W / 2 ? 0 : W; }
    const halfW = Math.max(158, (el.offsetWidth || 260) * 0.5 + 18); x = clamp(x, halfW, W - halfW); y = clamp(y, 112, H - 190);
    // keep clear of the tracker and minimap
    if (x < 440 && y < 250) y = 250;
    if (x > W - 330 && y < 310) y = 310;
    const m = this.marker;
    if (!m.ready) { m.x = x; m.y = y; m.ready = true; }
    m.x = damp(m.x, x, 22, dt); m.y = damp(m.y, y, 22, dt);
    el.style.transform = `translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px) translate(-50%, -100%)`;
    el.style.opacity = clamp((d - 14) / 14, 0, 1).toFixed(2);
    el.classList.toggle('custom', !!t.custom);
    setText($('marker-dist'), `${t.name} · ${formatDist(d)}`);
    el.classList.remove('hidden');
  }

  // ---------------------------------------------------------------- status card
  status({ driving, speed, surface, mode, handbrake }, dt) {
    $('status').classList.toggle('driving', driving);
    setText($('mode'), mode);
    setText($('speed-val'), String(Math.round(speed * 3.6)));
    setText($('surface'), surface);
    setText($('hint-space'), driving ? 'handbrake' : 'jump / glide');
    if (!driving) return;
    const canvas = $('gauge'), ratio = fitCanvas(canvas, 74, 74), ctx = canvas.getContext('2d');
    this.needle = damp(this.needle, clamp(speed / 30, 0, 1), 9, dt);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, 74, 74);
    const from = Math.PI * 0.75, sweep = Math.PI * 1.5, c = 37;
    ctx.lineCap = 'round'; ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,244,220,0.14)'; ctx.beginPath(); ctx.arc(c, c, 31, from, from + sweep); ctx.stroke();
    const heat = ctx.createLinearGradient(8, 60, 66, 14);
    heat.addColorStop(0, '#f5cf7c'); heat.addColorStop(1, '#ff6d3a');
    ctx.strokeStyle = heat; ctx.beginPath(); ctx.arc(c, c, 31, from, from + sweep * Math.max(0.004, this.needle)); ctx.stroke();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,244,220,0.65)';
    for (let i = 0; i <= 10; i++) { const a = from + (i / 10) * sweep, r = i % 5 ? 24 : 21; ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * 26, c + Math.sin(a) * 26); ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); ctx.stroke(); }
    const a = from + this.needle * sweep;
    ctx.strokeStyle = '#ffb35c'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(c - Math.cos(a) * 5, c - Math.sin(a) * 5); ctx.lineTo(c + Math.cos(a) * 22, c + Math.sin(a) * 22); ctx.stroke();
    ctx.fillStyle = handbrake ? '#ff4b2e' : '#f5cf7c'; ctx.beginPath(); ctx.arc(c, c, 3.6, 0, 7); ctx.fill();
  }
  biome(name) { setText($('biome'), name); }

  // ---------------------------------------------------------------- chart side panel
  openMap(open) { $('map-screen').classList.toggle('hidden', !open); }
  mapPanel(quest, route, player) {
    const t = quest.target;
    setText($('map-route-info'), t && route ? `Route to ${t.name}: ${formatDist(remainingDistance(route, player.x, player.z))}` : 'No active route. Click the chart to set one.');
    const html = EXPEDITION.map(({ id }, i) => {
      const l = landmarkById(id), lit = quest.completed.has(id), known = lit || quest.discovered.has(id);
      const active = !quest.finished && i === quest.step;
      const cls = [lit ? 'lit' : known ? '' : 'unknown', active ? 'active' : ''].join(' ');
      return `<li class="${cls}"><span>${known || active ? l.name : 'Uncharted landmark'}</span><span>${lit ? 'lit' : formatDist(Math.hypot(l.x - player.x, l.z - player.z))}</span></li>`;
    }).join('');
    if (html !== this.listHtml) { this.listHtml = html; $('map-list').innerHTML = html; }
  }

  update(dt) {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer < 0.6) $('banner').classList.add('leaving');
      if (this.bannerTimer <= 0) $('banner').classList.add('hidden');
    }
    if (this.toastTimer > 0 && (this.toastTimer -= dt) <= 0) $('toast').classList.add('hidden');
  }
}
