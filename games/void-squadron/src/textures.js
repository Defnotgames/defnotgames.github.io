// Canvas-generated textures: hull panels, rock, skies, glows, windows, ground.
import * as THREE from 'three';
import { mulberry32, fbm3 } from './util.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function tex(c, srgb = true, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}

// Hull panel texture: base colour, panel seams, rivets, accent stripes, decal text.
// Returns { map, rough } where rough is a roughness map with panel variation.
export function panelTexture({ base = '#d8dde4', accent = '#2a6cff', dark = '#2a2f36', text = '', seed = 1, size = 512, stripes = true, grime = 0.25 }) {
  const rnd = mulberry32(seed);
  const c = canvas(size, size), g = c.getContext('2d');
  const r = canvas(size, size), rg = r.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  rg.fillStyle = '#8a8a8a'; rg.fillRect(0, 0, size, size);
  // subtle tonal panels
  const rects = [];
  function split(x, y, w, h, d) {
    if (d > 4 || (d > 1 && rnd() < 0.25) || w < 40 || h < 40) { rects.push([x, y, w, h]); return; }
    if (w > h ? rnd() < 0.8 : rnd() < 0.2) {
      const s = Math.floor(w * (0.3 + rnd() * 0.4)); split(x, y, s, h, d + 1); split(x + s, y, w - s, h, d + 1);
    } else {
      const s = Math.floor(h * (0.3 + rnd() * 0.4)); split(x, y, w, s, d + 1); split(x, y + s, w, h - s, d + 1);
    }
  }
  split(0, 0, size, size, 0);
  for (const [x, y, w, h] of rects) {
    const v = (rnd() - 0.5) * 0.12;
    g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    g.fillRect(x, y, w, h);
    const rv = Math.floor(110 + rnd() * 70);
    rg.fillStyle = `rgb(${rv},${rv},${rv})`; rg.fillRect(x, y, w, h);
  }
  if (stripes) {
    g.fillStyle = accent;
    const sy = Math.floor(size * (0.55 + rnd() * 0.1));
    g.fillRect(0, sy, size, size * 0.06);
    g.fillRect(0, sy + size * 0.085, size, size * 0.018);
    g.fillStyle = dark;
    g.fillRect(Math.floor(size * 0.1), Math.floor(size * 0.12), size * 0.08, size * 0.3);
  }
  // seams
  g.strokeStyle = 'rgba(10,12,16,0.75)'; g.lineWidth = 2;
  rg.strokeStyle = '#ffffff'; rg.lineWidth = 2;
  for (const [x, y, w, h] of rects) {
    g.strokeRect(x + 1, y + 1, w - 2, h - 2); rg.strokeRect(x + 1, y + 1, w - 2, h - 2);
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.strokeRect(x + 3, y + 3, w - 6, h - 6); g.strokeStyle = 'rgba(10,12,16,0.75)';
    // rivets
    if (rnd() < 0.5) {
      g.fillStyle = 'rgba(0,0,0,0.35)';
      for (let i = 6; i < w - 4; i += 10) { g.fillRect(x + i, y + 5, 2, 2); g.fillRect(x + i, y + h - 7, 2, 2); }
    }
  }
  // hazard / vents
  for (let i = 0; i < 3; i++) {
    const x = rnd() * size * 0.8, y = rnd() * size * 0.8;
    g.fillStyle = 'rgba(0,0,0,0.45)';
    for (let k = 0; k < 5; k++) g.fillRect(x, y + k * 6, 40, 3);
  }
  if (text) {
    g.save();
    g.font = `bold ${Math.floor(size * 0.13)}px system-ui, sans-serif`;
    g.fillStyle = dark; g.textAlign = 'center';
    g.fillText(text, size * 0.72, size * 0.4);
    g.restore();
  }
  // grime
  for (let i = 0; i < 900 * grime; i++) {
    g.fillStyle = `rgba(30,25,20,${rnd() * 0.06})`;
    const s = 2 + rnd() * 14;
    g.fillRect(rnd() * size, rnd() * size, s, s * 0.6);
  }
  const map = tex(c, true, true), rough = tex(r, false, true);
  return { map, rough };
}

