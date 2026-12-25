"""Builds the INDIA RUN characters:  python3 build.py  ->  ../assets/*.glb"""
import io, os, sys
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
import mh, paint
from geo import Mesh, Skin, clip, grid, tube, norm, vnoise, smoothstep
from glb import GLB

OUT = os.path.join(os.path.dirname(__file__), '..', 'assets')
B = mh.BONES; bi = B.index
rgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255.
HEIGHT = 1.75   # crown of the skull, metres (hair and soles add a few cm)

CHARS = {
 'arjun': dict(
    race={'caucasian': .62, 'asian': .18, 'african': .20}, muscle=.45,
    details={'head/head-oval': .35, 'chin/chin-prominent-incr': .25, 'chin/chin-width-incr': .25,
             '*cheek/@-cheek-bones-incr': .45, '*cheek/@-cheek-volume-decr': .25, 'nose/nose-width2-decr': .15,
             'nose/nose-scale-vert-incr': .1, '*eyes/@-eye-scale-incr': .12, 'mouth/mouth-angles-up': .25, 'mouth/mouth-lowerlip-volume-decr': .3, 'mouth/mouth-upperlip-volume-decr': .15},
    skin='b07a55', lip='9a5a4c', hair='15100d', stubble=.42, beard=False, style='quiff',
    top='hoodie', top_color='27325c', accent='f0892b', tee='ece6da', bottom_color='2b2c31', shoe='ebe8e2', sole='d8d3c8'),
 'kabir': dict(
    race={'caucasian': .45, 'asian': .15, 'african': .40}, muscle=.7,
    details={'head/head-square': .4, 'chin/chin-width-incr': .45, 'chin/chin-height-incr': .15,
             '*cheek/@-cheek-bones-incr': .3, 'nose/nose-width2-incr': .2, 'nose/nose-hump-incr': .2,
             'mouth/mouth-lowerlip-volume-decr': .45, 'mouth/mouth-upperlip-volume-decr': .3, 'neck/neck-scale-horiz-incr': .25},
    skin='8d5a3c', lip='7a453a', hair='0e0b0a', stubble=.8, beard=True, style='curls',
    top='jacket', top_color='59201f', accent='d9a441', tee='e9e2d0', bottom_color='6b654c', shoe='26262a', sole='e8e4da'),
}

# ------------------------------------------------------------------ base body
def load(c):
    V = mh.morph(c['race'], c['muscle'], 0, c['details'])
    body = V[mh.GV['body']]
    k = HEIGHT / (body[:, 1].max() - body[:, 1].min()); off = np.array([0, -body[:, 1].min(), 0])
    V = (V + off) * k
    J = mh.joints((V / k - off))
    J = (J + off) * k; J[0] = 0
    J[:, 1] += .012; V[:, 1] += .012; J[0] = 0          # stand on the shoe soles
    return V, J

def body_mesh(V, W):
    ids = mh.GV['body']; m = {v: i for i, v in enumerate(ids)}
    F, UV = [], []
    for f in mh.FACES['body']:
        for k in range(1, len(f) - 1):
            t = [f[0], f[k], f[k + 1]]
            F.append([m[c[0]] for c in t]); UV.append([mh.VT[c[1]] for c in t])
    return Mesh(V[ids], F, UV, W[ids], 'skin')

def fields(m, J):
    """Per-vertex anatomical measurements used to cut garments."""
    W, P = m.W, m.P
    arm = sum(W[:, i] for i, n in enumerate(B) if any(n.startswith(k) for k in ('upperarm', 'lowerarm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky')))
    hand = sum(W[:, i] for i, n in enumerate(B) if any(n.startswith(k) for k in ('hand', 'thumb', 'index', 'middle', 'ring', 'pinky')))
    fore = W[:, bi('lowerarm_l')] + W[:, bi('lowerarm_r')] + hand
    side = np.where(P[:, 0] > 0, 'l', 'r')
    t = np.zeros(len(P))
    for s in 'lr':
        e, h = J[bi('lowerarm_' + s)], J[bi('hand_' + s)]; d = h - e
        sel = side == s; t[sel] = (P[sel] - e) @ d / (d @ d)
    wrist_t = np.where(fore > .4, t, -1.)
    neck = J[bi('neck_01')]
    neck_line = neck[1] + .012 - .45 * np.clip(P[:, 2] - neck[2], -.02, .12) - .9 * np.clip(.0, 0, 1)
    return arm, wrist_t, neck_line

# ------------------------------------------------------------------ garments
def radial_loose(m, a, b, ra, rb, w, sel):
    """Push vertices out from a bone segment so cloth has its own silhouette instead of hugging anatomy."""
    d = b - a; t = np.clip((m.P - a) @ d / (d @ d), 0, 1)
    c = a + t[:, None] * d; r = m.P - c; rl = np.linalg.norm(r, axis=1)
    R = ra + (rb - ra) * t
    push = np.maximum(R - rl, 0) * w * sel
    m.P += norm(r) * push[:, None]

def keep_outside(m, N0, off):
    d = ((m.P - m.Q) * N0).sum(1)
    m.P += N0 * np.maximum(off - d, 0)[:, None]

def drape(m, sel, z0, y_top, y_bot, keep=.985):
    """Fabric hangs from the chest instead of following the waist."""
    ang = np.arctan2(m.P[:, 0], m.P[:, 2] - z0); r = np.hypot(m.P[:, 0], m.P[:, 2] - z0)
    nb = 24; ab = ((ang + np.pi) / (2 * np.pi) * nb) % nb
    ys = np.linspace(y_top, y_bot, 14); hang = np.zeros((14, nb))
    for i, y in enumerate(ys):
        band = sel & (np.abs(m.P[:, 1] - y) < .025)
        for j in range(nb):
            s = band & (np.abs((ab - j + nb / 2) % nb - nb / 2) < 1)
            v = np.percentile(r[s], 90) if s.any() else 0
            hang[i, j] = v if i == 0 else max(v, hang[i - 1, j] * keep)
    idx = np.where(sel & (m.P[:, 1] < y_top))[0]
    for v in idx:
        fy = np.clip((y_top - m.P[v, 1]) / (y_top - y_bot) * 13, 0, 13); i = int(fy); i2 = min(i + 1, 13)
        j = int(ab[v]); j2 = (j + 1) % nb; u = ab[v] - j; q = fy - i
        R = (hang[i, j] * (1 - u) + hang[i, j2] * u) * (1 - q) + (hang[i2, j] * (1 - u) + hang[i2, j2] * u) * q
        if R > r[v]:
            k = R / max(r[v], 1e-6); m.P[v, 0] *= k; m.P[v, 2] = z0 + (m.P[v, 2] - z0) * k

