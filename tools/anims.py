"""Procedural animation authoring (IK legs, FK arms) -> ../assets/animations.glb
Rest pose bones are world-aligned (identity rotation), so every key is a plain local quaternion."""
import json, os
import numpy as np
from scipy.spatial.transform import Rotation as Rot
import build, mh
from geo import norm
from glb import GLB

B = mh.BONES; bi = B.index; P = mh.PARENT
_, J = build.load(build.CHARS['arjun'])
FPS = 30
HIP = J[bi('pelvis')]
ANK = {s: J[bi('foot_' + s)] for s in 'lr'}
AY = ANK['l'][1]
SX = {'l': 1, 'r': -1}

def E(x=0, y=0, z=0): return Rot.from_euler('YXZ', [y, x, z], degrees=True)

def frame(d, pole):
    d = norm(d); p = norm(pole - d * np.dot(pole, d))
    return np.stack([d, p, np.cross(d, p)], 1)

def align(d0, p0, d1, p1): return Rot.from_matrix(frame(d1, p1) @ frame(d0, p0).T)

def curl_axis(s):
    h = J[bi('hand_' + s)]; f = J[bi('middle_01_' + s)] - h
    across = J[bi('index_01_' + s)] - J[bi('pinky_01_' + s)]
    n = norm(np.cross(f, across)) * (-SX[s])
    if n[0] * SX[s] > 0: n = -n          # palm faces the body
    return norm(np.cross(f, n)), n
CURL = {s: curl_axis(s) for s in 'lr'}

