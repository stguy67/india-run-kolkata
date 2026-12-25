"""MakeHuman hm08 base mesh (CC0) loader: targets, rig joints, skin weights."""
import gzip, json, os
import numpy as np
D = os.path.join(os.path.dirname(__file__), 'mh')

def load_obj(path):
    V, VT, faces, g = [], [], {}, 'x'
    for l in open(path):
        p = l.split()
        if not p: continue
        if p[0] == 'v': V.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': VT.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': g = p[1]
        elif p[0] == 'f':
            f = [tuple(int(i) - 1 if i else 0 for i in (c.split('/') + ['1'])[:2]) for c in p[1:]]
            faces.setdefault(g, []).append(f)
    return np.array(V), np.array(VT), faces

V0, VT, FACES = load_obj(os.path.join(D, 'base.obj'))

def target(V, name, w):
    with gzip.open(os.path.join(D, 'targets', name + '.target.gz'), 'rt') as f:
        for l in f:
            p = l.split()
            if len(p) == 4 and p[0][0] != '#':
                V[int(p[0])] += w * np.array([float(x) for x in p[1:]])

def morph(race, muscle, weight, details):
    V = V0.copy()
    for r, w in race.items():
        target(V, f'macrodetails/{r}-male-young', w)
    for (m, wt), w in {('average', 'average'): (1 - muscle) * (1 - weight), ('max', 'average'): muscle * (1 - weight),
                       ('average', 'min'): 0}.items():
        if w: target(V, f'macrodetails/universal-male-young-{m}muscle-{wt}weight', w)
    for n, w in details.items():
        if n.startswith('*'):
            for s in 'lr': target(V, n[1:].replace('@', s), w)
        else:
            target(V, n, w)
    return V

RIG = json.load(open(os.path.join(D, 'rig.game_engine.json')))
RIG = RIG.get('bones', RIG)
WEIGHTS = json.load(open(os.path.join(D, 'weights.game_engine.json')))['weights']
GV = {g: sorted({c[0] for f in fs for c in f}) for g, fs in FACES.items()}

def bone_order():
    out = []
    def add(n):
        out.append(n)
        for k, v in RIG.items():
            if (v.get('parent') or '') == n: add(k)
    add('Root'); return out

BONES = bone_order()
PARENT = [BONES.index(RIG[b]['parent']) if RIG[b].get('parent') else -1 for b in BONES]

def joints(V):
    J = []
    for b in BONES:
        h = RIG[b]['head']
        if h.get('cube_name') in GV: J.append(V[GV[h['cube_name']]].mean(0))
        elif h.get('vertex_indices'): J.append(V[h['vertex_indices']].mean(0))
        else: J.append(np.array(h['default_position'])[[0, 2, 1]] * [10, 10, -10])
    return np.array(J)

def weight_matrix():
    W = np.zeros((len(V0), len(BONES)))
    for b, lst in WEIGHTS.items():
        for vi, w in lst: W[vi, BONES.index(b)] = w
    s = W.sum(1, keepdims=True)
    return W / np.where(s == 0, 1, s)
