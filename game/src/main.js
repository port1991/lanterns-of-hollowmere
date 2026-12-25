// main.js — Lanterns of Hollowmere: boot sequence, input, game loop and the glue between systems.
import * as THREE from 'three';
import { clamp } from './noise.js';
import {
  biomeName, buildTerrain, groundHeight, heightAt, inMere, isRoad, landmarkById, LANDMARKS, onBridge, wadeDepth, MERE,
} from './terrain.js';
import { installFog, Sky } from './sky.js';
import { Water } from './water.js';
import { Foliage } from './foliage.js';
import { Landmarks } from './landmarks.js';
import { BonusLanterns, LakeLanterns, RoadLanterns } from './lanterns.js';
import { Atmosphere } from './atmosphere.js';
import { GlowField, ParticlePool, RovingLights } from './fx.js';
import { Courier } from './character.js';
import { Buggy, Headlight, TyreTracks } from './vehicle.js';
import { findRoute } from './route.js';
import { Expedition } from './quests.js';
import { bakeWorldMap, GameMap } from './map.js';
import { RouteGuidance } from './guidance.js';
import { GameAudio } from './audio.js';
import { fitCanvas, Hud } from './hud.js';
import { CameraRig } from './camera.js';
import { loadEnvironment, loadTextures, MaterialLibrary, terrainMaterial } from './materials.js';
import { autopilot, stage } from './shots.js';
import { PostFX } from './postfx.js';
import { UpdraftSystem, PrismPuzzleSystem, IslandNPCs } from './world_extras.js';

const $ = (id) => document.getElementById(id);
const shotMode = new URLSearchParams(location.search).get('shot');

installFog(); // must run before any material compiles

// ---------------------------------------------------------------- renderer
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: !!shotMode, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(57, window.innerWidth / window.innerHeight, 0.25, 6000);
const rig = new CameraRig(camera);
const postfx = new PostFX(renderer);

function resize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  postfx.resize();
  fitCanvas($('worldmap'), window.innerWidth, window.innerHeight);
  fitCanvas($('minimap'), $('minimap').clientWidth || 216, $('minimap').clientHeight || 216);
}
window.addEventListener('resize', resize);

// ---------------------------------------------------------------- state
const hud = new Hud({ quiet: !!shotMode });
const audio = new GameAudio();
const quest = new Expedition();
const state = {
  playing: false, driving: false, mapOpen: false, time: 0,
  route: null, routeKey: '', routeFrom: null, vehicle: null, dusk: null,
};
const displayColour = (css) => new THREE.Color().setStyle(css, THREE.LinearSRGBColorSpace);
const COLOURS = { dust: displayColour('#d8bd92'), soil: displayColour('#a8926a'), spray: displayColour('#e4f2f0'), spark: displayColour('#ffcf6e') };
// How dark the evening has become after each relay.
const DUSK_BY_STEP = [0, 0.14, 0.26, 0.38, 0.5, 0.64, 0.8, 1];

let world = null; // filled in by boot()
let shotFraming = null;

const playerPos = () => (state.driving ? state.vehicle.pos : world.courier.pos);
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// ---------------------------------------------------------------- input
const keys = new Set(), pressed = new Set();
window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (!e.repeat && !keys.has(e.code)) pressed.add(e.code);
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
let dragging = false;
canvas.addEventListener('mousedown', () => {
  if (!state.playing) return;
  dragging = true;
  if (canvas.requestPointerLock && !shotMode) {
    // the browser may refuse pointer lock; dragging still works then
    const request = canvas.requestPointerLock();
    if (request && request.catch) request.catch(() => {});
  }
});
window.addEventListener('mouseup', () => { dragging = false; });
window.addEventListener('mousemove', (e) => {
  if (!state.playing || state.mapOpen || !(document.pointerLockElement === canvas || dragging)) return;
  rig.turn(e.movementX, e.movementY);
});
const axis = (positive, negative) => {
  const held = (codes) => codes.some((c) => keys.has(c));
  return (held(positive) ? 1 : 0) - (held(negative) ? 1 : 0);
};

