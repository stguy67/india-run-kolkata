import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';

// Floating dust and pollution motes around the camera. Points wrap around the
// camera so the haze always surrounds you without spawning new geometry.

export function createDust(scene, count) {
  const rng = mulberry32(4242);
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    data[i * 3] = (rng() - 0.5) * 50;
    data[i * 3 + 1] = rng() * 12;
    data[i * 3 + 2] = (rng() - 0.5) * 50;
  }

  const attr = new THREE.BufferAttribute(data, 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', attr);

  const mat = new THREE.PointsMaterial({
    color: '#fff1d2',
    size: 0.05,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  const wrap = (v, c, h) => {
    let d = v - c;
    d = ((d + h) % (2 * h) + 2 * h) % (2 * h) - h;
    return c + d;
  };

  return {
    update(cam) {
      for (let i = 0; i < count; i++) {
        data[i * 3] = wrap(data[i * 3], cam.x, 25);
        data[i * 3 + 1] = wrap(data[i * 3 + 1], 6, 6);
        data[i * 3 + 2] = wrap(data[i * 3 + 2], cam.z, 25);
      }
      attr.needsUpdate = true;
    },
  };
}
