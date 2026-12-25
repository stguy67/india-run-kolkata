"""Small mesh toolkit: welded positions + per-corner UVs + dense skin weights."""
import numpy as np
from scipy.spatial import cKDTree

class Mesh:
    def __init__(s, P, F, UV=None, W=None, mat='m', Q=None):
        s.P = np.asarray(P, float); s.F = np.asarray(F, int).reshape(-1, 3)
        s.UV = np.zeros((len(s.F), 3, 2)) if UV is None else np.asarray(UV, float)
        s.W = W; s.mat = mat
        s.Q = s.P.copy() if Q is None else Q   # original body-surface position
    def compact(s):
        used = np.unique(s.F); m = -np.ones(len(s.P), int); m[used] = np.arange(len(used))
        return Mesh(s.P[used], m[s.F], s.UV, s.W[used], s.mat, s.Q[used])
    def copy(s):
        return Mesh(s.P.copy(), s.F.copy(), s.UV.copy(), s.W.copy(), s.mat, s.Q.copy())
    def normals(s, P=None):
        P = s.P if P is None else P
        fn = np.cross(P[s.F[:, 1]] - P[s.F[:, 0]], P[s.F[:, 2]] - P[s.F[:, 0]])
        N = np.zeros_like(P)
        for k in range(3): np.add.at(N, s.F[:, k], fn)
        return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
    def edges(s):
        return np.concatenate([s.F[:, [0, 1]], s.F[:, [1, 2]], s.F[:, [2, 0]]])
    def smooth(s, it, lam=.5, pin=True):
        E = s.edges(); n = len(s.P)
        fixed = np.zeros(n, bool)
        if pin:
            for l in s.loops(): fixed[l] = True
        for _ in range(it):
            acc = np.zeros_like(s.P); c = np.zeros(n)
            np.add.at(acc, E[:, 0], s.P[E[:, 1]]); np.add.at(c, E[:, 0], 1)
            np.add.at(acc, E[:, 1], s.P[E[:, 0]]); np.add.at(c, E[:, 1], 1)
            new = s.P + lam * (acc / np.maximum(c, 1)[:, None] - s.P)
            s.P = np.where(fixed[:, None], s.P, new)
    def loops(s):
        d = {(a, b) for a, b in s.edges().tolist()}
        nxt = {a: b for a, b in d if (b, a) not in d}
        out = []
        while nxt:
            a, b = nxt.popitem(); l = [a]
            while b in nxt: l.append(b); b = nxt.pop(b)
            out.append(l)
        return out

def clip(m, field):
    """Keep the part of the mesh where the per-vertex scalar field >= 0, cutting triangles cleanly."""
    P, W, Q = list(m.P), list(m.W), list(m.Q); cache = {}; F, UV = [], []
    f = np.where(np.abs(field) < 1e-9, 1e-9, field)
    def cut(a, b):
        k = (min(a, b), max(a, b)); t = f[a] / (f[a] - f[b])
        if k not in cache:
            cache[k] = len(P)
            for L in (P, W, Q): L.append(L[a] + t * (L[b] - L[a]))
        return cache[k], t
    for tri, uv in zip(m.F.tolist(), m.UV):
        inside = [f[i] >= 0 for i in tri]
        if all(inside): F.append(tri); UV.append(uv); continue
        if not any(inside): continue
        poly, puv = [], []
        for i in range(3):
            a, b = tri[i], tri[(i + 1) % 3]
            if inside[i]: poly.append(a); puv.append(uv[i])
            if inside[i] != inside[(i + 1) % 3]:
                v, t = cut(a, b); poly.append(v); puv.append(uv[i] + t * (uv[(i + 1) % 3] - uv[i]))
        for i in range(1, len(poly) - 1):
            F.append([poly[0], poly[i], poly[i + 1]]); UV.append([puv[0], puv[i], puv[i + 1]])
    return Mesh(np.array(P), np.array(F), np.array(UV), np.array(W), m.mat, np.array(Q)).compact()

