# Lanterns of Hollowmere

An original open-world browser game. The seven signal lanterns of the island of Hollowmere have gone dark. As the island courier you cross meadows, forests, cliffs, the northern highlands and the red canyon, on foot or in the Wayfarer all-terrain buggy, and relight every relay.

Author: MadScientist. License: MIT (see LICENSE).

## Run

```
node serve.ts            # serves game/ at http://localhost:8080
```

Any static HTTP server works. The game is plain static files with no build step and makes no network request: three.js (MIT) is vendored under `game/vendor/three/`, and textures are local files under `game/assets/textures/`.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrows | Move on foot; W/S throttle and reverse, A/D steer while driving |
| Mouse | Look around (drag, or click for pointer lock) |
| Shift | Sprint |
| Space | Jump on foot; handbrake while driving |
| E | Enter / exit the Wayfarer buggy |
| F | Interact: collect, relight or activate the current relay |
| M | Open / close the world map (Esc closes) |
| Click on map | Set a custom waypoint (right-click or C clears it) |
| C | Clear waypoint |
| H | Hide / show controls hint |
| N | Mute / unmute |

## The expedition (task loop)

1. Harbor Outpost: collect the expedition lanterns (objective visible on spawn).
2. Tidewatch Lighthouse: relight the lighthouse.
3. Sunken Stone Arch: awaken the arch.
4. Windmill Ridge: reset the ridge beacon.
5. Solar Relay Tower: align the relay.
6. Canyon Suspension Bridge: raise the bridge signal.
7. Hollowmere Standing Stones: return the light to the mere.

Each stop shows a prompt when you are close, advances the tracker (n / 7), plays a chime and points the route at the next stop. After the finale the island stays open for free roam: 8 bonus lanterns and landmark discovery.

## Landmarks

Harbor Outpost (docks, crane, sailboats, brazier), Tidewatch Lighthouse (banded tower, rotating beam), Sunken Stone Arch (sea arch with glowing rune), Windmill Ridge (turning sails, hay bales), Solar Relay Tower (lattice mast, dish, solar arrays), Canyon Suspension Bridge (rope bridge over the red canyon), Hollowmere Standing Stones (stone circle on a lake islet with a floating crystal).

## Tech

- three.js r18x WebGL renderer, ACES tone mapping, PCF shadows, exponential fog, image-based lighting from a Poly Haven sunset HDRI.
- Procedural island: seeded noise height field, biomes, road network, canyon and lake; vertex biome colours blended with photographic CC0 PBR detail textures (Poly Haven: leafy grass, sparse grass, stony dirt path, beach sand, cliff side, mossy rock, weathered planks, clay roof tiles) via splat weights and triplanar sampling.
- Instanced pines, broadleaf trees, rocks, bushes and grass; camera clearance hides foliage around the camera.
- Third-person courier with procedural walk/run/jump animation; buggy with road/off-road grip, suspension tilt, steering wheels, headlights, dust particles and speedometer.
- Route guidance: road-graph Dijkstra path, dashed route on minimap and world map, 3D breadcrumb orbs, objective light beacon, compass marker and screen marker.
- Procedural Web Audio ambience and effects, started only after a user gesture.

## Screenshot modes

`?shot=overview`, `?shot=drive`, `?shot=map`, `?shot=task` stage the four submitted screenshots deterministically (see shots.json).

## Hand-in

`mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` copies game/ and screenshots/ to out/ and writes out/dossier.json with the kit library.
