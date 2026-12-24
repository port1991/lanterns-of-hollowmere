// quests.js — the Lantern Expedition mission loop: a chain of relay stops across
// Hollowmere, landmark discovery, bonus lanterns, and a free-roam epilogue.
import { LANDMARKS, landmarkById } from './terrain.js';

export const EXPEDITION = [
  { id: 'harbor',     verb: 'Collect the expedition lanterns', hint: 'Walk or drive to the Harbor Outpost signal brazier.' },
  { id: 'lighthouse', verb: 'Relight Tidewatch Lighthouse',     hint: 'Follow the coastal road west to the striped lighthouse.' },
  { id: 'arch',       verb: 'Awaken the Sunken Stone Arch',     hint: 'Take the cliff road north to the great stone arch.' },
  { id: 'windmill',   verb: 'Reset the Windmill Ridge beacon',  hint: 'Climb the ridge road to the turning windmill.' },
  { id: 'relay',      verb: 'Align the Solar Relay Tower',      hint: 'Cross the highlands east to the lattice relay tower.' },
  { id: 'bridge',     verb: 'Raise the canyon bridge signal',   hint: 'Follow the canyon rim road south to the suspension bridge.' },
  { id: 'stones',     verb: 'Return the light to Hollowmere',   hint: 'Head back to the standing stones on the mere islet.' },
];

export class Expedition {
  constructor() {
    this.step = 0;
    this.discovered = new Set();
    this.completed = new Set();
    this.lanterns = 0;
    this.finished = false;
    this.started = false;
    this.waypoint = null; // custom map waypoint {x, z}
    this.log = [];
  }
  get current() { return this.finished ? null : EXPEDITION[this.step]; }
  get target() {
    if (this.waypoint) return { ...this.waypoint, name: 'Waypoint', custom: true };
    const c = this.current;
    if (!c) return null;
    const l = landmarkById(c.id);
    return { x: l.x, z: l.z, name: l.name, id: l.id };
  }
  discover(id) {
    if (this.discovered.has(id)) return false;
    this.discovered.add(id);
    return true;
  }
  // Try to interact at position. Returns event or null.
  interact(x, z) {
    const c = this.current;
    if (!c) return null;
    const l = landmarkById(c.id);
    const radius = c.id === 'bridge' ? 80 : l.r + 8;
    if (Math.hypot(x - l.x, z - l.z) > radius) return null;
    this.completed.add(c.id);
    this.discovered.add(c.id);
    this.step++;
    if (this.step >= EXPEDITION.length) {
      this.finished = true;
      return { type: 'finish', landmark: l };
    }
    return { type: 'advance', landmark: l, next: EXPEDITION[this.step] };
  }
  nearTarget(x, z) {
    const c = this.current;
    if (!c) return false;
    const l = landmarkById(c.id);
    const radius = c.id === 'bridge' ? 80 : l.r + 8;
    return Math.hypot(x - l.x, z - l.z) <= radius;
  }
}
