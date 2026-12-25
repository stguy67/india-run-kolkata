import * as THREE from 'three';
import { CHARACTERS } from '../character/index.js';
import { lightCharacter } from './environment.js';

// Pre-run screen. One character is shown on a turntable (drag to turn, or let it spin).
// Both characters are loaded once here, and their cards show a snapshot of each.
// Cards are DOM buttons. The canvas behind them handles the drag.

export class CharacterSelect {
  constructor({ renderer, player, env, onStart, onExplore }) {
    this.renderer = renderer;
    this.player = player;
    this.env = env;
    this.onStart = onStart;
    this.onExplore = onExplore;
    this.ids = Object.keys(CHARACTERS);
    this.selected = this.ids[0];
    this.active = false;
    this.yaw = 0;
    this.drag = null;
    this.snapped = new Set();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#2a3045');
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.5;
    this.scene.fog = new THREE.Fog('#2a3045', 9, 22);

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
    this.camera.position.set(0, 1.35, 5.2);
    this.camera.lookAt(0, 0.95, 0);

    const key = new THREE.DirectionalLight('#ffedd5', 2.6);
    key.position.set(2.5, 4, 2.5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
    key.shadow.normalBias = 0.02;
    const rim = new THREE.DirectionalLight('#8fb0ff', 1.8);
    rim.position.set(-3, 2.5, -3);
    this.scene.add(key, key.target, rim);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(4, 48),
      new THREE.MeshStandardMaterial({ color: '#434a63', roughness: 0.95 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    this.el = document.getElementById('select');
    this.thumbCanvas = document.createElement('canvas');
    this.cards = {};
    const wrap = this.el.querySelector('.cards');
    for (const id of this.ids) {
      const def = CHARACTERS[id];
      const card = document.createElement('button');
      card.className = 'card';
      card.dataset.id = id;
      card.setAttribute('aria-pressed', 'false');
      card.innerHTML = `<img alt="${def.name} preview"><b>${def.name}</b><small>${def.outfit}</small>`;
      card.addEventListener('click', () => this.pick(id));
      wrap.appendChild(card);
      this.cards[id] = card;
    }
    document.getElementById('btnStart').addEventListener('click', () => this.onStart(this.selected));
    document.getElementById('btnExplore').addEventListener('click', () => this.onExplore());

    const canvas = renderer.domElement;
    canvas.addEventListener('pointerdown', (e) => {
      if (this.active) this.drag = { id: e.pointerId, x: e.clientX };
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.drag || e.pointerId !== this.drag.id) return;
      this.yaw += (e.clientX - this.drag.x) * 0.012;
      this.drag.x = e.clientX;
    });
    const end = () => { this.drag = null; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  /** Load both characters (cached after the first time), then show the selection. */
  async open(status) {
    this.active = true;
    this.el.hidden = false;
    this.scene.add(this.player);
    this.player.rotation.y = 0;
    this.player.position.set(0, 0, 0);
    this.player.reset();
    this.resize(window.innerWidth, window.innerHeight);

    for (const id of this.ids) {
      status?.(`Loading ${CHARACTERS[id].name}…`);
      await this.player.setCharacter(id);
      lightCharacter(this.player, this.env);
      if (!this.snapped.has(id)) {
        this.snapped.add(id);
        this._snapshot(id);
      }
    }
    await this.player.setCharacter(this.selected);
    status?.('');
    this._markSelected();
  }

  close() {
    this.active = false;
    this.drag = null;
    this.el.hidden = true;
  }

  async pick(id) {
    if (id === this.selected) return;
    this.selected = id;
    this._markSelected();
    await this.player.setCharacter(id);
    lightCharacter(this.player, this.env);
  }

  update(dt) {
    if (!this.active) return;
    if (!this.drag) this.yaw += dt * 0.35;          // slow spin when nobody is turning it
    this.player.rotation.y = this.yaw;
    this.player.update(dt);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _markSelected() {
    for (const id of this.ids) this.cards[id].setAttribute('aria-pressed', String(id === this.selected));
  }

  /** Render the character now and copy the centre column into its card. */
  _snapshot(id) {
    const saved = this.yaw;
    this.yaw = 0;
    this.player.rotation.y = 0;
    this.render();
    const src = this.renderer.domElement;
    const h = src.height * 0.85;
    const w = h * 0.75;
    const c = this.thumbCanvas;
    c.width = 240;
    c.height = 320;
    c.getContext('2d').drawImage(src, (src.width - w) / 2, (src.height - h) / 2, w, h, 0, 0, c.width, c.height);
    this.cards[id].querySelector('img').src = c.toDataURL('image/jpeg', 0.85);
    this.yaw = saved;
  }
}
