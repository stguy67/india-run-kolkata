import * as THREE from 'three';
import { SEG_LEN, SIDEWALK_OUT, BLDG_DEPTH, STOREY } from '../core/constants.js';
import { pick } from '../core/rng.js';
import { memo } from '../assets/cache.js';
import { boxUV, cylGeo } from '../assets/geometry.js';
import { facadeMat, roofMat, tankMat, stoneMat } from '../assets/materials.js';
import { addShopfront } from './shops.js';

// Street-front buildings along both sides of the road. Each plot is a box whose
// facade is painted with a tiling window texture. Styles follow Kolkata's mix:
// old Bengali houses with iron-grill balconies, colonial blocks with columns,
// concrete commercial blocks and a few tall towers.

const STYLES = [
  { weight: 0.36, tex: 0, roof: '#a4624a', floors: [2, 4], shopChance: 0.75, columns: false,
    colors: ['#e8d6b0', '#d8b08a', '#c98e6c', '#e6dccb', '#b7c2ab', '#d9a7a3', '#efe4cc'] },
  { weight: 0.26, tex: 1, roof: '#8f8a80', floors: [3, 4], shopChance: 0.55, columns: true,
    colors: ['#f0e6cf', '#e4d2a6', '#dcc7a0', '#efe9dc'] },
  { weight: 0.24, tex: 2, roof: '#7d7a74', floors: [4, 7], shopChance: 0.5, columns: false,
    colors: ['#dfe3e4', '#c7ccd0', '#b8c4c9', '#e8e2d6'] },
  { weight: 0.14, tex: 2, roof: '#6b737a', floors: [9, 14], shopChance: 0.2, columns: false,
    colors: ['#9fb3bf', '#8fa5b3', '#b9c6cf'] },
];

const TANK_COLORS = ['#2f5f8a', '#4b4f54', '#2a2f36'];

function pickStyle(rng) {
  const r = rng();
  let acc = 0;
  for (const st of STYLES) {
    acc += st.weight;
    if (r < acc) return st;
  }
  return STYLES[0];
}

function addBuilding(parent, s, zc, slot, rng) {
  const st = pickStyle(rng);
  const floors = st.floors[0] + Math.floor(rng() * (st.floors[1] - st.floors[0] + 1));
  const h = floors * STOREY + 0.6;
  const color = pick(rng, st.colors);

  // Local origin sits on the ground at the centre of the plot. The road is in the -s direction.
  const group = new THREE.Group();
  group.position.set(s * (SIDEWALK_OUT + BLDG_DEPTH / 2), 0, zc);

  const face = facadeMat(st.tex, color);
  const roof = roofMat(st.roof);
  const body = new THREE.Mesh(boxUV(BLDG_DEPTH, h, slot, STOREY), [face, face, roof, roof, face, face]);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  if (rng() < 0.45) {
    const tank = new THREE.Mesh(
      memo('geo:tank', () => cylGeo(0.85, 1.3, 14, 0, 0.65, 0)),
      tankMat(pick(rng, TANK_COLORS)),
    );
    tank.position.set((rng() - 0.5) * 4, h, (rng() - 0.5) * (slot - 2));
    tank.castShadow = true;
    group.add(tank);
  }

  const hasShop = rng() < st.shopChance;
  if (hasShop) {
    addShopfront(group, s, slot, rng);
  } else if (st.columns) {
    const col = memo('geo:column', () => cylGeo(0.22, STOREY, 10, 0, STOREY / 2, 0));
    for (const off of [-slot * 0.32, 0, slot * 0.32]) {
      const c = new THREE.Mesh(col, stoneMat());
      c.position.set(-s * (BLDG_DEPTH / 2 + 0.25), 0, off);
      c.castShadow = true;
      c.receiveShadow = true;
      group.add(c);
    }
  }

  parent.add(group);
}

export function addBuildings(parent, s, rng) {
  let z = 0;
  while (z < SEG_LEN - 0.5) {
    const slot = Math.min(SEG_LEN - z, 6 + rng() * 5);
    addBuilding(parent, s, z + slot / 2, slot, rng);
    z += slot;
  }
}