def folds(m, centres, amp, freq, radius):
    N = m.normals(); d = np.zeros(len(m.P))
    n = vnoise(m.P, 14, 5)
    for c in centres:
        dist = np.linalg.norm(m.P - c, axis=1)
        d += np.sin((m.P[:, 1] - c[1] + .35 * (m.P[:, 0] - c[0]) + .05 * n) * freq) * np.exp(-(dist / radius) ** 2)
    m.P += N * (d * amp)[:, None]

def hems(m, mat, skin, rad, pick=None, flat=1.0):
    out = []
    for l in m.loops():
        if len(l) < 8: continue
        path = m.P[l]
        for _ in range(9): path = (np.roll(path, 1, 0) + 2 * path + np.roll(path, -1, 0)) / 4
        r = rad(path.mean(0)) if pick else rad
        if r: out.append(tube(path, r, 6, mat, skin, closed=True))
    return out

def top_garment(c, body, J, bodyskin):
    arm, wt, neck = fields(body, J)
    P = body.P
    hem_y = J[bi('pelvis')][1] - (.035 if c['top'] == 'hoodie' else -.005)
    g = body.copy(); g.mat = 'top'; N = g.normals()
    for f in ('neck', 'hem', 'wrist'):
        arm, wt, neck = fields(g, J)
        fld = {'neck': neck - g.P[:, 1], 'hem': g.P[:, 1] - hem_y + 3 * np.maximum(arm - .35, 0),
               'wrist': np.where(wt > -.5, .93 - wt, 1.)}[f]
        g = clip(g, fld)
    N0 = g.normals(); arm, wt, _ = fields(g, J)
    base = .014 if c['top'] == 'hoodie' else .019
    g.P += N0 * base
    g.smooth(14, .55)
    chest = (np.abs(g.P[:, 1] - J[bi('spine_03')][1] - .03) < .14) & (g.P[:, 2] > J[bi('spine_03')][2])
    for _ in range(25):
        old = g.P.copy(); g.smooth(1, .6); g.P = np.where(chest[:, None], g.P, old)
    keep_outside(g, N0, base * .8)
    z0 = J[bi('spine_02')][2] + .01
    drape(g, arm < .35, z0, J[bi('spine_03')][1] + .03, hem_y)
    for s in 'lr':
        sel = (g.P[:, 0] > 0) == (s == 'l'); a = np.clip((arm - .2) / .6, 0, 1)
        u, e, h = J[bi('upperarm_' + s)], J[bi('lowerarm_' + s)], J[bi('hand_' + s)]
        radial_loose(g, u, e, .068, .051, a * smoothstep(0, .09, np.linalg.norm(g.P - u, axis=1)), sel)
        radial_loose(g, e, e + (h - e) * .93, .052, .034, a, sel)
    g.smooth(3, .5)
    folds(g, [J[bi('lowerarm_l')], J[bi('lowerarm_r')]], .0045, 165, .075)
    folds(g, [np.array([s * .11, hem_y + .09, z0 + .09]) for s in (-1, 1)], .0035, 120, .09)
    keep_outside(g, N0, base * .6)
    return g, hem_y

def bottom_garment(c, body, J):
    waist = J[bi('pelvis')][1] + .075; ankle = .098
    g = body.copy(); g.mat = 'bottom'
    arm, _, _ = fields(g, J); g = clip(g, np.minimum(waist - g.P[:, 1], .3 - arm))
    g = clip(g, g.P[:, 1] - ankle)
    N0 = g.normals(); g.P += N0 * .007; g.smooth(8, .5); keep_outside(g, N0, .006)
    legw = sum(g.W[:, bi(n + s)] for n in ('thigh_', 'calf_', 'foot_') for s in 'lr')
    cargo = c['top'] == 'jacket'
    for s in 'lr':
        sel = (g.P[:, 0] > 0) == (s == 'l')
        hip, knee, ank = J[bi('thigh_' + s)], J[bi('calf_' + s)], J[bi('foot_' + s)]
        top = hip + (knee - hip) * .22
        w = np.clip(legw * 1.4, 0, 1) * smoothstep(0, .1, hip[1] - g.P[:, 1])
        radial_loose(g, top, knee, .088 + .004 * cargo, .066 + .006 * cargo, w, sel)
        radial_loose(g, knee, ank + [0, .02, 0], .066 + .006 * cargo, .056 + .004 * cargo, w, sel)
        low = sel & (g.P[:, 1] < hip[1] - .09)          # never cross the mid plane below the crotch
        sx = 1 if s == 'l' else -1
        g.P[low, 0] = sx * np.maximum(sx * g.P[low, 0], .006)
    g.smooth(3, .45)
    folds(g, [J[bi('calf_l')], J[bi('calf_r')]], .004, 150, .085)
    folds(g, [np.array([J[bi('foot_' + s)][0], .14, J[bi('foot_' + s)][2]]) for s in 'lr'], .005, 190, .06)
    keep_outside(g, N0, .005)
    return g, waist, ankle

def surface_point(m, x, y, front=True):
    near = np.hypot(m.P[:, 0] - x, m.P[:, 1] - y)
    cand = np.where(near < .025)[0]
    if not len(cand): cand = np.argsort(near)[:8]
    i = cand[np.argmax(m.P[cand, 2])] if front else cand[np.argmin(m.P[cand, 2])]
    return np.array([x, y, m.P[i, 2]])

def neck_loop(g, J):
    neck = J[bi('neck_01')]
    l = min((l for l in g.loops() if len(l) > 8), key=lambda l: np.linalg.norm(g.P[l].mean(0) - neck))
    path = g.P[l]
    for _ in range(12): path = (np.roll(path, 1, 0) + 2 * path + np.roll(path, -1, 0)) / 4
    return path

