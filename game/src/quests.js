// quests.js — the Lantern Expedition: seven relays in order, each with its own hint and a line of
// island lore, plus landmark discovery, bonus lanterns and the free-roam epilogue.
import { landmarkById } from './terrain.js';

export const EXPEDITION = [
  { id: 'harbor', verb: 'Collect the expedition lanterns', hint: 'Walk to the signal brazier in the harbor square.', short: 'Harbor',
    lore: 'Seven flames, one courier. The harbor folk bank the brazier and wish you a dry road.' },
  { id: 'lighthouse', verb: 'Relight Tidewatch Lighthouse', hint: 'Follow the coastal road west to the striped lighthouse.', short: 'Tidewatch',
    lore: 'The great lens turns again. Out on the Evening Sea, a dozen lost boats swing for home.' },
  { id: 'arch', verb: 'Awaken the Sunken Stone Arch', hint: 'Take the cliff road north to the arch in the lagoon.', short: 'Arch',
    lore: 'The runes remember the tide that drowned them, and forgive it.' },
  { id: 'windmill', verb: 'Reset the Windmill Ridge beacon', hint: 'Climb the ridge road east to the turning windmill.', short: 'Windmill',
    lore: 'The sails catch, the millstone hums, and the ridge has its evening star back.' },
  { id: 'relay', verb: 'Align the Solar Relay Tower', hint: 'Cross the highlands east to the lattice relay tower.', short: 'Relay',
    lore: 'All day it drank the sun. Now it pours that light straight up, so nobody walks lost.' },
  { id: 'bridge', verb: 'Raise the canyon bridge signal', hint: 'Follow the rim road south to the suspension bridge.', short: 'Bridge',
    lore: 'Four fires over the red canyon. Even the river below looks up.' },
  { id: 'stones', verb: 'Return the light to Hollowmere', hint: 'Head for the standing stones on the lake.', short: 'Stones',
    lore: 'The mere takes the light, holds it, and gives it back to the whole island.' },
];

const reach = (l) => (l.id === 'bridge' ? 80 : l.r + 8);

export class Expedition {
  constructor() {
    this.step = 0;
    this.discovered = new Set();
    this.completed = new Set();
    this.lanterns = 0;
    this.finished = false;
    this.started = false;
    this.waypoint = null; // custom chart waypoint { x, z }
  }
  get current() { return this.finished ? null : EXPEDITION[this.step]; }
  get progress() { return this.completed.size / EXPEDITION.length; }

  // Where guidance should point: a custom waypoint wins over the current relay.
  get target() {
    if (this.waypoint) return { ...this.waypoint, name: 'Waypoint', custom: true };
    if (!this.current) return null;
    const { x, z, name, id } = landmarkById(this.current.id);
    return { x, z, name, id };
  }
  discover(id) {
    if (this.discovered.has(id)) return false;
    this.discovered.add(id);
    return true;
  }
  nearTarget(x, z) {
    if (!this.current) return false;
    const l = landmarkById(this.current.id);
    return Math.hypot(x - l.x, z - l.z) <= reach(l);
  }
  // Light the current relay if the player is close enough. Returns the event, or null.
  interact(x, z) {
    if (!this.nearTarget(x, z)) return null;
    const { id, lore } = this.current, landmark = landmarkById(id);
    this.completed.add(id);
    this.discovered.add(id);
    this.step++;
    this.finished = this.step >= EXPEDITION.length;
    return { type: this.finished ? 'finish' : 'advance', landmark, lore, next: this.current };
  }
  // Jump to a given step (staged screenshots).
  skipTo(step) {
    for (let i = 0; i < step; i++) { this.completed.add(EXPEDITION[i].id); this.discovered.add(EXPEDITION[i].id); }
    this.step = step;
  }
}
