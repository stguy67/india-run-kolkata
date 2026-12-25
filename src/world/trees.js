import * as THREE from 'three';
import { SEG_LEN } from '../core/constants.js';
import { mulberry32 } from '../core/rng.js';
import { memo } from '../assets/cache.js';
import { assemble, cylGeo } from '../assets/geometry.js';
import { barkMat, leafMat, fruitMat } from '../assets/materials.js';

// Street trees on the footpath: neem (dense dark canopy) and gulmohar
// (flame tree, wide canopy with red flowers). Prototypes are built once and cloned.

// Deterministic per-coordinate lumpiness: duplicated vertices get the same offset,
// so the canopy does not tear.
function hash3(x, y, z) {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

function lumpy(geo, amount) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const f = 1 + amount * (hash3(x, y, z) - 0.5);
    p.setXYZ(i, x * f, y * f, z * f);
  }
  p.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function neemProto() {
  return memo('proto:tree:neem', () => {
    const canopy = lumpy(new THREE.IcosahedronGeometry(1.7, 1), 0.35).translate(0, 3.6, 0);
    return assemble([
      { geo: cylGeo(0.2, 2.6, 7, 0, 1.3, 0), mat: barkMat() },
      { geo: canopy, mat: leafMat('#3d6330') },
    ], { shared: true });
  });
}

function gulmoharProto() {
  return memo('proto:tree:gulmohar', () => {
    const rng = mulberry32(55);
    const canopy = lumpy(new THREE.IcosahedronGeometry(2.0, 1), 0.3);
    canopy.scale(1.25, 0.9, 1.1);
    canopy.translate(0, 3.9, 0);
    const parts = [
      { geo: cylGeo(0.24, 3.0, 7, 0, 1.5, 0), mat: barkMat() },
      { geo: canopy, mat: leafMat('#4f7d36') },
    ];
    for (let i = 0; i < 16; i++) {
      const f = new THREE.IcosahedronGeometry(0.28, 0).translate(
        (rng() - 0.5) * 3.4, 4.6 + rng() * 1.2, (rng() - 0.5) * 3.0,
      );
      parts.push({ geo: f, mat: fruitMat('#d9472b') });
    }
    return assemble(parts, { shared: true });
  });
}

export function addTrees(parent, s, rng) {
  for (let z = 3 + rng() * 4; z < SEG_LEN; z += 13 + rng() * 7) {
    if (rng() < 0.2) continue;
    const proto = rng() < 0.55 ? neemProto() : gulmoharProto();
    const tree = proto.clone();
    tree.position.set(s * 6.7, 0, z);
    tree.rotation.y = rng() * Math.PI * 2;
    tree.scale.setScalar(0.85 + rng() * 0.35);
    parent.add(tree);
  }
}
