// Procedural canvas textures for Tank Arena. Everything is generated at runtime, no image files.
import * as THREE from 'three';

export function rng(seed = 1) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
let R = rng(9001);

function cv(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d'), w, h };
}
function toTex(c, { srgb = true, rep = 1 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep, rep);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function noise(g, w, h, amt, chroma = 0) {
  const im = g.getImageData(0, 0, w, h), d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (R() - 0.5) * amt;
    d[i] += n + (R() - 0.5) * chroma; d[i + 1] += n + (R() - 0.5) * chroma; d[i + 2] += n + (R() - 0.5) * chroma;
  }
  g.putImageData(im, 0, 0);
}
function wrapped(w, h, x, y, r, fn) {
  for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
    const X = x + dx, Y = y + dy;
    if (X + r < 0 || X - r > w || Y + r < 0 || Y - r > h) continue;
    fn(X, Y);
  }
}
function spots(g, w, h, n, rgb, rmin, rmax, amin, amax) {
  for (let i = 0; i < n; i++) {
    const x = R() * w, y = R() * h, r = rmin + R() * (rmax - rmin), a = amin + R() * (amax - amin);
    wrapped(w, h, x, y, r, (X, Y) => {
      const gr = g.createRadialGradient(X, Y, 0, X, Y, r);
      gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr; g.fillRect(X - r, Y - r, 2 * r, 2 * r);
    });
  }
}
function stencil(g, text, x, y, size, color, rot = 0) {
  g.save(); g.translate(x, y); g.rotate(rot);
  g.font = `900 ${size}px system-ui, Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = color; g.fillText(text, 0, 0); g.restore();
}

const cache = new Map();
function cached(key, fn) { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); }

// ---- vehicle textures ------------------------------------------------------------------------
export const grime = () => cached('grime', () => {
  const { c, g, w, h } = cv(256);
  g.fillStyle = '#e2e2e0'; g.fillRect(0, 0, w, h);
  spots(g, w, h, 50, '70,66,60', 8, 46, 0.05, 0.16);
  spots(g, w, h, 30, '255,255,250', 6, 30, 0.05, 0.12);
  for (let i = 0; i < 70; i++) { // streaks
    const x = R() * w, y = R() * h, l = 20 + R() * 90;
    const gr = g.createLinearGradient(x, y, x, y + l);
    gr.addColorStop(0, 'rgba(50,45,40,0.12)'); gr.addColorStop(1, 'rgba(50,45,40,0)');
    g.fillStyle = gr; g.fillRect(x, y, 1 + R() * 2.5, l);
  }
  g.lineWidth = 1;
  for (let i = 0; i < 60; i++) { // scratches
    const x = R() * w, y = R() * h, a = R() * Math.PI, l = 4 + R() * 16;
    g.strokeStyle = `rgba(255,255,255,${0.15 + R() * 0.25})`;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  spots(g, w, h, 14, '120,70,30', 2, 7, 0.2, 0.4); // rust specks
  noise(g, w, h, 16);
  return toTex(c);
});

export const tread = () => cached('tread', () => {
  const { c, g } = cv(64, 64);
  g.fillStyle = '#111'; g.fillRect(0, 0, 64, 64);
  const gr = g.createLinearGradient(0, 6, 0, 58);
  gr.addColorStop(0, '#5a5a57'); gr.addColorStop(0.5, '#454543'); gr.addColorStop(1, '#2e2e2d');
  g.fillStyle = gr; g.fillRect(3, 6, 58, 50);
  g.fillStyle = '#262625';
  for (const y of [18, 30, 42]) g.fillRect(6, y, 52, 4);
  g.fillStyle = '#8d8d88'; g.fillRect(28, 8, 8, 46); // guide horn
  g.fillStyle = '#6b6b67';
  g.fillRect(0, 0, 64, 5); g.fillRect(0, 59, 64, 5); // pins
  g.fillStyle = '#9a9a94'; g.fillRect(1, 1, 4, 3); g.fillRect(59, 1, 4, 3);
  noise(g, 64, 64, 14);
  return toTex(c);
});

export function numberDecal(text, color = '#f2f2e8') {
  return cached('num' + text + color, () => {
    const { c, g } = cv(128, 64);
    g.clearRect(0, 0, 128, 64);
    stencil(g, text, 64, 34, 46, color);
    // weather the paint
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(0,0,0,${R() * 0.6})`; g.fillRect(R() * 128, R() * 64, 1 + R() * 3, 1 + R() * 2); }
    g.globalCompositeOperation = 'source-over';
    const t = toTex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
  });
}