// ---------------------------------------------------------------- actions
function refreshRoute(force = false) {
  const t = quest.target, p = playerPos();
  if (!t) { state.route = null; state.routeKey = ''; world.guidance.setTarget(null); return; }
  const key = `${t.x.toFixed(0)},${t.z.toFixed(0)}`;
  if (!force && key === state.routeKey && distance(p, state.routeFrom) < 14) return;
  state.routeKey = key;
  state.routeFrom = { x: p.x, z: p.z };
  state.route = findRoute(p.x, p.z, t.x, t.z);
  world.guidance.setTarget(t);
}

function setWaypoint(waypoint) {
  quest.waypoint = waypoint;
  refreshRoute(true);
  if (waypoint) audio.click();
}

function enterVehicle(vehicle) {
  state.vehicle = vehicle;
  vehicle.occupied = true;
  state.driving = true;
  world.courier.setVisible(false);
  rig.yaw = vehicle.yaw + Math.PI;
  rig.idle = 10;
}
function leaveVehicle() {
  const v = state.vehicle, courier = world.courier;
  if (Math.abs(v.speed) > 5) v.speed *= 0.3;
  v.occupied = false;
  state.driving = false;
  // step out on whichever side has solid, dry ground
  for (const side of [1, -1]) {
    const x = v.pos.x + Math.cos(v.yaw) * 2.2 * side, z = v.pos.z - Math.sin(v.yaw) * 2.2 * side;
    courier.pos.set(x, 0, z);
    if (wadeDepth(x, z) < 0.8 && Math.abs(groundHeight(x, z) - v.pos.y) < 2) break;
    courier.pos.set(v.pos.x, 0, v.pos.z);
  }
  courier.yaw = v.yaw;
  courier.speed = 0;
  courier.snapToGround();
  courier.setVisible(true);
}
function nearestBuggy() {
  const near = world.buggies.map((v) => ({ v, d: distance(v.pos, world.courier.pos) })).sort((a, b) => a.d - b.d)[0];
  return near.d < 6.5 ? near.v : null;
}
function toggleVehicle() {
  if (state.driving) leaveVehicle();
  else {
    const vehicle = nearestBuggy();
    if (!vehicle) return;
    enterVehicle(vehicle);
  }
  audio.door();
  refreshRoute(true);
}

// A ring of sparks thrown up wherever something is lit or collected.
function sparkle(x, y, z, count, force) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2, s = force * (0.6 + Math.random() * 0.8);
    world.embers.emit({ x, y, z, vx: Math.cos(a) * s, vy: force * (0.5 + Math.random()), vz: Math.sin(a) * s, life: 1.2 + Math.random(), size: 0.28, grow: 0.2, alpha: 1.3, drag: 1.3, lift: -1.2, color: COLOURS.spark });
  }
}

function interact() {
  if (world && !state.driving) {
    const p = playerPos();
    const prism = world.prisms && world.prisms.nearest(p.x, p.z);
    if (prism && !prism.aligned) {
      const res = world.prisms.tune(prism);
      audio.pickup();
      sparkle(prism.x, groundHeight(prism.x, prism.z) + 2, prism.z, 22, 2.5);
      hud.toast(res === 'aligned' ? 'Relay beam aligned across Hollowmere!' : 'Rune prism tuned — align the twin prism', 3);
      return;
    }
    const npc = world.npcs && world.npcs.nearest(p.x, p.z);
    if (npc) { audio.click(); hud.toast(npc.line, 4.5); return; }
  }
  const p = playerPos(), event = quest.interact(p.x, p.z);
  if (!event) return;
  quest.waypoint = null;
  if (!state.driving) world.courier.raiseLantern();
  sparkle(p.x, p.y + 2.2, p.z, 46, 4.5);
  hud.celebrate();
  if (state.dusk === null) world.sky.setDusk(DUSK_BY_STEP[quest.completed.size]);
  if (event.type === 'advance') {
    audio.chime();
    hud.banner(event.landmark.id === 'harbor' ? 'LANTERNS COLLECTED' : 'RELAY LIT', event.landmark.name, event.lore, 6);
  } else {
    audio.fanfare();
    hud.banner('EXPEDITION COMPLETE', 'Hollowmere shines again', event.lore, 9);
  }
  refreshRoute(true);
  updateTracker();
}

