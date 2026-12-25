// Tiny memo store for shared geometry, materials, textures and prototype models.
// Anything returned from memo() is treated as shared: it is never disposed when a
// city block is streamed out, only per-block geometry is.

const store = new Map();

export function memo(key, make) {
  let value = store.get(key);
  if (value === undefined) {
    value = make();
    if (value && value.isBufferGeometry) value.userData.shared = true;
    store.set(key, value);
  }
  return value;
}
