import { memo } from '../assets/cache.js';
import { assemble, boxGeo, cylGeo } from '../assets/geometry.js';
import { concreteMat, steelMat, lampMat } from '../assets/materials.js';

// Concrete street lamps on the footpath edge. The prototype's arm points to -x;
// the left-hand lamps are rotated 180 degrees so their arms reach the road.

const lampProto = () =>
  memo('proto:streetlight', () =>
    assemble([
      { geo: cylGeo(0.09, 6.8, 8, 0, 3.4, 0), mat: concreteMat() },
      { geo: boxGeo(1.5, 0.1, 0.12, -0.7, 6.75, 0), mat: steelMat() },
      { geo: boxGeo(0.45, 0.16, 0.35, -1.4, 6.6, 0), mat: lampMat() },
    ], { shared: true }));

export function addStreetlights(parent, s) {
  for (const z of [12, 36]) {
    const lamp = lampProto().clone();
    lamp.position.set(s * 5.4, 0, z);
    if (s < 0) lamp.rotation.y = Math.PI;
    parent.add(lamp);
  }
}