def solve(p):
    """p: dict describing one pose. Returns (local rotations, pelvis translation)."""
    local = [Rot.identity()] * len(B); world = [Rot.identity()] * len(B); pos = [None] * len(B)
    pelvis_t = HIP + np.array(p.get('pelvis', (0, 0, 0)), float)
    def put(name, rot_local=None, rot_world=None):
        i = bi(name); par = P[i]
        pw = world[par] if par >= 0 else Rot.identity()
        if rot_world is None: rot_world = pw * (rot_local or Rot.identity())
        local[i] = pw.inv() * rot_world; world[i] = rot_world
        if name == 'pelvis': pos[i] = pelvis_t
        else: pos[i] = (pos[par] + pw.apply(J[i] - J[par])) if par >= 0 else J[i]
    put('Root')
    put('pelvis', E(*p.get('hips', (0, 0, 0))))
    sp = np.array(p.get('spine', (0, 0, 0)), float)
    for k, f in zip(('spine_01', 'spine_02', 'spine_03'), (.3, .35, .35)): put(k, E(*(sp * f)))
    hd = np.array(p.get('head', (0, 0, 0)), float)
    put('neck_01', E(*(hd * .4))); put('head', E(*(hd * .6)))
    chest = world[bi('spine_03')]
    for s in 'lr':
        sx = SX[s]
        put('clavicle_' + s, E(z=sx * p.get('shrug', 0)))
        # --- arms: directions given in chest space as (outward, up, forward)
        upper, fore = p['arm_' + s]
        cv = lambda v: norm(np.array([v[0] * sx, v[1], v[2]], float))
        d1, d2 = cv(upper), cv(fore)
        u0 = J[bi('lowerarm_' + s)] - J[bi('upperarm_' + s)]; f0 = J[bi('hand_' + s)] - J[bi('lowerarm_' + s)]
        fwd = np.array([0, 0, 1.])
        bend = d2 - d1 * np.dot(d1, d2)
        hint = fwd - d1 * np.dot(d1, fwd)
        if np.linalg.norm(hint) < .25: hint = np.array([0, 1., 0]) - d1 * d1[1]
        k = np.clip(np.linalg.norm(bend) * 2.5, 0, 1)
        if k > 0 and np.dot(norm(bend), norm(hint)) < -.5: k = 1
        pole = norm(bend) * k + norm(hint) * (1 - k)
        Ru = align(u0, fwd, d1, pole)
        put('upperarm_' + s, rot_world=chest * Ru)
        fpole = pole - d2 * np.dot(pole, d2)
        if np.linalg.norm(fpole) < .2: fpole = -d1
        f_pole0 = fwd
        Rf = align(f0, f_pole0, d2, -d1 + d2 * np.dot(d1, d2) if k > .5 else fpole)
        put('lowerarm_' + s, rot_world=chest * Rf)
        put('hand_' + s, Rot.identity())
        axis, _ = CURL[s]
        curl = p.get('curl_' + s, p.get('curl', 28))
        for f in ('index', 'middle', 'ring', 'pinky'):
            extra = {'index': -6, 'middle': 0, 'ring': 5, 'pinky': 9}[f]
            for n, m in (('01', .8), ('02', 1.15), ('03', .9)):
                put(f'{f}_{n}_{s}', Rot.from_rotvec(axis * np.radians((curl + extra) * m)))
        for n in ('01', '02', '03'):
            put(f'thumb_{n}_{s}', Rot.from_rotvec(axis * np.radians(curl * .28)))
    # --- legs: two-bone IK to ankle targets (world space)
    for s in 'lr':
        ik = p['foot_' + s]
        target = np.array(ik[:3], float); pitch = ik[3]; yaw = ik[4] if len(ik) > 4 else 0
        lift = .105 * np.sin(np.radians(pitch)) if pitch > 0 else .06 * np.sin(np.radians(-pitch))
        target[1] = max(target[1], AY + lift * .85)          # keep toe / heel above the floor
        hipw = pos[bi('pelvis')] + world[bi('pelvis')].apply(J[bi('thigh_' + s)] - HIP)
        t0 = J[bi('calf_' + s)] - J[bi('thigh_' + s)]; c0 = J[bi('foot_' + s)] - J[bi('calf_' + s)]
        a, b = np.linalg.norm(t0), np.linalg.norm(c0)
        d = target - hipw; L = np.clip(np.linalg.norm(d), abs(a - b) + .02, (a + b) * .998); d = norm(d)
        pole = norm(np.array(p.get('knee_' + s, (SX[s] * .08, 0, 1)), float))
        perp = norm(pole - d * np.dot(d, pole))
        cosA = (a * a + L * L - b * b) / (2 * a * L)
        td = d * cosA + perp * np.sqrt(max(1 - cosA ** 2, 0))
        knee = hipw + td * a; ankle = hipw + d * L
        rest_pole = np.array([0, 0, 1.])
        shin = ankle - knee
        # the knee hinge plane is shared by thigh and shin
        put('thigh_' + s, rot_world=align(t0, rest_pole, td, perp - td * np.dot(td, perp)))
        put('calf_' + s, rot_world=align(c0, rest_pole, shin, perp - norm(shin) * np.dot(norm(shin), perp)))
        put('foot_' + s, rot_world=E(pitch, yaw, 0))
        put('ball_' + s, E(x=-max(pitch, 0) * .7 * float(np.clip((AY + .2 - target[1]) / .14, 0, 1))))
    return np.array([r.as_quat() for r in local]), pelvis_t

# ------------------------------------------------------------------ helpers
def curve(keys, t, period=None):
    """Smooth (Catmull-Rom) interpolation of [(time, vector), ...]."""
    T = np.array([k[0] for k in keys], float); V = np.array([k[1] for k in keys], float)
    if period:
        t = t % period; n = len(T)
        T = np.concatenate([T[-2:] - period, T, T[:2] + period]); V = np.concatenate([V[-2:], V, V[:2]])
    t = np.clip(t, T[0], T[-1])
    i = min(max(np.searchsorted(T, t, 'right') - 1, 0), len(T) - 2)
    t0, t1 = T[i], T[i + 1]; h = t1 - t0; u = (t - t0) / h
    m0 = (V[i + 1] - V[max(i - 1, 0)]) / (t1 - T[max(i - 1, 0)])
    m1 = (V[min(i + 2, len(T) - 1)] - V[i]) / (T[min(i + 2, len(T) - 1)] - t0)
    u2, u3 = u * u, u * u * u
    return (2*u3 - 3*u2 + 1) * V[i] + (u3 - 2*u2 + u) * h * m0 + (-2*u3 + 3*u2) * V[i + 1] + (u3 - u2) * h * m1