// ---- floors ---------------------------------------------------------------------------------
export const floorSand = () => cached('sand', () => {
  const { c, g, w, h } = cv(512);
  g.fillStyle = '#d2ad74'; g.fillRect(0, 0, w, h);
  spots(g, w, h, 40, '170,125,70', 40, 140, 0.08, 0.2);
  spots(g, w, h, 30, '245,215,160', 30, 110, 0.08, 0.2);
  // soft wind ripples: a warped wave field that tiles
  const im = g.getImageData(0, 0, w, h), K = Math.PI * 2 / w;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const warp = Math.sin(x * K * 2 + Math.sin(y * K * 3) * 1.4) * 2.2 + Math.sin(x * K * 5 + y * K * 2) * 0.9 + Math.sin(y * K * 4 - x * K) * 1.1;
    const fade = 0.5 + 0.5 * Math.sin(x * K * 3 + 1.7 + Math.sin(y * K * 2) * 2) * Math.sin(y * K * 2 + 0.6);
    const v = Math.pow(0.5 + 0.5 * Math.sin(y * K * 21 + warp * 1.5), 1.6) * 20 * fade - 7, i = (y * w + x) * 4;
    im.data[i] += v; im.data[i + 1] += v * 0.9; im.data[i + 2] += v * 0.7;
  }
  g.putImageData(im, 0, 0);
  for (let i = 0; i < 170; i++) { // pebbles
    const s = R() * 2.5 + 0.5;
    g.fillStyle = R() < 0.5 ? `rgba(110,80,50,${0.3 + R() * 0.4})` : `rgba(255,240,210,${0.3 + R() * 0.4})`;
    g.beginPath(); g.arc(R() * w, R() * h, s, 0, 7); g.fill();
  }
  noise(g, w, h, 18, 4);
  return toTex(c);
});

