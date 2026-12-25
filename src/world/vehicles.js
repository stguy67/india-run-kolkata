import { SEG_LEN, LANE_X, LANE_DIR } from '../core/constants.js';
import { pick } from '../core/rng.js';
import { memo } from '../assets/cache.js';
import { assemble, boxGeo, wheelGeo } from '../assets/geometry.js';
import {
  paintMat, glassMat, wheelMat, skinMat, darkMat,
} from '../assets/materials.js';

// Kolkata traffic: Ambassador-style yellow taxis, yellow-and-green auto-rickshaws,
// cream-and-green buses, scooters and motorcycles. Each model is a prototype built
// from parts. Parts are grouped by kind so colour can change per instance.

const PARTS = {
  taxi: () => [
    { kind: 'body', geo: boxGeo(1.75, 0.7, 4.3, 0, 0.7, 0) },
    { kind: 'body', geo: boxGeo(1.55, 0.68, 2.1, 0, 1.4, -0.25) },
    { kind: 'accent', geo: boxGeo(0.45, 0.12, 0.4, 0, 1.85, -0.25) },
    { kind: 'glass', geo: boxGeo(1.5, 0.52, 0.05, 0, 1.42, 0.8) },
    { kind: 'glass', geo: boxGeo(0.05, 0.48, 1.8, 0.78, 1.42, -0.25) },
    { kind: 'glass', geo: boxGeo(0.05, 0.48, 1.8, -0.78, 1.42, -0.25) },
    { kind: 'dark', geo: boxGeo(1.7, 0.12, 0.25, 0, 0.5, 2.2) },
    { kind: 'dark', geo: boxGeo(1.7, 0.12, 0.25, 0, 0.5, -2.2) },
    { kind: 'wheel', geo: wheelGeo(0.33, 0.24, 0.85, 0.33, 1.4) },
    { kind: 'wheel', geo: wheelGeo(0.33, 0.24, -0.85, 0.33, 1.4) },
    { kind: 'wheel', geo: wheelGeo(0.33, 0.24, 0.85, 0.33, -1.4) },
    { kind: 'wheel', geo: wheelGeo(0.33, 0.24, -0.85, 0.33, -1.4) },
  ],
  auto: () => [
    { kind: 'body', geo: boxGeo(1.2, 0.85, 1.9, 0, 0.6, -0.5) },
    { kind: 'body', geo: boxGeo(0.9, 0.5, 0.9, 0, 0.45, 1.0) },
    { kind: 'accent', geo: boxGeo(1.3, 0.08, 2.2, 0, 1.5, -0.2) },
    { kind: 'dark', geo: boxGeo(0.06, 1.0, 0.06, 0.6, 1.0, -1.2) },
    { kind: 'dark', geo: boxGeo(0.06, 1.0, 0.06, -0.6, 1.0, -1.2) },
    { kind: 'dark', geo: boxGeo(0.06, 1.0, 0.06, 0.6, 1.0, 0.6) },
    { kind: 'dark', geo: boxGeo(0.06, 1.0, 0.06, -0.6, 1.0, 0.6) },
    { kind: 'glass', geo: boxGeo(0.95, 0.4, 0.04, 0, 1.0, 0.55) },
    { kind: 'dark', geo: boxGeo(0.8, 0.05, 0.05, 0, 0.95, 1.35) },
    { kind: 'dark', geo: boxGeo(0.05, 0.45, 0.05, 0, 0.75, 1.3) },
    { kind: 'wheel', geo: wheelGeo(0.28, 0.16, 0, 0.28, 1.45) },
    { kind: 'wheel', geo: wheelGeo(0.28, 0.16, 0.55, 0.28, -0.95) },
    { kind: 'wheel', geo: wheelGeo(0.28, 0.16, -0.55, 0.28, -0.95) },
  ],
  bus: () => [
    { kind: 'body', geo: boxGeo(2.6, 2.6, 9.0, 0, 1.7, 0) },
    { kind: 'accent', geo: boxGeo(2.63, 0.55, 9.03, 0, 1.2, 0) },
    { kind: 'glass', geo: boxGeo(2.65, 0.9, 8.2, 0, 2.5, 0) },
    { kind: 'glass', geo: boxGeo(2.4, 1.6, 0.04, 0, 1.9, 4.52) },
    { kind: 'dark', geo: boxGeo(2.6, 0.3, 0.2, 0, 0.35, 4.55) },
    { kind: 'dark', geo: boxGeo(2.6, 0.3, 0.2, 0, 0.35, -4.55) },
    { kind: 'wheel', geo: wheelGeo(0.5, 0.35, 1.1, 0.5, 2.9) },
    { kind: 'wheel', geo: wheelGeo(0.5, 0.35, -1.1, 0.5, 2.9) },
    { kind: 'wheel', geo: wheelGeo(0.5, 0.35, 1.1, 0.5, -2.6) },
    { kind: 'wheel', geo: wheelGeo(0.5, 0.35, -1.1, 0.5, -2.6) },
    { kind: 'wheel', geo: wheelGeo(0.5, 0.35, 1.1, 0.5, -3.3) },
    { kind: 'wheel', geo: wheelGeo(0.5, 0.35, -1.1, 0.5, -3.3) },
  ],
  scooter: () => [
    { kind: 'body', geo: boxGeo(0.45, 0.35, 1.0, 0, 0.5, -0.1) },
    { kind: 'body', geo: boxGeo(0.3, 0.5, 0.25, 0, 0.7, 0.55) },
    { kind: 'dark', geo: boxGeo(0.4, 0.1, 0.55, 0, 0.87, -0.45) },
    { kind: 'dark', geo: boxGeo(0.06, 0.55, 0.06, 0, 1.0, 0.45) },
    { kind: 'dark', geo: boxGeo(0.6, 0.06, 0.06, 0, 1.28, 0.45) },
    { kind: 'accent', geo: boxGeo(0.42, 0.6, 0.3, 0, 1.3, -0.35) },
    { kind: 'skin', geo: boxGeo(0.2, 0.22, 0.2, 0, 1.75, -0.35) },
    { kind: 'wheel', geo: wheelGeo(0.28, 0.14, 0, 0.28, 0.65) },
    { kind: 'wheel', geo: wheelGeo(0.28, 0.14, 0, 0.28, -0.6) },
  ],
  moto: () => [
    { kind: 'body', geo: boxGeo(0.3, 0.25, 0.7, 0, 0.85, 0.1) },
    { kind: 'dark', geo: boxGeo(0.35, 0.4, 0.5, 0, 0.45, -0.05) },
    { kind: 'dark', geo: boxGeo(0.35, 0.1, 0.5, 0, 0.85, -0.45) },
    { kind: 'dark', geo: boxGeo(0.08, 0.6, 0.08, 0, 0.6, 0.6) },
    { kind: 'dark', geo: boxGeo(0.6, 0.05, 0.05, 0, 1.15, 0.6) },
    { kind: 'accent', geo: boxGeo(0.42, 0.6, 0.28, 0, 1.3, -0.2) },
    { kind: 'skin', geo: boxGeo(0.2, 0.22, 0.2, 0, 1.72, -0.2) },
    { kind: 'wheel', geo: wheelGeo(0.3, 0.14, 0, 0.3, 0.7) },
    { kind: 'wheel', geo: wheelGeo(0.3, 0.14, 0, 0.3, -0.6) },
  ],
};

