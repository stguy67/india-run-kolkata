import * as THREE from 'three';
import { SEG_LEN } from '../core/constants.js';
import { mulberry32, hashSeed } from '../core/rng.js';
import { disposeTree } from '../assets/geometry.js';
import { addRoad } from './road.js';
import { addSidewalk } from './sidewalks.js';
import { addBuildings } from './buildings.js';
import { addTrees } from './trees.js';
import { addStreetlights } from './streetlights.js';
import { addStalls } from './roadside.js';
import { addWires } from './wires.js';
import { addTraffic } from './vehicles.js';

// A city block (SEG_LEN long) built entirely from its index. Index k covers
// z in [-(k+1)*SEG_LEN, -k*SEG_LEN]. The same k always produces the same block.

export function buildSegment(k) {
  const rng = mulberry32(hashSeed(k, 0x9e37));
  const group = new THREE.Group();
  group.name = `segment_${k}`;
  group.position.z = -(k + 1) * SEG_LEN;

  const animators = [];

  addRoad(group, rng);
  for (const s of [-1, 1]) {
    addSidewalk(group, s);
    addBuildings(group, s, rng);
    addTrees(group, s, rng);
    addStreetlights(group, s);
    addStalls(group, s, rng);
  }
  addWires(group, rng);
  addTraffic(group, rng, animators);

  return {
    k,
    group,
    animate(t) {
      for (const fn of animators) fn(t);
    },
    dispose() {
      disposeTree(group);
    },
  };
}
