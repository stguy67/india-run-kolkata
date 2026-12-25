import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';

// All textures are painted procedurally on canvas. Facade and road tiles are
// designed to repeat seamlessly. Colour comes from the material's colour tint,
// so one texture can serve many paint colours.

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

function grain(ctx, rng, w, h, count, alpha) {
  for (let i = 0; i < count; i++) {
    const v = (rng() * 255) | 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha})`;
    ctx.fillRect(rng() * w, rng() * h, 1 + rng() * 2, 1 + rng() * 2);
  }
}

// ---------- ROAD -------------------------------------------------------------
// One tile = 10.2 m wide x 12 m long (the mesh repeats it 4x per block).
// Lane dividers are dashed (3 m dash per 12 m tile), kerb edges are solid.
export function asphaltTexture() {
  const W = 512;
  const H = 600;
  const [c, ctx] = canvas(W, H);
  const rng = mulberry32(11);

  ctx.fillStyle = '#3b3b3e';
  ctx.fillRect(0, 0, W, H);
  grain(ctx, rng, W, H, 14000, 0.09);

  // worn/resurfaced patches
  for (let i = 0; i < 50; i++) {
    const v = 70 + ((rng() * 30) | 0);
    ctx.fillStyle = `rgba(${v + 6},${v + 2},${v},0.10)`;
    ctx.beginPath();
    ctx.ellipse(rng() * W, rng() * H, 18 + rng() * 60, 8 + rng() * 30, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // cracks
  ctx.strokeStyle = 'rgba(14,14,16,0.6)';
  for (let i = 0; i < 16; i++) {
    let x = rng() * W;
    let y = rng() * H;
    ctx.lineWidth = 1 + rng() * 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let j = 0; j < 7; j++) {
      x += (rng() - 0.5) * 36;
      y += 12 + rng() * 26;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // dashed lane dividers at x = -1.7 and +1.7 world units
  ctx.fillStyle = 'rgba(238,234,222,0.92)';
  for (const xw of [-1.7, 1.7]) {
    const px = ((xw + 5.1) / 10.2) * W;
    ctx.fillRect(px - 4, 0, 8, 150);
  }

  // solid kerb edge lines
  ctx.fillStyle = 'rgba(236,230,210,0.85)';
  ctx.fillRect(0, 0, 9, H);
  ctx.fillRect(W - 9, 0, 9, H);

  return toTexture(c);
}

// ---------- FACADES ----------------------------------------------------------
// One tile = 3 m x 3 m (one bay x one storey). 0 = Bengali, 1 = colonial, 2 = modern.
export function facadeTexture(variant) {
  const S = 256;
  const [c, ctx] = canvas(S, S);
  const rng = mulberry32(300 + variant * 17);

  ctx.fillStyle = '#efeae0';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 1600; i++) {
    const v = (200 + rng() * 40) | 0;
    ctx.fillStyle = `rgba(${v},${v - 8},${v - 18},0.12)`;
    ctx.fillRect(rng() * S, rng() * S, 1 + rng() * 5, 1 + rng() * 5);
  }

  if (variant === 0) drawBengali(ctx);
  else if (variant === 1) drawColonial(ctx);
  else drawModern(ctx);

  // soot and rain staining toward the bottom, plus vertical streaks
  const g = ctx.createLinearGradient(0, S * 0.7, 0, S);
  g.addColorStop(0, 'rgba(70,58,44,0)');
  g.addColorStop(1, 'rgba(70,58,44,0.32)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = 'rgba(80,66,50,0.07)';
    ctx.fillRect(rng() * S, 0, 1 + rng() * 3, S * (0.25 + rng() * 0.75));
  }
  return toTexture(c);
}

function glassPane(ctx, x, y, w, h, arch = false) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#3b4753');
  g.addColorStop(1, '#1b232b');
  ctx.fillStyle = g;
  ctx.strokeStyle = 'rgba(240,236,226,0.95)';
  ctx.lineWidth = 3;

  ctx.beginPath();
  if (arch) {
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + w / 2);
    ctx.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  } else {
    ctx.rect(x, y, w, h);
  }
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x + w / 2, y + (arch ? w / 2 : 0));
  ctx.lineTo(x + w / 2, y + h);
  ctx.stroke();

  // diagonal sky reflection
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.beginPath();
  ctx.moveTo(x + 6, y + h);
  ctx.lineTo(x + w * 0.55, y);
  ctx.lineTo(x + w * 0.75, y);
  ctx.lineTo(x + 14, y + h);
  ctx.closePath();
  ctx.fill();
}

function shutters(ctx, x, y, w, h) {
  ctx.fillStyle = '#2f6b52';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1;
  for (let yy = y + 4; yy < y + h; yy += 6) {
    ctx.beginPath();
    ctx.moveTo(x, yy);
    ctx.lineTo(x + w, yy);
    ctx.stroke();
  }
}

function drawBengali(ctx) {
  const wx = 92, wy = 56, ww = 72, wh = 132;
  glassPane(ctx, wx, wy, ww, wh);
  shutters(ctx, wx - 12, wy, 12, wh);
  shutters(ctx, wx + ww, wy, 12, wh);
  ctx.fillStyle = '#d8d2c4';
  ctx.fillRect(wx - 6, wy + wh, ww + 12, 7);
  // iron-grill balcony
  ctx.fillStyle = '#8f8a80';
  ctx.fillRect(0, 206, 256, 6);
  ctx.strokeStyle = '#3a3834';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 256; x += 9) {
    ctx.beginPath();
    ctx.moveTo(x, 212);
    ctx.lineTo(x, 226);
    ctx.stroke();
  }
  ctx.fillStyle = '#3a3834';
  ctx.fillRect(0, 212, 256, 2);
  ctx.fillRect(0, 224, 256, 2);
}

function drawColonial(ctx) {
  // pilasters at the tile edges
  ctx.fillStyle = '#f7f3ea';
  ctx.fillRect(26, 0, 18, 256);
  ctx.fillRect(212, 0, 18, 256);
  ctx.fillStyle = 'rgba(120,110,95,0.35)';
  ctx.fillRect(44, 0, 4, 256);
  ctx.fillRect(210, 0, 4, 256);
  // tall arched window
  glassPane(ctx, 96, 58, 64, 132, true);
  // string course and cornice
  ctx.fillStyle = '#cfc6b4';
  ctx.fillRect(0, 222, 256, 6);
  ctx.fillRect(0, 232, 256, 10);
}

function drawModern(ctx) {
  // ribbon window with mullions
  const x = 14, y = 44, w = 228, h = 146;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#49697e');
  g.addColorStop(1, '#2a404f');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.beginPath();
  ctx.moveTo(x + 8, y + h);
  ctx.lineTo(x + 90, y);
  ctx.lineTo(x + 120, y);
  ctx.lineTo(x + 26, y + h);
  ctx.fill();
  ctx.fillStyle = '#dfdad0';
  for (const mx of [x, x + 76, x + 152, x + w - 3]) ctx.fillRect(mx, y, 3, h);
  ctx.fillRect(x, y + h / 2, w, 2);
  // spandrel band
  ctx.fillStyle = '#c9c3b6';
  ctx.fillRect(0, 194, 256, 12);
}

// ---------- SIDEWALK ---------------------------------------------------------
// One tile = 1.5 m, containing 2x2 paving slabs.
export function sidewalkTexture() {
  const S = 256;
  const [c, ctx] = canvas(S, S);
  const rng = mulberry32(77);
  ctx.fillStyle = '#b9b09e';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      const v = 160 + ((rng() * 24) | 0);
      ctx.fillStyle = `rgb(${v},${v - 8},${v - 22})`;
      ctx.fillRect(i * 128 + 2, j * 128 + 2, 124, 124);
    }
  }
  ctx.strokeStyle = '#6f6858';
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, S, S);
  grain(ctx, rng, S, S, 1200, 0.12);
  return toTexture(c);
}

// ---------- AWNINGS / FABRIC -------------------------------------------------
export function stripeTexture(a, b) {
  const [c, ctx] = canvas(128, 32);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? a : b;
    ctx.fillRect(i * 16, 0, 16, 32);
  }
  return toTexture(c);
}

// ---------- SHOP SIGNS -------------------------------------------------------
// Bengali script on top, English below. Font must be loaded before this runs.
export function signTexture({ bn, en, bg, fg }) {
  const [c, ctx] = canvas(512, 160);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 6;
  ctx.strokeRect(12, 12, 488, 136);

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let size = 66;
  ctx.font = `700 ${size}px "Noto Sans Bengali", "Noto Sans", sans-serif`;
  while (ctx.measureText(bn).width > 440 && size > 26) {
    size -= 2;
    ctx.font = `700 ${size}px "Noto Sans Bengali", "Noto Sans", sans-serif`;
  }
  ctx.fillText(bn, 256, 66);

  ctx.font = '700 30px "Noto Sans", sans-serif';
  ctx.fillText(en.toUpperCase(), 256, 120);

  // weathering
  const rng = mulberry32(bn.length * 131 + en.length);
  for (let i = 0; i < 300; i++) {
    ctx.fillStyle = `rgba(0,0,0,${rng() * 0.08})`;
    ctx.fillRect(rng() * 512, rng() * 160, 2 + rng() * 4, 1 + rng() * 2);
  }
  return toTexture(c);
}
