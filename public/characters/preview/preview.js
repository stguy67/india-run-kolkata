import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { IndiaRunCharacter, CharacterAssets, CHARACTERS } from '../src/index.js';

const $ = (s) => document.querySelector(s);
const view = $('#view');

// Single-file build embeds the GLBs; the served version fetches them from ../assets/.
const embedded = window.INDIARUN_ASSETS;
if (embedded) window.createImageBitmap = undefined;       // decode textures with <img>, which sandboxed hosts allow
const resolve = embedded && ((f) => Uint8Array.from(atob(embedded[f]), (c) => c.charCodeAt(0)).buffer);

async function main() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  view.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2a3045);
  scene.fog = new THREE.Fog(0x2a3045, 9, 22);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .5;

  const key = new THREE.DirectionalLight(0xffedd5, 2.6);
  key.position.set(2.5, 4, 2.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
  key.shadow.normalBias = .02;
  const rim = new THREE.DirectionalLight(0x8fb0ff, 1.8);
  rim.position.set(-3, 2.5, -3);
  scene.add(key, key.target, rim);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x434a63, roughness: .95 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  // plain stripes that scroll, only to show that the feet match the running speed
  const stripes = new THREE.Group();
  const stripeGeo = new THREE.PlaneGeometry(.08, .9);
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x8c93ab, roughness: .9 });
  for (const x of [-3, -1, 1, 3]) for (let z = -15; z < 15; z += 2) {
    const s = new THREE.Mesh(stripeGeo, stripeMat);
    s.rotation.x = -Math.PI / 2;
    s.position.set(x, .003, z);
    s.receiveShadow = true;
    stripes.add(s);
  }
  scene.add(stripes);

  const camera = new THREE.PerspectiveCamera(34, 1, .1, 60);
  camera.position.set(2.2, 1.55, 4.1);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, .95, 0);
  Object.assign(controls, { enableDamping: true, enablePan: false, minDistance: .9, maxDistance: 9, maxPolarAngle: Math.PI * .52 });

  const assets = new CharacterAssets({ baseUrl: '../assets/', resolve });
  const player = await IndiaRunCharacter.load({ assets, laneWidth: 2 });
  scene.add(player);
  $('#load').remove();

  for (const [id, def] of Object.entries(CHARACTERS)) {
    const b = document.createElement('button');
    b.dataset.char = id;
    b.innerHTML = `${def.name}<small>${def.outfit}</small>`;
    b.onclick = () => player.setCharacter(id).then(sync);
    $('#chars').append(b);
  }
  let chase = false, slow = false;
  function sync() {
    document.querySelectorAll('[data-char]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.char === player.characterId));
    document.querySelectorAll('[data-loco]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.loco === player.locomotion && player.state !== 'victory'));
    document.querySelector('[data-act="victory"]').setAttribute('aria-pressed', player.state === 'victory');
    $('#cam').setAttribute('aria-pressed', chase);
    $('#slow').setAttribute('aria-pressed', slow);
  }
  player.on('statechange', sync);
  document.querySelectorAll('[data-loco]').forEach((b) => { b.onclick = () => { player.setLocomotion(b.dataset.loco); sync(); }; });
  // from idle, actions that only make sense while moving start a run first
  const act = (name) => {
    if (player.locomotion === 'idle' && name !== 'victory' && name !== 'jump') player.run();
    player[name]();
    sync();
  };
  document.querySelectorAll('[data-act]').forEach((b) => { b.onclick = () => act(b.dataset.act); });
  $('#cam').onclick = () => {
    chase = !chase;
    camera.position.set(...(chase ? [0, 2.5, -4.6] : [2.2, 1.55, 4.1]));
    controls.target.set(0, chase ? 1.1 : .95, chase ? 1 : 0);
    sync();
  };
  $('#slow').onclick = () => { slow = !slow; sync(); };
  const keys = { ArrowLeft: 'dodgeLeft', ArrowRight: 'dodgeRight', ArrowUp: 'jump', ' ': 'jump', ArrowDown: 'slide' };
  addEventListener('keydown', (e) => { if (keys[e.key]) { e.preventDefault(); act(keys[e.key]); } });
  sync();

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = view;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < .8 ? 34 : 32;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(view);
  resize();

  const clock = new THREE.Clock();
  let ground = 0, frames = 0, since = 0;
  const follow = new THREE.Vector3();
  renderer.setAnimationLoop(() => {
    const raw = clock.getDelta();
    const dt = Math.min(raw, .05) * (slow ? .25 : 1);
    player.update(dt);
    const moving = !['idle', 'victory'].includes(player.state);
    const target = moving ? (player.anim.info[player.locomotion]?.speed ?? 0) : 0;
    ground += (target - ground) * Math.min(1, dt * 6);
    stripes.position.z = ((stripes.position.z - ground * dt) % 2);
    // camera and light follow lane changes
    const dx = (player.body.position.x - follow.x) * Math.min(1, dt * 8);
    follow.x += dx;
    camera.position.x += dx;
    controls.target.x += dx;
    key.position.x = 2.5 + follow.x;
    key.target.position.x = follow.x;
    controls.update();
    renderer.render(scene, camera);
    frames++; since += raw;
    if (since > .5) {
      $('#info').innerHTML = `${player.state}<br>${Math.round(frames / since)} fps · ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris`;
      frames = 0; since = 0;
    }
  });
  window.indiarun = { player, camera, controls };
}

main().catch((err) => {
  console.error(err);
  const el = $('#load') || view.appendChild(document.createElement('div'));
  el.id = 'load';
  el.textContent = `Could not start the preview: ${err.message}. If you opened preview/index.html directly, serve the project folder over HTTP or use indiarun-preview.html.`;
});
