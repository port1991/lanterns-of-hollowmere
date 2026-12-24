// main.js — Lanterns of Hollowmere: boot, input, cameras, game loop and UI wiring.
import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp } from './noise.js';
import {
  buildTerrainMesh, buildSea, buildMere, groundHeight, heightAt, landmarkById, LANDMARKS,
  biomeName, isRoad, SEA_LEVEL,
} from './terrain.js';
import { buildSky, followSun } from './sky.js';
import { buildFoliage, createCameraClearance } from './foliage.js';
import { buildLandmarks } from './landmarks.js';
import { Courier } from './character.js';
import { Buggy, DustPool } from './vehicle.js';
import { findRoute, remainingDistance } from './route.js';
import { Expedition, EXPEDITION } from './quests.js';
import { bakeWorldMap, GameMap, LANDMARK_GLYPH } from './map.js';
import { RouteGuidance } from './guidance.js';
import { GameAudio } from './audio.js';
import { loadTextures, loadEnvironment, applyTerrainDetail, textureLandmarks } from './materials.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

// ---------------------------------------------------------------- renderer
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 6000);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  sizeWorldMap();
});
function sizeWorldMap() {
  const c = $('worldmap');
  c.width = window.innerWidth; c.height = window.innerHeight;
}
sizeWorldMap();

// ---------------------------------------------------------------- world
const sky = buildSky(scene);
const terrainMesh = buildTerrainMesh();
scene.add(terrainMesh);
const sea = buildSea();
scene.add(sea);
scene.add(buildMere());
const foliage = buildFoliage(scene);
const clearCamera = createCameraClearance(foliage.group, 8);
const landmarks = buildLandmarks(scene);

const harbor = landmarkById('harbor');
const courier = new Courier(scene, harbor.x - 4, harbor.z + 12);
courier.yaw = Math.PI * 0.8;
const buggy = new Buggy(scene, harbor.x + 8, harbor.z + 12, Math.PI * 0.9);
// parked buggies at hubs
const hubBuggies = [];
for (const id of ['windmill', 'relay']) {
  const l = landmarkById(id);
  const b = new Buggy(scene, l.x + l.r * 0.6, l.z + l.r * 0.5, 0.7);
  hubBuggies.push(b);
}
const dust = new DustPool(scene);
const guidance = new RouteGuidance(scene);
const expedition = new Expedition();
const audio = new GameAudio();

// bonus lanterns scattered along roads for free-roam rewards
const lanterns = [];
{
  const spots = [[-150, 300], [-260, 20], [-190, -260], [90, -320], [300, -130], [200, 190], [-20, 150], [120, 60]];
  for (const [x, z] of spots) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.6, 0.4), new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ffb347', emissiveIntensity: 1.6 }));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.8, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffc861', transparent: true, opacity: 0.25, depthWrite: false }));
    g.add(core, halo);
    g.position.set(x, groundHeight(x, z) + 1.2, z);
    scene.add(g);
    lanterns.push({ g, x, z, taken: false });
  }
}

// ---------------------------------------------------------------- input
const keys = new Set();
const pressed = new Set();
window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (!keys.has(e.code)) pressed.add(e.code);
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

let camYaw = Math.PI * 0.8 + Math.PI;
let camPitch = 0.28;
let dragging = false;
canvas.addEventListener('mousedown', (e) => {
  if (!state.playing) return;
  dragging = true;
  if (canvas.requestPointerLock && !shotMode) { try { canvas.requestPointerLock(); } catch (_) {} }
});
window.addEventListener('mouseup', () => { dragging = false; });
window.addEventListener('mousemove', (e) => {
  if (!state.playing || state.mapOpen) return;
  const locked = document.pointerLockElement === canvas;
  if (!locked && !dragging) return;
  camYaw -= e.movementX * 0.0032;
  camPitch = clamp(camPitch + e.movementY * 0.0025, -0.15, 1.1);
});

// ---------------------------------------------------------------- state
const state = {
  playing: false,
  driving: false,
  mapOpen: false,
  time: 0,
  route: null,
  routeKey: '',
  bannerTimer: 0,
  hintsVisible: true,
  vehicle: buggy,
};

