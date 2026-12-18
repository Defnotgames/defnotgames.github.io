// Procedural canvas textures for Rooftop Rush
import * as THREE from 'three';
import { mulberry32 } from './sim.js';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, { repeat = true, srgb = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}
function noise(ctx, w, h, amt, rnd, size = 1) {
  for (let i = 0; i < w * h * amt / (size * size); i++) {
    const v = rnd();
    ctx.fillStyle = v < 0.5 ? `rgba(0,0,0,${0.05 + rnd() * 0.12})` : `rgba(255,255,255,${0.03 + rnd() * 0.08})`;
    ctx.fillRect(rnd() * w, rnd() * h, size, size);
  }
}

// Facade tile = 4 window columns × 5 floors (8 m × 16 m)
export const FACADE_TILE = [8, 16];
const FACADE_STYLES = [
  { name: 'brick', wall: '#8a4a3a', wall2: '#6e3a2e', frame: '#d8cfc0', glass: '#1c2733', brick: true },
  { name: 'concrete', wall: '#b7ad9c', wall2: '#9c9384', frame: '#5d5a55', glass: '#24313d' },
  { name: 'glass', wall: '#3d5566', wall2: '#2e4250', frame: '#9fb3bf', glass: '#3a6a86', curtain: true },
  { name: 'dark', wall: '#3a3a42', wall2: '#2c2c33', frame: '#1c1c20', glass: '#1a2530', strip: true },
  { name: 'cream', wall: '#d9c9a8', wall2: '#c4b391', frame: '#6c4f35', glass: '#22303a' },
  { name: 'teal', wall: '#4f7f7a', wall2: '#3e6763', frame: '#e8e2d2', glass: '#1d2b33' },
];
export const FACADE_COUNT = FACADE_STYLES.length;

export function facadeTextures(i) {
  const st = FACADE_STYLES[i % FACADE_STYLES.length];
  const rnd = mulberry32(1234 + i * 77);
  const W = 256, H = 512;
  const [c, x] = canvas(W, H);
  const [e, ex] = canvas(W, H);
  x.fillStyle = st.wall; x.fillRect(0, 0, W, H);
  ex.fillStyle = '#000'; ex.fillRect(0, 0, W, H);
  if (st.brick) {
    for (let y = 0; y < H; y += 6) {
      const off = (y / 6) % 2 ? 0 : 7;
      for (let bx = -off; bx < W; bx += 14) {
        x.fillStyle = rnd() < 0.5 ? st.wall : st.wall2;
        x.fillRect(bx + 1, y + 1, 12, 4.5);
      }
    }
  } else {
    noise(x, W, H, 0.5, rnd, 2);
    // panel seams
    x.strokeStyle = 'rgba(0,0,0,0.18)'; x.lineWidth = 1;
    for (let y = 0; y < H; y += 32) { x.beginPath(); x.moveTo(0, y + 0.5); x.lineTo(W, y + 0.5); x.stroke(); }
  }
  const fh = H / 5, cw = W / 4;
  for (let f = 0; f < 5; f++) {
    // floor band
    x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(0, f * fh + fh - 6, W, 5);
    x.fillStyle = 'rgba(255,255,255,0.08)'; x.fillRect(0, f * fh + fh - 7, W, 1);
    for (let col = 0; col < 4; col++) {
      let wx = col * cw + 12, wy = f * fh + 18, ww = cw - 24, wh = fh - 40;
      if (st.strip) { wx = col * cw + 4; ww = cw - 8; wy = f * fh + 26; wh = fh - 50; }
      if (st.curtain) { wx = col * cw + 3; ww = cw - 6; wy = f * fh + 8; wh = fh - 18; }
      x.fillStyle = st.frame; x.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
      const g = x.createLinearGradient(wx, wy, wx + ww, wy + wh);
      g.addColorStop(0, st.glass); g.addColorStop(0.5, '#4b6476'); g.addColorStop(1, st.glass);
      x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
      x.fillStyle = 'rgba(255,255,255,0.12)';
      x.beginPath(); x.moveTo(wx, wy + wh * 0.7); x.lineTo(wx + ww * 0.5, wy); x.lineTo(wx + ww * 0.7, wy); x.lineTo(wx, wy + wh); x.fill();
      x.fillStyle = st.frame; x.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
      if (!st.curtain) x.fillRect(wx, wy + wh * 0.38, ww, 3);
      // sill
      x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(wx - 4, wy + wh + 3, ww + 8, 4);
      // lit window
      const r = rnd();
      if (r < 0.46) {
        const warm = rnd() < 0.75;
        const lg = ex.createLinearGradient(wx, wy, wx, wy + wh);
        lg.addColorStop(0, warm ? '#ffcf7a' : '#cfe6ff'); lg.addColorStop(1, warm ? '#ff9f43' : '#8fb8ff');
        ex.fillStyle = lg; ex.fillRect(wx, wy, ww, wh);
        if (rnd() < 0.5) { ex.fillStyle = 'rgba(0,0,0,0.55)'; ex.fillRect(wx + (rnd() < 0.5 ? 0 : ww * 0.55), wy, ww * 0.45, wh); }
        ex.fillStyle = '#000'; ex.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
        x.fillStyle = 'rgba(255,220,150,0.25)'; x.fillRect(wx, wy, ww, wh);
      }
    }
  }
  return { map: tex(c), emissive: tex(e) };
}

