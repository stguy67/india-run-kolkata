import { SEG_LEN, VIEW_AHEAD, VIEW_BEHIND } from '../core/constants.js';
import { buildSegment } from './segment.js';

// Keeps a window of city blocks around the camera and streams the rest out.
// The world is endless: block indices grow in both directions.

export class CityStreamer {
  constructor(scene) {
    this.scene = scene;
    this.segments = new Map();
  }

  update(camZ, time) {
    // The camera moves toward -z when walking forward.
    const current = Math.floor(-camZ / SEG_LEN);
    const lo = current - VIEW_BEHIND;
    const hi = current + VIEW_AHEAD;

    for (const [k, seg] of this.segments) {
      if (k < lo || k > hi) {
        this.scene.remove(seg.group);
        seg.dispose();
        this.segments.delete(k);
      }
    }

    for (let k = lo; k <= hi; k++) {
      if (!this.segments.has(k)) {
        const seg = buildSegment(k);
        this.scene.add(seg.group);
        this.segments.set(k, seg);
      }
    }

    for (const seg of this.segments.values()) seg.animate(time);
  }
}
