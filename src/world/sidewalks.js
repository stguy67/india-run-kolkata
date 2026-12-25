import * as THREE from 'three';
import { SEG_LEN, ROAD_HALF, SIDEWALK_OUT } from '../core/constants.js';
import { memo } from '../assets/cache.js';
import { boxUV, boxGeo } from '../assets/geometry.js';
import { sidewalkMat, kerbMat } from '../assets/materials.js';

// Footpath slab between the kerb and the building line, plus the kerb stone.
// `s` is -1 for the left footpath and +1 for the right.

const FOOTPATH_W = SIDEWALK_OUT - ROAD_HALF; // 3 m

export function addSidewalk(parent, s) {
  const slab = memo('geo:slab', () =>
    boxUV(FOOTPATH_W, 0.15, SEG_LEN, 1.5).translate(0, 0.075, SEG_LEN / 2));
  const kerb = memo('geo:kerb', () => boxGeo(0.24, 0.2, SEG_LEN, 0, 0.1, SEG_LEN / 2));

  const footpath = new THREE.Mesh(slab, sidewalkMat());
  footpath.position.x = s * (ROAD_HALF + FOOTPATH_W / 2);
  footpath.receiveShadow = true;

  const edge = new THREE.Mesh(kerb, kerbMat());
  edge.position.x = s * ROAD_HALF;
  edge.castShadow = true;
  edge.receiveShadow = true;

  parent.add(footpath, edge);
}