// Generic soft radial glow sprite
let _glow;
export function glowTexture() {
  if (_glow) return _glow;
  const c = canvas(128, 128), g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.2, 'rgba(255,255,255,0.75)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.18)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  _glow = tex(c, false);
  return _glow;
}

// Reticle textures (square brackets / diamond)
export function reticleTexture(kind = 'box') {
  const c = canvas(128, 128), g = c.getContext('2d');
  g.strokeStyle = '#fff'; g.lineWidth = 7; g.lineCap = 'round';
  if (kind === 'box') {
    const a = 18, b = 110, l = 26;
    g.beginPath();
    g.moveTo(a, a + l); g.lineTo(a, a); g.lineTo(a + l, a);
    g.moveTo(b - l, a); g.lineTo(b, a); g.lineTo(b, a + l);
    g.moveTo(b, b - l); g.lineTo(b, b); g.lineTo(b - l, b);
    g.moveTo(a + l, b); g.lineTo(a, b); g.lineTo(a, b - l);
    g.stroke();
    g.fillStyle = '#fff'; g.fillRect(60, 60, 8, 8);
  } else {
    g.beginPath(); g.moveTo(64, 14); g.lineTo(114, 64); g.lineTo(64, 114); g.lineTo(14, 64); g.closePath(); g.stroke();
  }
  return tex(c, false);
}

// Rock albedo for asteroids/canyon
export function rockTexture(seed = 3, tint = [120, 108, 98]) {
  const s = 256, c = canvas(s, s), g = c.getContext('2d');
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const u = x / s * 6, v = y / s * 6;
    const n = fbm3(u, v, seed, 5, seed) * 0.5 + 0.5;
    const cr = fbm3(u * 3, v * 3, seed + 9, 3, seed + 3);
    const k = 0.6 + n * 0.55 - Math.max(0, cr - 0.25) * 0.5;
    const i = (y * s + x) * 4;
    img.data[i] = tint[0] * k; img.data[i + 1] = tint[1] * k; img.data[i + 2] = tint[2] * k; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return tex(c, true, true);
}

