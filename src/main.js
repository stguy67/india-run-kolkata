import * as THREE from 'three';
import { Explorer } from './controls/explorer.js';
import { CityStreamer } from './world/streamer.js';
import { createDust } from './world/dust.js';

// Entry point: renderer, lighting, the streamed city and the camera.
// Warm late-afternoon sun, hazy atmosphere and tone-mapping give the Kolkata light.

const SUN_OFFSET = new THREE.Vector3(-45, 60, 30);

async function boot() {
  const canvas = document.getElementById('scene');
  const loading = document.getElementById('loading');

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch {
    loading.textContent = 'WebGL is not available in this browser.';
    return;
  }

  // Shop signs are painted with Bengali text, so the font must be ready first.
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

  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  const clock = new THREE.Clock();
  const target = new THREE.Vector3();
  let booted = false;

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    explorer.update(dt);
    city.update(camera.position.z, t);
    dust.update(camera.position);

    // Sun and shadow frustum follow the camera so shadows stay sharp near the viewer.
    target.set(camera.position.x, 0, camera.position.z);
    sun.target.position.copy(target);
    sun.position.copy(target).add(SUN_OFFSET);
    ground.position.x = camera.position.x;
    ground.position.z = camera.position.z;

    renderer.render(scene, camera);

    if (!booted) {
      booted = true;
      loading.style.opacity = '0';
      setTimeout(() => loading.remove(), 700);
    }
  });
}

boot();
