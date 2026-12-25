import * as THREE from 'three';
import { SEG_LEN, ROAD_HALF } from '../core/constants.js';
import { memo } from '../assets/cache.js';
import { assemble, boxGeo, cylGeo } from '../assets/geometry.js';
import { roadMat, paintMat, steelMat, puddleMat } from '../assets/materials.js';

// Asphalt carriageway with three lanes, lane markings (in the texture),
// occasional zebra crossings, manhole covers and wet puddles.

const roadGeometry = () =>
  memo('geo:road', () => {
    const g = new THREE.PlaneGeometry(ROAD_HALF * 2, SEG_LEN);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, SEG_LEN / 2);
    return g;
  });

export function addRoad(parent, rng) {
  const road = new THREE.Mesh(roadGeometry(), roadMat());
  road.receiveShadow = true;
  parent.add(road);

  if (rng() < 0.35) {
    const z = 6 + rng() * (SEG_LEN - 12);
    const bars = [];
    for (let x = -4.4; x <= 4.4; x += 1.1) {
      bars.push({ geo: boxGeo(0.55, 0.02, 3.2, x, 0.012, z), mat: paintMat('#ece8de') });
    }
    parent.add(assemble(bars));
  }

  if (rng() < 0.5) {
    const m = new THREE.Mesh(
      memo('geo:manhole', () => cylGeo(0.42, 0.025, 16)),
      steelMat(),
    );
    m.position.set((rng() - 0.5) * 6, 0.013, rng() * SEG_LEN);
    m.receiveShadow = true;
    parent.add(m);
  }

  if (rng() < 0.45) {
    const p = new THREE.Mesh(
      memo('geo:puddle', () => new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2)),
      puddleMat(),
    );
    p.scale.set(0.8 + rng() * 1.5, 1, 0.6 + rng() * 1.2);
    p.position.set((rng() - 0.5) * 6, 0.004, rng() * SEG_LEN);
    p.receiveShadow = true;
    parent.add(p);
  }
}
