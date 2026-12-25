import * as THREE from 'three';
import { mulberry32, pick } from '../core/rng.js';
import { LANE_X } from '../core/constants.js';
import { memo } from '../assets/cache.js';
import { assemble, boxGeo } from '../assets/geometry.js';
import { paintMat, woodMat, steelMat } from '../assets/materials.js';
import { RUN } from './config.js';

// Obstacles sit in the three lanes. Each type asks for a different answer:
//   crate    full-height block      -> change lane
//   barrier  knee-high bar          -> jump over it
//   bar      overhead board         -> slide under it
// Rows always leave at least one lane open, so every row can be passed.

const TYPES = {
  crate: {
    halfX: 0.9, y0: 0, y1: 1.5, halfZ: 0.7,
    build: () => memo('obs:crate', () => assemble([
      { geo: boxGeo(1.8, 1.5, 1.4, 0, 0.75, 0), mat: woodMat() },
    ], { shared: true })).clone(),
  },
  barrier: {
    halfX: 1.2, y0: 0, y1: 0.8, halfZ: 0.25,
    build: () => memo('obs:barrier', () => assemble([
      { geo: boxGeo(2.4, 0.8, 0.5, 0, 0.4, 0), mat: paintMat('#c8382b') },
      { geo: boxGeo(2.42, 0.12, 0.52, 0, 0.6, 0), mat: paintMat('#ece8de') },
    ], { shared: true })).clone(),
  },
  bar: {
    halfX: 1.1, y0: 1.25, y1: 1.75, halfZ: 0.25,
    build: () => memo('obs:bar', () => assemble([
      { geo: boxGeo(2.2, 0.5, 0.14, 0, 1.5, 0), mat: paintMat('#e0a526') },
      { geo: boxGeo(0.12, 1.25, 0.12, -1.05, 0.625, 0), mat: steelMat() },
      { geo: boxGeo(0.12, 1.25, 0.12, 1.05, 0.625, 0), mat: steelMat() },
    ], { shared: true })).clone(),
  },
};

export class Obstacles {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.rng = mulberry32(1);
    this.nextZ = RUN.spawnStart;
  }

  reset(seed) {
    for (const o of this.items) this.scene.remove(o.obj);
    this.items.length = 0;
    this.rng = mulberry32(seed);
    this.nextZ = RUN.spawnStart;
  }

  /** Spawn rows ahead of the runner and remove ones that have passed behind. */
  update(runnerZ) {
    while (this.nextZ > runnerZ - RUN.spawnAhead) {
      this._row(this.nextZ);
      this.nextZ -= RUN.rowSpacing[0] + this.rng() * (RUN.rowSpacing[1] - RUN.rowSpacing[0]);
    }
    for (let i = this.items.length - 1; i >= 0; i--) {
      const o = this.items[i];
      if (o.box.min.z > runnerZ + 20) {
        this.scene.remove(o.obj);
        this.items.splice(i, 1);
      }
    }
  }

  _row(z) {
    if (this.rng() < 0.2) return;                          // breathing room
    const open = Math.floor(this.rng() * 3);
    for (let lane = 0; lane < 3; lane++) {
      if (lane === open || this.rng() > 0.7) continue;
      this._add(pick(this.rng, Object.keys(TYPES)), lane, z);
    }
  }

  _add(type, lane, z) {
    const def = TYPES[type];
    const x = LANE_X[lane];
    const obj = def.build();
    obj.position.set(x, 0, z);
    this.scene.add(obj);
    const box = new THREE.Box3(
      new THREE.Vector3(x - def.halfX, def.y0, z - def.halfZ),
      new THREE.Vector3(x + def.halfX, def.y1, z + def.halfZ),
    );
    this.items.push({ obj, type, box, hit: false });
  }

  /** Returns obstacles that touch `box` (world space) and have not been hit yet. */
  hits(box) {
    const out = [];
    for (const o of this.items) if (!o.hit && o.box.intersectsBox(box)) out.push(o);
    return out;
  }
}