def hood(c, g, J, skin):
    """Lowered hood: a rolled collar on the neckline plus a padded pouch resting on the back."""
    neck = J[bi('neck_01')]
    path = neck_loop(g, J)
    th = np.arctan2(path[:, 0], path[:, 2] - neck[2])            # 0 = front, pi = back
    back = smoothstep(1.1, 2.6, np.abs(th))
    out_dir = norm((path - neck) * [1, 0, 1])
    roll = path + out_dir * (.004 + .012 * back)[:, None] + np.array([0, 1, 0]) * (.001 + .006 * back)[:, None]
    m = tube(roll, .0085 + .0135 * back, 8, 'hood', skin, closed=True)
    R, K = 12, 15
    G = np.zeros((R, K, 3))
    top = neck[1] + .005
    for i in range(R):
        v = i / (R - 1)
        half = .098 * np.sqrt(max(1 - (v * .92) ** 2.4, 0))
        for j in range(K):
            u = j / (K - 1) * 2 - 1
            x = u * half; y = top - v * (.2 - .045 * u * u)
            zs = surface_point(g, x, y, front=False)[2]
            puff = .004 + .03 * max(1 - u ** 4, 0) * np.sin(np.pi * min(v * .8 + .16, 1)) ** .7 * (1 if v < .98 else .1)
            G[i, j] = [x, y, min(zs, neck[2] - .055 * (1 - v)) - puff]
    for _ in range(3): G[1:-1, 1:-1] = (G[:-2, 1:-1] + G[2:, 1:-1] + G[1:-1, :-2] + G[1:-1, 2:]) / 4
    pouch = grid(G, 'hood', flip=True); pouch.W = skin(pouch.P)
    edge = tube(np.concatenate([G[:, 0], G[-1, 1:-1], G[::-1, -1]]), .0045, 5, 'rib', skin)
    return [m, pouch, edge]

def hoodie_extras(c, g, J, skin, hem_y):
    out = hood(c, g, J, skin)
    N = g.normals()
    # kangaroo pocket
    y0, y1 = hem_y + .035, hem_y + .185
    p = g.copy(); p.P += N * .007; p.mat = 'pocket'
    for fld in (lambda q: q[:, 1] - y0, lambda q: y1 - q[:, 1],
                lambda q: .145 - np.abs(q[:, 0]) - .55 * np.maximum(q[:, 1] - (y0 + .05), 0),
                lambda q: q[:, 2] - J[bi('spine_02')][2] - .035):
        p = clip(p, fld(p.P))
    out += [p] + hems(p, 'rib', skin, .0028)
    ny = J[bi('neck_01')][1]
    for s in (-1, 1):
        path = [surface_point(g, s * (.028 + .006 * t), ny - .075 - .17 * t) + [0, 0, .009] for t in np.linspace(0, 1, 9)]
        out.append(tube(path, .0028, 5, 'accent', skin))
        out.append(tube([path[-1], path[-1] - [0, .022, -.001]], .0045, 6, 'metal', skin))
    return out

def jacket_parts(c, g, J, skin, hem_y):
    """Open bomber jacket over a tee."""
    ny = J[bi('neck_01')][1]
    z0 = J[bi('spine_02')][2]
    q = g.P
    halfgap = .022 + .055 * smoothstep(hem_y + .08, ny - .03, q[:, 1])
    openf = np.where(q[:, 2] > z0 + .02, np.abs(q[:, 0]) - halfgap, 1.)
    j = clip(g, openf)
    out = [j]
    out += hems(j, 'rib', skin, lambda m: .009, pick=True)
    for s in (-1, 1):  # zip tracks
        path = [surface_point(j, s * (.026 + .055 * smoothstep(hem_y + .08, ny - .03, y)), y) + [0, 0, .006] for y in np.linspace(hem_y + .03, ny - .08, 14)]
        out.append(tube(path, .0032, 5, 'metal', skin))
    for s in (-1, 1):
        path = [surface_point(j, s * (.1 + .035 * t), hem_y + .2 - .09 * t) + [0, 0, .004] for t in np.linspace(0, 1, 6)]
        out.append(tube(path, .004, 5, 'accent', skin))
    return out

def tee_garment(c, body, J):
    g = body.copy(); g.mat = 'tee'
    arm, _, neck = fields(g, J)
    g = clip(g, neck - .004 - g.P[:, 1]); arm, _, _ = fields(g, J)
    g = clip(g, .5 - arm); g = clip(g, g.P[:, 1] - (J[bi('pelvis')][1] + .03))
    N0 = g.normals(); g.P += N0 * .006; g.smooth(8, .5); keep_outside(g, N0, .0055)
    return g

def cargo_pockets(J, g, skin):
    out = []
    for s, sx in (('l', 1), ('r', -1)):
        hip, knee = J[bi('thigh_' + s)], J[bi('calf_' + s)]
        ys = np.linspace(.66, .44, 7) * 1.0
        ys = np.linspace(knee[1] + .2, knee[1] + .05, 7)
        G = []
        for y in ys:
            t = (hip[1] - y) / (hip[1] - knee[1]); c = hip + (knee - hip) * t
            row = []
            for a in np.linspace(-.75, .75, 7):
                d = np.array([sx * np.cos(a), 0, np.sin(a)])
                near = np.where((np.abs(g.P[:, 1] - y) < .03) & (sx * g.P[:, 0] > 0))[0]
                rad = ((g.P[near] - c) @ d).max()
                edge = min(1, (.75 - abs(a)) * 5) * (1 if ys[-1] < y < ys[0] else 0)
                row.append(c + d * (rad + .004 + .012 * edge) + [0, y - c[1], 0])
            G.append(row)
        G = np.array(G); m = grid(G, 'bottom_flat', flip=sx < 0); m.W = skin(m.P); out.append(m)
        out.append(tube(G[1] + [sx * .004, 0, 0], .006, 5, 'seam', skin))
    return out

