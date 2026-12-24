// shots.js — deterministic staging for the submitted screenshots: ?shot=overview|drive|map|task.
import { angleDelta, clamp } from './noise.js';
import { groundHeight, landmarkById } from './terrain.js';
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
  // Harbor Outpost at golden hour: square, pier, boats, and the courier setting out.
  overview(game) {
    game.quest.skipTo(1);
    game.sky.setDusk(0.24, true);
    placeCourier(game, 36.5, 352, Math.PI * 0.93);
    placeBuggy(game.buggy, 28, 350, Math.PI * 0.8);
    game.rig.yaw = 0.2;
    return () => ({ from: [58, 13, 386], to: [18, 7, 330], fov: 58 });
  },
  // The Wayfarer at speed on the coast road towards the lighthouse.
  drive(game) {
    game.quest.skipTo(1);
    game.sky.setDusk(0.3, true);
    const road = game.coastRoad, start = pointAlong(road, 120);
    placeBuggy(game.buggy, start.x, start.z, Math.atan2(start.dx, start.dz));
    game.enterVehicle(game.buggy);
    game.buggy.speed = 19;
    game.rig.yaw = game.buggy.yaw + Math.PI + 0.35;
    return null;
  },
  map(game) {
    game.quest.skipTo(2);
    game.quest.discover('arch');
    game.sky.setDusk(0.2, true);
    placeCourier(game, -214, 262, -2.4);
    placeBuggy(game.buggy, -190, 268, -1.7);
    for (let i = 0; i < 60; i++) game.map.remember(30 - i * 4.1, 330 - Math.sin(i * 0.05) * 20 - i * 0.95);
    game.toggleMap(true);
    return null;
  },
  // Resetting the ridge beacon: fire lit, sails turning, lanterns kindling down the road.
  task(game) {
    const w = landmarkById('windmill');
    game.quest.skipTo(3);
    game.sky.setDusk(0.5, true);
    placeCourier(game, w.x - 4.2, w.z + 8.6, Math.PI * 1.2);
    placeBuggy(game.buggy, w.x + 4.5, w.z + 14.5, 2.5);
    game.interact();
    game.courier.wave = 1e6;
    return () => ({ from: [w.x - 1, 3.0, w.z + 23], to: [w.x + 1.5, groundHeight(w.x, w.z) + 6.6, w.z - 6], fov: 60 });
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
