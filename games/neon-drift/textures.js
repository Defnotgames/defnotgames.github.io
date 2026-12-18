// Canvas-generated textures (no image files).
import * as THREE from 'three';

let maxAniso = 4;
export function setMaxAnisotropy(v) { maxAniso = Math.min(8, v || 1); }

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function tex(c, { srgb = true, repeat = true, aniso = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (aniso) t.anisotropy = maxAniso;
  return t;
}

// deterministic pseudo random
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

function noise(ctx, w, h, count, a, b, size = 2) {
  for (let i = 0; i < count; i++) {
    const v = a + Math.random() * (b - a);
    ctx.fillStyle = `rgba(${v},${v},${v},${0.25 + Math.random() * 0.4})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, size * Math.random() + 0.5, size * Math.random() + 0.5);
  }
}

// Road: 18 m wide (u) x 12 m long tile (v). Returns {map, emissive, rough}
export function roadTextures(halfWidth, theme) {
  const W = 512, H = 1024;
  const [c, g] = canvas(W, H);
  g.fillStyle = theme === 'sunset' ? '#34313a' : '#26252d';
  g.fillRect(0, 0, W, H);
  noise(g, W, H, 26000, 20, 90, 2);
  noise(g, W, H, 4000, 70, 120, 1.5);
  const pxPerM = W / (halfWidth * 2);
  // worn racing groove in lane centres (darker)
  for (const lu of [-halfWidth / 1.5, 0, halfWidth / 1.5]) {
    const x = (lu + halfWidth) * pxPerM;
    const grd = g.createLinearGradient(x - 60, 0, x + 60, 0);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(0.5, 'rgba(0,0,0,0.22)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(x - 60, 0, 120, H);
  }
  // patches / seams
  g.strokeStyle = 'rgba(10,10,14,0.5)';
  g.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    const x = Math.random() * W;
    g.moveTo(x, 0);
    g.lineTo(x + (Math.random() - 0.5) * 40, H);
    g.stroke();
  }
  // emissive / markings layer drawn on separate canvas too
  const [ec, eg] = canvas(W, H);
  eg.fillStyle = '#000';
  eg.fillRect(0, 0, W, H);
  const lines = (ctx, col) => {
    ctx.fillStyle = col;
    const edge = 0.35 * pxPerM, lw = 0.22 * pxPerM;
    ctx.fillRect(edge, 0, lw, H);
    ctx.fillRect(W - edge - lw, 0, lw, H);
    for (const lu of [-halfWidth / 3, halfWidth / 3]) {
      const x = (lu + halfWidth) * pxPerM;
      ctx.fillRect(x - 0.08 * pxPerM, 0, 0.16 * pxPerM, H * 0.33);
    }
  };
  lines(g, 'rgba(235,235,245,0.92)');
  lines(eg, theme === 'sunset' ? '#7a5c48' : '#5a6a88');
  // roughness: lighter = rougher
  const [rc, rg] = canvas(256, 512);
  rg.fillStyle = '#c8c8c8';
  rg.fillRect(0, 0, 256, 512);
  noise(rg, 256, 512, 6000, 120, 255, 2);
  rg.fillStyle = 'rgba(60,60,60,0.5)';
  const sx = 256 / W;
  rg.fillRect(0.35 * pxPerM * sx, 0, 0.22 * pxPerM * sx, 512);
  rg.fillRect(256 - (0.57 * pxPerM) * sx, 0, 0.22 * pxPerM * sx, 512);
  return { map: tex(c), emissive: tex(ec), rough: tex(rc, { srgb: false }) };
}

export function kerbTexture(a, b) {
  const [c, g] = canvas(64, 256);
  g.fillStyle = a; g.fillRect(0, 0, 64, 128);
  g.fillStyle = b; g.fillRect(0, 128, 64, 128);
  const grd = g.createLinearGradient(0, 0, 64, 0);
  grd.addColorStop(0, 'rgba(0,0,0,0.25)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.05)');
  grd.addColorStop(1, 'rgba(0,0,0,0.35)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 256);
  return tex(c);
}

export function runoffTexture(theme) {
  const [c, g] = canvas(256, 256);
  g.fillStyle = theme === 'sunset' ? '#5a4038' : '#17161f';
  g.fillRect(0, 0, 256, 256);
  noise(g, 256, 256, 9000, theme === 'sunset' ? 60 : 15, theme === 'sunset' ? 140 : 60, 2.5);
  if (theme !== 'sunset') {
    g.strokeStyle = 'rgba(0,0,0,0.6)';
    g.lineWidth = 3;
    g.strokeRect(0, 0, 256, 256);
  }
  return tex(c);
}

export function wallTexture() {
  const [c, g] = canvas(128, 256);
  g.fillStyle = '#5c5c66';
  g.fillRect(0, 0, 128, 256);
  noise(g, 128, 256, 3000, 50, 130, 2);
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillRect(0, 0, 128, 4);
  // hazard chevron band near the top of the inner face
  g.fillStyle = 'rgba(20,20,26,0.9)';
  g.fillRect(96, 0, 32, 256);
  return tex(c);
}

// Building facade: dark panels + window grid (emissive)
export function buildingTextures(theme, seed = 7) {
  const r = rng(seed);
  const W = 512, H = 1024, cols = 16, rows = 32;
  const [c, g] = canvas(W, H);
  const [ec, eg] = canvas(W, H);
  g.fillStyle = theme === 'sunset' ? '#3a2f45' : '#14131c';
  g.fillRect(0, 0, W, H);
  eg.fillStyle = '#000';
  eg.fillRect(0, 0, W, H);
  const cw = W / cols, ch = H / rows;
  const warm = ['#ffcf8a', '#ffd9a8', '#ffe8c4'];
  const cool = ['#8fd8ff', '#b4c8ff', '#ff8fe0', '#7affef'];
  for (let y = 0; y < rows; y++) {
    const litRow = r() < 0.85;
    for (let x = 0; x < cols; x++) {
      const px = x * cw + cw * 0.16, py = y * ch + ch * 0.22, w = cw * 0.68, h = ch * 0.56;
      g.fillStyle = '#0b0b12';
      g.fillRect(px, py, w, h);
      if (litRow && r() < (theme === 'sunset' ? 0.35 : 0.5)) {
        const col = r() < 0.7 ? warm[Math.floor(r() * warm.length)] : cool[Math.floor(r() * cool.length)];
        const k = 0.45 + r() * 0.55;
        eg.globalAlpha = k;
        eg.fillStyle = col;
        eg.fillRect(px, py, w, h);
        eg.globalAlpha = 1;
        g.fillStyle = col;
        g.globalAlpha = 0.25;
        g.fillRect(px, py, w, h);
        g.globalAlpha = 1;
      }
    }
  }
  // keep bottom-left corner pixel clean for roofs
  g.fillStyle = theme === 'sunset' ? '#3a2f45' : '#14131c';
  g.fillRect(0, H - 6, 6, 6);
  eg.fillStyle = '#000';
  eg.fillRect(0, H - 6, 6, 6);
  return { map: tex(c), emissive: tex(ec) };
}

export function gridTexture(base, line, glow) {
  const S = 512;
  const [c, g] = canvas(S, S);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  noise(g, S, S, 3000, 0, 40, 2);
  g.strokeStyle = glow;
  g.lineWidth = 10;
  g.globalAlpha = 0.25;
  g.strokeRect(0, 0, S, S);
  g.globalAlpha = 1;
  g.strokeStyle = line;
  g.lineWidth = 3;
  g.strokeRect(0, 0, S, S);
  return tex(c);
}

export function radialTexture(stops) {
  const [c, g] = canvas(128, 128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, col] of stops) grd.addColorStop(o, col);
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return tex(c, { repeat: false, aniso: false });
}

// rectangular soft shadow (for under cars)
export function blobShadowTexture() {
  const [c, g] = canvas(128, 256);
  g.filter = 'blur(14px)';
  g.fillStyle = 'rgba(0,0,0,0.85)';
  if (g.roundRect) { g.beginPath(); g.roundRect(30, 34, 68, 188, 26); g.fill(); }
  else g.fillRect(30, 34, 68, 188);
  g.filter = 'none';
  return tex(c, { repeat: false, aniso: false });
}

// headlight beam pool: bright near car, fading forward and to the sides
export function beamTexture() {
  const [c, g] = canvas(128, 256);
  for (let y = 0; y < 256; y++) {
    const t = y / 255; // 0 = far, 1 = near the car
    const spread = 0.25 + (1 - t) * 0.75;
    const a = Math.pow(t, 0.8) * (1 - Math.pow(t, 18)) * 0.9;
    const grd = g.createLinearGradient(64 - 64 * spread, 0, 64 + 64 * spread, 0);
    grd.addColorStop(0, 'rgba(255,255,255,0)');
    grd.addColorStop(0.5, `rgba(255,255,255,${a})`);
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, y, 128, 1);
  }
  return tex(c, { repeat: false, aniso: false });
}

export function checkerTexture() {
  const [c, g] = canvas(256, 64);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) {
    g.fillStyle = (x + y) % 2 ? '#111' : '#f2f2f2';
    g.fillRect(x * 16, y * 16, 16, 16);
  }
  return tex(c, { repeat: false });
}

export function numberTexture(n, color) {
  const [c, g] = canvas(128, 128);
  g.clearRect(0, 0, 128, 128);
  g.fillStyle = '#f5f5f8';
  g.beginPath(); g.arc(64, 64, 56, 0, Math.PI * 2); g.fill();
  g.lineWidth = 8; g.strokeStyle = color; g.stroke();
  g.fillStyle = '#111';
  g.font = 'bold 70px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(n), 64, 68);
  return tex(c, { repeat: false });
}

export function billboardTexture(title, sub, c1, c2, theme) {
  const [c, g] = canvas(1024, 384);
  const grd = g.createLinearGradient(0, 0, 1024, 384);
  grd.addColorStop(0, theme === 'sunset' ? '#2b0b3f' : '#0a0420');
  grd.addColorStop(1, theme === 'sunset' ? '#5a1440' : '#1a0638');
  g.fillStyle = grd;
  g.fillRect(0, 0, 1024, 384);
  // synth sun stripes motif
  g.save();
  g.globalAlpha = 0.35;
  for (let i = 0; i < 12; i++) {
    g.fillStyle = i % 2 ? c1 : c2;
    g.fillRect(0, 384 - i * 14 - 6, 1024, 3);
  }
  g.restore();
  g.font = '900 150px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = c1; g.shadowBlur = 30;
  g.fillStyle = '#fff';
  g.fillText(title, 512, 160, 960);
  g.shadowBlur = 0;
  g.lineWidth = 4; g.strokeStyle = c1;
  g.strokeText(title, 512, 160, 960);
  g.font = '700 56px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  g.fillStyle = c2;
  g.shadowColor = c2; g.shadowBlur = 16;
  g.fillText(sub, 512, 290, 940);
  g.shadowBlur = 0;
  g.lineWidth = 14; g.strokeStyle = c1;
  g.strokeRect(7, 7, 1010, 370);
  return tex(c, { repeat: false });
}

export function bannerTexture(text, c1) {
  const [c, g] = canvas(1024, 128);
  g.fillStyle = '#07060c';
  g.fillRect(0, 0, 1024, 128);
  g.font = '900 92px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = c1; g.shadowBlur = 24;
  g.fillStyle = '#fff';
  g.fillText(text, 512, 68, 1000);
  return tex(c, { repeat: false });
}

export function sparkTexture() {
  return radialTexture([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.8)'], [1, 'rgba(255,255,255,0)']]);
}

export function smokeTexture() {
  const [c, g] = canvas(128, 128);
  for (let i = 0; i < 14; i++) {
    const x = 40 + Math.random() * 48, y = 40 + Math.random() * 48, r = 20 + Math.random() * 26;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(255,255,255,0.35)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  }
  return tex(c, { repeat: false, aniso: false });
}