# ------------------------------------------------------------------ shoes
def shoes(c, J, body):
    out = []
    n = len(B)
    for s, sx in (('l', 1), ('r', -1)):
        fv = body.P[(body.P[:, 1] < .095) & (sx * body.P[:, 0] > 0)]
        xz = fv[:, [0, 2]]; mean = xz.mean(0)
        axis = np.linalg.svd(xz - mean)[2][0]
        if axis[1] < 0: axis = -axis
        lat = np.array([axis[1], -axis[0]])
        u = (xz - mean) @ axis; v = (xz - mean) @ lat
        u0, u1 = u.min() - .012, u.max() + .016; vc = (v.max() + v.min()) / 2
        half = (v.max() - v.min()) / 2 + .008
        ball = J[bi('ball_' + s)]; ank = J[bi('foot_' + s)]
        ub = (ball[[0, 2]] - mean) @ axis; ua = (ank[[0, 2]] - mean) @ axis
        def place(uu, vv, y):
            p = mean + axis * uu + lat * (vc + vv); return [p[0], y, p[1]]
        def skin(P):
            W = np.zeros((len(P), n)); uu = (P[:, [0, 2]] - mean) @ axis
            toe = smoothstep(ub - .025, ub + .03, uu)
            cf = smoothstep(.1, .15, P[:, 1])
            W[:, bi('ball_' + s)] = toe * (1 - cf); W[:, bi('foot_' + s)] = (1 - toe) * (1 - cf); W[:, bi('calf_' + s)] = cf
            return W
        S = np.linspace(0, 1, 22)
        wprof = lambda t: half * np.interp(t, [0, .04, .12, .3, .45, .68, .84, .94, 1], [.42, .7, .86, .9, .86, 1.02, .9, .66, .3])
        hprof = lambda t: np.interp(t, [0, .05, .14, .25, .36, .5, .62, .74, .86, .95, 1], [.092, .112, .112, .105, .128, .110, .088, .072, .064, .052, .038])
        lift = lambda t: .016 * smoothstep(.68, 1, t)
        A = np.linspace(0, np.pi, 15)
        up = []
        for t in S:
            uu = u0 + .004 + (u1 - u0 - .008) * t; w = wprof(t); h = hprof(t)
            row = []
            for a in A:
                ca, sa = np.cos(a), np.sin(a)
                row.append(place(uu, np.sign(ca) * abs(ca) ** .7 * w, .03 + lift(t) + (h - .03 - lift(t) * .6) * sa ** .8))
            up.append(row)
        up = np.array(up)
        m = grid(up, 'shoe', flip=False); m.W = skin(m.P); out.append(m)
        K = 16; ang = np.linspace(0, 2 * np.pi, K, endpoint=False)
        sole = []
        for y, grow in ((.001, -.004), (.006, .004), (.022, .007), (.036, .002)):
            row = []
            tt = np.concatenate([np.linspace(0, 1, 20), np.linspace(1, 0, 20)])
            for i, t in enumerate(tt):
                side = 1 if i < 20 else -1
                uu = u0 + (u1 - u0) * t + grow * (1 if t > .5 else -1) * abs(2 * t - 1) ** 4
                row.append(place(uu, side * (wprof(t) + grow), y + lift(t) * (1 if y < .03 else .9)))
            sole.append(row)
        sole = np.array(sole)
        m = grid(sole, 'sole', closed=True); m.W = skin(m.P); out.append(m)
        # outsole and end caps
        for row, mat, rev in ((sole[0], 'outsole', True), (sole[-1], 'sole', False), (up[0], 'shoe', True), (up[-1], 'shoe', False)):
            P = np.concatenate([row, row.mean(0)[None]]); k = len(row)
            F = [[i, (i + 1) % k, k] for i in range(k)]
            cap = Mesh(P, [f[::-1] for f in F] if rev else F, None, None, mat); cap.W = skin(cap.P); out.append(cap)
        # laces, collar, heel tab, side flash
        for t in (.46, .53, .60, .67):
            i = t * 21; r = up[int(i)] * (1 - (i % 1)) + up[int(i) + 1] * (i % 1)
            out.append(tube(r[4:11] + [0, .0025, 0], .0033, 5, 'lace', skin))
        ring = [place(ua + .012 + np.sin(a) * .055, np.cos(a) * half * .74, .11 - .006 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 18, endpoint=False)]
        out.append(tube(ring, .009, 6, 'lace', skin, closed=True))
        for side in (0, 1):
            cols = (12, 13) if side else (2, 1)
            path = []
            for i, t in enumerate(np.linspace(.08, .66, 12)):
                k = t * 21; r = up[int(k)] * (1 - (k % 1)) + up[int(k) + 1] * (k % 1)
                f = i / 11; idx = 2.6 - 1.7 * f
                col = idx if not side else 14 - idx
                a = r[int(col)] * (1 - col % 1) + r[min(int(col) + 1, 14)] * (col % 1)
                out_dir = norm(a - r.mean(0)); path.append(a + out_dir * .0015)
            out.append(tube(path, np.linspace(.0085, .0025, 12), 5, 'accent', skin, flat=.35))
    return out

# ------------------------------------------------------------------ head details
def eyes(V, J, skin_head):
    lines = open(os.path.join(mh.D, 'low-poly.mhclo')).read().split('\n')
    sc = {}
    refs = []; on = False
    for l in lines:
        p = l.split()
        if not p: continue
        if p[0] in ('x_scale', 'y_scale', 'z_scale'):
            ax = 'xyz'.index(p[0][0]); sc[ax] = abs(V[int(p[1]), ax] - V[int(p[2]), ax]) / float(p[3])
        elif p[0] == 'verts': on = True
        elif on and len(p) == 9:
            refs.append(sum(float(p[3 + k]) * V[int(p[k])] for k in range(3)) + np.array([float(p[6 + a]) * sc[a] for a in range(3)]))
        elif on and len(p) == 1: refs.append(V[int(p[0])])
    _, VT, faces = mh.load_obj(os.path.join(mh.D, 'low-poly.obj'))
    F, UV = [], []
    for fs in faces.values():
        for f in fs:
            for k in range(1, len(f) - 1):
                t = [f[0], f[k], f[k + 1]]; F.append([c[0] for c in t]); UV.append([VT[c[1]] for c in t])
    P = np.array(refs); W = np.zeros((len(P), len(B))); W[:, bi('head')] = 1
    return Mesh(P, F, UV, W, 'eye')

def head_info(V):
    el = V[mh.GV['helper-l-eye']].mean(0); er = V[mh.GV['helper-r-eye']].mean(0)
    return (el + er) / 2, el, er

def hairline(P, eye):
    """Signed distance-like field: positive on the scalp."""
    rel = P - [0, eye[1], 0]
    zc = eye[2] - .085
    th = np.abs(np.arctan2(rel[:, 0], rel[:, 2] - zc))          # 0 front, pi back
    y = np.interp(th, [0, .45, .75, 1.05, 1.3, 1.45, 1.6, 1.9, 2.3, 3.15], [.072, .068, .062, .045, -.004, .012, .042, -.01, -.055, -.062])
    return rel[:, 1] - y

