# Putting the character into INDIA RUN

The package contains no map, camera, lights or game rules. Your scene owns all of those.

## Conventions
| | |
|---|---|
| Units | metres |
| Up / forward | +Y / +Z |
| Character's left | +X (also screen-left for a camera behind the player) |
| Origin | on the ground, between the feet |
| Height | 1.75 m to the crown, about 1.82 m with hair |
| Standing hitbox | 0.6 wide x 1.78 tall x 0.6 deep |
| Sliding hitbox | 1.0 m tall |

If the city runs toward -Z, rotate the character once: `player.rotation.y = Math.PI`. Its left then becomes -X, which the class handles because lane offsets are local.

## Setup
Copy `src/` and `assets/` into the game. Requires `three` 0.165 or newer (tested on 0.170) and its `three/addons/` path.

```js
import { IndiaRunCharacter } from './characters/src/index.js';

const player = await IndiaRunCharacter.load({
  assetsBase: '/characters/assets/',   // folder holding the three GLB files
  characterId: 'arjun',                // or 'kabir'
  laneWidth: 2.0,                      // match the road
});
player.position.set(0, groundY, 0);
scene.add(player);

player.run();
// each frame, dt in seconds:
player.setSpeed(gameSpeedMetresPerSecond);  // optional, matches the feet to the ground
player.update(dt);
```

## Commands
| Call | Effect |
|---|---|
| `idle()` `run()` `sprint()` | base movement; other actions return to it |
| `jump()` | arc applied by code (`jumpHeight`, `jumpDuration`), then land |
| `slide()` | `slideDuration` sets how long; in mid-air it drops fast, then slides |
| `dodgeLeft()` `dodgeRight()` | one lane across; still works mid-jump and mid-slide |
| `stumble()` | brief loss of balance; blocks input until done |
| `victory()` | loops until `run()`, `idle()` or `reset()` |
| `reset()` | centre lane, grounded, idle |
| `setCharacter(id)` | swaps model and keeps the current state |
| `getHitbox(box3)` | local-space box; add the character's world position |
| `on(type, fn)` | `statechange`, `jump`, `land`, `lanechange`, `stumble`, `characterchange` |

Action calls return `false` when the move isn't allowed.

## Who moves what
* **Forward:** your game. Move the player or scroll the city. All clips are in place.
* **Jump height and lanes:** the character, on an inner group (`player.body`). For your own side movement, pass `useLanes: false`.
* **Ground height:** set `player.position.y`.
* **Camera:** yours. To follow lane changes, read `player.body.position.x`.

## Speed
`run` is authored at 3.71 m/s and `sprint` at 6.77 m/s. `setSpeed` scales playback between 0.7x and 1.5x. Above about 10 m/s the feet will visibly slide, so switch to `sprint()` around 5 m/s.

## Lighting and performance
The materials are PBR and look flat or dark without an environment map. Set `scene.environment` (see `preview/preview.js`), add one shadow-casting directional light (1024 map) and cap pixel ratio at 2.

Per character: Arjun 51k triangles / 17 draw calls, Kabir 60k / 16; 53 bones; skin texture 2048 px, clothing 1024 px or smaller. A shadow pass draws the character a second time. Profile on your lowest target phone; reducing hair ribbon counts in `tools/build.py` is the first saving.

## Adding a character
Add an entry to `CHARACTERS` in `tools/build.py` and `src/characters.js`, then run `npm run build:assets`. An externally made GLB works if it uses the same 53 bone names with identity (world-aligned) rest rotations. A standard Mixamo or Blender rig does not meet that and would need retargeting.

## Animation clips
All ten are in `assets/animations.glb`, separate from the meshes: `idle run sprint jump land slide dodgeLeft dodgeRight stumble victory`. Timing markers are in each clip's `extras`.
