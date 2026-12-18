// Putt Planet — procedural canvas textures.
import * as THREE from 'three';

let maxAniso = 4;
export function setMaxAniso(a) { maxAniso = a; }

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
}

// tiled value noise in [0,1]
function makeNoise(w, h, cell, seed) {
  const r = rng(seed);
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell);
  const g = new Float32Array(gw * gh).map(() => r());
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = x / cell, fy = y / cell;
    const x0 = Math.floor(fx) % gw, y0 = Math.floor(fy) % gh, x1 = (x0 + 1) % gw, y1 = (y0 + 1) % gh;
    let tx = fx - Math.floor(fx), ty = fy - Math.floor(fy);
    tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
    const a = g[y0 * gw + x0], b = g[y0 * gw + x1], c = g[y1 * gw + x0], d = g[y1 * gw + x1];
    out[y * w + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  }
  return out;
}
function fbm(w, h, seed, cells = [64, 32, 16, 8, 4]) {
  const out = new Float32Array(w * h);
  let amp = 1, tot = 0;
  cells.forEach((c, i) => {
    const n = makeNoise(w, h, c, seed + i * 77);
    for (let k = 0; k < out.length; k++) out[k] += n[k] * amp;
    tot += amp; amp *= 0.55;
  });
  for (let k = 0; k < out.length; k++) out[k] /= tot;
  return out;
}

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, { repeat = true, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = maxAniso;
  t.needsUpdate = true;
  return t;
}

function heightToNormal(hgt, w, h, strength) {
  const c = canvas(w, h), ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = hgt[y * w + ((x - 1 + w) % w)], r = hgt[y * w + ((x + 1) % w)];
    const u = hgt[((y - 1 + h) % h) * w + x], d = hgt[((y + 1) % h) * w + x];
    let nx = (l - r) * strength, ny = (u - d) * strength, nz = 1;
    const L = Math.hypot(nx, ny, nz); nx /= L; ny /= L; nz /= L;
    const i = (y * w + x) * 4;
    img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, { srgb: false });
}

// Putting-green turf with mown stripes
export function turfTextures() {
  const S = 256;
  const c = canvas(S, S), ctx = c.getContext('2d');
  const n = fbm(S, S, 11, [32, 16, 8, 4, 2]);
  const img = ctx.createImageData(S, S);
  const r = rng(5);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x;
    const stripe = (Math.floor(y / (S / 2)) % 2) ? 1 : 0;
    let v = n[k] * 0.35 + 0.65 + (r() - 0.5) * 0.18;
    const base = stripe ? [72, 160, 62] : [60, 142, 54];
    img.data[k * 4] = base[0] * v; img.data[k * 4 + 1] = base[1] * v; img.data[k * 4 + 2] = base[2] * v; img.data[k * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const hgt = new Float32Array(S * S);
  for (let k = 0; k < hgt.length; k++) hgt[k] = n[k] * 0.6 + r() * 0.4;
  return { map: tex(c), normal: heightToNormal(hgt, S, S, 2.2) };
}

export function grassTextures() {
  const S = 256;
  const c = canvas(S, S), ctx = c.getContext('2d');
  const n = fbm(S, S, 3, [64, 32, 16, 8, 4]);
  const img = ctx.createImageData(S, S);
  const r = rng(9);
  for (let k = 0; k < S * S; k++) {
    const v = 0.7 + n[k] * 0.45 + (r() - 0.5) * 0.2;
    const y = n[k];
    img.data[k * 4] = (96 + y * 40) * v; img.data[k * 4 + 1] = (150 + y * 20) * v; img.data[k * 4 + 2] = (64) * v; img.data[k * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // little flecks
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = r() < 0.5 ? 'rgba(200,220,120,0.35)' : 'rgba(40,90,30,0.35)';
    ctx.fillRect(r() * S, r() * S, 1.5, 3);
  }
  const hgt = new Float32Array(S * S); for (let k = 0; k < hgt.length; k++) hgt[k] = n[k] + r() * 0.5;
  return { map: tex(c), normal: heightToNormal(hgt, S, S, 1.6) };
}

export function sandTextures() {
  const S = 256;
  const c = canvas(S, S), ctx = c.getContext('2d');
  const n = fbm(S, S, 21, [32, 16, 8]);
  const img = ctx.createImageData(S, S);
  const r = rng(21);
  const hgt = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x;
    const rip = Math.sin((x + n[k] * 60) * 0.25) * 0.5 + 0.5;
    const v = 0.85 + n[k] * 0.15 + rip * 0.05 + (r() - 0.5) * 0.12;
    img.data[k * 4] = 236 * v; img.data[k * 4 + 1] = 214 * v; img.data[k * 4 + 2] = 160 * v; img.data[k * 4 + 3] = 255;
    hgt[k] = rip * 0.6 + r() * 0.5;
  }
  ctx.putImageData(img, 0, 0);
  return { map: tex(c), normal: heightToNormal(hgt, S, S, 1.5) };
}

export function woodTextures(tint = [168, 112, 62]) {
  const W = 256, H = 64;
  const c = canvas(W, H), ctx = c.getContext('2d');
  const r = rng(31);
  const img = ctx.createImageData(W, H);
  const n = fbm(W, H, 41, [32, 16, 8]);
  const hgt = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    const grain = Math.sin(y * 0.9 + n[k] * 9 + Math.sin(x * 0.03) * 2) * 0.5 + 0.5;
    const v = 0.78 + grain * 0.2 + (r() - 0.5) * 0.06;
    img.data[k * 4] = tint[0] * v; img.data[k * 4 + 1] = tint[1] * v; img.data[k * 4 + 2] = tint[2] * v; img.data[k * 4 + 3] = 255;
    hgt[k] = grain;
  }
  ctx.putImageData(img, 0, 0);
  // knots
  for (let i = 0; i < 5; i++) {
    const x = r() * W, y = r() * H;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 5);
    g.addColorStop(0, 'rgba(70,40,20,0.7)'); g.addColorStop(1, 'rgba(70,40,20,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, 7, 3, 0, 0, 7); ctx.fill();
  }
  return { map: tex(c), normal: heightToNormal(hgt, W, H, 1.2) };
}