def keyed(keys, t, period=None):
    """keys: [(time, posedict)] -> interpolated posedict."""
    out = {}
    for name in keys[0][1]:
        vals = [(k, np.array(p[name], float)) for k, p in keys]
        if name.startswith('arm_'):
            v = curve([(k, x.reshape(-1)) for k, x in vals], t, period); out[name] = v.reshape(2, 3)
        else:
            v = curve([(k, np.atleast_1d(x)) for k, x in vals], t, period); out[name] = v if len(v) > 1 else float(v[0])
    return out

def foot(s, x=0, y=0, z=0, pitch=0, yaw=None):
    base = ANK[s]
    return (base[0] + x * SX[s], AY + y, z, pitch, SX[s] * 6 if yaw is None else yaw)

def stand(**kw):
    p = dict(pelvis=(0, -.012, 0), hips=(0, 0, 0), spine=(1, 0, 0), head=(0, 0, 0), shrug=-2, curl=24,
             arm_l=((.17, -1, -.02), (.12, -1, .2)), arm_r=((.17, -1, -.02), (.12, -1, .2)),
             knee_l=(.12, 0, 1), knee_r=(-.12, 0, 1),
             foot_l=foot('l', -.035, 0, -.01), foot_r=foot('r', -.035, 0, .03))
    p.update(kw); return p

# ------------------------------------------------------------------ clips
def idle(t):
    T = 4.0; w = 2 * np.pi * t / T
    br = np.sin(2 * w); sway = np.sin(w)
    return stand(pelvis=(.014 * sway, -.014 + .003 * br, .004 * np.cos(w)), hips=(0, 2 * sway, -1.6 * sway),
                 spine=(1.2 + 1.3 * br, -1.5 * sway, 1.6 * sway), head=(-.8 * br, 5 * np.sin(w + .9), -.8 * sway), shrug=-2 + 1.1 * br,
                 arm_l=((.17 + .012 * br, -1, -.02), (.12, -1, .2 + .025 * sway)),
                 arm_r=((.17 + .012 * br, -1, -.02), (.12, -1, .2 - .025 * sway)))

def locomotion(T, stance, front, back, kick, knee_h, lean, bob, drop, arm_amp, elbow, sprint=False):
    """Run cycle. Left foot strikes at phase 0; ground speed = (front-back) / (stance*T)."""
    def path(ph):
        ph %= 1
        if ph < stance:                                   # planted: constant backward speed
            u = ph / stance
            z = front + (back - front) * u
            pitch = np.interp(u, [0, .2, .6, 1], [-8, 0, 8, 42])
            y = np.interp(u, [0, .6, 1], [.008, 0, .075])
        else:
            u = (ph - stance) / (1 - stance)
            sp = (back - front) / stance * (1 - stance)   # matches stance velocity
            z, y, pitch = curve([(0, (back, .075, 42)), (.18, (back - .06, kick * .75, 80)), (.4, (back * .35, kick, 74)),
                                 (.66, (front * .75, knee_h, 18)), (.85, (front + .09, .13, -12)), (1, (front, .008, -8))], u)
        return z, max(y, 0), pitch
    def pose(t):
        ph = t / T % 1
        zl, yl, pl = path(ph); zr, yr, pr = path(ph + .5)
        # pelvis: lowest at mid-stance, highest in flight
        b = -np.cos(4 * np.pi * (ph - stance / 2))
        tw = np.cos(2 * np.pi * ph)                       # +1 when left foot strikes
        def arm(sg):   # sg=+1 arm forward
            swing = sg * arm_amp
            up = np.radians(-6 + 46 * swing)
            u = (.2, -np.cos(up), np.sin(up))
            fa = up + np.radians(elbow + 14 * swing)
            f = (.06 - .12 * max(swing, 0), -np.cos(fa), np.sin(fa))
            return (u, f)
        return stand(pelvis=(.012 * np.sin(2 * np.pi * ph), -drop + bob * b, 0),
                     hips=(lean * .35, -7 * tw, 2.5 * np.sin(2 * np.pi * ph)),
                     spine=(lean * .65 + 2 * b, 15 * tw, -2.5 * np.sin(2 * np.pi * ph)),
                     head=(-lean * .65 - 1.5 * b, -7 * tw, 0), shrug=1,
                     curl=12 if sprint else 55,
                     arm_l=arm(-tw), arm_r=arm(tw),
                     knee_l=(.05, 0, 1), knee_r=(-.05, 0, 1),
                     foot_l=foot('l', -.055, yl, zl, pl, 3), foot_r=foot('r', -.055, yr, zr, pr, -3))
    speed = (front - back) / (stance * T)
    return pose, speed

