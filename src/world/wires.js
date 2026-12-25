import * as THREE from 'three';
import { SEG_LEN } from '../core/constants.js';
import { memo } from '../assets/cache.js';
import { assemble, boxGeo, cylGeo } from '../assets/geometry.js';
import { concreteMat, steelMat, lineMat, festoonMat } from '../assets/materials.js';

// Overhead infrastructure: concrete utility poles with crossarms and insulators,
// sagging cables along the footpaths and across the road, and occasional festoon
// lights strung between street lamps.

const pole = () =>
  memo('proto:pole', () =>
    assemble([
      { geo: cylGeo(0.16, 9, 8, 0, 4.5, 0), mat: concreteMat() },
      { geo: boxGeo(2.0, 0.12, 0.12, 0, 8.0, 0), mat: concreteMat() },
      { geo: cylGeo(0.06, 0.4, 6, 0.8, 8.3, 0), mat: steelMat() },
      { geo: cylGeo(0.06, 0.4, 6, -0.8, 8.3, 0), mat: steelMat() },
    ], { shared: true }));

// A cable as a parabolic sag between two points. Geometry is per block, so it is disposed later.
function sagCurve(a, b, sag, n = 16) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(new THREE.Vector3(
      a.x + (b.x - a.x) * t,
      a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t),
      a.z + (b.z - a.z) * t,
    ));
  }
  return pts;
}

function cable(a, b, sag) {
  const geo = new THREE.BufferGeometry().setFromPoints(sagCurve(a, b, sag));
  return new THREE.Line(geo, lineMat());
}

function festoon(a, b, sag) {
  const pts = sagCurve(a, b, sag, 24);
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  return new THREE.Points(geo, festoonMat());
}

export function addWires(parent, rng) {
  for (const s of [-1, 1]) {
    for (const z of [0, SEG_LEN / 2]) {
      const p = pole().clone();
      p.position.set(s * 7.6, 0, z);
      parent.add(p);
    }
    // cable run along the footpath edge
    parent.add(cable(
      new THREE.Vector3(s * 7.6, 8.1, 0),
      new THREE.Vector3(s * 7.6, 8.1, SEG_LEN),
      0.4,
    ));
  }

  // cables strung across the road, always attached at a pole position
  const crossings = rng() < 0.5 ? 1 : 2;
  for (let i = 0; i < crossings; i++) {
    const z = rng() < 0.5 ? 0 : SEG_LEN / 2;
    parent.add(cable(
      new THREE.Vector3(-7.6, 8.1, z),
      new THREE.Vector3(7.6, 8.1, z),
      0.8,
    ));
  }

  // festoon lights between the two lamp heads at z = 12
  if (rng() < 0.4) {
    parent.add(festoon(
      new THREE.Vector3(-4.0, 6.5, 12),
      new THREE.Vector3(4.0, 6.5, 12),
      0.9,
    ));
  }
}
