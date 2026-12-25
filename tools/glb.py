"""Minimal glTF 2.0 binary writer (skinned meshes + skeletal animation)."""
import json, struct
import numpy as np

class GLB:
    def __init__(s):
        s.g = {'asset': {'version': '2.0', 'generator': 'INDIA RUN character builder'}, 'scene': 0,
               'scenes': [{'nodes': []}], 'nodes': [], 'accessors': [], 'bufferViews': []}
        s.bin = bytearray()
    def add(s, key, v):
        s.g.setdefault(key, []).append(v); return len(s.g[key]) - 1
    def view(s, data, target=None):
        while len(s.bin) % 4: s.bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(s.bin), 'byteLength': len(data)}
        if target: v['target'] = target
        s.bin += data; return s.add('bufferViews', v)
    def acc(s, a, type_, comp, target=None, minmax=False, normalized=False):
        dt = {5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1'}[comp]
        a = np.ascontiguousarray(a, dt)
        d = {'bufferView': s.view(a.tobytes(), target), 'componentType': comp, 'count': len(a), 'type': type_}
        if normalized: d['normalized'] = True
        if minmax:
            b = a.reshape(len(a), -1); d['min'] = b.min(0).tolist(); d['max'] = b.max(0).tolist()
        return s.add('accessors', d)
    def skeleton(s, names, parents, J):
        base = len(s.g['nodes'])
        for i, n in enumerate(names):
            t = J[i] - (J[parents[i]] if parents[i] >= 0 else 0)
            s.add('nodes', {'name': n, 'translation': [round(float(x), 6) for x in t]})
        for i, p in enumerate(parents):
            if p >= 0: s.g['nodes'][base + p].setdefault('children', []).append(base + i)
            else: s.g['scenes'][0]['nodes'].append(base + i)
        return list(range(base, base + len(names)))
    def write(s, path):
        while len(s.bin) % 4: s.bin.append(0)
        s.g['buffers'] = [{'byteLength': len(s.bin)}]
        j = json.dumps(s.g, separators=(',', ':')).encode()
        j += b' ' * (-len(j) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(s.bin)))
            f.write(struct.pack('<II', len(j), 0x4E4F534A) + j)
            f.write(struct.pack('<II', len(s.bin), 0x004E4942) + bytes(s.bin))
