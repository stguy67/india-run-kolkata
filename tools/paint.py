"""Texture painting in 3D: rasterise UV triangles to position/normal maps, then paint by position."""
import io, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

def raster(meshes, size):
    pos = np.zeros((size, size, 3)); nrm = np.zeros((size, size, 3)); mask = np.zeros((size, size), bool)
    for m in meshes:
        N = m.normals()
        for tri, uv in zip(m.F, m.UV):
            p = uv * [size, -size] + [0, size]     # image coordinates (v flipped)
            lo = np.maximum(np.floor(p.min(0)).astype(int) - 1, 0); hi = np.minimum(np.ceil(p.max(0)).astype(int) + 1, size)
            if (hi <= lo).any(): continue
            X, Y = np.meshgrid(np.arange(lo[0], hi[0]) + .5, np.arange(lo[1], hi[1]) + .5)
            a, b, c = p; d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(d) < 1e-9: continue
            l0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / d
            l1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / d
            l2 = 1 - l0 - l1; ins = (l0 >= -.02) & (l1 >= -.02) & (l2 >= -.02)
            if not ins.any(): continue
            yy, xx = np.nonzero(ins); yy2, xx2 = yy + lo[1], xx + lo[0]
            L = np.stack([l0[ins], l1[ins], l2[ins]], 1)
            pos[yy2, xx2] = L @ m.P[tri]; nrm[yy2, xx2] = L @ N[tri]; mask[yy2, xx2] = True
    return pos, nrm, mask

def dilate(img, mask):
    idx = ndimage.distance_transform_edt(~mask, return_distances=False, return_indices=True)
    return img[idx[0], idx[1]]

def jpg(img, q=88):
    b = io.BytesIO(); Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save(b, 'JPEG', quality=q)
    return b.getvalue(), 'image/jpeg'

def png(img):
    b = io.BytesIO(); Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save(b, 'PNG', optimize=True)
    return b.getvalue(), 'image/png'

def normal_tile(kind, n=256):
    y, x = np.mgrid[0:n, 0:n] / n
    rng = np.random.default_rng(3)
    noise = ndimage.gaussian_filter(rng.random((n, n)), 1.0, mode='wrap')
    if kind == 'twill': h = .5 * np.sin(2 * np.pi * 48 * (x + y)) + 2.5 * noise
    else: h = .35 * np.sin(2 * np.pi * 40 * x) * np.abs(np.sin(2 * np.pi * 40 * y)) + 3.5 * noise
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5
    nm = np.stack([-dx, dy, np.ones_like(h)], 2); nm /= np.linalg.norm(nm, axis=2, keepdims=True)
    return png(nm * .5 + .5)

def emblem(size=512):
    """Original back print: rising sun over a road, with the game name."""
    im = Image.new('L', (size, size), 0); d = ImageDraw.Draw(im)
    cx, cy, r = size / 2, size * .46, size * .2
    for i in range(11):
        a = np.pi + np.pi * (i + .5) / 11
        d.line([(cx + np.cos(a) * r * 1.18, cy + np.sin(a) * r * 1.18), (cx + np.cos(a) * r * 1.6, cy + np.sin(a) * r * 1.6)], fill=255, width=11)
    d.pieslice([cx - r, cy - r, cx + r, cy + r], 180, 360, fill=255)
    for s in (-1, 1): d.polygon([(cx + s * 8, cy + 8), (cx + s * 24, cy + 8), (cx + s * 92, cy + 66), (cx + s * 52, cy + 66)], fill=255)
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 76)
    d.text((cx, size * .7), 'INDIA', font=font, anchor='mm', fill=255)
    d.text((cx, size * .84), 'R U N', font=font, anchor='mm', fill=255)
    return np.array(im) / 255.