let gameMap = null;

function playerPos() { return state.driving ? state.vehicle.pos : courier.pos; }

function refreshRoute(force = false) {
  const t = expedition.target;
  const p = playerPos();
  if (!t) { state.route = null; guidance.setTarget(null); return; }
  const key = `${t.x.toFixed(0)},${t.z.toFixed(0)}`;
  const moved = state.routeFrom ? Math.hypot(p.x - state.routeFrom.x, p.z - state.routeFrom.z) : Infinity;
  if (!force && key === state.routeKey && moved < 14) return;
  state.routeKey = key;
  state.routeFrom = { x: p.x, z: p.z };
  state.route = findRoute(p.x, p.z, t.x, t.z);
  guidance.setTarget(t);
}

// ---------------------------------------------------------------- UI helpers
function showBanner(eyebrow, title, sub, seconds = 3.6) {
  if (shotMode) return;
  $('banner-eyebrow').textContent = eyebrow;
  $('banner-title').textContent = title;
  $('banner-sub').textContent = sub || '';
  $('banner').classList.remove('hidden');
  state.bannerTimer = seconds;
}

function updateTracker() {
  const c = expedition.current;
  const done = expedition.completed.size;
  $('progress-fill').style.width = `${(done / EXPEDITION.length) * 100}%`;
  $('progress-text').textContent = `${done} / ${EXPEDITION.length}`;
  if (expedition.waypoint) {
    $('tracker-eyebrow').textContent = 'CUSTOM WAYPOINT';
  } else {
    $('tracker-eyebrow').textContent = expedition.finished ? 'EXPEDITION COMPLETE' : 'LANTERN EXPEDITION';
  }
  if (!c && !expedition.waypoint) {
    $('tracker-title').textContent = 'Hollowmere shines again';
    $('tracker-hint').textContent = `Free roam: find bonus lanterns (${expedition.lanterns} / ${lanterns.length}) and chart every landmark.`;
  } else if (expedition.waypoint) {
    $('tracker-title').textContent = 'Reach your waypoint';
    $('tracker-hint').textContent = c ? `Expedition: ${c.verb}` : 'Press C to clear the waypoint.';
  } else {
    $('tracker-title').textContent = c.verb;
    $('tracker-hint').textContent = c.hint;
  }
  const t = expedition.target;
  if (t && state.route) {
    const rem = remainingDistance(state.route, playerPos().x, playerPos().z);
    $('tracker-dist').textContent = `Route to ${t.name}: ${formatDist(rem)}`;
  } else {
    $('tracker-dist').textContent = `Bonus lanterns ${expedition.lanterns} / ${lanterns.length} · Landmarks found ${expedition.discovered.size} / ${LANDMARKS.length}`;
  }
}
function formatDist(d) { return d > 1000 ? (d / 1000).toFixed(2) + ' km' : Math.round(d) + ' m'; }

function setPrompt(html) {
  const el = $('prompt');
  if (!html) { el.classList.add('hidden'); return; }
  el.innerHTML = html;
  el.classList.remove('hidden');
}

// ---------------------------------------------------------------- gameplay actions
function toggleVehicle() {
  if (state.driving) {
    const v = state.vehicle;
    if (Math.abs(v.speed) > 6) { v.speed *= 0.3; }
    v.occupied = false;
    state.driving = false;
    // step out to the left side
    const rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
    courier.pos.set(v.pos.x - rx * 2.4, 0, v.pos.z - rz * 2.4);
    courier.yaw = v.yaw;
    courier.snapToGround();
    courier.setVisible(true);
    audio.click();
  } else {
    let best = null, bd = 6.5;
    for (const v of [buggy, ...hubBuggies]) {
      const d = Math.hypot(v.pos.x - courier.pos.x, v.pos.z - courier.pos.z);
      if (d < bd) { bd = d; best = v; }
    }
    if (!best) return;
    state.vehicle = best;
    best.occupied = true;
    state.driving = true;
    courier.setVisible(false);
    camYaw = best.yaw + Math.PI;
    audio.click();
  }
  refreshRoute(true);
}