run_pose, RUN_SPEED = locomotion(T=.70, stance=.30, front=.30, back=-.48, kick=.36, knee_h=.24, lean=11, bob=.030, drop=.072, arm_amp=.85, elbow=85)
spr_pose, SPRINT_SPEED = locomotion(T=.56, stance=.24, front=.36, back=-.55, kick=.52, knee_h=.34, lean=20, bob=.036, drop=.085, arm_amp=1.25, elbow=90, sprint=True)

def L(x): return x
def arms(lu, lf, ru, rf): return dict(arm_l=(lu, lf), arm_r=(ru, rf))

jump_keys = [
    (0.00, stand(pelvis=(0, -.11, 0), spine=(18, 0, 0), head=(-10, 0, 0), curl=40, **arms((.2, -.85, -.45), (.1, -1, -.05), (.2, -.85, -.45), (.1, -1, -.05)),
                 foot_l=foot('l', -.04, 0, .1), foot_r=foot('r', -.04, .02, -.16, 30))),
    (0.12, stand(pelvis=(0, .03, .02), spine=(2, -8, 0), head=(-4, 0, 0), curl=40, **arms((.3, -.3, .8), (.0, .5, .8), (.35, -.75, -.5), (.2, -.6, .5)),
                 foot_l=foot('l', -.04, .28, .22, 0), foot_r=foot('r', -.04, .02, -.2, 55))),
    (0.30, stand(pelvis=(0, -.02, 0), spine=(14, -10, 0), head=(-10, 6, 0), curl=35, **arms((.5, -.1, .85), (.1, .65, .7), (.75, -.45, -.45), (.45, -.2, .7)),
                 foot_l=foot('l', -.03, .50, .24, 8), foot_r=foot('r', -.03, .36, -.22, 62))),
    (0.60, stand(pelvis=(0, -.04, 0), spine=(16, -5, 0), head=(-11, 3, 0), curl=30, **arms((.75, -.25, .55), (.45, .35, .8), (.8, -.4, -.25), (.55, -.05, .7)),
                 foot_l=foot('l', -.02, .38, .24, 2), foot_r=foot('r', -.02, .30, -.14, 45))),
]
def jump(t): return keyed(jump_keys, t)

