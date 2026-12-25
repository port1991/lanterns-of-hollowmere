// shots.js — deterministic staging for the submitted screenshots: ?shot=overview|drive|map|task.
import { angleDelta, clamp } from './noise.js';
import { BRIDGE, groundHeight, landmarkById } from './terrain.js';
import { pointAlong } from './route.js';

function placeCourier(game, x, z, yaw) {
  game.courier.pos.set(x, 0, z);
  game.courier.yaw = yaw;
  game.courier.snapToGround();
}
function placeBuggy(buggy, x, z, yaw) {
  buggy.pos.set(x, 0, z);
  buggy.yaw = yaw;
  buggy.speed = 0;
  buggy.sync();
}

const SHOTS = {
  // Shot 1 (Cover): Golden-hour overlook above Harbor Outpost — full courier with glowing lantern,
  // sparkling harbor cove, village cottages, glowing brazier, Wayfarer buggy, coastal road & Lighthouse beam.
  overview(game) {
    game.quest.skipTo(1);
    game.sky.setDusk(0.24, true);
    placeCourier(game, 52.0, 366.5, -2.55);
    placeBuggy(game.buggy, 42, 349, -2.15);
    game.rig.yaw = 0.55;
    const ty = groundHeight(24, 332);
    return () => ({ from: [58.5, 3.0, 376.0], to: [20, ty + 3.8, 330], fov: 58 });
  },
  // Shot 2: Wayfarer buggy roaring across the Canyon Suspension Bridge at warm sunset —
  // blazing tower fire bowls, hanging golden lanterns, red sandstone canyon & sparkling sea inlet.
  drive(game) {
    const br = landmarkById('bridge');
    game.quest.skipTo(6);
    game.sky.setDusk(0.45, true);
    placeBuggy(game.buggy, BRIDGE.x, BRIDGE.z1 - 12, Math.PI);
    game.enterVehicle(game.buggy);
    game.buggy.speed = 21;
    game.rig.yaw = 0.08;
    return () => {
      const p = game.buggy.pos;
      // Keep camera x within BRIDGE.halfWidth (5.4) so floorAt() reads BRIDGE.y cleanly.
      const camZ = Math.min(p.z + 7.8, BRIDGE.z1 - 1);
      return {
        from: [p.x + 2.3, 2.45, camZ],
        to: [br.x - 0.5, BRIDGE.y + 2.1, p.z - 24],
        fov: 60,
      };
    };
  },
  // Shot 3: Illustrated Hollowmere World Map floating over the live glowing twilight coast.
  map(game) {
    game.quest.skipTo(2);
    game.quest.discover('arch');
    game.sky.setDusk(0.62, true);
    placeCourier(game, -148, 282, -1.9);
    placeBuggy(game.buggy, -118, 292, -1.7);
    for (let i = 0; i < 60; i++) game.map.remember(30 - i * 3, 330 - Math.sin(i * 0.05) * 14 - i * 0.7);
    game.toggleMap(true);
    return () => ({ from: [60, 4.5, 376], to: [18, groundHeight(26, 330) + 4.0, 326], fov: 56 });
  },
  // Shot 4: Blue-hour twilight setpiece at Sunken Stone Arch — glowing cyan-emerald runes,
  // shimmering lagoon, twin golden lanterns, courier at the rune altar & Wayfarer headlights on the shore.
  task(game) {
    const a = landmarkById('arch');
    game.quest.skipTo(2);
    game.sky.setDusk(0.70, true);
    placeCourier(game, a.x - 2.0, a.z + 1.5, -1.75);
    placeBuggy(game.buggy, a.x + 3.2, a.z + 6.4, -2.35);
    game.interact();
    game.courier.wave = 1e6;
    const ty = groundHeight(a.x, a.z);
    return () => ({ from: [a.x + 12.2, 5.2, a.z + 11.2], to: [a.x - 23, ty + 6.8, a.z - 2.0], fov: 58 });
  },
};

// Applies a shot and returns its fixed camera framing, if it has one.
export function stage(name, game) {
  const shot = SHOTS[name];
  if (!shot) return null;
  const framing = shot(game);
  game.settle();
  return framing;
}

// Keeps the staged buggy on the road at a steady pace.
export function autopilot(buggy, route) {
  if (!route) return { throttle: 0, steer: 0, brake: false };
  const goal = pointAlong(route, Math.min(16, route.length));
  const turn = angleDelta(buggy.yaw, Math.atan2(goal.x - buggy.pos.x, goal.z - buggy.pos.z));
  return { throttle: buggy.speed < 20 ? 1 : 0.35, steer: clamp(turn * 2.4, -1, 1), brake: false };
}