function toggleMap(force) {
  state.mapOpen = force !== undefined ? force : !state.mapOpen;
  if (state.mapOpen && document.pointerLockElement) document.exitPointerLock();
  hud.openMap(state.mapOpen);
  audio.paper();
  if (state.mapOpen && world.map) drawChart();
}
function mapState() {
  const p = playerPos(), t = quest.target, parked = state.vehicle || world.buggy;
  return {
    px: p.x, pz: p.z, vx: parked.pos.x, vz: parked.pos.z,
    heading: state.driving ? state.vehicle.yaw : world.courier.yaw, camYaw: rig.yaw,
    route: state.route, discovered: quest.discovered, completed: quest.completed,
    targetId: t && !t.custom ? t.id : null, waypoint: quest.waypoint, driving: state.driving,
    range: state.driving ? 165 : 110,
  };
}
function drawChart() {
  world.map.drawFull(mapState(), state.time);
  hud.mapPanel(quest, state.route, playerPos());
}
$('worldmap').addEventListener('click', (e) => {
  const spot = world && world.map.pick(e.clientX, e.clientY);
  if (spot) setWaypoint(spot);
});
$('worldmap').addEventListener('contextmenu', (e) => { e.preventDefault(); setWaypoint(null); });

function cycleTime() {
  const names = [[0, 'Morning daylight'], [0.36, 'Golden hour'], [0.68, 'Blue-hour twilight'], [1, 'Lantern night']];
  const next = names.find(([d]) => d > world.sky.targetDusk + 0.05) || names[0];
  state.dusk = next[0];
  world.sky.setDusk(next[0]);
  hud.toast(next[1]);
}

function startGame() {
  if (state.playing || !world) return;
  audio.start();
  const begin = () => {
    state.playing = true;
    quest.started = true;
    rig.cut();
    rig.yaw = world.courier.yaw + Math.PI;
    quest.discover('harbor');
    hud.show();
    resize();
    hud.banner('HARBOR OUTPOST', 'The Lantern Expedition', 'Collect the lanterns at the harbor brazier. Press F when you are ready.', 5.5);
    refreshRoute(true);
    updateTracker();
  };
  begin();
}
$('play').addEventListener('click', () => { $('play').blur(); startGame(); });

function handleKeys() {
  const hit = (code) => pressed.has(code);
  if (hit('KeyM')) toggleMap();
  else if (state.mapOpen && hit('Escape')) toggleMap(false);
  if (hit('KeyC')) setWaypoint(null);
  if (hit('KeyH')) hud.toggleHints();
  if (hit('KeyN')) hud.toast(audio.toggleMute() ? 'Sound off' : 'Sound on');
  if (hit('KeyT')) cycleTime();
  if (!state.mapOpen) {
    if (hit('KeyE')) toggleVehicle();
    if (hit('KeyF')) interact();
    if (hit('KeyG') && !state.driving) { const on = world.courier.toggleGlide(); hud.toast(on ? 'Lantern Paraglider deployed' : 'Paraglider stowed', 1.8); }
  }
  pressed.clear();
}

// ---------------------------------------------------------------- per-frame gameplay
const PARKED = { throttle: 0, steer: 0, brake: false };