// Planks for bridges / decks
export function plankTexture() {
  const W = 256, H = 256;
  const c = canvas(W, H), ctx = c.getContext('2d');
  const r = rng(77);
  const planks = 8;
  for (let i = 0; i < planks; i++) {
    const t = 0.8 + r() * 0.25;
    ctx.fillStyle = `rgb(${170 * t | 0},${118 * t | 0},${70 * t | 0})`;
    ctx.fillRect(0, i * H / planks, W, H / planks);
    for (let g = 0; g < 14; g++) {
      ctx.strokeStyle = `rgba(90,55,25,${0.1 + r() * 0.15})`;
      ctx.beginPath(); const y = i * H / planks + r() * H / planks;
      ctx.moveTo(0, y); ctx.bezierCurveTo(W * 0.3, y + r() * 4 - 2, W * 0.6, y + r() * 4 - 2, W, y); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(40,22,10,0.8)'; ctx.fillRect(0, i * H / planks, W, 2);
    ctx.fillStyle = 'rgba(60,40,20,0.9)';
    ctx.beginPath(); ctx.arc(10, i * H / planks + H / planks / 2, 2, 0, 7); ctx.arc(W - 10, i * H / planks + H / planks / 2, 2, 0, 7); ctx.fill();
  }
  return tex(c);
}

// Track side skirt: a green fringe band on top, soil + stones below. v=0 top .. v=1 => 2 world units down
export function skirtTexture() {
  const W = 256, H = 512;
  const c = canvas(W, H), ctx = c.getContext('2d');
  const r = rng(51);
  const grd = ctx.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, '#8a6440'); grd.addColorStop(0.5, '#6e4c30'); grd.addColorStop(1, '#4f3522');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) {
    const x = r() * W, y = 30 + r() * (H - 30), s = 3 + r() * 9;
    const t = 0.6 + r() * 0.5;
    ctx.fillStyle = `rgba(${150 * t | 0},${140 * t | 0},${125 * t | 0},0.85)`;
    ctx.beginPath(); ctx.ellipse(x, y, s, s * 0.7, r() * 3, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(x + 1, y + 2, s, s * 0.5, 0, 0, 3.1); ctx.fill();
  }
  // grass fringe (top 0.1 world unit ~ 26px)
  ctx.fillStyle = '#3f8a35'; ctx.fillRect(0, 0, W, 20);
  for (let x = 0; x < W; x += 2) {
    const hgt = 18 + r() * 14;
    ctx.strokeStyle = r() < 0.5 ? '#4f9c3c' : '#2f7029';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (r() - 0.5) * 4, hgt); ctx.stroke();
  }
  const t = tex(c);
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Island sides — rock strata
export function rockTexture() {
  const S = 256;
  const c = canvas(S, S), ctx = c.getContext('2d');
  const n = fbm(S, S, 61, [64, 32, 16, 8, 4]);
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x;
    const strata = Math.sin(y * 0.12 + n[k] * 6) * 0.5 + 0.5;
    const v = 0.65 + n[k] * 0.3 + strata * 0.12;
    img.data[k * 4] = 255 * v; img.data[k * 4 + 1] = 250 * v; img.data[k * 4 + 2] = 240 * v; img.data[k * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(c);
}

export function ballNormalMap() {
  const W = 512, H = 256;
  const hgt = new Float32Array(W * H).fill(1);
  // dimples arranged in rows (equirect) — compensate density towards the poles
  const rows = 18;
  for (let rI = 0; rI < rows; rI++) {
    const v = (rI + 0.5) / rows;
    const lat = (v - 0.5) * Math.PI;
    const count = Math.max(3, Math.round(36 * Math.cos(lat)));
    for (let j = 0; j < count; j++) {
      const u = (j + (rI % 2) * 0.5) / count;
      const cx = u * W, cy = v * H;
      const rx = (W / count) * 0.42, ry = (H / rows) * 0.42;
      for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        const dx = (x - cx) / rx, dy = (y - cy) / ry, d = dx * dx + dy * dy;
        if (d < 1 && y >= 0 && y < H) {
          const xx = (x + W) % W;
          hgt[y * W + xx] = Math.min(hgt[y * W + xx], 1 - (1 - d) * 0.9);
        }
      }
    }
  }
  return heightToNormal(hgt, W, H, 3.0);
}

