# INDIA RUN — character integration

Integration branch of the INDIA RUN project. It adds the Arjun and Kabir character
system, a character selection screen, an endless-runner mode and Android touch
controls. The original free-camera city ("explore" mode) is kept.

The rollback copy is the untouched project at `india-run/`.

## Run

    npm install
    npm run dev       # local dev server
    npm run build     # production build -> dist/
    npm run preview
    npm test          # headless controller test (needs `three` installed)

## Modes

- **Select**: both characters are shown with a slow spin. Drag to turn, tap a card to
  pick, then press **Run**. Each character is loaded once and cached.
- **Run**: the runner is always moving toward −Z. Swipe left/right to change lane, up to
  jump, down to slide. On desktop, use the arrows or A/D, W or Space to jump, and S to
  slide. On-screen buttons are shown too. Three lives. Hitting an obstacle stumbles the
  runner and slows it down. Game over lets you play again or return to the menu.
- **Explore**: the original free camera over the city.

## Coordinate system

Forward is −Z, up is +Y. Lanes sit at X = −3.4, 0, +3.4 (`LANE_W` in
`src/core/constants.js`). The characters face +Z in their models, so the runner sets
`rotation.y = Math.PI`. The lane offset is applied to the inner `body` group, so
local +X maps to world −X. Collision uses the character hitbox transformed to world
space.

## Rendering and performance

- Characters are lit by an image-based environment (RoomEnvironment through PMREM)
  applied per character material only, with `envMapIntensity` 0.6. The city lighting is
  unchanged.
- Each character GLTF is loaded once and reused. The selection preview and the run share
  one instance.
- Obstacle geometry is memoised and shared. Streamed city geometry is disposed when
  its block streams out.
- Pixel ratio is capped at 1.75. The shadow map is 2048 on the sun only.

## Files

Modified:
- `index.html` (selection, run HUD, touch controls, game-over overlays)
- `src/main.js` (mode switching, wiring, resize and orientation handling)
- `package.json` (adds the `test` script; dependencies unchanged)
- `README.md`

New:
- `src/character/` — `IndiaRunCharacter.js`, `AnimationController.js`,
  `CharacterAssets.js`, `characters.js`, `index.js` (from the character package, unmodified)
- `src/game/config.js` — run tuning constants
- `src/game/environment.js` — environment map and character lighting
- `src/game/obstacles.js` — crate, barrier and bar obstacles in lanes
- `src/game/runGame.js` — run loop, speed, collision, camera follow, lives
- `src/game/runInput.js` — swipe, keyboard and button input (gated to runs)
- `src/game/characterSelect.js` — selection scene and card thumbnails
- `public/characters/assets/` — `arjun.glb`, `kabir.glb`, `animations.glb`
- `public/characters/preview/` and `public/characters/indiarun-preview.html` — showcase page
- `docs/CHARACTERS-INTEGRATION.md`, `docs/CHARACTERS-README.md` — character package docs
- `tools/` — character asset generators (Python)
- `test/controller.test.mjs` — headless controller test

Unchanged: `src/world/*`, `src/assets/*`, `src/core/*`, `src/controls/explorer.js`,
`vercel.json`, `.gitignore`.

## Status

Verified: the showcase page was tested in headless Chromium at phone size. The Vite build, the
Node controller test and the game runtime were not run in this environment, because
the package registry was unreachable.
