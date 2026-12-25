# INDIA RUN - Kolkata street environment (prototype 1)

A real-time, procedurally built 3D Indian city street for an endless-runner game.
This build contains only the environment and the camera: no player, obstacles or menus.

## Run it

```bash
npm install
npm run dev        # open the printed URL on desktop, or on Android via the --host address
npm run build      # production bundle in dist/
npm run preview
```

Requires Node 18+ and a WebGL 2 browser (Chrome on Android is fine).

## Controls

| Input | Action |
| --- | --- |
| Drag / one-finger touch | Look around |
| Pinch / scroll wheel | Move forward and back |
| ▲ / ▼ buttons | Walk forward and back |
| Cruise button or `C` | Auto-walk down the street |
| `W A S D` or arrows | Walk and strafe (desktop) |
| `Q` / `E` | Lower and raise the camera |
| `Shift` | Run |
| Reset | Return to the start |

## Project layout

```
src/
  main.js                 renderer, lights, sun, render loop
  core/
    constants.js          world dimensions (lane width, block length, footpaths...)
    rng.js                seeded random so every block is reproducible
  assets/
    cache.js              memo store for shared geometry, materials and prototypes
    geometry.js           world-space box UVs, part merging (assemble), disposal
    textures.js           procedural canvas textures: asphalt, facades, footpath, signs, awnings
    materials.js          shared PBR materials (all cached; nothing allocates per block)
  world/
    streamer.js           keeps blocks around the camera, streams the rest out
    segment.js            builds one 48 m block from its index
    road.js               three-lane asphalt, lane markings, zebra, manholes, puddles
    sidewalks.js          footpaths and kerbs
    buildings.js          Bengali, colonial, modern and tower facades; roof tanks; columns
    shops.js              awnings, shutters, Bengali/English signboards, crates
    trees.js              neem and gulmohar street trees (instanced via prototypes)
    streetlights.js       concrete street lamps with emissive heads
    roadside.js           chai stall, fruit carts, tarp vendors
    wires.js              utility poles, sagging cables, festoon lights
    vehicles.js           Ambassador-style taxis, autos, buses, scooters, motorcycles and traffic
    dust.js               floating dust motes that wrap around the camera
  controls/
    explorer.js           touch / mouse / keyboard free camera
```

## Performance notes (Android)

- Pixel ratio is capped at 1.75 and shadows use one 2048 map that follows the camera.
- Each block builds about 150 draw calls. Vehicles, trees and stalls are prototypes
  that are cloned, so they share geometry and materials.
- Textures are painted once. Facades use one texture per style, tinted per building.
- Streamed-out blocks dispose their own geometry. Cached prototypes are never disposed.

## Known limits and next steps

- Traffic loops inside each block. A global traffic system will fix the wrap.
- Pedestrians and sacred cows are not modelled yet.
- Facades are repeating tiles. Adding normal maps or per-building bump detail would add realism.
- For the runner phase, split blocks into a shared lane grid so obstacles and coins can use the same lane centres (`LANE_X`).