function interact() {
  const p = playerPos();
  const ev = expedition.interact(p.x, p.z);
  if (!ev) return;
  expedition.waypoint = null;
  if (ev.type === 'advance') {
    audio.chime();
    const nl = landmarkById(ev.next.id);
    showBanner('RELAY LIT', ev.landmark.name, `Next: ${ev.next.verb} — ${nl.name}`, 4.2);
  } else {
    audio.fanfare();
    showBanner('EXPEDITION COMPLETE', 'Hollowmere shines again', 'Free roam unlocked: hunt bonus lanterns and chart the island.', 7);
  }
  refreshRoute(true);
  updateTracker();
}

function toggleMap(force) {
  state.mapOpen = force !== undefined ? force : !state.mapOpen;
  $('map-screen').classList.toggle('hidden', !state.mapOpen);
  if (state.mapOpen) {
    if (document.exitPointerLock) try { document.exitPointerLock(); } catch (_) {}
    drawFullMap();
  }
}

function mapState() {
  const p = playerPos();
  const t = expedition.target;
  return {
    px: courier.pos.x, pz: courier.pos.z,
    vx: state.driving ? state.vehicle.pos.x : buggy.pos.x,
    vz: state.driving ? state.vehicle.pos.z : buggy.pos.z,
    heading: state.driving ? state.vehicle.yaw : courier.yaw,
    camYaw,
    route: state.route,
    discovered: expedition.discovered,
    completed: expedition.completed,
    targetId: t && !t.custom ? t.id : null,
    waypoint: expedition.waypoint,
    driving: state.driving,
    range: state.driving ? 170 : 120,
    player: p,
  };
}

function drawFullMap() {
  if (!gameMap) return;
  const s = mapState();
  // show player position at the active body
  const p = playerPos();
  s.px = p.x; s.pz = p.z;
  gameMap.drawFull(s, state.time);
  const t = expedition.target;
  $('map-route-info').textContent = t && state.route
    ? `Route to ${t.name}: ${formatDist(remainingDistance(state.route, p.x, p.z))}`
    : 'No active route — click the chart to set a waypoint.';
  const list = $('map-list');
  list.innerHTML = '';
  for (const l of LANDMARKS) {
    const li = document.createElement('li');
    const status = expedition.completed.has(l.id) ? '✓ lit' : expedition.discovered.has(l.id) ? 'found' : '?';
    const d = Math.hypot(l.x - p.x, l.z - p.z);
    li.innerHTML = `<span>${LANDMARK_GLYPH[l.kind]} ${expedition.discovered.has(l.id) || expedition.completed.has(l.id) ? l.name : 'Uncharted landmark'}</span><span>${status} · ${formatDist(d)}</span>`;
    list.appendChild(li);
  }
}

$('worldmap').addEventListener('click', (e) => {
  if (!gameMap) return;
  const rect = $('worldmap').getBoundingClientRect();
  const w = gameMap.pick(e.clientX - rect.left, e.clientY - rect.top);
  if (!w) return;
  expedition.waypoint = w;
  refreshRoute(true);
  drawFullMap();
  audio.click();
});
$('worldmap').addEventListener('contextmenu', (e) => {
  e.preventDefault();
  expedition.waypoint = null;
  refreshRoute(true);
  drawFullMap();
});

function startGame() {
  if (state.playing) return;
  state.playing = true;
  $('title').classList.add('hidden');
  $('hud').classList.remove('hidden');
  audio.start();
  expedition.started = true;
  expedition.discover('harbor');
  showBanner('HARBOR OUTPOST', 'The Lantern Expedition begins', 'Collect the lanterns at the harbor brazier — press F when prompted.', 5);
  refreshRoute(true);
  updateTracker();
}
$('play').addEventListener('click', startGame);