export function roofTexture() {
  const rnd = mulberry32(99);
  const W = 512;
  const [c, x] = canvas(W, W);
  x.fillStyle = '#5a5856'; x.fillRect(0, 0, W, W);
  for (let i = 0; i < 9000; i++) {
    const v = 60 + rnd() * 70;
    x.fillStyle = `rgb(${v},${v - 2},${v - 5})`;
    const s = 1 + rnd() * 2.5;
    x.fillRect(rnd() * W, rnd() * W, s, s);
  }
  // tar patches & seams
  for (let i = 0; i < 14; i++) {
    x.fillStyle = `rgba(30,30,32,${0.05 + rnd() * 0.08})`;
    x.beginPath(); x.ellipse(rnd() * W, rnd() * W, 20 + rnd() * 60, 10 + rnd() * 40, rnd() * 3, 0, 7); x.fill();
  }
  x.strokeStyle = 'rgba(25,25,28,0.55)'; x.lineWidth = 3;
  for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(0, i * 128 + 3); x.lineTo(W, i * 128 + 3 + rnd() * 6); x.stroke(); }
  return tex(c);
}

export function laneTexture() {
  // painted lane guide stripes over roof (subtle)
  const [c, x] = canvas(64, 256);
  x.clearRect(0, 0, 64, 256);
  x.fillStyle = 'rgba(240,230,200,0.75)';
  x.fillRect(26, 0, 12, 140);
  return tex(c);
}

export function grilleTexture() {
  const [c, x] = canvas(128, 128);
  x.fillStyle = '#c9ced1'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 128; i += 6) { x.fillStyle = '#6f777c'; x.fillRect(4, i, 120, 3); x.fillStyle = '#e8ecee'; x.fillRect(4, i + 3, 120, 1); }
  x.strokeStyle = '#8b9398'; x.lineWidth = 4; x.strokeRect(2, 2, 124, 124);
  return tex(c);
}