export function stripeTexture(colors, bands, vertical = true) {
  const c = canvas(64, 256), ctx = c.getContext('2d');
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(0, i * 256 / bands, 64, 256 / bands + 1);
  }
  const t = tex(c);
  return t;
}

export function hazardTexture() {
  const c = canvas(128, 128), ctx = c.getContext('2d');
  ctx.fillStyle = '#f4c021'; ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#26211b';
  for (let i = -128; i < 256; i += 32) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 16, 0); ctx.lineTo(i + 16 + 128, 128); ctx.lineTo(i + 128, 128); ctx.fill(); }
  return tex(c);
}

export function plasterTexture() {
  const S = 128;
  const c = canvas(S, S), ctx = c.getContext('2d');
  const n = fbm(S, S, 71, [32, 16, 8, 4]);
  const img = ctx.createImageData(S, S);
  for (let k = 0; k < S * S; k++) {
    const v = 0.88 + n[k] * 0.12;
    img.data[k * 4] = 246 * v; img.data[k * 4 + 1] = 238 * v; img.data[k * 4 + 2] = 222 * v; img.data[k * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(c);
}

export function shingleTexture(col = [176, 68, 52]) {
  const c = canvas(128, 128), ctx = c.getContext('2d');
  const r = rng(91);
  for (let row = 0; row < 8; row++) for (let i = -1; i < 9; i++) {
    const t = 0.8 + r() * 0.3;
    ctx.fillStyle = `rgb(${col[0] * t | 0},${col[1] * t | 0},${col[2] * t | 0})`;
    const x = i * 16 + (row % 2) * 8, y = row * 16;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 16, y); ctx.lineTo(x + 16, y + 12); ctx.quadraticCurveTo(x + 8, y + 18, x, y + 12); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.stroke();
  }
  return tex(c);
}

export function stoneBlockTexture() {
  const c = canvas(256, 128), ctx = c.getContext('2d');
  const r = rng(13);
  ctx.fillStyle = '#7d7568'; ctx.fillRect(0, 0, 256, 128);
  for (let row = 0; row < 4; row++) for (let i = -1; i < 6; i++) {
    const t = 0.85 + r() * 0.3;
    ctx.fillStyle = `rgb(${190 * t | 0},${178 * t | 0},${158 * t | 0})`;
    const x = i * 52 + (row % 2) * 26 + 2, y = row * 32 + 2;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, 48, 28, 5) : ctx.rect(x, y, 48, 28); ctx.fill();
  }
  return tex(c);
}

export function leafTexture() {
  const W = 256, H = 64;
  const c = canvas(W, H), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  // midrib
  ctx.strokeStyle = '#3e6b22'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
  for (let i = 4; i < W - 4; i += 5) {
    const t = i / W, len = (Math.sin(t * Math.PI) * 0.9 + 0.1) * (H / 2 - 2);
    for (const s of [-1, 1]) {
      const g = 0.75 + Math.random() * 0.3;
      ctx.strokeStyle = `rgb(${70 * g | 0},${150 * g | 0},${52 * g | 0})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(i, H / 2); ctx.lineTo(i + 10, H / 2 + s * len); ctx.stroke();
    }
  }
  const t = tex(c, { repeat: false });
  return t;
}

export function textTexture(draw, w = 256, h = 128) {
  const c = canvas(w, h), ctx = c.getContext('2d');
  draw(ctx, w, h);
  return tex(c, { repeat: false });
}
