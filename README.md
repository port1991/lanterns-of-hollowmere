[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/port1991/lanterns-of-hollowmere/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/port1991/lanterns-of-hollowmere/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

# Lanterns of Hollowmere

An original open-world browser game. The seven signal lanterns of the island of Hollowmere have gone dark. As the island courier you cross meadows, forests, sea cliffs, the northern highlands and the red canyon, on foot or in the Wayfarer buggy, and relight every relay. Evening falls as you go: the expedition starts at golden hour and ends under the stars, with the island lit by the lanterns you brought back.

Author: MadScientist. License: MIT (see LICENSE).

## Run

```
node serve.ts            # serves game/ at http://localhost:8080
```

Any static HTTP server works. The game is plain static files with no build step and makes no network request: three.js r187 (MIT) is vendored under `game/vendor/three/` as minified builds (`*.min.js`, made from the unmodified release with esbuild), and textures are local files under `game/assets/textures/`. It is made for desktop Chrome with a mouse and keyboard.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrows | Move on foot; W/S throttle and reverse, A/D steer while driving |
| Mouse | Look around (drag, or click for pointer lock) |
| Shift | Sprint |
| Space | Jump on foot; handbrake while driving (hold it in a turn to drift) |
| E | Enter / exit the Wayfarer buggy |
| F | Interact: collect, relight or activate the current relay |
| M | Open / close the world map (Esc closes) |
| Click on map | Set a custom waypoint (right-click or C clears it) |
| C | Clear waypoint |
| T | Change the time of day: golden hour, sunset, night |
| H | Hide / show controls hint |
| N | Mute / unmute |

## The expedition

1. Harbor Outpost: collect the expedition lanterns (objective visible on spawn).
2. Tidewatch Lighthouse: relight the lighthouse.
3. Sunken Stone Arch: awaken the arch.
4. Windmill Ridge: reset the ridge beacon.
5. Solar Relay Tower: align the relay.
6. Canyon Suspension Bridge: raise the bridge signal.
7. Hollowmere Standing Stones: return the light to the mere.

Each stop shows a prompt when you are close, advances the tracker (n / 7), plays a chime, tells a line of island lore and points the route at the next stop. Lighting a relay also kindles the roadside lanterns around it. After the finale the island stays open for free roam, with 8 bonus lanterns to find.

## Landmarks

- **Harbor Outpost**: cottages around a square with a signal brazier, a pier, a crane and moored sailboats.
- **Tidewatch Lighthouse**: a banded tower with a sweeping beam above the western sea.
- **Sunken Stone Arch**: a rune-carved arch standing in a tidal lagoon.
- **Windmill Ridge**: a mill with turning sails, a farmyard and a flour cart.
- **Solar Relay Tower**: a lattice mast with a dish and solar arrays, high in the snow-dusted hills.
- **Canyon Suspension Bridge**: a plank deck hung between stone towers across the red canyon; you can drive over it.
- **Hollowmere Standing Stones**: a stone circle on an islet in the mere, with paper lanterns adrift around it.

## How it is built

- **Sky and light** (`sky.js`): one `dusk` value drives the sky dome, clouds, stars, sun, fog and lighting from golden hour to night.
- **Water** (`water.js`): a single shader for the sea and the mere, with waves, sky reflection, sun glitter, depth tint and shoreline foam read from the terrain height map.
- **Terrain** (`terrain.js`, `materials.js`): a seeded height field with levelled landmark sites, a road network, a canyon inlet and a lake, textured by blending photographic CC0 materials from Poly Haven.
- **Landmarks** (`landmarks/`, `kit.js`): assembled from a small construction kit that merges parts by material and registers colliders.
- **Lanterns and glow** (`lanterns.js`, `fx.js`): glow sprites stand in for bloom, and three real point lights move to whichever lanterns are nearest.
- **Buggy** (`vehicle.js`): planar velocity with road and off-road grip, drifting, sprung body, wheels that follow the ground, dust, spray and tyre tracks.
- **Courier** (`character.js`): a jointed figure with procedural walk, run and jump, and a trailing scarf.
- **Map** (`map.js`): the terrain is baked once into an illustrated parchment chart, shared by the full map and the rotating minimap. Landmarks stay "Uncharted" until you find them.
- **Guidance** (`route.js`, `guidance.js`): shortest path along the road network, drawn on both maps and in the world as drifting motes and a beacon.
- **Audio** (`audio.js`): wind, waves, birds, crickets, engine, footsteps and chimes, all synthesised with Web Audio after the first user gesture.
- **Performance**: foliage is instanced, grass is drawn only around the player, and the render resolution steps down automatically if the frame rate stays below about 38 fps.

## Screenshot modes

`?shot=overview`, `?shot=drive`, `?shot=map`, `?shot=task` stage the four submitted screenshots (see shots.json).

## Hand-in

`mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` copies game/ and screenshots/ to out/ and writes out/dossier.json with the kit library.