def runlike(ph): return run_pose(ph * .70)
land_keys = [
    (0.00, stand(pelvis=(0, -.06, 0), spine=(12, 0, 0), head=(-8, 0, 0), curl=30, **arms((.7, -.55, .25), (.35, -.25, .85), (.7, -.55, .1), (.35, -.35, .8)),
                 foot_l=foot('l', -.02, .14, .2, -5), foot_r=foot('r', -.02, .08, -.04, 20))),
    (0.11, stand(pelvis=(0, -.29, -.02), spine=(30, 0, 0), head=(-22, 0, 0), curl=30, **arms((.6, -.7, .35), (.2, -.25, .95), (.6, -.7, .1), (.2, -.45, .85)),
                 foot_l=foot('l', .0, 0, .2), foot_r=foot('r', .0, .03, -.22, 35))),
    (0.24, stand(pelvis=(0, -.19, 0), spine=(22, 4, 0), head=(-15, -2, 0), curl=45, **arms((.3, -.9, -.2), (.05, -.4, .9), (.3, -.85, .3), (.0, -.1, 1)),
                 foot_l=foot('l', -.04, 0, .16), foot_r=foot('r', -.04, .09, -.3, 50))),
    (0.42, runlike(0.0)),
]
def land(t): return keyed(land_keys, t)

def slide_pose(wob=0):
    return stand(pelvis=(-.04, -.575 + .006 * wob, -.02), hips=(-56, 14, -8), spine=(4 + wob, -10, 4), head=(46 - wob, -6, 2), curl=12, curl_r=8,
                 **arms((.55, -.75, .4), (.15, -.3, .95), (.75, -.65, -.3), (.45, -.85, -.2)),
                 knee_l=(.1, 1, .35), knee_r=(-.55, .75, .5),
                 foot_l=foot('l', -.03, .03, .72, -38, 2), foot_r=foot('r', .1, .0, .2, 25, -40))
slide_keys = [
    (0.00, runlike(0.0)),
    (0.12, stand(pelvis=(-.02, -.30, 0), hips=(-12, 8, -4), spine=(20, -6, 0), head=(-6, -3, 0), curl=30, **arms((.6, -.65, .4), (.2, -.2, 1), (.7, -.7, -.1), (.4, -.7, .4)),
                 knee_l=(.1, .4, 1), knee_r=(-.3, .3, 1), foot_l=foot('l', -.04, .02, .48, -20), foot_r=foot('r', .02, .04, -.12, 30))),
    (0.26, slide_pose(0)), (0.52, slide_pose(2)), (0.78, slide_pose(-1)),
    (0.93, stand(pelvis=(0, -.30, 0), hips=(8, 3, 0), spine=(26, 0, 0), head=(-18, 0, 0), curl=35, **arms((.5, -.8, .25), (.15, -.3, .95), (.5, -.75, -.3), (.2, -.5, .8)),
                 knee_l=(.08, 0, 1), knee_r=(-.08, 0, 1), foot_l=foot('l', -.04, 0, .24), foot_r=foot('r', -.04, .12, -.28, 50))),
    (1.10, runlike(0.0)),
]
def slide(t): return keyed(slide_keys, t)

def mirror(p):
    q = dict(p)
    flip = lambda v, i: tuple(-x if k in i else x for k, x in enumerate(v))
    for a, b in (('arm_l', 'arm_r'), ('knee_l', 'knee_r')): q[a], q[b] = p[b], p[a]
    q['knee_l'] = flip(q['knee_l'], [0]); q['knee_r'] = flip(q['knee_r'], [0])
    fl, fr = p['foot_l'], p['foot_r']
    q['foot_l'] = (-fr[0], fr[1], fr[2], fr[3], -fr[4]); q['foot_r'] = (-fl[0], fl[1], fl[2], fl[3], -fl[4])
    q['pelvis'] = flip(p['pelvis'], [0])
    for k in ('hips', 'spine', 'head'): q[k] = flip(p[k], [1, 2])
    return q

