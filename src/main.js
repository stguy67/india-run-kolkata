import * as THREE from 'three';
import { Explorer } from './controls/explorer.js';
import { CityStreamer } from './world/streamer.js';
import { createDust } from './world/dust.js';
import { IndiaRunCharacter, CharacterAssets } from './character/index.js';
import { CharacterSelect } from './game/characterSelect.js';
import { RunGame } from './game/runGame.js';
import { RunInput } from './game/runInput.js';
import { Obstacles } from './game/obstacles.js';
import { makeRoomEnvironment, lightCharacter } from './game/environment.js';
import { LANE_W } from './core/constants.js';

// Modes:
//   select   character selection (its own scene; the city is not drawn)
//   run      endless run: character, obstacles, city, camera follow
//   over     run ended; the view stays put until the player picks again
//   explore  the original free camera, kept as-is

const SUN_OFFSET = new THREE.Vector3(-45, 60, 30);
const $ = (id) => document.getElementById(id);

const HINTS = {
  select: 'Drag to turn the runner. Pick Arjun or Kabir, then press Run.',
  run: 'Swipe left/right to change lane, up to jump, down to slide. Keys: arrows or WASD, Space to jump.',
  explore: 'Drag to look around. Pinch or scroll to move. WASD / arrows on desktop, C to cruise.',
};

async function boot() {
  const canvas = $('scene');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch {
    $('loading').textContent = 'WebGL is not available in this browser.';
    return;
  }

  // Bengali shop signs are painted with this font, so it must be ready first.
  try {
    await Promise.all([
      document.fonts.load('700 64px "Noto Sans Bengali"'),
      document.fonts.load('700 30px "Noto Sans"'),
    ]);
  } catch {
    // fall back to system fonts
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // ---- city (unchanged from the environment build) ----
  const scene = new THREE.Scene();
  const haze = new THREE.Color('#d8c7a4');
  scene.background = haze;
  scene.fog = new THREE.Fog(haze, 60, 280);

  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 400);

  scene.add(new THREE.HemisphereLight('#dfe9ff', '#8c7456', 0.85));

  const sun = new THREE.DirectionalLight('#ffd8a0', 3.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 220 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(800, 800),
    new THREE.MeshStandardMaterial({ color: '#7d6f5b', roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  scene.add(ground);

  const city = new CityStreamer(scene);
  const dust = createDust(scene, 320);
  const explorer = new Explorer(camera, canvas);

  // ---- characters, run and selection ----
  const env = makeRoomEnvironment(renderer);
  const assets = new CharacterAssets({ baseUrl: `${import.meta.env.BASE_URL}characters/assets/` });
  const player = new IndiaRunCharacter({ assets, characterId: 'arjun', laneWidth: LANE_W });

  const obstacles = new Obstacles(scene);
  const game = new RunGame({
    player,
    camera,
    obstacles,
    onHud: ({ distance, lives, speed }) => {
      $('hudDist').textContent = `${distance} m`;
      $('hudLives').textContent = '♥'.repeat(Math.max(0, lives)) + '♡'.repeat(Math.max(0, 3 - lives));
      $('hudSpeed').textContent = `${(speed * 3.6).toFixed(0)} km/h`;
    },
    onOver: (distance) => {
      mode = 'over';
      input.disable();
      $('overDist').textContent = `${distance} m`;
      $('gameover').hidden = false;
    },
  });

  const input = new RunInput(canvas, {
    left: () => player.dodgeLeft(),
    right: () => player.dodgeRight(),
    jump: () => player.jump(),
    slide: () => player.slide(),
  });
  input.bindButtons([
    [$('btnLeft'), 'left'],
    [$('btnRight'), 'right'],
    [$('btnJump'), 'jump'],
    [$('btnSlide'), 'slide'],
  ]);

  const select = new CharacterSelect({
    renderer,
    player,
    env,
    onStart: (id) => startRun(id),
    onExplore: () => startExplore(),
  });

  let mode = 'select';

  function showRunUi(on) {
    $('runHud').hidden = !on;
    $('runControls').hidden = !on;
    $('btnQuit').hidden = !on;
  }

  async function openSelect() {
    mode = 'select';
    input.disable();
    showRunUi(false);
    $('hud').hidden = true;
    $('gameover').hidden = true;
    $('hint').textContent = HINTS.select;
    await select.open((msg) => { $('selMsg').textContent = msg; });
  }

  async function startRun(id) {
    $('gameover').hidden = true;
    if (player.characterId !== id) await player.setCharacter(id);
    select.close();
    lightCharacter(player, env);
    player.reset();
    player.position.set(0, 0, 0);
    player.rotation.y = Math.PI;      // the model faces +Z; the run goes toward -Z
    scene.add(player);                 // moves the character out of the selection scene
    game.start(Math.floor(Math.random() * 1e9));
    mode = 'run';
    $('hud').hidden = true;
    showRunUi(true);
    $('hint').textContent = HINTS.run;
    input.enable();
  }

  function startExplore() {
    mode = 'explore';
    select.close();
    input.disable();
    player.removeFromParent();
    showRunUi(false);
    $('hud').hidden = false;
    $('gameover').hidden = true;
    $('hint').textContent = HINTS.explore;
    explorer.pos.set(0, 2.4, 8);
    explorer.yaw = 0;
    explorer.pitch = -0.12;
    explorer.cruise = false;
    explorer.keys.clear();
    explorer.holds.clear();
    explorer.pointers.clear();
    explorer.apply();
  }

  $('btnAgain').addEventListener('click', () => startRun(select.selected));
  $('btnMenu').addEventListener('click', () => openSelect());
  $('btnQuit').addEventListener('click', () => openSelect());
  $('menu').addEventListener('click', () => openSelect());

  // ---- frame loop ----
  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    select.resize(w, h);
  };
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  resize();

  const clock = new THREE.Clock();
  const target = new THREE.Vector3();

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);   // survives tab switches and hitches
    const t = clock.elapsedTime;

    if (mode === 'select') {
      select.update(dt);
      select.render();
      return;
    }

    if (mode === 'explore') explorer.update(dt);
    else game.update(dt);                           // run or game over

    city.update(camera.position.z, t);
    dust.update(camera.position);

    // sun and shadow frustum follow the camera so shadows stay sharp near the viewer
    target.set(camera.position.x, 0, camera.position.z);
    sun.target.position.copy(target);
    sun.position.copy(target).add(SUN_OFFSET);
    ground.position.x = camera.position.x;
    ground.position.z = camera.position.z;

    renderer.render(scene, camera);
  });

  await openSelect();
  $('loading').style.opacity = '0';
  setTimeout(() => $('loading').remove(), 700);
}

boot();