function updateGameplay(dt) {
  const { courier, buggies, effects } = world;
  const active = !state.mapOpen;
  const forward = active ? axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']) : 0;
  const strafe = active ? axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) : 0;
  const space = active && keys.has('Space');
  const sprinting = active && (keys.has('ShiftLeft') || keys.has('ShiftRight'));
  effects.dusk = world.sky.dusk;

  if (state.driving) {
    const v = state.vehicle;
    const input = shotMode === 'drive' ? autopilot(v, state.route) : { throttle: forward, steer: -strafe, brake: space };
    v.update(dt, input, effects);
    if (v.landing > 3) { audio.thud(v.landing); rig.bump(v.landing * 0.02); }
    if (v.impact > 3) { audio.thud(v.impact); rig.bump(v.impact * 0.025); }
    v.landing = v.impact = 0;
    courier.pos.copy(v.pos);
    state.handbrake = input.brake;
  } else {
    courier.update(dt, { forward, strafe, sprint: sprinting, jump: space, updraft: world.updrafts ? world.updrafts.liftAt(courier.pos.x, courier.pos.y, courier.pos.z) : 0 }, rig.yaw,
      (run, surface) => {
        audio.footstep(run, surface);
        const p = courier.pos;
        if (surface === 'water') for (let i = 0; i < 5; i++) world.puffs.emit({ x: p.x, y: p.y + 0.25, z: p.z, vx: (Math.random() - 0.5) * 2, vy: 1.6 + Math.random(), vz: (Math.random() - 0.5) * 2, life: 0.5, size: 0.2, grow: 1, alpha: 0.6, lift: -8, color: COLOURS.spray });
        else if (run && surface !== 'wood') world.puffs.emit({ x: p.x, y: p.y + 0.08, z: p.z, vy: 0.4, life: 0.7, size: 0.3, grow: 2, alpha: 0.22, color: COLOURS.dust });
      },
      (force) => { audio.thud(force * 0.6); rig.bump(force * 0.006); });
  }
  for (const b of buggies) if (!(state.driving && b === state.vehicle)) b.update(dt, PARKED, null);

  const p = playerPos();
  world.map.remember(p.x, p.z);
  for (const l of LANDMARKS) {
    if (distance(l, p) < l.r + 22 && quest.discover(l.id)) {
      audio.discover();
      hud.banner('LANDMARK DISCOVERED', l.name, biomeName(l.x, l.z), 4);
    }
  }
  const found = world.bonus.collect(p.x, p.z);
  if (found) {
    quest.lanterns++;
    audio.pickup();
    sparkle(found.x, found.y, found.z, 26, 3);
    hud.banner('BONUS LANTERN', `${quest.lanterns} of ${world.bonus.count} recovered`, '', 2.6);
  }
  if (quest.waypoint && distance(quest.waypoint, p) < 8) {
    quest.waypoint = null;
    audio.discover();
    hud.toast('Waypoint reached', 2.4);
    refreshRoute(true);
  }
  refreshRoute();

  let prompt = null;
  if (quest.nearTarget(p.x, p.z)) prompt = `<b>F</b>${quest.current.verb}`;
  else if (!state.driving && world.prisms && world.prisms.nearest(p.x, p.z) && !world.prisms.nearest(p.x, p.z).aligned) prompt = '<b>F</b>Align Rune Prism';
  else if (!state.driving && world.npcs && world.npcs.nearest(p.x, p.z)) prompt = '<b>F</b>Talk to ' + world.npcs.nearest(p.x, p.z).name;
  else if (!state.driving && nearestBuggy()) prompt = '<b>E</b>Drive the Wayfarer';
  hud.prompt(state.mapOpen ? null : prompt);

  rig.update(dt, state.time, {
    pos: p, driving: state.driving, sprinting: sprinting && courier.speed > 5,
    speed: state.driving ? state.vehicle.speed : courier.speed,
    heading: state.driving ? state.vehicle.yaw : courier.yaw, steer: state.driving ? state.vehicle.steer : 0,
  });
  updateSound(dt, p);
}

let coast = 0, coastTimer = 0;
function updateSound(dt, p) {
  coastTimer -= dt;
  if (coastTimer <= 0) { // how much sea lies within earshot
    coastTimer = 0.4;
    let sea = 0;
    for (let i = 0; i < 16; i++) {
      const r = i % 2 ? 28 : 62, x = p.x + Math.cos(i * 0.785) * r, z = p.z + Math.sin(i * 0.785) * r;
      if (heightAt(x, z) < -0.3) sea += i % 2 ? 1.6 : 0.7;
    }
    coast = clamp(sea / 6, 0, 1) * clamp(1.25 - p.y / 45, 0.2, 1);
  }
  let lantern = 0;
  for (const it of world.glow.items) if (it.light && it.level > 0.3) lantern = Math.max(lantern, 1 - Math.hypot(it.x - p.x, it.z - p.z) / 18);
  const v = state.driving ? state.vehicle : null;
  audio.update(dt, {
    altitude: p.y, speed: v ? Math.abs(v.speed) : world.courier.speed, coast, lantern, dusk: world.sky.dusk,
    lake: inMere(p.x, p.z, 1.5) ? 1 - clamp((distance(MERE, p) - MERE.r) / 30, 0, 1) : 0,
    drive: v ? { speed: v.speed, throttle: v.throttle, slip: v.slip, road: v.onRoad, airborne: v.airborne } : null,
  });
}