// Equirectangular nebula skybox
export function nebulaSky({ seed = 7, colors = [[90, 40, 160], [20, 90, 170], [200, 60, 120]], density = 1, w = 2048, h = 1024, planet = null }) {
  const lw = 256, lh = 128;
  const small = canvas(lw, lh), sg = small.getContext('2d');
  const img = sg.createImageData(lw, lh);
  for (let y = 0; y < lh; y++) {
    const lat = (y / lh - 0.5) * Math.PI;
    for (let x = 0; x < lw; x++) {
      const lon = x / lw * Math.PI * 2;
      const px = Math.cos(lat) * Math.cos(lon), py = Math.sin(lat), pz = Math.cos(lat) * Math.sin(lon);
      let r = 3, gg = 4, b = 10;
      for (let k = 0; k < colors.length; k++) {
        const n = fbm3(px * 1.6 + k * 3.1, py * 1.6, pz * 1.6, 5, seed + k * 11);
        const m = Math.max(0, n * 1.9 - 0.15 + 0.1 * density);
        const m2 = m * m * 1.6;
        r += colors[k][0] * m2; gg += colors[k][1] * m2; b += colors[k][2] * m2;
      }
      // dust lanes
      const d = fbm3(px * 4, py * 4, pz * 4, 4, seed + 99);
      const dk = d > 0.1 ? 1 - Math.min(0.75, (d - 0.1) * 2.2) : 1;
      const i = (y * lw + x) * 4;
      img.data[i] = Math.min(255, r * dk); img.data[i + 1] = Math.min(255, gg * dk); img.data[i + 2] = Math.min(255, b * dk); img.data[i + 3] = 255;
    }
  }
  sg.putImageData(img, 0, 0);
  const c = canvas(w, h), g = c.getContext('2d');
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(small, 0, 0, w, h);
  const rnd = mulberry32(seed);
  // stars
  for (let i = 0; i < 5000; i++) {
    const x = rnd() * w, y = h * (0.5 + (Math.asin(rnd() * 2 - 1) / Math.PI));
    const s = rnd(); const a = 0.25 + rnd() * rnd() * 0.75;
    const tint = rnd();
    g.fillStyle = tint < 0.15 ? `rgba(255,210,170,${a})` : tint < 0.3 ? `rgba(170,200,255,${a})` : `rgba(255,255,255,${a})`;
    g.beginPath(); g.arc(x, y, s < 0.95 ? 0.7 : 1.3, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 30; i++) {
    const x = rnd() * w, y = h * (0.2 + rnd() * 0.6);
    const gr = g.createRadialGradient(x, y, 0, x, y, 4);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(x - 4, y - 4, 8, 8);
  }
  if (planet) {
    const { x, y, c1, c2, ring } = planet; const r = planet.r * (w / 1024);
    const px = x * w, py = y * h;
    const atm = g.createRadialGradient(px, py, r * 0.9, px, py, r * 1.25);
    atm.addColorStop(0, c1 + '88'); atm.addColorStop(1, c1 + '00');
    g.fillStyle = atm; g.beginPath(); g.arc(px, py, r * 1.25, 0, Math.PI * 2); g.fill();
    const pg = g.createRadialGradient(px - r * 0.4, py - r * 0.4, r * 0.1, px, py, r);
    pg.addColorStop(0, c1); pg.addColorStop(0.7, c2); pg.addColorStop(1, '#05030a');
    g.fillStyle = pg; g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
    g.save(); g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.clip();
    for (let i = 0; i < 14; i++) {
      g.fillStyle = `rgba(0,0,0,${0.05 + rnd() * 0.1})`;
      g.fillRect(px - r, py - r + rnd() * r * 2, r * 2, 2 + rnd() * 6);
    }
    g.restore();
    if (ring) {
      g.save(); g.translate(px, py); g.scale(1, 0.22); g.rotate(-0.15);
      g.strokeStyle = 'rgba(220,200,180,0.45)'; g.lineWidth = r * 0.12;
      g.beginPath(); g.arc(0, 0, r * 1.7, Math.PI * 0.95, Math.PI * 2.05); g.stroke();
      g.restore();
    }
  }
  const t = tex(c, true);
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

// Building facade with lit windows
export function windowTexture(seed = 5) {
  const rnd = mulberry32(seed);
  const s = 256, c = canvas(s, s), g = c.getContext('2d');
  const e = canvas(s, s), eg = e.getContext('2d');
  g.fillStyle = '#3a3c44'; g.fillRect(0, 0, s, s);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, s, s);
  for (let y = 8; y < s; y += 16) for (let x = 6; x < s; x += 12) {
    const lit = rnd() < 0.35;
    g.fillStyle = lit ? '#ffd9a0' : '#1a1d24'; g.fillRect(x, y, 7, 9);
    if (lit) { eg.fillStyle = rnd() < 0.7 ? '#ffb860' : '#8fd0ff'; eg.fillRect(x, y, 7, 9); }
  }
  g.fillStyle = 'rgba(0,0,0,0.3)';
  for (let y = 0; y < s; y += 64) g.fillRect(0, y, s, 4);
  return { map: tex(c, true, true), emissive: tex(e, true, true) };
}

// Desert/canyon ground
export function groundTexture(seed = 11) {
  const s = 512, c = canvas(s, s), g = c.getContext('2d');
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const u = x / s * 4 * Math.PI * 2, v = y / s * 4;
    // tileable: sample noise on a torus
    const ax = Math.cos(x / s * Math.PI * 2), az = Math.sin(x / s * Math.PI * 2);
    const by = Math.cos(y / s * Math.PI * 2), bz = Math.sin(y / s * Math.PI * 2);
    const n = fbm3(ax * 2 + by * 0.3, az * 2 + bz * 2, by * 2, 5, seed) * 0.5 + 0.5;
    const st = Math.sin((y / s) * Math.PI * 24 + n * 6) * 0.5 + 0.5;
    const k = 0.6 + n * 0.55 + st * 0.08;
    const i = (y * s + x) * 4;
    img.data[i] = 190 * k; img.data[i + 1] = 104 * k; img.data[i + 2] = 62 * k; img.data[i + 3] = 255;
    void u; void v;
  }
  g.putImageData(img, 0, 0);
  return tex(c, true, true);
}

