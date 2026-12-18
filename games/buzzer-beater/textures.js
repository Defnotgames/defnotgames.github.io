// Buzzer Beater — procedural canvas textures (court, ball, backboard, banners, LED boards, pads).
import * as THREE from 'three';

export const PALETTE = {
  navy: '#14234a', navyDeep: '#0b1530', orange: '#f26a1b', gold: '#ffb22e', cream: '#f6f0e4', red: '#d3263a',
};

function cvs(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function rnd(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function tex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---------------------------------------------------------------------------
// Court: floor area x∈[-10,10], z∈[-4,16] (20 m square), basket centre at (0,0).
export const COURT = { x0: -10, z0: -4, size: 20 };
export function courtTexture() {
  const S = 2048, ppm = S / COURT.size;
  const c = cvs(S, S), g = c.getContext('2d');
  const X = x => (x - COURT.x0) * ppm, Z = z => (z - COURT.z0) * ppm, L = m => m * ppm;
  const R = rnd(7);
  g.fillStyle = '#0c1428'; g.fillRect(0, 0, S, S);
  // hardwood planks running lengthwise
  const wx0 = X(-9.3), wx1 = X(9.3), wz0 = Z(-3.4), wz1 = S;
  const pw = L(0.0635);
  for (let x = wx0; x < wx1; x += pw) {
    let z = wz0 - R() * L(2.5);
    while (z < wz1) {
      const len = L(1.2 + R() * 2.6);
      const h = 30 + R() * 7, s = 48 + R() * 14, l = 60 + R() * 10;
      g.fillStyle = `hsl(${h},${s}%,${l}%)`;
      g.fillRect(x, z, pw + 0.6, len);
      g.fillStyle = 'rgba(70,40,15,0.35)'; g.fillRect(x, z, pw, 1);
      z += len;
    }
    g.fillStyle = 'rgba(80,45,20,0.18)'; g.fillRect(x, wz0, 0.8, wz1 - wz0);
  }
  // grain
  g.lineWidth = 0.7;
  for (let i = 0; i < 2600; i++) {
    const x = wx0 + R() * (wx1 - wx0), z = wz0 + R() * (wz1 - wz0), len = L(0.4 + R() * 1.4);
    g.strokeStyle = `rgba(${90 + R() * 40},${50 + R() * 25},20,${0.08 + R() * 0.12})`;
    g.beginPath(); g.moveTo(x, z);
    g.bezierCurveTo(x + (R() - 0.5) * 3, z + len * 0.33, x + (R() - 0.5) * 3, z + len * 0.66, x + (R() - 0.5) * 2, z + len);
    g.stroke();
  }
  // broad tonal variation / wear
  for (let i = 0; i < 40; i++) {
    const x = X(-9 + R() * 18), z = Z(-3 + R() * 19), r = L(1 + R() * 3);
    const gr = g.createRadialGradient(x, z, 0, x, z, r);
    const a = 0.05 + R() * 0.05;
    gr.addColorStop(0, R() > 0.5 ? `rgba(255,235,200,${a})` : `rgba(120,70,30,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - r, z - r, r * 2, r * 2);
  }

  // out-of-bounds apron paint (inside wood, outside the lines)
  g.fillStyle = 'rgba(20,35,74,0.93)';
  g.fillRect(wx0, wz0, X(-7.62) - wx0, wz1 - wz0);
  g.fillRect(X(7.62), wz0, wx1 - X(7.62), wz1 - wz0);
  g.fillRect(X(-7.62), wz0, X(7.62) - X(-7.62), Z(-1.6) - wz0);

  // painted key
  g.fillStyle = 'rgba(14,26,60,0.95)';
  g.fillRect(X(-2.44), Z(-1.6), L(4.88), L(5.79));
  g.strokeStyle = 'rgba(242,106,27,0.9)'; g.lineWidth = L(0.1);
  g.strokeRect(X(-2.44) + L(0.12), Z(-1.6) + L(0.12), L(4.88) - L(0.24), L(5.79) - L(0.24));
  // centre circle paint
  g.fillStyle = 'rgba(242,106,27,0.85)';
  g.beginPath(); g.arc(X(0), Z(12.73), L(1.83), 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(20,35,74,0.95)';
  g.beginPath(); g.arc(X(0), Z(12.73), L(1.5), 0, Math.PI * 2); g.fill();
  g.save(); g.translate(X(0), Z(12.73)); g.fillStyle = PALETTE.gold; g.font = `900 ${L(0.85)}px system-ui, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('DNG', 0, -L(0.15));
  g.font = `800 ${L(0.22)}px system-ui, sans-serif`; g.fillStyle = PALETTE.cream; g.fillText('BUZZER BEATER', 0, L(0.55)); g.restore();

  // lines
  g.strokeStyle = '#f7f3ea'; g.lineWidth = L(0.05); g.lineCap = 'butt';
  const line = (x0, z0, x1, z1) => { g.beginPath(); g.moveTo(X(x0), Z(z0)); g.lineTo(X(x1), Z(z1)); g.stroke(); };
  line(-7.62, -1.6, 7.62, -1.6);
  line(-7.62, -1.6, -7.62, 16); line(7.62, -1.6, 7.62, 16);
  line(-7.62, 12.73, 7.62, 12.73);
  g.beginPath(); g.arc(X(0), Z(12.73), L(1.83), 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(X(0), Z(12.73), L(0.61), 0, Math.PI * 2); g.stroke();
  // key
  g.strokeRect(X(-2.44), Z(-1.6), L(4.88), L(5.79));
  g.beginPath(); g.arc(X(0), Z(4.19), L(1.8), 0, Math.PI); g.stroke();
  g.setLineDash([L(0.38), L(0.3)]);
  g.beginPath(); g.arc(X(0), Z(4.19), L(1.8), Math.PI, Math.PI * 2); g.stroke();
  g.setLineDash([]);
  // lane hash marks
  for (const z of [0.53, 1.45, 2.36, 3.27]) { line(-2.44, z, -2.64, z); line(2.44, z, 2.64, z); }
  // block
  g.fillStyle = '#f7f3ea'; g.fillRect(X(-2.74), Z(0.15), L(0.3), L(0.3)); g.fillRect(X(2.44), Z(0.15), L(0.3), L(0.3));
  // restricted area
  g.beginPath(); g.arc(X(0), Z(0), L(1.22), 0, Math.PI); g.stroke();
  line(-1.22, 0, -1.22, -0.38); line(1.22, 0, 1.22, -0.38);
  // three-point line
  const a0 = Math.atan2(2.744, 6.7);
  line(-6.7, -1.6, -6.7, 2.744); line(6.7, -1.6, 6.7, 2.744);
  g.beginPath(); g.arc(X(0), Z(0), L(7.24), a0, Math.PI - a0); g.stroke();
  // coaching box ticks
  line(-7.62, 8.5, -8.2, 8.5); line(7.62, 8.5, 8.2, 8.5);

  // apron lettering
  g.save(); g.fillStyle = '#c9c2b4'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 italic ${L(0.72)}px system-ui, sans-serif`;
  g.fillText('BUZZER  BEATER', X(-3.9), Z(-2.5));
  g.fillStyle = PALETTE.orange; g.fillText('DEFNOTGAMES', X(3.9), Z(-2.5));
  g.restore();
  for (const side of [-1, 1]) {
    g.save(); g.translate(X(side * 8.45), Z(7)); g.rotate(side * Math.PI / 2);
    g.fillStyle = side < 0 ? PALETTE.gold : PALETTE.cream; g.font = `900 italic ${L(0.62)}px system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(side < 0 ? 'SHOOT YOUR SHOT' : 'DEFNOTGAMES ARENA', 0, 0);
    g.restore();
  }
  const t = tex(c);
  t.anisotropy = 16;
  return t;
}

// Clear-coat roughness variation for the court (paint slightly glossier than wood).
export function courtRoughness() {
  const S = 512, c = cvs(S, S), g = c.getContext('2d'), R = rnd(3);
  g.fillStyle = '#6a6a6a'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 1600; i++) {
    const v = 90 + R() * 50 | 0; g.fillStyle = `rgba(${v},${v},${v},0.25)`;
    g.fillRect(R() * S, R() * S, 1 + R() * 3, 6 + R() * 30);
  }
  return tex(c, false);
}

// ---------------------------------------------------------------------------
// Basketball: equirect colour + bump with 8-panel seams and pebbled grain.
export function ballTextures(kind = 'std') {
  const W = 1024, H = 512;
  const c = cvs(W, H), g = c.getContext('2d'), img = g.createImageData(W, H), d = img.data;
  const cb = cvs(W, H), gb = cb.getContext('2d'), imgB = gb.createImageData(W, H), db = imgB.data;
  const K = 95;
  const hash = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const cols = kind === 'money'
    ? { a: [210, 32, 48], b: [245, 242, 236], cap: [28, 58, 140] }
    : kind === 'fire' ? { a: [235, 92, 20], b: [235, 92, 20], cap: [235, 92, 20] }
    : { a: [206, 92, 34], b: [206, 92, 34], cap: [196, 84, 30] };
  for (let y = 0; y < H; y++) {
    const th = Math.PI * (y + 0.5) / H, st = Math.sin(th), py = Math.cos(th);
    for (let x = 0; x < W; x++) {
      const ph = 2 * Math.PI * (x + 0.5) / W;
      const px = -Math.cos(ph) * st, pz = Math.sin(ph) * st;
      const ax = Math.abs(px);
      const thr = 0.7 + 0.3 * (py * py - pz * pz);
      const s1 = Math.abs(px), s2 = Math.abs(py), s3 = Math.abs(ax - thr) * 0.9;
      const seam = Math.min(s1, s2, s3);
      // pebbles: 3D cellular dots so there's no pole stretching
      const qx = px * K, qy = py * K, qz = pz * K;
      const ix = Math.floor(qx), iy = Math.floor(qy), iz = Math.floor(qz);
      const fx = qx - ix - 0.5, fy = qy - iy - 0.5, fz = qz - iz - 0.5;
      const jit = hash(ix, iy, iz);
      const dist = Math.sqrt(fx * fx + fy * fy + fz * fz);
      const peb = Math.max(0, 1 - dist * (1.9 + jit * 0.6));
      let col;
      if (ax > thr) col = cols.cap; else col = ((py > 0) !== (pz > 0)) ? cols.a : cols.b;
      const shade = 0.86 + peb * 0.16 + (jit - 0.5) * 0.05;
      const i4 = (y * W + x) * 4;
      const sw = 0.016, edge = Math.min(1, Math.max(0, (seam - sw) / 0.008));
      d[i4] = col[0] * shade * edge + 22 * (1 - edge);
      d[i4 + 1] = col[1] * shade * edge + 16 * (1 - edge);
      d[i4 + 2] = col[2] * shade * edge + 14 * (1 - edge);
      d[i4 + 3] = 255;
      const bump = (110 + peb * 120) * edge + 10 * (1 - edge);
      db[i4] = db[i4 + 1] = db[i4 + 2] = bump; db[i4 + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0); gb.putImageData(imgB, 0, 0);
  // tiny printed logo on two panels
  for (const u of [0.375, 0.875]) {
    g.save(); g.translate(u * W, H * 0.36); g.fillStyle = kind === 'money' ? 'rgba(20,20,40,0.8)' : 'rgba(25,15,10,0.75)';
    g.font = '900 italic 22px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('DNG', 0, 0);
    g.font = '700 10px system-ui, sans-serif'; g.fillText('OFFICIAL GAME BALL', 0, 14); g.restore();
  }
  const map = tex(c), bump = tex(cb, false);
  return { map, bump };
}

// ---------------------------------------------------------------------------
export function backboardTexture() {
  const W = 1024, H = 600, c = cvs(W, H), g = c.getContext('2d');
  const ppm = W / 1.83;
  g.clearRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 0.05 * ppm;
  const inset = 0.025 * ppm;
  g.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  // shooter's square: 0.61 x 0.457, bottom at rim height (0.15 m above board bottom)
  const sw = 0.61 * ppm, sh = 0.457 * ppm, sx = W / 2 - sw / 2, sy = H - 0.15 * ppm - sh;
  g.strokeRect(sx + g.lineWidth / 2, sy + g.lineWidth / 2, sw - g.lineWidth, sh - g.lineWidth);
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.font = '900 italic 46px system-ui, sans-serif'; g.textAlign = 'center';
  g.fillText('DEFNOTGAMES', W / 2, 0.16 * ppm);
  return tex(c);
}

export function padTexture(text = 'BUZZER BEATER', base = PALETTE.navy) {
  const c = cvs(512, 256), g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 512, 256);
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(255,255,255,0.08)'); gr.addColorStop(1, 'rgba(0,0,0,0.25)');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
  g.fillStyle = PALETTE.orange; g.fillRect(0, 216, 512, 14);
  g.fillStyle = PALETTE.cream; g.font = '900 italic 56px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 120);
  return tex(c);
}

export function bannerTexture(i) {
  const c = cvs(256, 512), g = c.getContext('2d');
  const bases = [PALETTE.navy, '#7a1626', PALETTE.navy, '#0f4a3a', '#7a1626', PALETTE.navy];
  g.fillStyle = bases[i % bases.length]; g.fillRect(0, 0, 256, 512);
  g.fillStyle = PALETTE.gold; g.fillRect(14, 14, 228, 6); g.fillRect(14, 440, 228, 6);
  g.beginPath(); g.moveTo(0, 470); g.lineTo(128, 512); g.lineTo(256, 470); g.lineTo(256, 512); g.lineTo(0, 512); g.closePath();
  g.fillStyle = '#05070d'; g.fill();
  // star
  g.save(); g.translate(128, 110); g.fillStyle = PALETTE.gold; g.beginPath();
  for (let k = 0; k < 10; k++) { const r = k % 2 ? 22 : 52, a = k * Math.PI / 5 - Math.PI / 2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath(); g.fill(); g.restore();
  g.fillStyle = PALETTE.cream; g.textAlign = 'center';
  const words = [['WORLD', 'CHAMPIONS'], ['CONFERENCE', 'CHAMPIONS'], ['DIVISION', 'CHAMPIONS'], ['RETIRED', '23'], ['WORLD', 'CHAMPIONS'], ['RETIRED', '7']][i % 6];
  g.font = '800 30px system-ui, sans-serif'; g.fillText(words[0], 128, 220);
  g.font = words[1].length < 4 ? '900 150px system-ui, sans-serif' : '900 34px system-ui, sans-serif';
  g.fillText(words[1], 128, words[1].length < 4 ? 380 : 266);
  if (words[1].length >= 4) { g.font = '900 64px system-ui, sans-serif'; g.fillStyle = PALETTE.gold; g.fillText(String(1998 + i * 4), 128, 360); }
  return tex(c);
}

// Scrolling LED ribbon board.
export function ribbonTexture() {
  const W = 2048, H = 96, c = cvs(W, H), g = c.getContext('2d');
  g.fillStyle = '#02040a'; g.fillRect(0, 0, W, H);
  const segs = [
    ['BUZZER BEATER', PALETTE.orange], ['★', PALETTE.gold], ['DEFNOTGAMES', '#ffffff'], ['★', PALETTE.gold],
    ['SHOOT YOUR SHOT', '#4fc3ff'], ['★', PALETTE.gold], ['MAKE SOME NOISE!', '#ff4d6d'], ['★', PALETTE.gold],
  ];
  g.font = '900 italic 62px system-ui, sans-serif'; g.textBaseline = 'middle';
  let x = 20;
  for (const [t, col] of segs) { g.fillStyle = col; g.fillText(t, x, H / 2 + 2); x += g.measureText(t).width + 50; }
  // LED dot grid
  g.fillStyle = 'rgba(0,0,0,0.38)';
  for (let yy = 0; yy < H; yy += 4) g.fillRect(0, yy, W, 1);
  for (let xx = 0; xx < W; xx += 4) g.fillRect(xx, 0, 1, H);
  const t = tex(c); t.wrapS = THREE.RepeatWrapping; return t;
}

export function scoreboardTexture() {
  const c = cvs(512, 320), g = c.getContext('2d');
  g.fillStyle = '#04060c'; g.fillRect(0, 0, 512, 320);
  g.fillStyle = '#101a33'; g.fillRect(10, 10, 492, 300);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = PALETTE.orange; g.font = '900 italic 44px system-ui, sans-serif'; g.fillText('BUZZER BEATER', 256, 60);
  g.fillStyle = '#ffd34d'; g.font = '900 96px ui-monospace, monospace'; g.fillText('104', 140, 190); g.fillText('101', 372, 190);
  g.fillStyle = '#ffffff'; g.font = '700 28px system-ui, sans-serif'; g.fillText('HOME', 140, 112); g.fillText('AWAY', 372, 112);
  g.fillStyle = '#ff3b3b'; g.font = '900 52px ui-monospace, monospace'; g.fillText('0:00.4', 256, 275);
  return tex(c);
}

// Shot-clock LED face; returns { texture, set(value, colorful) }.
export function shotClockFace() {
  const c = cvs(256, 144), g = c.getContext('2d');
  const t = tex(c);
  let last = null;
  function set(text, sub = 'GAME CLOCK', col = '#ff2e2e') {
    const key = text + sub + col; if (key === last) return; last = key;
    g.fillStyle = '#050505'; g.fillRect(0, 0, 256, 144);
    g.fillStyle = '#151515'; g.fillRect(6, 6, 244, 132);
    g.font = '700 18px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#9aa3b8'; g.fillText(sub, 128, 28);
    g.font = '900 86px ui-monospace, Menlo, Consolas, monospace'; g.textBaseline = 'alphabetic';
    g.fillStyle = 'rgba(255,40,40,0.08)'; g.fillText('88', 128, 122);
    g.shadowColor = col; g.shadowBlur = 16; g.fillStyle = col; g.fillText(text, 128, 122); g.shadowBlur = 0;
    t.needsUpdate = true;
  }
  set('60');
  return { texture: t, set };
}

export function glowSprite() {
  const c = cvs(128, 128), g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return tex(c);
}

export function coneTexture() {
  const c = cvs(4, 256), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, 'rgba(255,255,255,0.0)'); gr.addColorStop(0.1, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  return tex(c);
}

export function crowdBackdropTexture() {
  // distant crowd speckle for upper wall/bowls
  const c = cvs(1024, 256), g = c.getContext('2d'), R = rnd(11);
  g.fillStyle = '#0b0e16'; g.fillRect(0, 0, 1024, 256);
  const cols = ['#c7552a', '#20325f', '#d9d4c8', '#7a2131', '#e0a32a', '#3a3f4d', '#bfa58f', '#59402d'];
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = cols[(R() * cols.length) | 0]; g.globalAlpha = 0.5 + R() * 0.5;
    const x = R() * 1024, y = R() * 256; g.fillRect(x, y, 3, 4); g.fillRect(x + 0.5, y - 2, 2, 2);
  }
  g.globalAlpha = 1;
  const t = tex(c); t.wrapS = THREE.RepeatWrapping; return t;
}
