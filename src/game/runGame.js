import * as THREE from 'three';
import { RUN } from './config.js';

// The run: the runner moves toward -Z, the city streams past, and the camera follows.
// The character is authored facing +Z, so it is turned 180 degrees in main.js.
// Its lane offsets live on player.body, which is local to the rotated group.

export class RunGame {
  constructor({ player, camera, obstacles, onHud, onOver }) {
    this.player = player;
    this.camera = camera;
    this.obstacles = obstacles;
    this.onHud = onHud;
    this.onOver = onOver;
    this.state = 'idle';            // idle | running | over
    this._box = new THREE.Box3();
    this._v = new THREE.Vector3();
    this._hudKey = '';
    this.z = 0;
    this.speed = 0;
    this.lives = RUN.lives;
    this.distance = 0;
  }

  start(seed) {
    this.state = 'running';
    this.z = 0;
    this.speed = RUN.startSpeed;
    this.lives = RUN.lives;
    this.distance = 0;
    this.obstacles.reset(seed);
    this.player.setLocomotion('run');
    this._emitHud();
  }

  update(dt) {
    const p = this.player;
    if (this.state === 'running') {
      this.speed = Math.min(RUN.maxSpeed, this.speed + RUN.accel * dt);
      this.z -= this.speed * dt;
      this.distance = -this.z;
      this.obstacles.update(this.z);
      const want = this.speed >= RUN.sprintAt ? 'sprint' : 'run';
      if (p.locomotion !== want) p.setLocomotion(want);
      p.setSpeed(this.speed);
    }

    p.position.z = this.z;
    p.update(dt);
    p.updateMatrixWorld(true);
    if (this.state === 'running') this._collide();

    // camera: behind and above the runner, drifting sideways with the lane
    const laneX = p.body.getWorldPosition(this._v).x;
    this.camera.position.set(laneX * 0.5, 3.0, this.z + 6.5);
    this.camera.lookAt(laneX * 0.3, 1.3, this.z - 5);
    this._emitHud();
  }

  _collide() {
    const p = this.player;
    const box = p.getHitbox(this._box).applyMatrix4(p.matrixWorld);
    for (const o of this.obstacles.hits(box)) {
      o.hit = true;
      this.lives -= 1;
      this.speed = Math.max(RUN.minSpeedAfterHit, this.speed * RUN.hitSlowdown);
      p.stumble();
      if (this.lives <= 0) {
        this._over();
        return;
      }
    }
  }

  _over() {
    this.state = 'over';
    this.speed = 0;
    this.player.idle();
    this.onOver?.(Math.floor(this.distance));
  }

  _emitHud() {
    const key = `${Math.floor(this.distance)}|${this.lives}|${Math.round(this.speed * 10)}`;
    if (key === this._hudKey) return;
    this._hudKey = key;
    this.onHud?.({ distance: Math.floor(this.distance), lives: this.lives, speed: this.speed });
  }
}
