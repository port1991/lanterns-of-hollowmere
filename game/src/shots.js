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
  // Shot 1 (Cover): Breath-of-the-Wild high-cliff opening vista at crisp sunlit morning —
  // courier launching with the Lantern Paraglider off Harbor Overlook Cliff above Harbor Outpost,
  // turquoise harbor cove, Tidewatch Lighthouse, pine forests, and snow-capped Northern Highlands peaks.
  overview(game) {
    game.quest.skipTo(1);
    game.sky.setDusk(0.0, true);
    const camX = 132, camZ = 350;
    const cliffY = groundHeight(camX, camZ);
    const camY = cliffY + 11.0;
    // Place gliding courier 12m ahead along the camera's exact sightline toward Harbor Outpost & Lighthouse!
    const cx = 124.5, cz = 342.2, cy = camY - 2.8;
    placeCourier(game, cx, cz, -2.28);
    game.courier.gliding = true;
    game.courier.onGround = false;
    game.courier.pos.set(cx, cy, cz);
    placeBuggy(game.buggy, 42, 349, -2.15);
    game.rig.yaw = 0.85;
    return () => {
      game.courier.pos.set(cx, cy, cz);
      game.courier.obj.position.set(cx, cy, cz);
      game.courier.obj.rotation.y = -2.28;
      if (game.courier.glider) game.courier.glider.visible = true;
      game.courier.velY = 0;
      return { from: [camX, camY, camZ], to: [18, 14, 232], fov: 62 };
    };
  },
  // Shot 2: Wayfarer buggy with animated seated courier driver roaring across Canyon Suspension Bridge
  // at rich golden-hour sunset — glowing headlights, tower fire bowls, red sandstone canyon & dust.
  drive(game) {
    const br = landmarkById('bridge');
    game.quest.skipTo(6);
    game.sky.setDusk(0.36, true);
    placeBuggy(game.buggy, BRIDGE.x, BRIDGE.z1 - 12, Math.PI);
    game.enterVehicle(game.buggy);
    game.buggy.speed = 21;
    game.rig.yaw = 0.08;
    return () => {
      const p = game.buggy.pos;
      const camZ = Math.min(p.z + 7.8, BRIDGE.z1 - 1);
      return {
        from: [p.x + 2.3, 2.45, camZ],
        to: [br.x - 0.5, BRIDGE.y + 2.1, p.z - 24],
        fov: 60,
      };
    };
  },
  // Shot 3: Handcrafted organic multi-peninsula Hollowmere World Map with topographic elevation contours.
  map(game) {
    game.quest.skipTo(2);
    game.quest.discover('arch');
    game.sky.setDusk(0.36, true);
    placeCourier(game, -148, 282, -1.9);
    placeBuggy(game.buggy, -118, 292, -1.7);
    for (let i = 0; i < 60; i++) game.map.remember(30 - i * 3, 330 - Math.sin(i * 0.05) * 14 - i * 0.7);
    game.toggleMap(true);
    return () => ({ from: [60, 4.5, 376], to: [18, groundHeight(26, 330) + 4.0, 326], fov: 56 });
  },
  // Shot 4: Dramatic blue-hour twilight at Sunken Stone Arch — glowing cyan-gold runes, aligned
  // ancient rune prisms, sweeping volumetric relay light beam across the island & Wayfarer headlights.
  task(game) {
    const a = landmarkById('arch');
    game.quest.skipTo(2);
    game.sky.setDusk(0.68, true);
    placeCourier(game, a.x - 1.8, a.z + 1.8, -1.75);
    placeBuggy(game.buggy, a.x + 4.4, a.z + 7.8, -2.35);
    game.interact();
    if (game.prisms) game.prisms.activateLandmark('arch');
    game.courier.wave = 1e6;
    const ty = groundHeight(a.x, a.z);
    return () => ({ from: [a.x + 15.0, ty + 6.4, a.z + 13.5], to: [a.x - 14, ty + 7.0, a.z - 2.0], fov: 58 });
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
