import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Box UVs are computed in world units, so a facade texture keeps the same scale
// on every building regardless of its size. `tile` is the world size of one texture.
export function worldUV(geo, tile) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nor.getX(i));
    const az = Math.abs(nor.getZ(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (ax > 0.5) uv.setXY(i, z / tile, y / tile);        // east/west faces
    else if (az > 0.5) uv.setXY(i, x / tile, y / tile);   // north/south faces
    else uv.setXY(i, x / tile, z / tile);                  // top/bottom
  }
  uv.needsUpdate = true;
  return geo;
}

export const boxUV = (w, h, d, tile = 3) => worldUV(new THREE.BoxGeometry(w, h, d), tile);

export const boxGeo = (w, h, d, x = 0, y = 0, z = 0) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z);

export const cylGeo = (r, h, seg = 10, x = 0, y = 0, z = 0) =>
  new THREE.CylinderGeometry(r, r, h, seg).translate(x, y, z);

// A wheel whose axle runs along X (so it reads correctly on a vehicle's side).
export const wheelGeo = (r, w, x = 0, y = 0, z = 0) =>
  new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2).translate(x, y, z);

// Merge parts into one mesh per material. Inputs are consumed (disposed) here.
// `shared: true` marks the result as a cached prototype that must never be disposed.
export function assemble(parts, { shared = false } = {}) {
  const byMat = new Map();
  for (const { geo, mat } of parts) {
    if (!byMat.has(mat)) byMat.set(mat, []);
    byMat.get(mat).push(geo);
  }

  const out = new THREE.Group();
  for (const [mat, geos] of byMat) {
    // mergeGeometries needs every input in the same form (all indexed or all not).
    const flat = geos.map((g) => {
      if (!g.index) return g;
      const n = g.toNonIndexed();
      g.dispose();
      return n;
    });
    const merged = flat.length === 1 ? flat[0] : mergeGeometries(flat, false);
    if (flat.length > 1) flat.forEach((g) => g.dispose());
    if (!merged) continue;

    if (shared) merged.userData.shared = true;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}

// Dispose the geometry owned by a streamed-out block. Cached geometry is skipped.
export function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
  });
}