function updateTracker() { hud.tracker(quest, state.route, playerPos(), world.bonus.count); }

let slowHud = 0;
function updateHud(dt) {
  const p = playerPos(), v = state.vehicle;
  hud.update(dt);
  if (state.mapOpen) { drawChart(); return; }
  world.map.drawMinimap(mapState(), state.time);
  hud.compass(rig.yaw + Math.PI, quest, p, state.time);
  hud.objective(quest, p, camera, dt);
  slowHud -= dt;
  if (slowHud <= 0) { slowHud = 0.15; updateTracker(); hud.biome(biomeName(p.x, p.z)); }
  const ground = onBridge(p.x, p.z) ? 'Bridge deck' : isRoad(p.x, p.z) ? 'Road' : wadeDepth(p.x, p.z) > 0.05 ? 'Shallows' : state.driving ? 'Off-road' : 'Open ground';
  hud.status(state.driving
    ? { driving: true, speed: Math.abs(v.speed), mode: v.airborne ? 'AIRBORNE' : Math.abs(v.slip) > 3.2 ? 'DRIFTING' : 'WAYFARER', surface: ground, handbrake: state.handbrake }
    : { driving: false, speed: world.courier.speed, mode: world.courier.gliding ? 'GLIDING' : world.courier.speed > 6 ? 'SPRINTING' : 'ON FOOT', surface: ground }, dt);
}

// Trades resolution for smoothness on slower graphics hardware. Only ever steps down.
const quality = { ratio: Math.min(window.devicePixelRatio || 1, 1.75), frames: 0, elapsed: 0 };
function governQuality(delta) {
  if (shotMode || !state.playing || delta > 0.5) return;
  quality.frames++;
  quality.elapsed += delta;
  if (quality.elapsed < 3) return;
  const slow = quality.elapsed / quality.frames > 1 / 38;
  quality.frames = quality.elapsed = 0;
  if (!slow || quality.ratio <= 0.6) return;
  quality.ratio = Math.max(0.6, quality.ratio * 0.8);
  renderer.setPixelRatio(quality.ratio);
}

const timer = new THREE.Timer();
function frame(now) {
  requestAnimationFrame(frame);
  timer.update(now);
  governQuality(timer.getDelta());
  const dt = Math.min(timer.getDelta(), 0.1);
  state.time += dt;
  const { time } = state;

  if (state.playing) { handleKeys(); updateGameplay(dt); if (shotFraming) rig.frame(shotFraming()); }
  else { rig.title(dt); pressed.clear(); }
  camera.updateMatrixWorld();

  const focus = state.playing ? playerPos() : landmarkById('harbor');
  const ground = Titles.focus.set(focus.x, focus.y ?? groundHeight(focus.x, focus.z), focus.z);
  const { sky } = world;
  sky.update(dt, time, ground);
  world.library.setDusk(sky.dusk);
  world.water.update(camera);
  world.landmarks.update(time, dt, quest.completed, sky.dusk, camera, world.puffs, world.embers);
  world.roadLanterns.update(dt, quest.completed);
  world.lakeLanterns.update(time, dt, quest.completed);
  world.bonus.update(time);
  world.updrafts.update(time);
  world.prisms.update(time, quest.completed);
  world.npcs.update(time);
  world.foliage.update(time, state.playing ? ground : camera.position);
  world.foliage.clearAround(camera.position, shotFraming ? 9 : 1.6);
  world.guidance.update(state.playing ? state.route : null, time, ground, sky.dusk);
  world.headlight.update(dt, state.driving ? state.vehicle : null, sky.dusk);
  world.tracks.update(time);
  world.puffs.update(dt);
  world.embers.update(dt);
  world.atmosphere.update(time, camera, ground, sky.dusk, renderer.domElement.height);
  world.glow.update(time, camera, sky.dusk);
  world.roving.update(dt, ground, sky.dusk);
  if (state.playing) updateHud(dt);
  postfx.render(scene, camera, sky.dusk);
}
const Titles = { focus: new THREE.Vector3() };

