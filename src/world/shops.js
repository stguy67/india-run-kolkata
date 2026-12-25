import * as THREE from 'three';
import { BLDG_DEPTH } from '../core/constants.js';
import { pick } from '../core/rng.js';
import { boxUV, boxGeo } from '../assets/geometry.js';
import { awningMat, shutterMat, signMat, woodMat } from '../assets/materials.js';

// Ground-floor shops: fabric awning, roll-up shutter, painted signboard in Bengali and
// English, and a few crates stacked outside. Positions are local to the building group.

export const SHOP_SIGNS = [
  { bn: 'মিষ্টির দোকান', en: 'Kolkata Sweets', bg: '#a8322a', fg: '#fff1d0' },
  { bn: 'চায়ের দোকান', en: 'Tea Stall', bg: '#2f5f3e', fg: '#f6eed6' },
  { bn: 'ওষুধের দোকান', en: 'Medical Hall', bg: '#1f6f8b', fg: '#ffffff' },
  { bn: 'স্টেশনারি', en: 'Bengal Stationery', bg: '#d6a52a', fg: '#2a1d08' },
  { bn: 'সাইকেল মার্ট', en: 'Cycle Mart', bg: '#3d4f7a', fg: '#ffffff' },
  { bn: 'বিরিয়ানি ঘর', en: 'Biryani House', bg: '#7a1e2b', fg: '#ffe7b8' },
  { bn: 'মুদি দোকান', en: 'General Store', bg: '#e8dcc0', fg: '#3b2a1a' },
  { bn: 'এসটিডি ও ফোন', en: 'STD & Phone', bg: '#2c2c2c', fg: '#ffd54a' },
  { bn: 'ইলেকট্রিক্যাল', en: 'Electricals', bg: '#3f6b5f', fg: '#f3f0e6' },
  { bn: 'প্রিন্টিং প্রেস', en: 'Printing Press', bg: '#5a3f7a', fg: '#ffffff' },
  { bn: 'টেইলার্স', en: 'Tailors', bg: '#b5654a', fg: '#fff4e0' },
];

const AWNING_PALETTES = [
  ['#b5382b', '#f3e6c8'],
  ['#2f6b52', '#f3e6c8'],
  ['#1f5f8b', '#f7f2e4'],
  ['#e0a526', '#7b1e1e'],
];

const SHUTTER_COLORS = ['#3f6f5a', '#8a2f2a', '#2e4f73', '#6f6a5f'];

export function addShopfront(group, s, slot, rng) {
  const fx = -s * (BLDG_DEPTH / 2); // facade line in local coords; the road lies toward -s

  // Awning projects 1.5 m toward the road.
  const [a, b] = pick(rng, AWNING_PALETTES);
  const awning = new THREE.Mesh(boxUV(1.5, 0.1, slot * 0.9, 2.4), awningMat(a, b));
  awning.position.set(fx - s * 0.75, 2.6, 0);
  awning.castShadow = true;
  group.add(awning);

  // Roll-up shutter, flush with the facade.
  const shutter = new THREE.Mesh(
    boxGeo(0.08, 2.1, slot * 0.6),
    shutterMat(pick(rng, SHUTTER_COLORS)),
  );
  shutter.position.set(fx - s * 0.04, 1.05, 0);
  shutter.receiveShadow = true;
  group.add(shutter);

  // Signboard on the first-floor band, facing the road.
  const sig = pick(rng, SHOP_SIGNS);
  const w = Math.min(slot * 0.7, 3.4);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 3.2), signMat(sig));
  board.position.set(fx - s * 0.05, 3.5, 0);
  board.rotation.y = -s * Math.PI / 2;
  board.castShadow = false;
  group.add(board);

  // Crates outside the shutter.
  const crateCount = 1 + Math.floor(rng() * 2);
  for (let i = 0; i < crateCount; i++) {
    const crate = new THREE.Mesh(boxGeo(0.6, 0.5, 0.6), woodMat());
    crate.position.set(fx - s * 0.9, 0.25 + (i === 1 ? 0.5 : 0), (i - 0.5) * 0.9);
    crate.castShadow = true;
    group.add(crate);
  }
}