// ---------------------------------------------------------------- camera
const camTarget = new THREE.Vector3();
const camPos = new THREE.Vector3();
let camInitialized = false;
function updateCamera(dt) {
  const p = playerPos();
  const driving = state.driving;
  const dist = driving ? 11.5 : 6.8;
  const height = driving ? 3.2 : 2.2;
  const focus = new THREE.Vector3(p.x, p.y + (driving ? 1.8 : 1.6), p.z);
  const cp = Math.max(camPitch, driving ? 0.2 : 0.05);
  const horiz = Math.cos(cp) * dist;
  const desired = new THREE.Vector3(
    focus.x + Math.sin(camYaw) * horiz,
    focus.y + Math.sin(cp) * dist + height * 0.4,
    focus.z + Math.cos(camYaw) * horiz,
  );
  // keep camera above terrain
  const ground = groundHeight(desired.x, desired.z) + 0.8;
  if (desired.y < ground) desired.y = ground;
  if (!camInitialized) { camPos.copy(desired); camTarget.copy(focus); camInitialized = true; }
  camPos.lerp(desired, 1 - Math.exp(-(driving ? 5 : 9) * dt));
  camTarget.lerp(focus, 1 - Math.exp(-12 * dt));
  const cg = groundHeight(camPos.x, camPos.z) + 0.6;
  if (camPos.y < cg) camPos.y = cg;
  camera.position.copy(camPos);
  const look = camTarget.clone();
  // frame the distance: look slightly ahead
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
  look.x += fx * (driving ? 4 : 1.5);
  look.z += fz * (driving ? 4 : 1.5);
  camera.lookAt(look);
  const targetFov = driving ? 58 + clamp(Math.abs(state.vehicle.speed) / 27, 0, 1) * 10 : 58;
  camera.fov = damp(camera.fov, targetFov, 3, dt);
  camera.updateProjectionMatrix();
}

let titleAngle = 0;
function updateTitleCamera(dt) {
  titleAngle += dt * 0.05;
  const c = harbor;
  const r = 95;
  camera.position.set(c.x + Math.sin(titleAngle + 2.4) * r, groundHeight(c.x, c.z) + 34, c.z + Math.cos(titleAngle + 2.4) * r);
  camera.lookAt(c.x - 20, groundHeight(c.x, c.z) + 6, c.z - 40);
}

// ---------------------------------------------------------------- compass
function drawCompass() {
  const c = $('compass-canvas');
  const ctx = c.getContext('2d');
  const W = c.width, H = c.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(12,16,22,0.55)';
  ctx.beginPath();
  ctx.roundRect(0, 4, W, H - 8, 10);
  ctx.fill();
  const pxPerRad = 150;
  // forward direction = -cam forward? camera looks toward -sin(camYaw),-cos(camYaw)
  const facing = camYaw + Math.PI; // world heading of view
  const labels = [['N', Math.PI], ['NE', Math.PI * 0.75], ['E', Math.PI * 0.5], ['SE', Math.PI * 0.25], ['S', 0], ['SW', -Math.PI * 0.25], ['W', -Math.PI * 0.5], ['NW', -Math.PI * 0.75]];
  ctx.save();
  ctx.beginPath(); ctx.rect(4, 0, W - 8, H); ctx.clip();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const [lab, ang] of labels) {
    let d = ang - facing;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const x = W / 2 - d * pxPerRad;
    ctx.fillStyle = lab === 'N' ? '#ff7a5a' : '#fff1cf';
    ctx.font = lab.length === 1 ? 'bold 16px sans-serif' : '12px sans-serif';
    ctx.fillText(lab, x, H / 2);
  }
  const t = expedition.target;
  if (t) {
    const p = playerPos();
    const ang = Math.atan2(t.x - p.x, t.z - p.z);
    let d = ang - facing;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const x = clamp(W / 2 - d * pxPerRad, 14, W - 14);
    ctx.fillStyle = t.custom ? '#6fd3ff' : '#ffcf4a';
    ctx.beginPath();
    ctx.moveTo(x, H - 8); ctx.lineTo(x - 7, H - 1); ctx.lineTo(x + 7, H - 1);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(W / 2, 2); ctx.lineTo(W / 2 - 5, 9); ctx.lineTo(W / 2 + 5, 9); ctx.closePath();
  ctx.fillStyle = '#fff'; ctx.fill();
}