export const floorSnow = () => cached('snow', () => {
  const { c, g, w, h } = cv(512);
  g.fillStyle = '#e4ebf2'; g.fillRect(0, 0, w, h);
  spots(g, w, h, 50, '160,182,205', 30, 120, 0.08, 0.22);
  spots(g, w, h, 30, '255,255,255', 20, 90, 0.2, 0.4);
  g.lineWidth = 1.5;
  for (let i = 0; i < 40; i++) {
    const y = R() * h, x = R() * w, l = 40 + R() * 120;
    g.strokeStyle = `rgba(140,160,185,${0.06 + R() * 0.08})`;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y + (R() - 0.5) * 12, x + l, y + (R() - 0.5) * 6); g.stroke();
  }
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(255,255,255,${0.5 + R() * 0.5})`; g.fillRect(R() * w, R() * h, 1.5, 1.5); }
  noise(g, w, h, 8, 3);
  return toTex(c);
});

export const floorNeon = () => cached('neon', () => {
  const { c, g, w, h } = cv(512);
  g.fillStyle = '#1b1e27'; g.fillRect(0, 0, w, h);
  const P = 128;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const px = x * P, py = y * P;
    const gr = g.createLinearGradient(px, py, px + P, py + P);
    const b = 30 + R() * 10;
    gr.addColorStop(0, `rgb(${b},${b + 3},${b + 12})`); gr.addColorStop(1, `rgb(${b - 8},${b - 6},${b})`);
    g.fillStyle = gr; g.fillRect(px + 2, py + 2, P - 4, P - 4);
    if ((x + y) % 3 === 0) { // tread plate
      g.strokeStyle = 'rgba(120,130,150,0.18)'; g.lineWidth = 3;
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
        const cx = px + 10 + i * 15, cy = py + 10 + j * 15, a = (i + j) % 2 ? 0.6 : -0.6;
        g.beginPath(); g.moveTo(cx - Math.cos(a) * 4, cy - Math.sin(a) * 4); g.lineTo(cx + Math.cos(a) * 4, cy + Math.sin(a) * 4); g.stroke();
      }
    }
    g.fillStyle = '#5a6070';
    for (const [rx, ry] of [[8, 8], [P - 8, 8], [8, P - 8], [P - 8, P - 8]]) { g.beginPath(); g.arc(px + rx, py + ry, 2.5, 0, 7); g.fill(); }
  }
  spots(g, w, h, 20, '0,0,0', 20, 60, 0.15, 0.3); // oil stains
  noise(g, w, h, 10, 3);
  return toTex(c);
});
export const floorNeonEmissive = () => cached('neonE', () => {
  const { c, g, w, h } = cv(512);
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#0aa6c8'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h);
  g.fillStyle = '#0a5a80'; g.fillRect(0, 256, w, 1); g.fillRect(256, 0, 1, h);
  g.fillStyle = '#ff2fa8'; for (let i = 0; i < 4; i++) g.fillRect(250 + i * 4, 250, 2, 2);
  return toTex(c);
});

// ---- blocks ---------------------------------------------------------------------------------
export const sandstone = () => cached('sandstone', () => {
  const { c, g, w, h } = cv(256);
  g.fillStyle = '#c7a06a'; g.fillRect(0, 0, w, h);
  let y = 0;
  while (y < h) { const bh = 10 + R() * 26; const v = R() * 30 - 15; g.fillStyle = `rgb(${190 + v},${150 + v},${100 + v})`; g.fillRect(0, y, w, bh); y += bh; g.fillStyle = 'rgba(90,60,30,0.25)'; g.fillRect(0, y - 1, w, 1.5); }
  spots(g, w, h, 40, '110,75,40', 4, 22, 0.1, 0.3);
  g.strokeStyle = 'rgba(80,50,25,0.4)'; g.lineWidth = 1;
  for (let i = 0; i < 12; i++) { let x = R() * w, yy = R() * h; g.beginPath(); g.moveTo(x, yy); for (let k = 0; k < 5; k++) { x += (R() - 0.5) * 18; yy += R() * 12; g.lineTo(x, yy); } g.stroke(); }
  g.strokeStyle = 'rgba(70,45,20,0.5)'; g.lineWidth = 3; g.strokeRect(1, 1, w - 2, h - 2);
  noise(g, w, h, 22, 4);
  return toTex(c);
});

export const stone = () => cached('stone', () => {
  const { c, g, w, h } = cv(256);
  g.fillStyle = '#c2bdb4'; g.fillRect(0, 0, w, h);
  spots(g, w, h, 60, '120,112,102', 6, 46, 0.06, 0.16);
  spots(g, w, h, 40, '255,250,240', 4, 30, 0.08, 0.2);
  spots(g, w, h, 260, '70,62,54', 0.8, 2.6, 0.2, 0.5); // pits
  g.strokeStyle = 'rgba(70,60,50,0.35)'; g.lineWidth = 1.2;
  for (let i = 0; i < 9; i++) { let x = R() * w, y = R() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (R() - 0.3) * 24; y += (R() - 0.5) * 18; g.lineTo(x, y); } g.stroke(); }
  noise(g, w, h, 20, 3);
  return toTex(c);
});

export const concrete = () => cached('concrete', () => {
  const { c, g, w, h } = cv(256);
  g.fillStyle = '#9c9fa2'; g.fillRect(0, 0, w, h);
  spots(g, w, h, 40, '80,84,90', 8, 40, 0.08, 0.2);
  spots(g, w, h, 20, '255,255,255', 8, 30, 0.08, 0.15);
  // hazard band
  g.save(); g.beginPath(); g.rect(0, 196, w, 34); g.clip();
  g.fillStyle = '#e0b021'; g.fillRect(0, 196, w, 34);
  g.fillStyle = '#1d1d1d'; for (let x = -40; x < w + 40; x += 32) { g.beginPath(); g.moveTo(x, 230); g.lineTo(x + 16, 230); g.lineTo(x + 50, 196); g.lineTo(x + 34, 196); g.fill(); }
  g.restore();
  g.fillStyle = 'rgba(40,40,40,0.5)'; g.fillRect(0, 194, w, 2); g.fillRect(0, 230, w, 2);
  stencil(g, 'B-' + (10 + Math.floor(R() * 80)), 128, 100, 44, 'rgba(40,44,50,0.55)');
  g.strokeStyle = 'rgba(60,60,60,0.5)'; g.lineWidth = 1;
  for (let i = 0; i < 8; i++) { let x = R() * w, yy = R() * 180; g.beginPath(); g.moveTo(x, yy); for (let k = 0; k < 6; k++) { x += (R() - 0.5) * 20; yy += R() * 14; g.lineTo(x, yy); } g.stroke(); }
  // weathering streaks
  for (let i = 0; i < 30; i++) { const x = R() * w; const gr = g.createLinearGradient(x, 0, x, 120); gr.addColorStop(0, 'rgba(60,55,50,0.18)'); gr.addColorStop(1, 'rgba(60,55,50,0)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + R() * 4, 120); }
  g.strokeStyle = 'rgba(50,50,55,0.6)'; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4);
  noise(g, w, h, 20);
  return toTex(c);
});

export const steel = () => cached('steel', () => {
  const { c, g, w, h } = cv(256);
  g.fillStyle = '#3d424e'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},${R() * 0.06})`; g.fillRect(0, y, w, 1); }
  g.strokeStyle = 'rgba(10,12,18,0.8)'; g.lineWidth = 3;
  g.strokeRect(6, 6, w - 12, h - 12); g.beginPath(); g.moveTo(6, 128); g.lineTo(w - 6, 128); g.stroke();
  g.strokeStyle = 'rgba(150,160,180,0.25)'; g.lineWidth = 1; g.strokeRect(9, 9, w - 18, h - 18);
  g.fillStyle = '#7d8494';
  for (const x of [18, 238]) for (const y of [18, 118, 138, 238]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
  g.fillStyle = '#14161c'; g.fillRect(112, 0, 32, h);
  stencil(g, 'X-' + (100 + Math.floor(R() * 800)), 60, 70, 22, 'rgba(200,210,230,0.25)', -Math.PI / 2);
  noise(g, w, h, 12);
  return toTex(c);
});
export const steelEmissive = () => cached('steelE', () => {
  const { c, g, w, h } = cv(256);
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  const gr = g.createLinearGradient(112, 0, 144, 0);
  gr.addColorStop(0, '#000'); gr.addColorStop(0.3, '#18d8ff'); gr.addColorStop(0.5, '#c8f8ff'); gr.addColorStop(0.7, '#18d8ff'); gr.addColorStop(1, '#000');
  g.fillStyle = gr; g.fillRect(112, 0, 32, h);
  g.fillStyle = '#ff2a9a'; g.fillRect(6, 124, w - 12, 8);
  return toTex(c);
});

