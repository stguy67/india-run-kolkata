// Drives every transition headlessly and checks for snapping. Run: npm test
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { IndiaRunCharacter, CharacterAssets } from '../src/character/index.js';

globalThis.self = globalThis;
const root = new URL('../public/characters/assets/', import.meta.url);

// skeleton-only stand-in for the character mesh (node cannot decode textures)
const bytes = readFileSync(new URL('animations.glb', root));
const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
class TestAssets extends CharacterAssets {
  async character(id) {
    const anim = await this.animations();
    const gltf = await this.loader.parseAsync(buf.slice(0), '');
    const clips = Object.fromEntries(anim.clips.map((c) => [c.name, c]));
    return { id, model: gltf.scene, clips, info: anim.info };
  }
}
const assets = new TestAssets({ resolve: () => buf.slice(0) });
const c = await IndiaRunCharacter.load({ assets });

const bones = []; c.body.traverse((o) => { if (o !== c.body) bones.push(o); });
const dt = 1 / 60;
let prevQ = null, worst = 0, worstAt = '', x = 0, maxLaneStep = 0, maxY = 0;
function step(seconds) {
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    c.update(dt);
    const q = bones.map((b) => b.quaternion.clone());
    if (prevQ) q.forEach((v, k) => {
      const d = THREE.MathUtils.radToDeg(v.angleTo(prevQ[k]));
      if (d > worst) { worst = d; worstAt = `${bones[k].name} in ${c.state}`; }
    });
    prevQ = q;
    maxLaneStep = Math.max(maxLaneStep, Math.abs(c.body.position.x - x)); x = c.body.position.x;
    maxY = Math.max(maxY, c.height);
    const total = Object.values(c.anim.slots).flat().reduce((s, w) => s + w.weight, 0);
    assert(Math.abs(total - 1) < 1e-6, `weights sum to ${total}`);
    assert(q.every((v) => Number.isFinite(v.x)), 'NaN pose');
  }
}
const expect = (s) => assert.strictEqual(c.state, s);

step(1); c.run(); step(1); c.sprint(); step(1); c.run(); step(.5);
c.jump(); step(.3); expect('jump'); step(.5); expect('land'); step(.6); expect('run');
c.slide(); step(.5); expect('slide'); step(.8); expect('run'); assert(c.getHitbox().max.y > 1.5);
c.dodgeLeft(); step(.6); expect('run'); assert(Math.abs(c.body.position.x - 2) < 1e-6);
assert.strictEqual(c.dodgeLeft(), false, 'cannot leave the outer lane');
c.dodgeRight(); step(.1); c.dodgeRight(); step(.7); assert(Math.abs(c.body.position.x + 2) < 1e-6);
c.stumble(); step(.3); assert.strictEqual(c.jump(), false); step(1); expect('run');
c.jump(); step(.3); c.slide(); step(.3); expect('slide'); assert.strictEqual(c.height, 0); step(1.2); expect('run');
// spam: interrupt blends every few frames
for (const a of ['slide', 'jump', 'dodgeLeft', 'slide', 'dodgeRight', 'jump', 'stumble', 'victory']) { c[a](); step(.08); }
step(1.5); expect('victory'); c.run(); step(.5); expect('run');
await c.setCharacter('kabir'); assert.strictEqual(c.characterId, 'kabir'); prevQ = null; step(.5); expect('run');
console.log(`lane travel per frame ${maxLaneStep.toFixed(3)} m`); assert(maxLaneStep < .4, 'lane teleport');
c.reset(); x = 0; step(.5); expect('idle');

console.log(`ok  max bone change per frame ${worst.toFixed(1)}° (${worstAt}); peak jump ${maxY.toFixed(2)} m`);
assert(worst < 30, 'visible snap');