// ---------------------------------------------------------------- objective marker
const tmpV = new THREE.Vector3();
function updateObjectiveMarker() {
  const t = expedition.target;
  const el = $('objective-marker');
  if (!t) { el.classList.add('hidden'); return; }
  const p = playerPos();
  const d = Math.hypot(t.x - p.x, t.z - p.z);
  tmpV.set(t.x, Math.max(groundHeight(t.x, t.z), 0) + 14, t.z);
  tmpV.project(camera);
  if (tmpV.z > 1 || Math.abs(tmpV.x) > 1.05 || Math.abs(tmpV.y) > 1.05) {
    // clamp to screen edge horizontally
    const x = clamp((tmpV.x * 0.5 + 0.5) * window.innerWidth, 40, window.innerWidth - 40);
    el.style.left = `${x}px`;
    el.style.top = `${window.innerHeight * 0.22}px`;
  } else {
    el.style.left = `${(tmpV.x * 0.5 + 0.5) * window.innerWidth}px`;
    el.style.top = `${(-tmpV.y * 0.5 + 0.5) * window.innerHeight}px`;
  }
  $('marker-icon').textContent = t.custom ? '⚑' : '◆';
  $('marker-icon').style.color = t.custom ? '#6fd3ff' : '#ffcf4a';
  $('marker-dist').textContent = `${t.name} · ${formatDist(d)}`;
  // keep the marker clear of the HUD panels in the corners and the compass strip
  let mx = parseFloat(el.style.left), my = parseFloat(el.style.top);
  if (mx < 380 && my < 190) my = 200;
  if (mx > window.innerWidth - 270 && my < 300) my = 310;
  if (my < 80) my = 80;
  el.style.left = `${mx}px`;
  el.style.top = `${my}px`;
  el.classList.remove('hidden');
}

// ---------------------------------------------------------------- loop
const clock = new THREE.Timer();
let hudTimer = 0;

function handleKeys() {
  if (pressed.has('KeyM')) toggleMap();
  if (state.mapOpen && pressed.has('Escape')) toggleMap(false);
  if (pressed.has('KeyC')) { expedition.waypoint = null; refreshRoute(true); }
  if (pressed.has('KeyH')) { state.hintsVisible = !state.hintsVisible; $('controls').classList.toggle('hidden', !state.hintsVisible); }
  if (pressed.has('KeyN')) audio.toggleMute();
  if (!state.mapOpen) {
    if (pressed.has('KeyE')) toggleVehicle();
    if (pressed.has('KeyF')) interact();
  }
  pressed.clear();
}

function updateGameplay(dt) {
  const axis = (pos, neg) => (keys.has(pos) ? 1 : 0) - (keys.has(neg) ? 1 : 0);
  const fwd = state.mapOpen ? 0 : axis('KeyW', 'KeyS') + axis('ArrowUp', 'ArrowDown');
  const strafe = state.mapOpen ? 0 : axis('KeyD', 'KeyA') + axis('ArrowRight', 'ArrowLeft');
  if (state.driving) {
    const v = state.vehicle;
    const input = { throttle: clamp(fwd, -1, 1), steer: clamp(-strafe, -1, 1), brake: keys.has('Space') && !state.mapOpen };
    v.update(dt, input, dust);
    if (shotMode === 'drive') v.speed = 17;
    courier.pos.copy(v.pos);
    audio.setEngine(v.speed, true);
  } else {
    courier.update(dt, {
      forward: clamp(fwd, -1, 1), strafe: clamp(strafe, -1, 1),
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
      jump: keys.has('Space') && !state.mapOpen,
    }, camYaw, (run) => audio.footstep(run));
    buggy.update(dt, { throttle: 0, steer: 0, brake: false }, null);
    audio.setEngine(0, false);
  }
  for (const b of hubBuggies) if (b !== state.vehicle || !state.driving) b.update(dt, { throttle: 0, steer: 0 }, null);

  const p = playerPos();
  // discovery
  for (const l of LANDMARKS) {
    if (Math.hypot(l.x - p.x, l.z - p.z) < l.r + 22) {
      if (expedition.discover(l.id) && l.id !== 'harbor') {
        audio.discover();
        showBanner('LANDMARK DISCOVERED', l.name, biomeName(l.x, l.z), 3.4);
      }
    }
  }
  // bonus lanterns
  for (const L of lanterns) {
    if (!L.taken && Math.hypot(L.x - p.x, L.z - p.z) < 3.2) {
      L.taken = true; L.g.visible = false;
      expedition.lanterns++;
      audio.chime();
      showBanner('BONUS LANTERN', `Lantern recovered (${expedition.lanterns} / ${lanterns.length})`, '', 2.2);
    }
    if (!L.taken) { L.g.rotation.y += dt * 1.5; L.g.position.y = groundHeight(L.x, L.z) + 1.2 + Math.sin(state.time * 2 + L.x) * 0.15; }
  }
  // waypoint reached
  if (expedition.waypoint && Math.hypot(expedition.waypoint.x - p.x, expedition.waypoint.z - p.z) < 8) {
    expedition.waypoint = null;
    audio.discover();
    showBanner('WAYPOINT', 'Waypoint reached', '', 2.2);
    refreshRoute(true);
  }
  refreshRoute();

  // prompts
  let prompt = null;
  if (!state.driving) {
    const near = [buggy, ...hubBuggies].some((v) => Math.hypot(v.pos.x - courier.pos.x, v.pos.z - courier.pos.z) < 6.5);
    if (near) prompt = '<b>E</b> Enter the Wayfarer buggy';
  } else if (Math.abs(state.vehicle.speed) < 6) {
    prompt = '<b>E</b> Exit the buggy';
  }
  if (expedition.nearTarget(p.x, p.z)) {
    const c = expedition.current;
    prompt = `<b>F</b> ${c.verb}`;
  }
  setPrompt(state.mapOpen ? null : prompt);
}