const WEIGHTS = [['taxi', 0.3], ['auto', 0.22], ['scooter', 0.25], ['moto', 0.13], ['bus', 0.1]];

const COLOURS = {
  taxi: { body: ['#f2c21b', '#eab80c'], accent: ['#151515'] },
  auto: { body: ['#f2c21b'], accent: ['#2f8f4e', '#1f7a46'] },
  bus: { body: ['#ece4cf', '#d9cfb4'], accent: ['#1f6b3a', '#b5262b'] },
  scooter: { body: ['#b5262b', '#2b5ea7', '#f2f2ef', '#2c2c2c', '#d9822b'], accent: ['#e8c15a', '#3a7d44', '#c9d4dd', '#7a4f9c'] },
  moto: { body: ['#2b2b2b', '#7c1d1d', '#e6e6e6', '#2c3e50'], accent: ['#d0a232', '#3e5f74', '#b44a2e'] },
};

function kindMaterial(kind, body, accent) {
  switch (kind) {
    case 'body': return paintMat(body);
    case 'accent': return paintMat(accent);
    case 'glass': return glassMat();
    case 'wheel': return wheelMat();
    case 'skin': return skinMat();
    default: return darkMat();
  }
}

function prototype(type, body, accent) {
  return memo(`veh:${type}:${body}:${accent}`, () =>
    assemble(
      PARTS[type]().map((p) => ({ geo: p.geo, mat: kindMaterial(p.kind, body, accent) })),
      { shared: true },
    ));
}

function pickType(rng) {
  let r = rng();
  for (const [type, w] of WEIGHTS) {
    if (r < w) return type;
    r -= w;
  }
  return 'taxi';
}

const wrap = (v, len) => ((v % len) + len) % len;

// Traffic is spawned per block and loops inside it. A global traffic system can replace this later.
export function addTraffic(parent, rng, animators) {
  for (let lane = 0; lane < 3; lane++) {
    const count = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < count; i++) {
      const type = pickType(rng);
      const { body, accent } = COLOURS[type];
      const proto = prototype(type, pick(rng, body), pick(rng, accent));
      const vehicle = proto.clone();

      const dir = LANE_DIR[lane];
      const speed = (type === 'bus' ? 2.2 : type === 'taxi' ? 4 : 5) * (0.6 + rng() * 0.8);
      const base = rng() * SEG_LEN;
      vehicle.position.set(LANE_X[lane] + (rng() - 0.5) * 0.5, 0, base);
      vehicle.rotation.y = dir > 0 ? 0 : Math.PI;
      parent.add(vehicle);

      animators.push((t) => {
        vehicle.position.z = wrap(base + dir * speed * t, SEG_LEN);
      });
    }
  }
}