export const wood = () => cached('wood', () => {
  const { c, g, w, h } = cv(256);
  g.fillStyle = '#a2713d'; g.fillRect(0, 0, w, h);
  for (let p = 0; p < 5; p++) { // planks
    const y = p * 51, v = R() * 26 - 13;
    g.fillStyle = `rgb(${165 + v},${116 + v},${64 + v})`; g.fillRect(0, y, w, 50);
    g.strokeStyle = 'rgba(90,55,25,0.35)'; g.lineWidth = 1;
    for (let k = 0; k < 9; k++) { const yy = y + 4 + R() * 42, ph = R() * 6; g.beginPath(); for (let x = 0; x <= w; x += 6) { const q = yy + Math.sin(x / 30 + ph) * 2; x ? g.lineTo(x, q) : g.moveTo(x, q); } g.stroke(); }
    g.fillStyle = 'rgba(50,28,10,0.7)'; g.fillRect(0, y + 49, w, 2);
  }
  // frame and brace
  g.fillStyle = 'rgba(95,60,28,0.95)';
  g.fillRect(0, 0, w, 24); g.fillRect(0, h - 24, w, 24); g.fillRect(0, 0, 24, h); g.fillRect(w - 24, 0, 24, h);
  g.save(); g.translate(128, 128); g.rotate(Math.PI / 4); g.fillRect(-170, -11, 340, 22); g.restore();
  g.strokeStyle = 'rgba(40,22,8,0.8)'; g.lineWidth = 2; g.strokeRect(24, 24, w - 48, h - 48); g.strokeRect(1, 1, w - 2, h - 2);
  g.fillStyle = '#4a4a4a'; for (const [x, y] of [[12, 12], [244, 12], [12, 244], [244, 244], [128, 12], [128, 244], [12, 128], [244, 128]]) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
  stencil(g, 'AMMO', 128, 80, 34, 'rgba(30,20,10,0.55)');
  noise(g, w, h, 18, 4);
  return toTex(c);
});

export const milCrate = () => cached('milcrate', () => {
  const { c, g, w, h } = cv(256);
  g.fillStyle = '#56604a'; g.fillRect(0, 0, w, h);
  spots(g, w, h, 30, '30,36,26', 10, 40, 0.1, 0.25);
  g.fillStyle = '#434b3a'; g.fillRect(0, 0, w, 20); g.fillRect(0, h - 20, w, 20); g.fillRect(0, 0, 20, h); g.fillRect(w - 20, 0, 20, h);
  g.fillStyle = '#2b2f27'; g.fillRect(100, 0, 8, h); g.fillRect(148, 0, 8, h);
  g.fillStyle = '#9aa092'; g.fillRect(88, 120, 80, 16);
  stencil(g, '120MM', 128, 80, 30, 'rgba(235,235,215,0.75)');
  stencil(g, 'HE ▲ 04', 128, 180, 22, 'rgba(235,225,120,0.75)');
  spots(g, w, h, 18, '255,255,255', 4, 18, 0.3, 0.6); // frost
  g.strokeStyle = 'rgba(20,22,18,0.8)'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
  noise(g, w, h, 16);
  return toTex(c);
});