# character's left = +X. Lane travel itself is applied by the controller, not baked in.
dodge_keys = [
    (0.00, runlike(0.0)),
    (0.10, stand(pelvis=(-.05, -.17, 0), hips=(6, 14, 4), spine=(14, -6, 6), head=(-8, -6, -6), curl=45, **arms((.9, -.5, .1), (.5, -.2, .85), (.25, -.9, .3), (-.2, -.2, 1)),
                 knee_l=(.3, 0, 1), knee_r=(-.3, 0, 1), foot_l=foot('l', .10, .12, .1, 10, 22), foot_r=foot('r', .10, .0, -.05, 12, 8))),
    (0.23, stand(pelvis=(.08, -.09, 0), hips=(8, 20, -10), spine=(12, -10, -12), head=(-8, -10, 14), curl=40, **arms((1, -.1, .1), (.8, .4, .45), (.45, -.8, .35), (-.1, -.15, 1)),
                 knee_l=(.2, 0, 1), knee_r=(-.1, .2, 1), foot_l=foot('l', .20, .10, .12, -6, 24), foot_r=foot('r', -.22, .22, -.18, 55, 10))),
    (0.35, stand(pelvis=(.02, -.19, 0), hips=(8, 6, 3), spine=(15, -3, 5), head=(-9, -3, -5), curl=45, **arms((.65, -.7, .2), (.3, -.3, .9), (.45, -.85, -.2), (.1, -.3, .95)),
                 knee_l=(.2, 0, 1), knee_r=(-.1, 0, 1), foot_l=foot('l', .06, 0, .04, 0, 14), foot_r=foot('r', -.08, .12, -.2, 45, 0))),
    (0.50, runlike(0.0)),
]
def dodge_l(t): return keyed(dodge_keys, t)
def dodge_r(t): return mirror(keyed([(k, mirror(p)) if i in (0, 4) else (k, p) for i, (k, p) in enumerate(dodge_keys)], t))

stumble_keys = [
    (0.00, runlike(0.0)),
    (0.14, stand(pelvis=(.02, -.20, .10), hips=(20, 8, 6), spine=(36, 10, 8), head=(-4, -6, -4), curl=5, shrug=10,
                 **arms((.85, .35, .4), (.55, .7, .45), (.6, -.2, .75), (.3, .2, .95)),
                 foot_l=foot('l', -.04, .02, -.12, 40), foot_r=foot('r', .03, .24, -.08, 50))),
    (0.32, stand(pelvis=(-.04, -.25, .12), hips=(22, -8, -6), spine=(38, -12, -8), head=(-18, 8, 6), curl=5, shrug=8,
                 **arms((.7, -.3, .65), (.4, -.1, .9), (.9, .25, -.3), (.6, .75, .1)),
                 foot_l=foot('l', -.02, .12, .05, 20), foot_r=foot('r', .06, 0, .42, -5))),
    (0.52, stand(pelvis=(.02, -.14, .03), hips=(10, 4, 3), spine=(20, 8, 6), head=(-10, -4, -4), curl=15,
                 **arms((.9, -.3, .0), (.7, .2, .65), (.6, -.75, .2), (.35, -.25, .9)),
                 foot_l=foot('l', .02, 0, .26), foot_r=foot('r', -.03, .16, -.22, 45))),
    (0.72, stand(pelvis=(0, -.11, 0), hips=(5, 0, 0), spine=(11, -3, -2), head=(-7, 5, 0), curl=35,
                 **arms((.4, -.9, -.2), (.15, -.5, .85), (.35, -.85, .35), (.0, -.15, 1)),
                 foot_l=foot('l', -.05, .10, -.15, 35), foot_r=foot('r', -.05, 0, .18))),
    (0.95, runlike(0.0)),
]
def stumble(t): return keyed(stumble_keys, t)

VT = 2.4
def vk(pel, sp, hd, al, ar, fy=0, pitch=0, curl=75, yaw=0):
    return stand(pelvis=(0, pel, 0), hips=(0, yaw, 0), spine=(sp, -yaw * .4, 0), head=(hd, 0, 0), curl=curl, arm_l=al, arm_r=ar, shrug=4,
                 knee_l=(.2, 0, 1), knee_r=(-.2, 0, 1),
                 foot_l=foot('l', .03, fy, -.01, pitch, 14), foot_r=foot('r', .03, fy, .03, pitch, -14))