class Skin:
    """Transfers weights from a reference surface."""
    def __init__(s, P, W): s.t = cKDTree(P); s.W = W
    def __call__(s, pts, k=6):
        d, i = s.t.query(pts, k)
        w = 1 / (d + 1e-3) ** 2
        return (s.W[i] * w[..., None]).sum(1) / w.sum(1)[:, None]

def grid(G, mat, W=None, closed=False, flip=False):
    """G: (rows, cols, 3) control points."""
    r, c, _ = G.shape; F, UV = [], []
    cc = c if closed else c - 1
    for i in range(r - 1):
        for j in range(cc):
            a, b = i * c + j, i * c + (j + 1) % c
            d, e = a + c, b + c
            u0, u1, v0, v1 = j / cc, (j + 1) / cc, i / (r - 1), (i + 1) / (r - 1)
            for tri, uv in (((a, b, e), ((u0, v0), (u1, v0), (u1, v1))), ((a, e, d), ((u0, v0), (u1, v1), (u0, v1)))):
                if flip: tri, uv = tri[::-1], uv[::-1]
                F.append(tri); UV.append(uv)
    return Mesh(G.reshape(-1, 3), F, UV, W, mat)

def norm(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)

def tube(path, rad, sides, mat, skin, closed=False, flat=1.0):
    path = np.asarray(path, float); n = len(path)
    rad = np.broadcast_to(rad, (n,))
    T = norm(np.roll(path, -1, 0) - np.roll(path, 1, 0))
    if not closed: T[0] = norm(path[1] - path[0]); T[-1] = norm(path[-1] - path[-2])
    ref = np.array([0., 1, 0]) if abs(T[0][1]) < .9 else np.array([1., 0, 0])
    A = []
    for t in T:
        ref = norm(ref - t * np.dot(ref, t)); A.append(ref)
    A = np.array(A); B = np.cross(T, A)
    ang = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    G = path[:, None] + rad[:, None, None] * (np.cos(ang)[None, :, None] * A[:, None] * flat + np.sin(ang)[None, :, None] * B[:, None])
    if closed: G = np.concatenate([G, G[:1]])
    m = grid(G, mat, closed=True, flip=True)
    if not closed:  # caps
        F = list(m.F); UV = list(m.UV); P = list(m.P)
        for end, row, rev in ((0, 0, False), (n - 1, n - 1, True)):
            c = len(P); P.append(path[end])
            for j in range(sides):
                tri = [c, row * sides + (j + 1) % sides, row * sides + j]
                F.append(tri[::-1] if rev else tri); UV.append(np.zeros((3, 2)))
        m = Mesh(np.array(P), F, UV, None, mat)
    m.W = skin(m.P)
    return m

def vnoise(p, scale, seed=0):
    """3D value noise in [0,1]."""
    q = p * scale + seed * 17.31; i = np.floor(q).astype(np.int64); f = q - i; f = f * f * (3 - 2 * f)
    def h(o):
        v = i + np.array(o)
        x = (v[..., 0] * 374761393 + v[..., 1] * 668265263 + v[..., 2] * 1442695041) & 0x7fffffff
        x = ((x ^ (x >> 13)) * 1274126177) & 0x7fffffff
        return ((x ^ (x >> 16)) & 0xffff) / 65535.
    c = [[[h((a, b, d)) for d in (0, 1)] for b in (0, 1)] for a in (0, 1)]
    L = lambda a, b, t: a + (b - a) * t
    return L(L(L(c[0][0][0], c[0][0][1], f[..., 2]), L(c[0][1][0], c[0][1][1], f[..., 2]), f[..., 1]),
             L(L(c[1][0][0], c[1][0][1], f[..., 2]), L(c[1][1][0], c[1][1][1], f[..., 2]), f[..., 1]), f[..., 0])

def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