// ---------------------------------------------------------------- boot
const breathe = () => new Promise((r) => setTimeout(r, 0));

async function boot() {
  hud.loading('Unrolling the charts…', 0.05);
  const [tex] = await Promise.all([loadTextures((f) => hud.loading('Unrolling the charts…', 0.05 + f * 0.35)), loadEnvironment(renderer, scene)]);
  const step = async (text, fraction, build) => { hud.loading(text, fraction); await breathe(); return build(); };

  const sky = new Sky(scene, renderer);
  const glow = new GlowField(scene);
  const library = new MaterialLibrary(tex);
  await step('Raising the hills…', 0.45, () => scene.add(buildTerrain(terrainMaterial(tex))));
  const water = await step('Filling the mere…', 0.55, () => new Water(scene, sky));
  const landmarks = await step('Building the relays…', 0.62, () => new Landmarks(scene, library, glow));
  const foliage = await step('Planting the Whisperwood…', 0.72, () => new Foliage(scene, tex));
  const harbor = landmarkById('harbor');
  world = await step('Trimming the wicks…', 0.84, () => {
    const roadLanterns = new RoadLanterns(scene, library, glow);
    const lakeLanterns = new LakeLanterns(scene, glow);
    const bonus = new BonusLanterns(scene, library, glow);
    const courier = new Courier(scene, harbor.x - 4, harbor.z + 14, glow);
    courier.yaw = Math.PI * 0.86;
    courier.snapToGround();
    const buggy = new Buggy(scene, library, harbor.x + 1.8, harbor.z + 16, Math.PI * 0.9);
    const spare = [['windmill', -13, 14, 2.6], ['relay', -8, 10, 0.7], ['stones', 3.6, 14, 3.1]].map(([id, dx, dz, yaw]) => { const l = landmarkById(id); return new Buggy(scene, library, l.x + dx, l.z + dz, yaw); });
    const puffs = new ParticlePool(scene, 460), tracks = new TyreTracks(scene);
    return {
      sky, glow, library, water, landmarks, foliage, roadLanterns, lakeLanterns, bonus, courier, buggy, buggies: [buggy, ...spare], puffs, tracks,
      embers: new ParticlePool(scene, 700, true), headlight: new Headlight(scene), roving: new RovingLights(scene, glow),
      updrafts: new UpdraftSystem(scene), prisms: new PrismPuzzleSystem(scene, glow), npcs: new IslandNPCs(scene), atmosphere: new Atmosphere(scene), guidance: new RouteGuidance(scene, glow), effects: { puffs, tracks, colours: COLOURS, dusk: 0 }, map: null,
    };
  });
  world.map = await step('Inking the map…', 0.92, () => new GameMap(bakeWorldMap(), $('minimap'), $('worldmap')));
  state.vehicle = world.buggy;
  resize();
  refreshRoute(true);
  world.foliage.update(0, world.courier.pos, true);
  renderer.compile(scene, camera);
  hud.loading('Ready', 1);
  hud.ready();

  const { courier, buggy } = world;
  window.__hollowmere = {
    renderer, state, courier, buggy, expedition: quest, camera, scene, startGame, toggleMap, toggleVehicle, interact, THREE, world, rig,
  };
  if (shotMode) {
    startGame();
    const lighthouse = landmarkById('lighthouse');
    shotFraming = stage(shotMode, {
      courier, buggy, quest, sky, rig, map: world.map, prisms: world.prisms, toggleMap, interact, enterVehicle,
      coastRoad: findRoute(harbor.x, harbor.z, lighthouse.x, lighthouse.z),
      settle() {
        landmarks.settle(quest.completed);
        world.roadLanterns.settle(quest.completed);
        world.lakeLanterns.update(0, 0, quest.completed, true);
        refreshRoute(true);
        world.foliage.update(0, playerPos(), true);
        updateTracker();
      },
    });
  }
  requestAnimationFrame(frame);
}
boot();