def ribbon(pts, width, side, mat):
    n = len(pts); side = norm(side)
    w = width * np.linspace(1, .12, n)
    G = np.stack([pts - side * w[:, None] / 2, pts + side * w[:, None] / 2], 1)
    return grid(G, mat)

def merge(ms, mat):
    P, F, UV, W = [], [], [], []; o = 0
    for m in ms:
        P.append(m.P); F.append(m.F + o); UV.append(m.UV); W.append(m.W); o += len(m.P)
    return Mesh(np.concatenate(P), np.concatenate(F), np.concatenate(UV), np.concatenate(W), mat)

def strands(rng, roots, normals, flow, length, lift, width, curl, mat, segs=4):
    out = []
    for p, n, f, L in zip(roots, normals, flow, length):
        f = norm(f - n * (f @ n))
        side = norm(np.cross(n, f))
        pts = []
        phase = rng.uniform(0, 6.28)
        for k in range(segs + 1):
            t = k / segs
            q = p + f * L * t + n * L * lift * (1.7 * t - 1.1 * t * t)
            if curl:
                q = q + (side * np.cos(phase + t * 7.5) + n * np.sin(phase + t * 7.5) + n * .6) * curl * min(1, t * 3)
            pts.append(q)
        out.append(ribbon(np.array(pts), width, side + rng.normal(0, .15, 3), mat))
    return out

def sample_surface(m, n, rng, sel):
    tri = m.P[m.F]; area = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1)
    keep = sel(tri.mean(1)); area = area * keep
    idx = rng.choice(len(area), n, p=area / area.sum())
    r1, r2 = np.sqrt(rng.random(n)), rng.random(n)
    L = np.stack([1 - r1, r1 * (1 - r2), r1 * r2], 1)
    N = m.normals()
    return (tri[idx] * L[..., None]).sum(1), norm((N[m.F[idx]] * L[..., None]).sum(1))

def hair(c, body, V, J):
    rng = np.random.default_rng(11 if c['style'] == 'quiff' else 23)
    eye, el, er = head_info(V)
    head = body.copy()
    head = clip(head, head.W[:, bi('head')] - .5)
    cap = clip(head, hairline(head.P, eye) - .002)
    N = cap.normals()
    topness = smoothstep(eye[1] + .055, eye[1] + .11, cap.P[:, 1])
    edge = smoothstep(0, .03, hairline(cap.P, eye))
    thick = .0018 + topness * edge * (.017 if c['style'] == 'quiff' else .02) + .002 * edge
    cap.P += N * thick[:, None]
    cap.P += N * ((vnoise(cap.P, 130, 2) - .5) * .006 * topness * edge)[:, None]
    cap.mat = 'haircap'
    head_w = np.zeros(len(B)); head_w[bi('head')] = 1
    pieces = []
    top_sel = lambda p: hairline(p, eye) > .012
    if c['style'] == 'quiff':
        r, n = sample_surface(cap, 1300, rng, lambda p: (p[:, 1] > eye[1] + .075) & top_sel(p))
        flow = np.stack([.75 + r[:, 0] * 2, np.full(len(r), -.22), -np.ones(len(r))], 1) + rng.normal(0, .07, (len(r), 3))
        front = smoothstep(eye[2] - .075, eye[2] - .005, r[:, 2])
        L = .036 + .026 * front + rng.uniform(-.006, .009, len(r))
        for i in range(len(r)):
            pieces += strands(rng, r[i:i + 1], n[i:i + 1], flow[i:i + 1], L[i:i + 1], .07 + .11 * front[i], .0062, 0, 'hair', 4)
        r, n = sample_surface(cap, 700, rng, lambda p: (p[:, 1] <= eye[1] + .085) & top_sel(p))
        flow = np.tile([0, -.5, -1.], (len(r), 1)) + rng.normal(0, .15, (len(r), 3))
        pieces += strands(rng, r, n, flow, rng.uniform(.012, .022, len(r)), .08, .0032, 0, 'hair', 2)
    else:
        r, n = sample_surface(cap, 850, rng, lambda p: (p[:, 1] > eye[1] + .06) & top_sel(p))
        flow = rng.normal(0, 1, (len(r), 3)) + [0, .2, .5]
        pieces += strands(rng, r, n, flow, rng.uniform(.028, .044, len(r)), .3, .0062, .0046, 'hair', 5)
        r, n = sample_surface(cap, 450, rng, lambda p: (p[:, 1] <= eye[1] + .07) & top_sel(p))
        pieces += strands(rng, r, n, rng.normal(0, 1, (len(r), 3)) - [0, 1, 0], rng.uniform(.012, .02, len(r)), .15, .0035, .002, 'hair', 3)
    # eyebrows
    for e, sx in ((el, 1), (er, -1)):
        for i in range(170):
            t = rng.random()
            x = e[0] - sx * .019 + sx * t * .048
            y = e[1] + .0185 + .0055 * np.sin(t * 2.4) - .004 * t ** 4 + rng.normal(0, .0017) * (1 - .6 * t)
            p = surface_point(head, x, y)
            d = np.array([sx, .7 - 1.2 * t, -.1 - .5 * t])
            pieces += strands(rng, [p + [0, 0, .0003]], [np.array([0, 0, 1.])], [d], [rng.uniform(.0045, .0075)], .03, .00085, 0, 'brow', 2)
    if c['beard']:
        mouth_y = eye[1] - .072
        def beard_sel(p):
            rel = p[:, 1] - eye[1]
            lips = (np.abs(p[:, 1] - mouth_y) < .011) & (np.abs(p[:, 0]) < .03)
            line = np.interp(np.abs(p[:, 0]), [0, .02, .045, .08], [-.056, -.058, -.078, -.035])
            return (rel < line) & (rel > -.135) & (p[:, 2] > eye[2] - .085) & ~lips
        r, n = sample_surface(head, 1300, rng, beard_sel)
        flow = np.tile([0, -1., .1], (len(r), 1)) + rng.normal(0, .3, (len(r), 3))
        pieces += strands(rng, r, n, flow, rng.uniform(.006, .011, len(r)), .18, .0028, 0, 'hair', 2)
    for p in pieces: p.W = np.tile(head_w, (len(p.P), 1))
    hm = merge([p for p in pieces if p.mat == 'hair'], 'hair'); br = merge([p for p in pieces if p.mat == 'brow'], 'brow')
    return [cap, hm, br]