UP = ((.55, .8, .1), (-.05, 1, .15)); CHEST = ((.6, -.6, .35), (-.15, .7, .7)); LOW = ((.4, -.9, .1), (.1, -.35, .93))
victory_keys = [
    (0.0, vk(-.03, 3, 0, LOW, CHEST)),
    (0.3, vk(-.17, 16, -6, LOW, ((.45, -.85, -.25), (.1, -.25, .96)))),
    (0.55, vk(.09, -6, -12, CHEST, UP, .11, 32)),
    (0.8, vk(.0, -5, -10, LOW, UP, 0, 0)),
    (1.05, vk(-.11, 6, -4, LOW, ((.7, -.2, .4), (-.1, .9, .35)))),
    (1.3, vk(-.01, -5, -14, UP, UP)),
    (1.6, vk(-.09, 2, -6, ((.7, .4, .2), (.0, 1, .1)), ((.7, .4, .2), (.0, 1, .1)), yaw=8)),
    (1.9, vk(-.0, -7, -16, UP, UP, yaw=-6)),
]
def victory(t): return keyed(victory_keys, t, period=VT)

# name: (function, duration, loop, extra metadata)
CLIPS = {
    'idle': (idle, 4.0, True, {}),
    'run': (run_pose, .70, True, {'speed': round(RUN_SPEED, 2)}),
    'sprint': (spr_pose, .56, True, {'speed': round(SPRINT_SPEED, 2)}),
    'jump': (jump, .60, False, {'liftOff': .08}),
    'land': (land, .42, False, {}),
    'slide': (slide, 1.10, False, {'holdStart': .28, 'holdEnd': .76}),
    'dodgeLeft': (dodge_l, .50, False, {'travelStart': .05, 'travelEnd': .36}),
    'dodgeRight': (dodge_r, .50, False, {'travelStart': .05, 'travelEnd': .36}),
    'stumble': (stumble, .95, False, {}),
    'victory': (victory, VT, True, {}),
}

def export():
    g = GLB(); nodes = g.skeleton(B, P, J); anims = []
    for name, (fn, dur, loop, meta) in CLIPS.items():
        n = int(round(dur * FPS * (2 if dur < 1 else 1))) + 1
        times = np.linspace(0, dur, n)
        Q = []; T = []
        for t in times:
            q, tr = solve(fn(t % dur if loop else t)); Q.append(q); T.append(tr)
        Q = np.array(Q); T = np.array(T)
        for k in range(1, n):                              # shortest-path continuity
            flip = (Q[k] * Q[k - 1]).sum(1) < 0; Q[k][flip] *= -1
        ti = g.acc(times, 'SCALAR', 5126, minmax=True)
        samplers, channels = [], []
        def add(node, path, data, type_):
            samplers.append({'input': ti, 'output': g.acc(data, type_, 5126), 'interpolation': 'LINEAR'})
            channels.append({'sampler': len(samplers) - 1, 'target': {'node': node, 'path': path}})
        add(nodes[bi('pelvis')], 'translation', T, 'VEC3')
        for i, b in enumerate(B):
            if b != 'Root': add(nodes[i], 'rotation', Q[:, i], 'VEC4')
        anims.append({'name': name, 'samplers': samplers, 'channels': channels, 'extras': dict(duration=dur, loop=loop, **meta)})
    g.g['animations'] = anims
    g.g['asset']['extras'] = {'hipHeight': round(float(HIP[1]), 4), 'units': 'metres', 'forward': '+Z'}
    out = os.path.join(build.OUT, 'animations.glb'); g.write(out)
    print('animations KB', os.path.getsize(out) // 1024, {k: v[3] for k, v in CLIPS.items() if 'speed' in v[3]})

if __name__ == '__main__': export()
