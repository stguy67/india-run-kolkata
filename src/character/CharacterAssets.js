import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CHARACTERS } from './characters.js';

/**
 * Loads and caches character GLBs and the shared animation GLB.
 * `resolve(fileName)` may return a URL string or an ArrayBuffer (embedded builds).
 */
export class CharacterAssets {
  constructor({ baseUrl = './assets/', resolve, manager } = {}) {
    const base = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
    this.resolve = resolve || ((f) => base + f);
    this.loader = new GLTFLoader(manager);
    this.cache = new Map();
  }

  _gltf(file) {
    if (!this.cache.has(file)) {
      const p = Promise.resolve(this.resolve(file)).then((src) =>
        typeof src === 'string' ? this.loader.loadAsync(src) : this.loader.parseAsync(src, ''));
      p.catch(() => this.cache.delete(file));            // allow retry after a failed load
      this.cache.set(file, p);
    }
    return this.cache.get(file);
  }

  async animations() {
    const gltf = await this._gltf('animations.glb');
    const meta = gltf.parser.json.animations || [];
    const info = {};
    meta.forEach((a) => { info[a.name] = a.extras || {}; });
    return { clips: gltf.animations, info, hipHeight: gltf.parser.json.asset.extras.hipHeight };
  }

  /** Returns a model plus clips adjusted to its hip height. One live instance per character id. */
  async character(id) {
    const def = CHARACTERS[id];
    if (!def) throw new Error(`Unknown character "${id}"`);
    const [gltf, anim] = await Promise.all([this._gltf(def.file), this.animations()]);
    const model = gltf.scene;
    model.name = `character:${id}`;
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;                            // skinned bounds move with the pose
      if (o.material.map) o.material.map.anisotropy = 4;
    });
    const pelvis = model.getObjectByName('pelvis');
    pelvis.userData.restY ??= pelvis.position.y;
    const k = pelvis.userData.restY / anim.hipHeight;
    const clips = {};
    for (const clip of anim.clips) {
      const c = clip.clone();
      for (const t of c.tracks) if (t.name.endsWith('.position')) t.values = t.values.map((v) => v * k);
      clips[c.name] = c;
    }
    return { id, model, clips, info: anim.info };
  }

  async dispose() {
    for (const p of this.cache.values()) {
      const gltf = await p.catch(() => null);
      gltf?.scene.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry.dispose();
        for (const k of ['map', 'normalMap']) o.material[k]?.dispose();
        o.material.dispose();
        o.skeleton?.dispose();
      });
    }
    this.cache.clear();
  }
}