function updateHud(dt) {
  hudTimer -= dt;
  const p = playerPos();
  if (gameMap) gameMap.drawMinimap(mapState(), state.time);
  drawCompass();
  updateObjectiveMarker();
  if (hudTimer <= 0) { hudTimer = 0.15; updateTracker(); $('biome').textContent = biomeName(p.x, p.z); }
  if (state.driving) {
    $('mode').textContent = 'DRIVING · WAYFARER';
    $('speed-val').textContent = Math.round(Math.abs(state.vehicle.speed) * 3.6);
    $('surface').textContent = isRoad(p.x, p.z) ? 'Road' : 'Off-road';
  } else {
    $('mode').textContent = courier.speed > 6 ? 'SPRINTING' : 'ON FOOT';
    $('speed-val').textContent = Math.round(courier.speed * 3.6);
    $('surface').textContent = isRoad(p.x, p.z) ? 'On the road' : '';
  }
  if (state.bannerTimer > 0) {
    state.bannerTimer -= dt;
    if (state.bannerTimer <= 0) $('banner').classList.add('hidden');
  }
  if (state.mapOpen) drawFullMap();
  audio.setSurf(heightAt(p.x, p.z) < 4);
}

function frame() {
  requestAnimationFrame(frame);
  clock.update();
  const dt = Math.min(clock.getDelta(), 0.1);
  state.time += dt;
  sky.uniforms.uTime.value = state.time;
  if (sea.material.userData.shader) sea.material.userData.shader.uniforms.uTime.value = state.time;
  landmarks.update(state.time);

  if (state.playing) {
    handleKeys();
    updateGameplay(dt);
    updateCamera(dt);
    applyShotCamera();
    guidance.update(state.route, state.time, playerPos());
    updateHud(dt);
  } else {
    updateTitleCamera(dt);
    guidance.update(null, state.time, courier.pos);
    pressed.clear();
  }
  dust.update(dt);
  followSun(sky.sun, playerPos());
  clearCamera(camera.position, shotMode ? 34 : 8);
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------- shot presets (for deterministic screenshots)
let shotCam = null;
const placed = new Set(['harbor']);
function placeCourier(x, z, yaw) { courier.pos.set(x, 0, z); courier.yaw = yaw; courier.snapToGround(); }
function placeBuggy(b, x, z, yaw) { b.pos.set(x, b.floorAt(x, z), z); b.yaw = yaw; b.sync(); }
function aimRoute() { refreshRoute(true); }

function applyShot(name) {
  startGame();
  $('banner').classList.add('hidden');
  state.bannerTimer = 0;
  const lh = landmarkById('lighthouse');
  if (name === 'overview') {
    // Vista from the south-east: courier + buggy on the coast road, route beacons, lighthouse on the headland.
    placeCourier(-150, 318, -1.75);
    placeBuggy(buggy, -143, 326, -1.7);
    expedition.discover('harbor');
    expedition.completed.add('harbor'); expedition.step = 1;
    camYaw = 1.45; camPitch = 0.2;
    aimRoute();
    shotCam = { pos: [-126, 0, 334], look: [-236, 0, 266], lift: 7.5, lookLift: 6 };
  } else if (name === 'drive') {
    // Driving the Wayfarer west along the coast road toward the lighthouse.
    placeBuggy(buggy, -196, 300, -1.95);
    buggy.occupied = true; buggy.speed = 17;
    state.vehicle = buggy; state.driving = true;
    courier.setVisible(false);
    expedition.step = 1; expedition.completed.add('harbor'); expedition.discover('harbor');
    camYaw = buggy.yaw + Math.PI + 0.32; camPitch = 0.24;
    aimRoute();
    const fx = Math.sin(buggy.yaw), fz = Math.cos(buggy.yaw);
    shotCam = { pos: [buggy.pos.x - fx * 9 + 3.6, 0, buggy.pos.z - fz * 9 - 2], look: [buggy.pos.x + fx * 40, 0, buggy.pos.z + fz * 40], lift: 4.0, lookLift: 2.6 };
  } else if (name === 'map') {
    placeCourier(-120, 312, -1.7);
    placeBuggy(buggy, -150, 322, -1.7);
    expedition.step = 2;
    expedition.completed.add('harbor'); expedition.completed.add('lighthouse');
    ['harbor', 'lighthouse', 'arch'].forEach((id) => expedition.discover(id));
    aimRoute();
    toggleMap(true);
  } else if (name === 'task') {
    // On foot at the windmill, resetting the ridge beacon.
    const w = landmarkById('windmill');
    placeCourier(w.x + 7, w.z + 17, Math.atan2(w.x - (w.x + 7), w.z - (w.z + 17)));
    placeBuggy(buggy, w.x + w.r * 0.6, w.z + w.r * 0.5, 0.7);
    expedition.step = 3;
    ['harbor', 'lighthouse', 'arch'].forEach((id) => expedition.completed.add(id));
    ['harbor', 'lighthouse', 'arch', 'windmill'].forEach((id) => expedition.discover(id));
    camYaw = Math.atan2(7, 17) + Math.PI + 0.55; camPitch = 0.12;
    aimRoute();
    interact();
    // frame the courier with the windmill behind, from the south-east
    shotCam = { pos: [w.x + 16, 0, w.z + 27], look: [w.x - 1, 0, w.z + 2], lift: 4.2, lookLift: 5.5 };
  }
  updateTracker();
}

function applyShotCamera() {
  if (!shotCam) return;
  if (shotMode === 'drive') {
    const fx = Math.sin(buggy.yaw), fz = Math.cos(buggy.yaw);
    shotCam.pos = [buggy.pos.x - fx * 9 + 3.6, 0, buggy.pos.z - fz * 9 - 2];
    shotCam.look = [buggy.pos.x + fx * 40, 0, buggy.pos.z + fz * 40];
  }
  const [x, , z] = shotCam.pos;
  camera.position.set(x, groundHeight(x, z) + shotCam.lift, z);
  const [lx, , lz] = shotCam.look;
  camera.lookAt(lx, groundHeight(lx, lz) + shotCam.lookLift, lz);
}

// ---------------------------------------------------------------- boot
async function boot() {
  const [tex] = await Promise.all([loadTextures(), loadEnvironment(renderer, scene)]);
  applyTerrainDetail(terrainMesh, tex);
  textureLandmarks(scene, tex);
  const baked = bakeWorldMap(640);
  gameMap = new GameMap(baked, $('minimap'), $('worldmap'));
  $('loading').classList.add('hidden');
  refreshRoute(true);
  if (shotMode) applyShot(shotMode);
  clock.reset();
  frame();
  window.__hollowmere = { renderer, state, courier, buggy, expedition, camera, scene, startGame, toggleMap, toggleVehicle, interact, THREE };
}
boot();