export function corrugatedTexture() {
  const [c, x] = canvas(128, 64);
  for (let i = 0; i < 128; i++) {
    const v = 0.72 + 0.28 * Math.sin(i / 128 * Math.PI * 2 * 12);
    const g = Math.floor(255 * v);
    x.fillStyle = `rgb(${g},${g},${g})`; x.fillRect(i, 0, 1, 64);
  }
  const rnd = mulberry32(5);
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(90,50,20,${rnd() * 0.25})`; x.fillRect(rnd() * 128, rnd() * 64, 2 + rnd() * 6, 1 + rnd() * 3); }
  return tex(c);
}

export function hazardTexture() {
  const [c, x] = canvas(128, 32);
  x.fillStyle = '#f2c200'; x.fillRect(0, 0, 128, 32);
  x.fillStyle = '#1a1a1a';
  for (let i = -32; i < 160; i += 32) { x.beginPath(); x.moveTo(i, 32); x.lineTo(i + 16, 32); x.lineTo(i + 32, 0); x.lineTo(i + 16, 0); x.fill(); }
  return tex(c);
}

export function chevronTexture() {
  const [c, x] = canvas(128, 128);
  x.fillStyle = '#4a4f55'; x.fillRect(0, 0, 128, 128);
  const rnd = mulberry32(8); noise(x, 128, 128, 0.6, rnd, 1);
  x.strokeStyle = '#f5c400'; x.lineWidth = 12;
  for (let y = 10; y < 128; y += 42) { x.beginPath(); x.moveTo(10, y + 26); x.lineTo(64, y); x.lineTo(118, y + 26); x.stroke(); }
  // tread lines
  x.fillStyle = 'rgba(0,0,0,0.35)'; for (let y = 0; y < 128; y += 8) x.fillRect(0, y, 128, 1);
  return tex(c);
}

const ADS = [
  { bg: ['#ff3d6e', '#ff9a3d'], t1: 'NEON', t2: 'COLA', fg: '#fff', sub: 'taste the night' },
  { bg: ['#1b2a6b', '#3c8dff'], t1: 'SKY', t2: 'LINE', fg: '#e9f6ff', sub: 'fly higher.' },
  { bg: ['#0d0d0d', '#3a3a3a'], t1: 'RUSH', t2: 'SHOES', fg: '#d7ff3d', sub: 'never stop' },
  { bg: ['#ffd23d', '#ff8a00'], t1: 'BURGER', t2: 'BOT', fg: '#2a1400', sub: 'served in 9s' },
  { bg: ['#0f5c4e', '#33c49a'], t1: 'ZEN', t2: 'TEA', fg: '#f5fff9', sub: 'slow down?' },
  { bg: ['#6b1bb5', '#ff4dd8'], t1: 'PIXEL', t2: 'FM', fg: '#fff', sub: '24/7 synthwave' },
];
export const AD_COUNT = ADS.length;
export function adTexture(i) {
  const a = ADS[i % ADS.length];
  const [c, x] = canvas(512, 256);
  const g = x.createLinearGradient(0, 0, 512, 256); g.addColorStop(0, a.bg[0]); g.addColorStop(1, a.bg[1]);
  x.fillStyle = g; x.fillRect(0, 0, 512, 256);
  x.globalAlpha = 0.15; x.fillStyle = '#fff';
  for (let k = 0; k < 6; k++) { x.beginPath(); x.arc(380 + k * 9, 120, 160 - k * 26, 0, 7); x.fill(); }
  x.globalAlpha = 1;
  x.fillStyle = a.fg; x.textBaseline = 'middle';
  x.font = '900 92px system-ui, sans-serif'; x.fillText(a.t1, 30, 82);
  x.font = '900 92px system-ui, sans-serif'; x.fillText(a.t2, 30, 168);
  x.font = 'italic 600 28px system-ui, sans-serif'; x.globalAlpha = 0.85; x.fillText(a.sub, 34, 226);
  x.globalAlpha = 1;
  x.strokeStyle = 'rgba(255,255,255,0.6)'; x.lineWidth = 6; x.strokeRect(6, 6, 500, 244);
  return tex(c, { repeat: false });
}

export function doorTexture() {
  const [c, x] = canvas(128, 256);
  x.fillStyle = '#6d7a80'; x.fillRect(0, 0, 128, 256);
  x.fillStyle = '#4a555a'; x.fillRect(12, 12, 104, 240);
  x.fillStyle = '#56636a'; x.fillRect(20, 24, 88, 100); x.fillRect(20, 136, 88, 104);
  x.fillStyle = '#d9d9d9'; x.fillRect(92, 128, 10, 6);
  x.fillStyle = '#c33'; x.fillRect(30, 40, 68, 20);
  x.fillStyle = '#fff'; x.font = 'bold 14px system-ui'; x.fillText('EXIT', 46, 55);
  return tex(c, { repeat: false });
}

// Far skyline panorama (silhouettes + lit windows) for the horizon ring
export function skylineTexture(seed, height = 256, dens = 1) {
  const rnd = mulberry32(seed);
  const W = 2048, H = height;
  const [c, x] = canvas(W, H);
  const [e, ex] = canvas(W, H);
  x.clearRect(0, 0, W, H); ex.fillStyle = '#000'; ex.fillRect(0, 0, W, H);
  let px = 0;
  while (px < W) {
    const bw = 20 + rnd() * 70 * dens;
    const bh = H * (0.25 + rnd() * 0.7);
    const top = H - bh;
    const shade = 200 + rnd() * 55;
    x.fillStyle = `rgb(${shade},${shade},${shade})`;
    x.fillRect(px, top, bw, bh);
    if (rnd() < 0.3) { x.fillRect(px + bw * 0.4, top - 18 - rnd() * 30, 3, 40); }
    if (rnd() < 0.2) { x.beginPath(); x.moveTo(px, top); x.lineTo(px + bw / 2, top - bw * 0.4); x.lineTo(px + bw, top); x.fill(); }
    for (let wy = top + 6; wy < H - 4; wy += 7) for (let wx = px + 4; wx < px + bw - 4; wx += 6) {
      if (rnd() < 0.28) { ex.fillStyle = rnd() < 0.8 ? '#ffcc77' : '#bfdcff'; ex.fillRect(wx, wy, 3, 3); }
    }
    px += bw + rnd() * 6;
  }
  const t1 = tex(c), t2 = tex(e);
  t1.wrapT = t2.wrapT = THREE.ClampToEdgeWrapping;
  return { map: t1, emissive: t2 };
}

export function softDot() {
  const [c, x] = canvas(64, 64);
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return tex(c, { repeat: false, srgb: false });
}

export function coinBump() {
  const [c, x] = canvas(128, 128);
  x.fillStyle = '#808080'; x.fillRect(0, 0, 128, 128);
  x.strokeStyle = '#fff'; x.lineWidth = 8; x.beginPath(); x.arc(64, 64, 54, 0, 7); x.stroke();
  x.fillStyle = '#fff';
  // star emblem
  x.beginPath();
  for (let i = 0; i < 10; i++) { const r = i % 2 ? 16 : 36, a = -Math.PI / 2 + i * Math.PI / 5; x.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
  x.fill();
  return tex(c, { repeat: false, srgb: false });
}

export function iconTexture(kind) {
  const [c, x] = canvas(128, 128);
  x.clearRect(0, 0, 128, 128);
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '900 70px system-ui, sans-serif';
  x.fillText(kind === 'double' ? '2×' : '', 64, 68);
  return tex(c, { repeat: false });
}
