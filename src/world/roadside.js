import * as THREE from 'three';
import { SEG_LEN } from '../core/constants.js';
import { mulberry32 } from '../core/rng.js';
import { memo } from '../assets/cache.js';
import { assemble, boxGeo, cylGeo, wheelGeo } from '../assets/geometry.js';
import {
  woodMat, steelMat, glassMat, paintMat, darkMat, awningMat, fruitMat,
} from '../assets/materials.js';

// Footpath street life: a chai stall, fruit carts and cloth-tarp vendors.
// Stalls are prototypes with a few colour variants, cloned into each block.

const FRUIT = ['#f08a24', '#6fae3a', '#c4322b'];
const TARPS = ['#3c7f9a', '#a85a2a', '#5b8c3a'];
const CANOPY = [['#2f5f8a', '#f1ecdc'], ['#b5382b', '#f3e6c8'], ['#2f6b52', '#f3e6c8']];

const chaiProto = () =>
  memo('proto:chai', () => {
    const [a, b] = CANOPY[0];
    return assemble([
      { geo: boxGeo(1.8, 0.9, 0.9, 0, 0.45, 0), mat: woodMat() },
      { geo: boxGeo(1.9, 0.05, 1.0, 0, 0.92, 0), mat: steelMat() },
      { geo: cylGeo(0.22, 0.4, 10, 0.3, 1.2, 0), mat: steelMat() },
      { geo: cylGeo(0.12, 0.3, 8, -0.5, 1.07, 0.2), mat: glassMat('#cfe0d6') },
      { geo: cylGeo(0.12, 0.3, 8, -0.2, 1.07, 0.2), mat: glassMat('#cfe0d6') },
      { geo: boxGeo(0.05, 0.35, 0.9, 0, 1.8, 0.9), mat: paintMat('#f4e7c8') },
      { geo: boxGeo(2.2, 0.04, 1.6, 0, 2.2, 0), mat: awningMat(a, b) },
      { geo: cylGeo(0.04, 2.2, 6, -1.0, 1.1, 0.7), mat: darkMat() },
      { geo: cylGeo(0.04, 2.2, 6, 1.0, 1.1, 0.7), mat: darkMat() },
      { geo: cylGeo(0.04, 2.2, 6, -1.0, 1.1, -0.7), mat: darkMat() },
      { geo: cylGeo(0.04, 2.2, 6, 1.0, 1.1, -0.7), mat: darkMat() },
    ], { shared: true });
  });

const fruitProto = (v) =>
  memo(`proto:fruit:${v}`, () => {
    const rng = mulberry32(900 + v);
    const [a, b] = CANOPY[v % CANOPY.length];
    const parts = [
      { geo: boxGeo(1.4, 0.8, 2.1, 0, 0.5, 0), mat: woodMat() },
      { geo: wheelGeo(0.22, 0.08, 0.78, 0.22, 0.6), mat: darkMat() },
      { geo: wheelGeo(0.22, 0.08, -0.78, 0.22, 0.6), mat: darkMat() },
      { geo: cylGeo(0.03, 2.0, 6, 0.55, 1.0, -0.7), mat: steelMat() },
      { geo: cylGeo(0.03, 2.0, 6, -0.55, 1.0, -0.7), mat: steelMat() },
      { geo: new THREE.ConeGeometry(1.3, 0.6, 8).translate(0, 2.3, 0), mat: awningMat(a, b) },
    ];
    for (let i = 0; i < 12; i++) {
      parts.push({
        geo: new THREE.SphereGeometry(0.16, 8, 6).translate(
          (rng() - 0.5) * 0.9, 1.05 + rng() * 0.12, (rng() - 0.5) * 1.6,
        ),
        mat: fruitMat(FRUIT[v]),
      });
    }
    return assemble(parts, { shared: true });
  });

const tarpProto = (v) =>
  memo(`proto:tarp:${v}`, () => {
    const rng = mulberry32(1300 + v);
    const parts = [
      { geo: boxGeo(1.9, 0.03, 1.3, 0, 0.015, 0), mat: paintMat(TARPS[v]) },
    ];
    for (let i = 0; i < 6; i++) {
      parts.push({
        geo: boxGeo(0.4, 0.3, 0.4, (rng() - 0.5) * 1.4, 0.18, (rng() - 0.5) * 0.9),
        mat: woodMat(),
      });
    }
    for (let i = 0; i < 5; i++) {
      parts.push({
        geo: new THREE.SphereGeometry(0.14, 7, 5).translate(
          (rng() - 0.5) * 1.5, 0.45, (rng() - 0.5) * 1.0,
        ),
        mat: fruitMat(v === 2 ? '#5b8c3a' : '#e2b13a'),
      });
    }
    return assemble(parts, { shared: true });
  });

export function addStalls(parent, s, rng) {
  if (rng() > 0.55) return;
  const z = 4 + rng() * (SEG_LEN - 8);
  const roll = rng();
  let proto;
  if (roll < 0.34) proto = chaiProto();
  else if (roll < 0.67) proto = fruitProto(Math.floor(rng() * FRUIT.length));
  else proto = tarpProto(Math.floor(rng() * TARPS.length));

  const stall = proto.clone();
  stall.position.set(s * 6.55, 0, z);
  stall.rotation.y = Math.PI / 2; // long axis runs along the footpath
  parent.add(stall);
}