// Station metal for trench walls (dark, with light strips)
export function stationTexture(seed = 21) {
  const p = panelTexture({ base: '#5a606a', accent: '#ffb020', dark: '#1d2026', seed, size: 512, stripes: false, grime: 0.6 });
  const e = canvas(512, 512), eg = e.getContext('2d');
  eg.fillStyle = '#000'; eg.fillRect(0, 0, 512, 512);
  eg.fillStyle = '#4cc8ff';
  eg.fillRect(0, 248, 512, 6);
  eg.fillStyle = '#ff9a30';
  for (let x = 20; x < 512; x += 64) eg.fillRect(x, 40, 10, 10);
  p.emissive = tex(e, true, true);
  return p;
}

// Radio portrait (2D canvas, drawn into the HUD)
export function drawPortrait(cv, who) {
  const g = cv.getContext('2d'), w = cv.width, h = cv.height;
  const P = {
    VEGA: { bg: '#0d2c3d', suit: '#e8eef4', visor: '#30d0ff', stripe: '#2a6cff' },
    ROOK: { bg: '#3a1f0c', suit: '#c9b9a0', visor: '#ffa030', stripe: '#d0461a' },
    PIP: { bg: '#123a1e', suit: '#dfe8d5', visor: '#7dff8c', stripe: '#2fa050' },
    COMMAND: { bg: '#20232c', suit: '#7c8494', visor: '#e8e8f0', stripe: '#ffcc33' },
    WARLORD: { bg: '#2a0610', suit: '#30222a', visor: '#ff2840', stripe: '#ff2840' },
    'P2': { bg: '#3a1f0c', suit: '#e8eef4', visor: '#ffb030', stripe: '#ff7a1a' },
  }[who] || { bg: '#222', suit: '#ccc', visor: '#fff', stripe: '#888' };
  g.fillStyle = P.bg; g.fillRect(0, 0, w, h);
  // scanlines background
  g.fillStyle = 'rgba(255,255,255,0.04)';
  for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
  // shoulders
  g.fillStyle = P.suit;
  g.beginPath(); g.ellipse(w / 2, h * 1.05, w * 0.46, h * 0.32, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = P.stripe; g.fillRect(w * 0.18, h * 0.86, w * 0.64, h * 0.05);
  // helmet
  const hg = g.createRadialGradient(w * 0.42, h * 0.35, 4, w / 2, h * 0.46, w * 0.34);
  hg.addColorStop(0, '#ffffff'); hg.addColorStop(0.5, P.suit); hg.addColorStop(1, '#2a2f38');
  g.fillStyle = hg;
  g.beginPath(); g.ellipse(w / 2, h * 0.46, w * 0.3, h * 0.33, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = P.stripe; g.fillRect(w * 0.47, h * 0.13, w * 0.06, h * 0.2);
  // visor
  const vg = g.createLinearGradient(0, h * 0.38, 0, h * 0.6);
  vg.addColorStop(0, P.visor); vg.addColorStop(1, '#05060a');
  g.fillStyle = vg;
  g.beginPath(); g.ellipse(w / 2, h * 0.5, w * 0.23, h * 0.13, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.beginPath(); g.ellipse(w * 0.42, h * 0.46, w * 0.08, h * 0.03, -0.3, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
}
