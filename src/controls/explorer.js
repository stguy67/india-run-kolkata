import * as THREE from 'three';

// Free camera for exploring the street. Drag or touch to look around. Pinch or
// scroll to move forward and back. Keys and on-screen buttons walk, strafe and
// cruise. Movement is clamped to the street between the footpaths.

const WALK = 9;
const RUN = 18;
const CRUISE = 7.5;
const LOOK = 0.0042;
const MAX_X = 7.4;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Explorer {
  constructor(camera, dom) {
    this.camera = camera;
    this.dom = dom;
    camera.rotation.order = 'YXZ';

    this.pos = new THREE.Vector3(0, 2.4, 8);
    this.yaw = 0;
    this.pitch = -0.12;
    this.cruise = false;

    this.keys = new Set();
    this.holds = new Set();
    this.pointers = new Map();
    this.lastPinch = 0;

    this.bind();
    this.apply();
  }

  bind() {
    const d = this.dom;

    d.addEventListener('pointerdown', (e) => {
      d.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.lastPinch = 0;
    });

    d.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;

      if (this.pointers.size === 1) {
        this.yaw -= dx * LOOK;
        this.pitch = clamp(this.pitch + dy * LOOK * 0.8, -1.25, 0.6);
      } else if (this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.lastPinch) this.dolly((dist - this.lastPinch) * 0.08);
        this.lastPinch = dist;
      }
    });

    const release = (e) => {
      this.pointers.delete(e.pointerId);
      this.lastPinch = 0;
    };
    d.addEventListener('pointerup', release);
    d.addEventListener('pointercancel', release);

    d.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.dolly(-e.deltaY * 0.02);
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (k === 'c' && !e.repeat) this.toggleCruise();
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    document.querySelectorAll('[data-hold]').forEach((btn) => {
      const name = btn.dataset.hold;
      const on = (e) => {
        e.preventDefault();
        this.holds.add(name);
      };
      const off = () => this.holds.delete(name);
      btn.addEventListener('pointerdown', on);
      btn.addEventListener('pointerup', off);
      btn.addEventListener('pointercancel', off);
      btn.addEventListener('pointerleave', off);
    });

    const cruiseBtn = document.getElementById('cruise');
    cruiseBtn?.addEventListener('click', () => this.toggleCruise());

    document.getElementById('reset')?.addEventListener('click', () => {
      this.pos.set(0, 2.4, 8);
      this.yaw = 0;
      this.pitch = -0.12;
      this.setCruise(false);
    });
  }

  toggleCruise() {
    this.setCruise(!this.cruise);
  }

  setCruise(on) {
    this.cruise = on;
    document.getElementById('cruise')?.setAttribute('aria-pressed', String(on));
  }

  forward() {
    return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  right() {
    return new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  dolly(amount) {
    this.pos.addScaledVector(this.forward(), amount);
  }

  update(dt) {
    const k = this.keys;
    const h = this.holds;
    const speed = this.cruise ? CRUISE : k.has('shift') ? RUN : WALK;

    let fwd = 0;
    let strafe = 0;
    let lift = 0;
    let turn = 0;
    if (k.has('w') || k.has('arrowup') || h.has('fwd')) fwd += 1;
    if (k.has('s') || k.has('arrowdown') || h.has('back')) fwd -= 1;
    if (k.has('d')) strafe += 1;
    if (k.has('a')) strafe -= 1;
    if (k.has('e')) lift += 1;
    if (k.has('q')) lift -= 1;
    if (k.has('arrowleft')) turn += 1;
    if (k.has('arrowright')) turn -= 1;
    if (this.cruise && fwd === 0) fwd = 1;

    this.yaw += turn * 1.6 * dt;
    this.pos.addScaledVector(this.forward(), fwd * speed * dt);
    this.pos.addScaledVector(this.right(), strafe * speed * dt);
    this.pos.y = clamp(this.pos.y + lift * speed * 0.6 * dt, 1.1, 45);
    this.pos.x = clamp(this.pos.x, -MAX_X, MAX_X);

    this.apply();
  }

  apply() {
    this.camera.position.copy(this.pos);
    this.camera.rotation.x = this.pitch;
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.z = 0;
  }
}