def lashes(V, J):
    out = []
    for s in 'lr':
        eye = V[mh.GV[f'helper-{s}-eye']].mean(0)
        ids = mh.GV[f'helper-{s}-eyelashes-2']
        m = {v: i for i, v in enumerate(ids)}
        for k in ('1', '2'):
            ids = mh.GV[f'helper-{s}-eyelashes-{k}']; m = {v: i for i, v in enumerate(ids)}
            F = []
            for f in mh.FACES[f'helper-{s}-eyelashes-{k}']:
                for j in range(1, len(f) - 1): F.append([m[f[0][0]], m[f[j][0]], m[f[j + 1][0]]])
            P = V[ids].copy()
            base = P[np.argsort(np.linalg.norm(P - eye, axis=1))[:len(P) // 2]]
            t = cKDTree(base); _, i = t.query(P); P = base[i] + (P - base[i]) * .3
            W = np.zeros((len(P), len(B))); W[:, bi('head')] = 1
            out.append(Mesh(P, F, None, W, 'lash'))
    return out

def accessories(c, J, skin):
    """Steel kada on the right wrist."""
    e, h = J[bi('lowerarm_r')], J[bi('hand_r')]
    d = norm(h - e); a = norm(np.cross(d, [0, 0, 1])); b = np.cross(d, a)
    ctr = e + (h - e) * .965
    ring = [ctr + (a * np.cos(t) * .031 + b * np.sin(t) * .029) for t in np.linspace(0, 2 * np.pi, 24, endpoint=False)]
    W = lambda P: np.tile(np.eye(len(B))[bi('lowerarm_r')], (len(P), 1))
    return [tube(ring, .0045, 8, 'metal', W, closed=True)]

# ------------------------------------------------------------------ textures
def mask_tex(name, size):
    return np.array(Image.open(os.path.join(mh.D, name)).convert('L').resize((size, size))) / 255.

def skin_texture(c, body, V, size=2048):
    pos, nrm, mask = paint.raster([body], size)
    p = pos[mask]; n = nrm[mask]
    eye, el, er = head_info(V)
    col = np.tile(rgb(c['skin']), (len(p), 1))
    def mix(w, colour):
        w = np.clip(w, 0, 1)[:, None]; col[:] = col * (1 - w) + np.asarray(colour) * w
    mot = vnoise(p, 45, 1) - .5; fine = vnoise(p, 420, 2) - .5; pore = vnoise(p, 1100, 3) - .5
    col *= (1 + .10 * mot + .08 * fine + .07 * pore)[:, None]
    g = lambda ctr, sx, sy: np.exp(-(((p[:, 0] - ctr[0]) / sx) ** 2 + ((p[:, 1] - ctr[1]) / sy) ** 2)) * (n[:, 2] > .1) * (p[:, 1] > eye[1] - .2)
    for sx in (-1, 1): mix(.22 * g((sx * .047, eye[1] - .04), .024, .018), rgb('a44f3e'))
    mix(.22 * g((0, eye[1] - .038), .012, .012), rgb('9c4a39'))
    for e in (el, er):
        mix(.25 * g((e[0], e[1] - .001), .022, .012), rgb('5a3526'))
        d = np.hypot((p[:, 0] - e[0]) / .0155, (p[:, 1] - e[1] - .001) / .0062)
        mix(.34 * np.exp(-((d - 1) / .2) ** 2) * (p[:, 1] > e[1] - .001) * (p[:, 2] > e[2]), rgb('180e0a'))
    lips = mask_tex('mpfb_lips.jpg', size)[mask]
    mix(lips * .9, rgb(c['lip']) * (1 + .12 * fine[:, None] + .1 * pore[:, None]))
    mix(mask_tex('mpfb_fingernails.jpg', size)[mask] * .45, rgb('c99485'))
    mix(mask_tex('mpfb_ears.jpg', size)[mask] * .18, rgb('a4503c'))
    rel = p[:, 1] - eye[1]; ax = np.abs(p[:, 0])
    line = np.interp(ax, [0, .02, .045, .085], [-.052, -.056, -.078, -.025])
    jaw = smoothstep(line + .008, line - .012, rel) * smoothstep(-.165, -.13, rel) * smoothstep(eye[2] - .12, eye[2] - .07, p[:, 2])
    grain = .55 + 1.1 * (vnoise(p, 900, 7) > .52) * vnoise(p, 260, 8)
    mix(jaw * (1 - lips) * c['stubble'] * grain * .62, rgb('2a1d18'))
    hl = hairline(p, eye)
    scalp = smoothstep(-.003, .009, hl + (vnoise(p, 260, 4) - .5) * .007) * (p[:, 1] > eye[1] - .08)
    mix(scalp * (.72 + .25 * vnoise(p, 700, 5)), rgb(c['hair']))
    for e, sx in ((el, 1), (er, -1)):
        t = np.clip((p[:, 0] - (e[0] - sx * .019)) * sx / .048, 0, 1)
        by = e[1] + .0185 + .0055 * np.sin(t * 2.4) - .004 * t ** 4
        inx = smoothstep(-.004, .006, (p[:, 0] - (e[0] - sx * .019)) * sx) * smoothstep(.054, .042, (p[:, 0] - (e[0] - sx * .019)) * sx)
        mix(.55 * inx * np.exp(-((p[:, 1] - by) / (.0042 * (1 - .4 * t))) ** 2) * (p[:, 2] > e[2] - .02), rgb('1a120e'))
    img = np.zeros((size, size, 3)); img[mask] = col
    return paint.jpg(paint.dilate(img, mask), 90)

def cloth_texture(meshes, colour, kind, J, size=1024, extra=None):
    pos, nrm, mask = paint.raster(meshes, size)
    p = pos[mask]; n = nrm[mask]
    col = np.tile(rgb(colour), (len(p), 1))
    big = vnoise(p, 9, 1) - .5; heather = vnoise(p, 650, 2) - .5; mid = vnoise(p, 60, 3) - .5
    amt = {'fleece': .16, 'twill': .12, 'jersey': .08, 'nylon': .07}[kind]
    col *= (1 + .10 * big + amt * heather + .06 * mid)[:, None]
    col *= (.90 + .10 * smoothstep(-.6, .5, n[:, 1]))[:, None]
    if extra: extra(p, n, col)
    img = np.zeros((size, size, 3)); img[mask] = col
    return paint.jpg(paint.dilate(img, mask), 86)

def stitch(col, d, along, colour=1.35):
    """Seam: a darker groove with a dashed stitch line beside it."""
    col *= (1 - .35 * np.exp(-(d / .0022) ** 2))[:, None]
    dash = np.exp(-((np.abs(d) - .0055) / .0013) ** 2) * (np.sin(along * 900) > -.2)
    col *= (1 + (colour - 1) * dash)[:, None]

def make_extras(c, J):
    emb = paint.emblem()
    ny = J[bi('neck_01')][1]
    def top(p, n, col):
        if c['top'] == 'hoodie':
            u = .5 - p[:, 0] / .27; v = (ny - .2 - p[:, 1]) / .27          # mirrored: read from behind
            sel = (n[:, 2] < -.3) & (u > 0) & (u < 1) & (v > 0) & (v < 1) & (np.abs(p[:, 0]) < .16)
            a = emb[(v[sel] * 511).astype(int), (u[sel] * 511).astype(int)]
            col[sel] = col[sel] * (1 - a[:, None]) + rgb(c['accent']) * a[:, None]
        for s in 'lr':
            u_, e = J[bi('upperarm_' + s)], J[bi('lowerarm_' + s)]
            d = norm(e - u_); t = (p - u_) @ d
            arm = (np.sign(p[:, 0]) == (1 if s == 'l' else -1)) & (np.abs(p[:, 0]) > abs(u_[0]) - .02)
            band = arm & (((t > .15) & (t < .175)) | ((t > .188) & (t < .198)))
            col[band] = rgb(c['accent'])
            stitch(col, np.where(arm, t - .005, 1), p[:, 2] + p[:, 0])
    def bottom(p, n, col):
        stitch(col, np.where(np.abs(n[:, 0]) > .5, p[:, 2] - J[bi('thigh_l')][2], 1), p[:, 1])
        stitch(col, np.where((np.abs(p[:, 0]) < .018) & (p[:, 1] > J[bi('thigh_l')][1] - .1), p[:, 0], 1), p[:, 1])
        wear = np.exp(-((p[:, 1] - J[bi('calf_l')][1]) / .12) ** 2) + .8 * np.exp(-((p[:, 1] - J[bi('thigh_l')][1] + .14) / .1) ** 2)
        col *= (1 + .16 * wear * (n[:, 2] > .3) * vnoise(p, 35, 9))[:, None]
    return top, bottom

# ------------------------------------------------------------------ export
def materials(c, tex):
    def M(color='ffffff', rough=.8, metal=0, tex_=None, normal=None, double=False, tile=14, nscale=.5):
        return dict(color=color, rough=rough, metal=metal, tex=tex_, normal=normal, double=double, tile=tile, nscale=nscale)
    knit, twill = tex['knit'], tex['twill']
    hood = c['top'] == 'hoodie'
    shade = lambda h, k: ''.join(f'{int(x * 255 * k):02x}' for x in np.clip(rgb(h), 0, 1))
    return {
     'skin': M(rough=.56, tex_=tex['skin']),
     'eye': M(rough=.12, tex_=tex['eye']),
     'lash': M('100a08', .7, double=True),
     'haircap': M(shade(c['hair'], 1.1), .75),
     'hair': M(shade(c['hair'], 1.5), .62, double=True),
     'brow': M('2a1c16', .85, double=True),
     'top': M(rough=.92 if hood else .55, tex_=tex['top'], normal=knit if hood else twill, double=True, tile=22 if hood else 30, nscale=.45 if hood else .3),
     'pocket': M(rough=.92, tex_=tex['top'], normal=knit, double=True, tile=22, nscale=.45),
     'hood': M(shade(c['top_color'], .93), .92, double=True),
     'rib': M(shade(c['top_color'], .72), .95, normal=knit, tile=6),
     'tee': M(rough=.9, tex_=tex.get('tee'), normal=knit, tile=30, nscale=.25, double=True),
     'bottom': M(rough=.86, tex_=tex['bottom'], normal=twill, double=True, tile=30, nscale=.6),
     'bottom_flat': M(shade(c['bottom_color'], .96), .86, double=True),
     'seam': M(shade(c['bottom_color'], .7), .9),
     'shoe': M(c['shoe'], .52, normal=knit, tile=5, double=True, nscale=.25),
     'sole': M(c['sole'], .68, double=True),
     'outsole': M('3a352f', .9, double=True),
     'lace': M('d9d5cc' if hood else '3a3a3f', .85),
     'accent': M(c['accent'], .5, double=True),
     'metal': M('b9bcc2', .28, 1.0),
    }

def lin(h): return [float(x) ** 2.2 for x in rgb(h)] + [1.0]

def export(path, name, parts, mats, J):
    g = GLB(); joints = g.skeleton(B, mh.PARENT, J)
    ibm = np.tile(np.eye(4), (len(B), 1, 1)); ibm[:, :3, 3] = -J
    skin = g.add('skins', {'joints': joints, 'skeleton': joints[0], 'inverseBindMatrices': g.acc(ibm.transpose(0, 2, 1).reshape(len(B), 16), 'MAT4', 5126)})
    g.g['samplers'] = [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}]
    texcache = {}
    def texture(t):
        key = id(t)
        if key not in texcache:
            img = g.add('images', {'bufferView': g.view(t[0]), 'mimeType': t[1]})
            texcache[key] = g.add('textures', {'source': img, 'sampler': 0})
        return texcache[key]
    matidx = {}
    def material(k):
        if k not in matidx:
            m = mats[k]
            d = {'name': k, 'doubleSided': m['double'], 'pbrMetallicRoughness': {'baseColorFactor': lin(m['color']), 'metallicFactor': m['metal'], 'roughnessFactor': m['rough']}}
            if m['tex']: d['pbrMetallicRoughness']['baseColorTexture'] = {'index': texture(m['tex'])}
            if m['normal']:
                d['normalTexture'] = {'index': texture(m['normal']), 'scale': m['nscale'], 'extensions': {'KHR_texture_transform': {'scale': [m['tile'], m['tile']]}}}
                g.g['extensionsUsed'] = ['KHR_texture_transform']
            matidx[k] = g.add('materials', d)
        return matidx[k]
    tris = 0
    for part, meshes in parts.items():
        bymat = {}
        for m in meshes:
            d = mats[m.mat]; col = None; key = m.mat
            if not d['tex'] and not d['normal']:                 # flat colours share one material via vertex colour
                key = f"flat_{int(d['metal'])}_{int(d['rough'] > .65)}"
                mats.setdefault(key, dict(d, color='ffffff', double=True, rough=.3 if d['metal'] else (.82 if d['rough'] > .65 else .55)))
                col = lin(d['color'])[:3]
            m.col = col; bymat.setdefault(key, []).append(m)
        prims = []
        for k, ms in bymat.items():
            m = merge(ms, k) if len(ms) > 1 else ms[0]
            cols = np.concatenate([np.tile(x.col, (len(x.P), 1)) for x in ms]) if ms[0].col is not None else None
            N = m.normals()
            corner_v = m.F.reshape(-1); uv = m.UV.reshape(-1, 2)
            key = np.stack([corner_v, np.round(uv[:, 0] * 1e5), np.round(uv[:, 1] * 1e5)], 1).astype(np.int64)
            uniq, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
            vid = corner_v[first]; U = uv[first].copy(); U[:, 1] = 1 - U[:, 1]
            W = m.W[vid]; top4 = np.argsort(-W, axis=1)[:, :4]; w4 = np.take_along_axis(W, top4, 1)
            w4 = w4 / np.maximum(w4.sum(1, keepdims=True), 1e-9)
            top4 = np.where(w4 > 0, top4, 0)
            big = len(vid) > 65535
            prims.append({'attributes': {
                'POSITION': g.acc(m.P[vid], 'VEC3', 5126, 34962, True), 'NORMAL': g.acc(N[vid], 'VEC3', 5126, 34962),
                'TEXCOORD_0': g.acc(U, 'VEC2', 5126, 34962), 'JOINTS_0': g.acc(top4, 'VEC4', 5121, 34962),
                'WEIGHTS_0': g.acc(w4, 'VEC4', 5126, 34962)},
                'indices': g.acc(inv.reshape(-1), 'SCALAR', 5125 if big else 5123, 34963), 'material': material(k)})
            if cols is not None: prims[-1]['attributes']['COLOR_0'] = g.acc(cols[vid], 'VEC3', 5126, 34962)
            tris += len(m.F)
        mesh = g.add('meshes', {'name': part, 'primitives': prims})
        g.g['scenes'][0]['nodes'].append(g.add('nodes', {'name': part, 'mesh': mesh, 'skin': skin}))
    g.g['asset']['extras'] = {'character': name, 'units': 'metres', 'up': '+Y', 'forward': '+Z'}
    g.write(path)
    return tris

def build(name):
    c = CHARS[name]
    V, J = load(c); W = mh.weight_matrix()
    body = body_mesh(V, W)
    bodyskin = Skin(body.P, body.W)
    eye_tex = Image.open(os.path.join(mh.D, 'brown_eye.png')).convert('RGBA')
    bg = Image.new('RGBA', eye_tex.size, (232, 224, 216, 255)); bg.alpha_composite(eye_tex)
    tex = {'eye': paint.jpg(np.array(bg.convert('RGB').resize((256, 256))) / 255., 90),
           'knit': paint.normal_tile('knit'), 'twill': paint.normal_tile('twill')}
    top, hem_y = top_garment(c, body, J, bodyskin)
    bottom, waist, ankle = bottom_garment(c, body, J)
    garm = Skin(np.concatenate([top.P, bottom.P]), np.concatenate([top.W, bottom.W]))
    topskin = Skin(top.P, top.W)
    top_parts = hoodie_extras(c, top, J, topskin, hem_y) if c['top'] == 'hoodie' else []
    if c['top'] == 'hoodie':
        top_parts = [top] + hems(top, 'rib', topskin, lambda m: .0095 if m[1] < J[bi('neck_01')][1] - .1 else 0, pick=True) + top_parts
    else:
        tee = tee_garment(c, body, J)
        top_parts = [tee] + hems(tee, 'tee', topskin, .004)[:] + jacket_parts(c, top, J, topskin, hem_y)
    bskin = Skin(bottom.P, bottom.W)
    bottom_parts = [bottom] + hems(bottom, 'seam', bskin, lambda m: .007 if m[1] > .5 else .0065, pick=True)
    if c['top'] == 'jacket': bottom_parts += cargo_pockets(J, bottom, bskin)
    # visible skin only: head, neck, hands
    arm, wt, neck = fields(body, J)
    visible = np.maximum(body.P[:, 1] - (neck - (.045 if c['top'] == 'hoodie' else .11)), np.where(wt > -.5, wt - .86, -1.))
    skin_mesh = clip(body, visible)
    topfx, botfx = make_extras(c, J)
    tex['skin'] = skin_texture(c, skin_mesh, V)
    main_top = [m for m in top_parts if m.mat in ('top', 'pocket')]
    tex['top'] = cloth_texture([m for m in main_top if m.mat == 'top'], c['top_color'], 'fleece' if c['top'] == 'hoodie' else 'nylon', J, extra=topfx)
    if c['top'] == 'jacket':
        tex['tee'] = cloth_texture([m for m in top_parts if m.mat == 'tee' and len(m.F) > 500], c['tee'], 'jersey', J, 512)
    tex['bottom'] = cloth_texture([bottom], c['bottom_color'], 'twill', J, extra=botfx)
    parts = {
        'Body': [skin_mesh],
        'Face': [eyes(V, J, None)] + lashes(V, J),
        'Hair': hair(c, body, V, J),
        'Top': top_parts,
        'Bottom': bottom_parts,
        'Shoes': shoes(c, J, body),
        'Accessory': accessories(c, J, bodyskin),
    }
    path = os.path.join(OUT, name + '.glb')
    tris = export(path, name, parts, materials(c, tex), J)
    top_y = max(m.P[:, 1].max() for ms in parts.values() for m in ms)
    print(name, 'tris', tris, 'KB', os.path.getsize(path) // 1024, 'height incl hair', round(float(top_y), 3), 'hip', round(float(J[bi('pelvis')][1]), 4))
    return J

if __name__ == '__main__':
    for n in (sys.argv[1:] or CHARS): build(n)