export const neonCrate = () => cached('neoncrate', () => {
  const { c, g, w, h } = cv(256);
  g.fillStyle = '#2a2440'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(140,120,200,0.25)'; g.lineWidth = 1.5;
  const s = 16;
  for (let y = 0; y < 12; y++) for (let x = 0; x < 10; x++) {
    const cx = x * s * 1.73 + (y % 2) * s * 0.866, cy = y * s * 1.5;
    g.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6; g.lineTo(cx + Math.cos(a) * s * 0.9, cy + Math.sin(a) * s * 0.9); } g.closePath(); g.stroke();
  }
  g.fillStyle = '#18142a'; g.fillRect(0, 0, w, 18); g.fillRect(0, h - 18, w, 18); g.fillRect(0, 0, 18, h); g.fillRect(w - 18, 0, 18, h);
  stencil(g, '⚡', 128, 128, 80, 'rgba(255,220,90,0.5)');
  noise(g, w, h, 10);
  return toTex(c);
});
export const neonCrateE = () => cached('neoncrateE', () => {
  const { c, g, w, h } = cv(256);
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#ff2fb0'; g.lineWidth = 4; g.strokeRect(20, 20, w - 40, h - 40);
  stencil(g, '⚡', 128, 128, 80, '#ffd23a');
  return toTex(c);
});

export const adobe = () => cached('adobe', () => {
  const { c, g, w, h } = cv(256);
  g.fillStyle = '#d6b88c'; g.fillRect(0, 0, w, h);
  const bh = 32, bw = 64;
  for (let r = 0; r < 8; r++) for (let k = -1; k < 5; k++) {
    const x = k * bw + (r % 2) * bw / 2, y = r * bh, v = R() * 30 - 15;
    g.fillStyle = `rgb(${178 + v},${128 + v},${84 + v})`; g.fillRect(x + 3, y + 3, bw - 6, bh - 6);
    g.fillStyle = 'rgba(255,230,190,0.18)'; g.fillRect(x + 3, y + 3, bw - 6, 3);
  }
  spots(g, w, h, 30, '90,60,30', 4, 16, 0.1, 0.3);
  noise(g, w, h, 20, 4);
  return toTex(c);
});

export const brick = () => cached('brick', () => {
  const { c, g, w, h } = cv(256);
  g.fillStyle = '#8f9399'; g.fillRect(0, 0, w, h);
  const bh = 32, bw = 64;
  for (let r = 0; r < 8; r++) for (let k = -1; k < 5; k++) {
    const x = k * bw + (r % 2) * bw / 2, y = r * bh, v = R() * 26 - 13;
    g.fillStyle = `rgb(${120 + v},${68 + v},${58 + v})`; g.fillRect(x + 3, y + 3, bw - 6, bh - 6);
  }
  spots(g, w, h, 20, '255,255,255', 6, 24, 0.3, 0.6);
  noise(g, w, h, 18);
  return toTex(c);
});

export const canvasBag = () => cached('bag', () => {
  const { c, g, w, h } = cv(128);
  g.fillStyle = '#b3a37f'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 3) { g.fillStyle = `rgba(80,70,50,${0.08 + R() * 0.08})`; g.fillRect(0, y, w, 1); }
  for (let x = 0; x < w; x += 3) { g.fillStyle = `rgba(255,250,230,${0.04 + R() * 0.06})`; g.fillRect(x, 0, 1, h); }
  g.strokeStyle = 'rgba(60,50,35,0.6)'; g.setLineDash([4, 3]); g.lineWidth = 2; g.beginPath(); g.moveTo(0, 64); g.lineTo(w, 64); g.stroke();
  noise(g, w, h, 14);
  return toTex(c);
});

export const glassWall = () => cached('glass', () => {
  const { c, g, w, h } = cv(256);
  g.fillStyle = '#251b3a'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(200,150,255,0.25)'; g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); }
  noise(g, w, h, 8);
  return toTex(c);
});
export const glassWallE = () => cached('glassE', () => {
  const { c, g, w, h } = cv(256);
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#9d3cff'; g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); }
  return toTex(c);
});

export function barrelTex(kind) {
  return cached('barrel' + kind, () => {
    const { c, g, w, h } = cv(256, 128);
    const base = kind === 'toxic' ? '#2f8a3a' : '#b8261c';
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (const y of [26, 98]) { g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, y, w, 6); g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(0, y - 2, w, 2); }
    g.save(); g.beginPath(); g.rect(0, 50, w, 28); g.clip();
    g.fillStyle = '#f0c020'; g.fillRect(0, 50, w, 28);
    g.fillStyle = '#151515'; for (let x = -30; x < w + 30; x += 24) { g.beginPath(); g.moveTo(x, 78); g.lineTo(x + 12, 78); g.lineTo(x + 40, 50); g.lineTo(x + 28, 50); g.fill(); }
    g.restore();
    stencil(g, kind === 'toxic' ? '☢' : '▲', 64, 64, 30, '#111');
    stencil(g, kind === 'toxic' ? '☢' : '▲', 192, 64, 30, '#111');
    spots(g, w, h, 20, '40,20,10', 3, 14, 0.2, 0.4);
    noise(g, w, h, 16);
    return toTex(c);
  });
}

// ---- fx textures ----------------------------------------------------------------------------
export const softDot = () => cached('soft', () => {
  const { c, g } = cv(64);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); return t;
});
export const smokePuff = () => cached('smoke', () => {
  const { c, g } = cv(64);
  for (let i = 0; i < 14; i++) {
    const x = 20 + R() * 24, y = 20 + R() * 24, r = 10 + R() * 14;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(c);
});
export const scorch = () => cached('scorch', () => {
  const { c, g } = cv(128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 60);
  gr.addColorStop(0, 'rgba(10,8,6,0.95)'); gr.addColorStop(0.5, 'rgba(20,15,10,0.7)'); gr.addColorStop(1, 'rgba(20,15,10,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 40; i++) {
    const a = R() * 6.28, d = 20 + R() * 38, r = 3 + R() * 8;
    g.fillStyle = `rgba(15,10,8,${0.2 + R() * 0.4})`; g.beginPath(); g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
});
export const trackMark = () => cached('trackmark', () => {
  const { c, g } = cv(32, 32);
  g.clearRect(0, 0, 32, 32);
  for (let y = 2; y < 32; y += 8) { g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(2, y, 28, 4); }
  const t = new THREE.CanvasTexture(c); return t;
});
export const ringTex = () => cached('ring', () => {
  const { c, g } = cv(128);
  const gr = g.createRadialGradient(64, 64, 40, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
});

// big painted markings for arena floors
export function marking(kind) {
  return cached('mark' + kind, () => {
    const { c, g } = cv(256);
    g.clearRect(0, 0, 256, 256);
    if (kind === 'heli') {
      g.strokeStyle = 'rgba(240,200,40,0.85)'; g.lineWidth = 14; g.beginPath(); g.arc(128, 128, 110, 0, 7); g.stroke();
      stencil(g, 'H', 128, 136, 150, 'rgba(240,200,40,0.85)');
    } else if (kind === 'hazard') {
      g.save(); g.beginPath(); g.rect(0, 0, 256, 256); g.clip();
      for (let x = -256; x < 512; x += 48) { g.fillStyle = 'rgba(240,190,30,0.7)'; g.beginPath(); g.moveTo(x, 256); g.lineTo(x + 24, 256); g.lineTo(x + 280, 0); g.lineTo(x + 256, 0); g.fill(); }
      g.restore();
      g.strokeStyle = 'rgba(240,190,30,0.8)'; g.lineWidth = 12; g.strokeRect(6, 6, 244, 244);
    } else if (kind === 'arrow') {
      g.fillStyle = 'rgba(20,230,255,0.8)';
      for (let i = 0; i < 3; i++) { const y = 40 + i * 70; g.beginPath(); g.moveTo(60, y + 40); g.lineTo(128, y); g.lineTo(196, y + 40); g.lineTo(196, y + 64); g.lineTo(128, y + 24); g.lineTo(60, y + 64); g.fill(); }
    } else if (kind === 'star') {
      g.fillStyle = 'rgba(245,240,225,0.6)'; g.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 45 : 110; g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); }
      g.fill(); g.strokeStyle = 'rgba(245,240,225,0.6)'; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 122, 0, 7); g.stroke();
    }
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${R() * 0.7})`; g.fillRect(R() * 256, R() * 256, 1 + R() * 5, 1 + R() * 3); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  });
}
