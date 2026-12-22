// Grandmaster 3D — scene: room, table, board, pieces, highlights, arrows, badges and animation.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PieceFactory } from './pieces.js';
import { CLASSES } from './review.js';

export const sqToXZ = (sq) => ({ x: (sq & 7) - 3.5, z: 3.5 - (sq >> 3) });
const BOARD_TOP = 0.0;
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = t => 1 - Math.pow(1 - t, 3);

function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

// ---------- procedural textures ----------
function woodCanvas(w, h, base, ringDark, ringLight, seed, opts = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  drawWood(g, 0, 0, w, h, base, ringDark, ringLight, seed, opts);
  return c;
}
function drawWood(g, x0, y0, w, h, base, dark, light, seed, { vertical = false, density = 1 } = {}) {
  const r = rng(seed * 7919 + 13);
  g.save();
  g.beginPath(); g.rect(x0, y0, w, h); g.clip();
  g.fillStyle = base; g.fillRect(x0, y0, w, h);
  const len = vertical ? h : w, wid = vertical ? w : h;
  const lines = Math.floor(28 * density * (wid / 128) + 10);
  for (let i = 0; i < lines; i++) {
    const off = r() * wid;
    const amp = 2 + r() * 6, freq = 0.004 + r() * 0.012, ph = r() * 10;
    g.strokeStyle = r() < 0.55 ? dark : light;
    g.globalAlpha = 0.06 + r() * 0.16;
    g.lineWidth = 0.6 + r() * 2.6 * (wid / 256 + 0.5);
    g.beginPath();
    for (let t = 0; t <= len; t += 6) {
      const d = off + Math.sin(t * freq + ph) * amp + Math.sin(t * freq * 3.1 + ph * 2) * amp * 0.3;
      const px = vertical ? x0 + d : x0 + t, py = vertical ? y0 + t : y0 + d;
      if (t === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.stroke();
  }
  // pores / flecks
  g.globalAlpha = 0.08;
  for (let i = 0; i < w * h / 300; i++) {
    g.fillStyle = r() < 0.5 ? dark : light;
    const px = x0 + r() * w, py = y0 + r() * h;
    if (vertical) g.fillRect(px, py, 1, 3 + r() * 5); else g.fillRect(px, py, 3 + r() * 5, 1);
  }
  g.restore();
  g.globalAlpha = 1;
}

function boardTexture(size = 2048) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const total = 9.2, border = 0.6; // world units
  const u = size / total;
  // frame: walnut, mitred grain
  drawWood(g, 0, 0, size, size, '#4a2c19', '#2a170c', '#6b4329', 11, { density: 3 });
  // a darker bevel line around the field and a gold inlay
  const f0 = border * u, f1 = size - border * u;
  g.strokeStyle = '#c9a25a'; g.lineWidth = u * 0.035; g.globalAlpha = 0.9;
  g.strokeRect(f0 - u * 0.12, f0 - u * 0.12, (f1 - f0) + u * 0.24, (f1 - f0) + u * 0.24);
  g.globalAlpha = 1;
  // squares
  for (let rnk = 0; rnk < 8; rnk++) for (let fl = 0; fl < 8; fl++) {
    const light = (rnk + fl) % 2 === 1;
    const x = f0 + fl * u, y = f0 + (7 - rnk) * u;
    if (light) drawWood(g, x, y, u, u, '#e3c99a', '#b9965f', '#f4e2bd', 100 + rnk * 8 + fl, { vertical: (rnk + fl) % 4 === 1, density: 1.2 });
    else drawWood(g, x, y, u, u, '#6e3f22', '#43230f', '#8b5532', 200 + rnk * 8 + fl, { vertical: (rnk + fl) % 4 === 0, density: 1.2 });
  }
  // fine inlay lines between squares
  g.strokeStyle = 'rgba(20,10,4,0.55)'; g.lineWidth = Math.max(1, u * 0.012);
  for (let i = 0; i <= 8; i++) {
    g.beginPath(); g.moveTo(f0 + i * u, f0); g.lineTo(f0 + i * u, f1); g.stroke();
    g.beginPath(); g.moveTo(f0, f0 + i * u); g.lineTo(f1, f0 + i * u); g.stroke();
  }
  // coordinates
  g.fillStyle = '#e8cf9a'; g.font = `600 ${Math.round(u * 0.26)}px Georgia, 'Times New Roman', serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 8; i++) {
    const cx = f0 + (i + 0.5) * u;
    g.fillText('abcdefgh'[i], cx, f1 + border * u * 0.5);
    g.save(); g.translate(cx, f0 - border * u * 0.5); g.rotate(Math.PI); g.fillText('abcdefgh'[i], 0, 0); g.restore();
    const cy = f0 + (7 - i + 0.5) * u;
    g.fillText(String(i + 1), f0 - border * u * 0.5, cy);
    g.save(); g.translate(f1 + border * u * 0.5, cy); g.rotate(Math.PI); g.fillText(String(i + 1), 0, 0); g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function roughnessTexture(size = 512, base = 140, spread = 50, seed = 5) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const r = rng(seed);
  g.fillStyle = `rgb(${base},${base},${base})`; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 1400; i++) {
    const v = Math.max(0, Math.min(255, base + (r() - 0.5) * spread));
    g.fillStyle = `rgba(${v},${v},${v},0.35)`;
    const rr = 2 + r() * 22;
    g.beginPath(); g.arc(r() * size, r() * size, rr, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function badgeTexture(cls) {
  const info = CLASSES[cls];
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.beginPath(); g.arc(64, 64, 56, 0, Math.PI * 2);
  g.fillStyle = info.color; g.fill();
  g.lineWidth = 7; g.strokeStyle = 'rgba(255,255,255,0.92)'; g.stroke();
  g.fillStyle = '#fff';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  drawBadgeGlyph(g, cls, 64, 66, 56);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// glyphs drawn with paths/text that do not depend on emoji fonts
export function drawBadgeGlyph(g, cls, cx, cy, s) {
  g.save();
  g.fillStyle = '#fff'; g.strokeStyle = '#fff';
  g.lineCap = 'round'; g.lineJoin = 'round';
  const font = (px) => `900 ${px}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
  if (cls === 'best') {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? s * 0.27 : s * 0.62;
      g.lineTo(cx + Math.cos(a) * rad, cy - 2 + Math.sin(a) * rad);
    }
    g.closePath(); g.fill();
  } else if (cls === 'excellent' || cls === 'good') {
    g.lineWidth = s * 0.17;
    g.beginPath(); g.moveTo(cx - s * 0.38, cy); g.lineTo(cx - s * 0.1, cy + s * 0.3); g.lineTo(cx + s * 0.42, cy - s * 0.32); g.stroke();
    if (cls === 'excellent') { g.lineWidth = s * 0.08; g.beginPath(); g.arc(cx, cy, s * 0.62, 0, Math.PI * 2); g.globalAlpha = 0.0; g.stroke(); }
  } else if (cls === 'book') {
    g.lineWidth = s * 0.07;
    g.beginPath();
    g.moveTo(cx, cy - s * 0.22); g.quadraticCurveTo(cx - s * 0.25, cy - s * 0.38, cx - s * 0.48, cy - s * 0.28);
    g.lineTo(cx - s * 0.48, cy + s * 0.32); g.quadraticCurveTo(cx - s * 0.25, cy + s * 0.22, cx, cy + s * 0.36);
    g.quadraticCurveTo(cx + s * 0.25, cy + s * 0.22, cx + s * 0.48, cy + s * 0.32); g.lineTo(cx + s * 0.48, cy - s * 0.28);
    g.quadraticCurveTo(cx + s * 0.25, cy - s * 0.38, cx, cy - s * 0.22); g.closePath(); g.fill();
    g.strokeStyle = CLASSES.book.color; g.beginPath(); g.moveTo(cx, cy - s * 0.2); g.lineTo(cx, cy + s * 0.34); g.stroke();
  } else if (cls === 'miss') {
    g.lineWidth = s * 0.16;
    g.beginPath(); g.moveTo(cx - s * 0.3, cy - s * 0.3); g.lineTo(cx + s * 0.3, cy + s * 0.3);
    g.moveTo(cx + s * 0.3, cy - s * 0.3); g.lineTo(cx - s * 0.3, cy + s * 0.3); g.stroke();
  } else {
    const t = CLASSES[cls].sym;
    g.font = font(t.length > 1 ? s * 0.78 : s * 0.95);
    g.fillText(t, cx, cy + s * 0.04);
  }
  g.restore();
}

// ---------- the library around the table ----------
function bookSpines() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  // eight bindings side by side; each instanced book shows one of them, tinted per instance
  for (let i = 0; i < 8; i++) {
    const x = i * 64;
    const sh = g.createLinearGradient(x, 0, x + 64, 0);
    sh.addColorStop(0, '#6a6a6a'); sh.addColorStop(0.35, '#ffffff'); sh.addColorStop(1, '#5a5a5a');
    g.fillStyle = sh; g.fillRect(x, 0, 64, 256);
    g.fillStyle = '#e8c878';
    for (const y of i % 2 ? [22, 30, 214, 222] : [18, 70, 76, 190, 232]) g.fillRect(x + 3, y, 58, 3);
    g.fillStyle = i % 3 ? 'rgba(0,0,0,0.45)' : 'rgba(255,230,170,0.35)'; g.fillRect(x + 6, 92, 52, 62);
    g.fillStyle = '#f0d592'; for (let k = 0; k < 4; k++) g.fillRect(x + 14 + (k % 2) * 4, 102 + k * 12, 36 - (k % 2) * 8, 4);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function rugTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 768; const g = c.getContext('2d');
  g.fillStyle = '#5a1a1c'; g.fillRect(0, 0, 1024, 768);
  const frame = (m, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.strokeRect(m, m, 1024 - 2 * m, 768 - 2 * m); };
  frame(24, '#c79a56', 10); frame(70, '#1c2744', 60); frame(112, '#c79a56', 6);
  g.fillStyle = '#d8b06a';
  for (let x = 70; x <= 954; x += 52) for (const y of [70, 698]) { g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-10, -10, 20, 20); g.restore(); }
  for (let y = 122; y <= 650; y += 52) for (const x of [70, 954]) { g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-10, -10, 20, 20); g.restore(); }
  for (let r = 250; r > 20; r -= 34) { g.fillStyle = ['#c79a56', '#1c2744', '#7c2a26'][(r / 34 | 0) % 3]; g.beginPath(); for (let k = 0; k < 32; k++) { const a = k / 32 * Math.PI * 2, q = r * (k % 2 ? 0.82 : 1); g.lineTo(512 + Math.cos(a) * q * 1.4, 384 + Math.sin(a) * q); } g.fill(); }
  g.globalAlpha = 0.08; for (let i = 0; i < 9000; i++) { g.fillStyle = i % 2 ? '#000' : '#fff'; g.fillRect(Math.random() * 1024, Math.random() * 768, 1, 4); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function buildLibrary(s, woodTex) {
  const FY = -8.9, W = 23, H = 27, r = rng(77);
  const wood = new THREE.MeshStandardMaterial({ map: woodTex, color: 0xb08a6a, roughness: 0.55 });
  const plankTex = new THREE.CanvasTexture((() => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d');
    for (let i = 0; i < 8; i++) { drawWood(g, 0, i * 128, 1024, 126, ['#5a3820', '#4d2f1a', '#63402a'][i % 3], '#2a170c', '#7d5435', 50 + i); g.fillStyle = '#180d06'; g.fillRect(0, i * 128 + 126, 1024, 2); g.fillRect((i * 397) % 1024, i * 128, 2, 126); }
    return c;
  })());
  plankTex.colorSpace = THREE.SRGBColorSpace; plankTex.wrapS = plankTex.wrapT = THREE.RepeatWrapping; plankTex.repeat.set(4, 4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, W * 2), new THREE.MeshStandardMaterial({ map: plankTex, roughness: 0.45 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = FY; s.add(floor);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(34, 25), new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 1 }));
  rug.rotation.x = -Math.PI / 2; rug.position.y = FY + 0.03; s.add(rug);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x24382f, roughness: 0.95 });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const books = [], boards = [];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const bindings = [0x7a1f1f, 0x1f3a5a, 0x23482f, 0x6b4a22, 0x3a2244, 0x8a6a3a, 0x2a2a2e, 0x9a8a6a, 0x5a2a18];
  for (let w = 0; w < 4; w++) {
    const wall = new THREE.Group(); wall.rotation.y = w * Math.PI / 2; s.add(wall); wall.updateMatrixWorld();
    const back = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, H), wallMat); back.position.set(0, FY + H / 2, -W); wall.add(back);
    const put = (list, x, y, z, sx, sy, sz, lean = 0) => {
      Q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), lean); M.compose(P.set(x, y, z), Q, S.set(sx, sy, sz)); list.push(M.clone().premultiply(wall.matrixWorld));
    };
    put(boards, 0, FY + 0.6, -W + 0.25, W * 2, 1.2, 0.5); put(boards, 0, FY + H - 4, -W + 0.4, W * 2, 0.5, 0.8);
    const gap = w % 2 === 0 ? 6.2 : 4.6; // centre is left for the fireplace / window
    for (const side of [-1, 1]) for (let bay = 0; bay < 2; bay++) {
      const bw = (W - gap - 1) / 2, cx = side * (gap + bw * (bay + 0.5)), top = FY + 20, D = 2.4, zf = -W + D / 2;
      for (const e of [-1, 1]) put(boards, cx + e * bw / 2, FY + 10, zf, 0.35, 20, D);
      put(boards, cx, FY + 10, -W + 0.1, bw, 20, 0.12); put(boards, cx, top + 0.25, zf, bw + 0.8, 0.5, D + 0.5);
      for (let k = 0; k < 7; k++) {
        const y = FY + 1.3 + k * 2.68; put(boards, cx, y, zf, bw, 0.18, D);
        let x = cx - bw / 2 + 0.3; const end = cx + bw / 2 - 0.35;
        while (x < end) {
          const t = 0.24 + r() * 0.34, h = 1.55 + r() * 0.75; if (x + t > end) break;
          const lean = r() < 0.05 ? -0.12 : 0;
          if (r() > 0.05) put(books, x + t / 2, y + 0.09 + h / 2, zf + 0.55 - r() * 0.15, t, h, 1.25, lean); else x += r() * 0.7;
          x += t + 0.015;
        }
      }
    }
  }
  const bg = new THREE.BoxGeometry(1, 1, 1);
  const spineMat = new THREE.MeshStandardMaterial({ map: bookSpines(), roughness: 0.7 });
  const uvs = bg.attributes.uv;
  for (let i = 0; i < uvs.count; i++) uvs.setX(i, uvs.getX(i) / 8);
  spineMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_INSTANCING\n vMapUv.x += floor(fract(float(gl_InstanceID) * 0.618) * 8.0) / 8.0;\n#endif');
  };
  const bm = new THREE.InstancedMesh(bg, spineMat, books.length);
  books.forEach((m, i) => { bm.setMatrixAt(i, m); bm.setColorAt(i, col.setHex(bindings[(r() * bindings.length) | 0]).multiplyScalar(0.8 + r() * 0.6)); });
  const wm = new THREE.InstancedMesh(box, wood, boards.length); boards.forEach((m, i) => wm.setMatrixAt(i, m));
  s.add(bm, wm);

  // fireplace (behind the black side) and its warm light
  const stone = new THREE.MeshStandardMaterial({ color: 0x8d8478, roughness: 0.75 }), dark = new THREE.MeshStandardMaterial({ color: 0x0c0807, roughness: 1 });
  const fire = new THREE.Group(); fire.position.set(0, FY, -W + 0.2); s.add(fire);
  const part = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); fire.add(o); return o; };
  for (const e of [-1, 1]) { part(new RoundedBoxGeometry(1.9, 9, 2.4, 3, 0.12), stone, e * 4.4, 4.5, 1); part(new THREE.CylinderGeometry(0.5, 0.6, 7.6, 20), stone, e * 4.4, 4.2, 2.4); }
  part(new RoundedBoxGeometry(12.2, 0.9, 3.8, 3, 0.15), stone, 0, 9.4, 1.4); part(new RoundedBoxGeometry(10.6, 1.8, 2.6, 3, 0.1), stone, 0, 8.1, 1.1);
  part(new THREE.BoxGeometry(7.2, 7.4, 0.2), dark, 0, 3.7, 0.2); part(new RoundedBoxGeometry(11, 0.5, 4.6, 2, 0.1), stone, 0, 0.25, 2.2);
  const log = new THREE.MeshStandardMaterial({ color: 0x2a1508, emissive: 0xff4a10, emissiveIntensity: 0.5, roughness: 1 });
  for (let i = 0; i < 5; i++) { const l = part(new THREE.CylinderGeometry(0.32, 0.36, 4.4, 10), log, (i % 2 - 0.5) * 0.6, 0.9 + (i / 2 | 0) * 0.5, 1.4 + (i % 2) * 0.6); l.rotation.set(0, (i - 2) * 0.35, Math.PI / 2 + (i - 2) * 0.09); }
  const flameMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 u; uniform float t;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec2 p=vec2(u.x*6.,u.y*3.-t*2.2); float k=n(p)*.6+n(p*2.1+4.)*.4;
        float s=1.-abs(u.x-.5)*2.; float f=smoothstep(u.y*1.25,u.y*1.25+.35,k*s*1.35)*smoothstep(0.,.08,u.y);
        gl_FragColor=vec4(mix(vec3(1.,.22,.03),vec3(1.,.8,.35),f*f)*f*1.6,f); }`,
  });
  for (const [z, w2] of [[1.5, 5.4], [2.1, 4.4]]) part(new THREE.PlaneGeometry(w2, 5), flameMat, 0, 3.2, z);
  const glow = new THREE.PointLight(0xff7a2a, 260, 46, 1.7); glow.position.set(0, FY + 4, -W + 4.5); s.add(glow);
  // painting above the mantel
  const pc = document.createElement('canvas'); pc.width = 512; pc.height = 340; const g = pc.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 340); sky.addColorStop(0, '#2d3e5e'); sky.addColorStop(0.55, '#d99a5a'); sky.addColorStop(1, '#3a2a20'); g.fillStyle = sky; g.fillRect(0, 0, 512, 340);
  for (let k = 0; k < 4; k++) { g.fillStyle = ['#6a5a62', '#4a4650', '#2f3338', '#171b18'][k]; g.beginPath(); g.moveTo(0, 340); for (let x = 0; x <= 512; x += 8) g.lineTo(x, 170 + k * 38 - Math.sin(x * 0.012 * (k + 1) + k) * 30 - Math.sin(x * 0.05 + k * 3) * 8); g.lineTo(512, 340); g.fill(); }
  const pt = new THREE.CanvasTexture(pc); pt.colorSpace = THREE.SRGBColorSpace;
  const gilt = new THREE.MeshStandardMaterial({ color: 0xb98a3c, metalness: 0.85, roughness: 0.35 });
  part(new RoundedBoxGeometry(9.6, 6.8, 0.5, 3, 0.15), gilt, 0, 14.4, 0.2); part(new THREE.PlaneGeometry(8.4, 5.6), new THREE.MeshStandardMaterial({ map: pt, roughness: 0.6 }), 0, 14.4, 0.48);
  for (const e of [-1, 1]) { part(new THREE.CylinderGeometry(0.18, 0.18, 1.5, 12), new THREE.MeshStandardMaterial({ color: 0xf2e6c8, emissive: 0xffc070, emissiveIntensity: 0.4 }), e * 4.4, 10.9, 1.8); part(new THREE.CylinderGeometry(0.1, 0.5, 0.35, 16), gilt, e * 4.4, 10, 1.8); part(new THREE.SphereGeometry(0.14, 10, 8).scale(1, 2, 1), new THREE.MeshBasicMaterial({ color: 0xffd890 }), e * 4.4, 11.9, 1.8); }

  // tall moonlit window behind the white side
  const win = new THREE.Group(); win.position.set(0, FY + 11, W - 0.2); win.rotation.y = Math.PI; s.add(win);
  const wc = document.createElement('canvas'); wc.width = 256; wc.height = 512; const q = wc.getContext('2d');
  const ng = q.createLinearGradient(0, 0, 0, 512); ng.addColorStop(0, '#0e1a38'); ng.addColorStop(1, '#3a5680'); q.fillStyle = ng; q.fillRect(0, 0, 256, 512);
  q.fillStyle = '#fff'; for (let i = 0; i < 70; i++) { q.globalAlpha = 0.3 + r() * 0.7; q.fillRect(r() * 256, r() * 340, 1.6, 1.6); } q.globalAlpha = 1;
  q.beginPath(); q.arc(180, 120, 24, 0, 7); q.fillStyle = '#f2efdc'; q.fill();
  q.fillStyle = '#0a1220'; for (let x = 0; x < 256; x += 14) { const h = 60 + r() * 80; q.beginPath(); q.moveTo(x - 14, 512); q.lineTo(x + 7, 512 - h); q.lineTo(x + 28, 512); q.fill(); }
  const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace;
  win.add(new THREE.Mesh(new THREE.PlaneGeometry(7.6, 15), new THREE.MeshBasicMaterial({ map: wt })));
  const bar = (w2, h, x, y) => { const o = new THREE.Mesh(new RoundedBoxGeometry(w2, h, 0.4, 2, 0.06), wood); o.position.set(x, y, 0.2); win.add(o); };
  for (const x of [-3.9, 0, 3.9]) bar(x ? 0.6 : 0.25, 15.4, x, 0); for (const y of [-7.6, -2.5, 2.5, 7.6]) bar(8.4, Math.abs(y) > 5 ? 0.6 : 0.25, 0, y);
  const curtain = new THREE.PlaneGeometry(3.4, 17, 40, 1); const cp = curtain.attributes.position; for (let i = 0; i < cp.count; i++) cp.setZ(i, Math.sin(cp.getX(i) * 7) * 0.28); curtain.computeVertexNormals();
  for (const e of [-1, 1]) { const o = new THREE.Mesh(curtain, new THREE.MeshStandardMaterial({ color: 0x6a1a20, roughness: 0.95, side: THREE.DoubleSide })); o.position.set(e * 4.6, 0, 0.9); win.add(o); }

  // two leather wing chairs, one at each side of the board
  const leather = new THREE.MeshPhysicalMaterial({ color: 0x5a2416, roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.4 });
  for (const e of [-1, 1]) {
    const ch = new THREE.Group(); ch.position.set(0, FY, e * 12.5); ch.rotation.y = e > 0 ? Math.PI : 0; s.add(ch);
    const b = (w2, h, d, x, y, z, rx = 0, rad = 0.5) => { const o = new THREE.Mesh(new RoundedBoxGeometry(w2, h, d, 4, rad), leather); o.position.set(x, y, z); o.rotation.x = rx; ch.add(o); };
    b(6, 1.5, 5.4, 0, 3.4, 0); b(6.2, 8, 1.4, 0, 7, -2.8, -0.12, 0.65); for (const x of [-1, 1]) { b(1.2, 3.2, 5.2, x * 3.2, 4.8, 0, 0, 0.55); b(0.9, 4.5, 2.2, x * 3.1, 8.2, -2, -0.12, 0.42); }
    const stud = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 8, 6), leather, 12);
    for (let i = 0; i < 12; i++) stud.setMatrixAt(i, M.makeTranslation(-1.8 + (i % 4) * 1.2, 6 + (i / 4 | 0) * 1.4, -2.02 - (i / 4 | 0) * 0.17)); ch.add(stud);
    for (const x of [-2.4, 2.4]) for (const z of [-2, 2]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.14, 2.7, 10), wood); l.position.set(x, 1.35, z); ch.add(l); }
  }
  s.userData.library = { flame: flameMat, glow };
}

// ---------- the scene ----------
export class ChessScene {
  constructor(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x15100c);
    scene.fog = new THREE.Fog(0x15100c, 30, 90);
    this.scene = scene;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    scene.environmentIntensity = 0.55;

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    this.camera.position.set(0, 10.5, 10.2);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 0, 0.2);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 22;
    this.controls.minPolarAngle = 0.0;
    this.controls.maxPolarAngle = 1.32;
    this.controls.rotateSpeed = 0.6;

    this.buildLights();
    this.buildRoom();
    this.buildBoard();
    this.factory = new PieceFactory();
    this.pieces = new Array(64).fill(null);
    this.trayPieces = [];
    this.tweens = [];
    this.badges = [];
    this.arrows = [];
    this.particles = [];
    this.buildHighlights();
    this.buildParticles();
    this.raycaster = new THREE.Raycaster();
    this.flipped = false;
    this.camAnim = null;
    this.shake = 0;
  }

  buildLights() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xffe7c4, 0x2a1a10, 0.45));
    const key = new THREE.SpotLight(0xffe2b8, 210, 40, 0.62, 0.6, 1.6);
    key.position.set(2.5, 13, 3.5);
    key.target.position.set(0, 0, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0002;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 6;
    key.shadow.camera.near = 4; key.shadow.camera.far = 30;
    s.add(key, key.target);
    this.keyLight = key;
    const fill = new THREE.DirectionalLight(0xbcd2ff, 0.35);
    fill.position.set(-8, 6, -6);
    s.add(fill);
    const rim = new THREE.PointLight(0xff9a4a, 18, 30, 1.8);
    rim.position.set(-9, 5, 6);
    s.add(rim);
  }

  buildRoom() {
    const s = this.scene;
    // table
    const tableTex = new THREE.CanvasTexture(woodCanvas(1024, 1024, '#3b2314', '#1f1109', '#5a3820', 3, { density: 4 }));
    tableTex.colorSpace = THREE.SRGBColorSpace; tableTex.wrapS = tableTex.wrapT = THREE.RepeatWrapping; tableTex.repeat.set(2, 2); tableTex.anisotropy = 8;
    const tableMat = new THREE.MeshPhysicalMaterial({ map: tableTex, roughness: 0.42, roughnessMap: roughnessTexture(512, 120, 60, 9), clearcoat: 0.6, clearcoatRoughness: 0.25 });
    const table = new THREE.Mesh(new RoundedBoxGeometry(24, 0.6, 16, 4, 0.18), tableMat);
    table.position.y = -0.62;
    table.receiveShadow = true;
    s.add(table);
    // table legs
    const legGeo = new THREE.CylinderGeometry(0.35, 0.25, 8, 20);
    for (const [x, z] of [[-11, -7], [11, -7], [-11, 7], [11, 7]]) {
      const leg = new THREE.Mesh(legGeo, tableMat); leg.position.set(x, -4.9, z); s.add(leg);
    }
    buildLibrary(s, tableTex);
    // pendant lamp over the board
    const shadeMat = new THREE.MeshStandardMaterial({ color: 0x1f3a2a, metalness: 0.6, roughness: 0.35, side: THREE.DoubleSide });
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.6, 1.1, 40, 1, true), shadeMat);
    shade.position.set(2.5, 14.2, 3.5); s.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.35, 20, 14), new THREE.MeshBasicMaterial({ color: 0xfff1d0 }));
    bulb.position.set(2.5, 13.8, 3.5); s.add(bulb);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 12, 6), new THREE.MeshBasicMaterial({ color: 0x111111 }));
    cord.position.set(2.5, 20.7, 3.5); s.add(cord);
    // capture trays
    const trayMat = new THREE.MeshPhysicalMaterial({ color: 0x3a2314, map: tableTex, roughness: 0.5, clearcoat: 0.4 });
    const feltMat = new THREE.MeshStandardMaterial({ color: 0x1d4a2c, roughness: 1 });
    this.trays = [];
    for (const side of [1, -1]) {
      const g = new THREE.Group();
      const tray = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.16, 7.2, 3, 0.06), trayMat);
      tray.position.y = -0.24; tray.receiveShadow = true; tray.castShadow = true;
      const felt = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 7.0), feltMat);
      felt.rotation.x = -Math.PI / 2; felt.position.y = -0.155; felt.receiveShadow = true;
      g.add(tray, felt);
      g.position.set(side * 5.75, 0, 0);
      s.add(g);
      this.trays.push(g);
    }
  }

  buildBoard() {
    const s = this.scene;
    const tex = boardTexture();
    const frameSide = new THREE.CanvasTexture(woodCanvas(512, 64, '#3f2414', '#241208', '#5d3a22', 21, { density: 1 }));
    frameSide.colorSpace = THREE.SRGBColorSpace;
    const sideMat = new THREE.MeshPhysicalMaterial({ map: frameSide, roughness: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.2 });
    const base = new THREE.Mesh(new RoundedBoxGeometry(9.2, 0.36, 9.2, 4, 0.08), sideMat);
    base.position.y = BOARD_TOP - 0.18 - 0.001;
    base.castShadow = true; base.receiveShadow = true;
    s.add(base);
    const topMat = new THREE.MeshPhysicalMaterial({
      map: tex, roughness: 0.34, roughnessMap: roughnessTexture(512, 110, 50, 3), clearcoat: 0.85, clearcoatRoughness: 0.14,
    });
    const top = new THREE.Mesh(new THREE.PlaneGeometry(9.04, 9.04), topMat);
    top.rotation.x = -Math.PI / 2;
    top.position.y = BOARD_TOP + 0.0005;
    top.receiveShadow = true;
    s.add(top);
    this.boardTop = top;
    // board pick plane
    this.pickPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_TOP);
  }

  buildHighlights() {
    const sq = new THREE.PlaneGeometry(0.98, 0.98).rotateX(-Math.PI / 2);
    const mk = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    this.hlGroup = new THREE.Group(); this.scene.add(this.hlGroup);
    this.selMesh = new THREE.Mesh(sq, mk(0x6fd3ff, 0.45)); this.selMesh.visible = false;
    this.lastMeshes = [new THREE.Mesh(sq, mk(0xf3d34a, 0.36)), new THREE.Mesh(sq, mk(0xf3d34a, 0.36))];
    this.lastMeshes.forEach(m => (m.visible = false));
    this.hoverMesh = new THREE.Mesh(sq, mk(0xffffff, 0.14)); this.hoverMesh.visible = false;
    // check: radial red glow
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,40,30,1)'); grd.addColorStop(0.5, 'rgba(255,30,20,0.6)'); grd.addColorStop(1, 'rgba(255,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const checkTex = new THREE.CanvasTexture(c);
    this.checkMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: checkTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.checkMesh.visible = false;
    this.hlGroup.add(this.selMesh, ...this.lastMeshes, this.hoverMesh, this.checkMesh);
    [this.selMesh, ...this.lastMeshes, this.hoverMesh].forEach((m, i) => { m.renderOrder = 1; m.position.y = 0.004 + i * 0.0005; });
    this.checkMesh.position.y = 0.008;
    // legal move markers
    this.dotGeo = new THREE.CircleGeometry(0.15, 28).rotateX(-Math.PI / 2);
    this.ringGeo = new THREE.RingGeometry(0.38, 0.47, 40).rotateX(-Math.PI / 2);
    this.markMat = new THREE.MeshBasicMaterial({ color: 0x1a1208, transparent: true, opacity: 0.38, depthWrite: false });
    this.markCapMat = new THREE.MeshBasicMaterial({ color: 0xd8442f, transparent: true, opacity: 0.7, depthWrite: false });
    this.markers = [];
    // badge textures
    this.badgeTex = {};
    for (const k of Object.keys(CLASSES)) this.badgeTex[k] = badgeTexture(k);
  }

  buildParticles() {
    const n = 160;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const mat = new THREE.PointsMaterial({ color: 0xd9b98a, size: 0.05, transparent: true, opacity: 0.9, depthWrite: false });
    this.dust = new THREE.Points(geo, mat);
    this.dust.frustumCulled = false;
    this.dustData = Array.from({ length: n }, () => ({ life: 0, v: new THREE.Vector3(), p: new THREE.Vector3() }));
    this.scene.add(this.dust);
  }
  puff(x, z, count = 24, color = 0xd9b98a) {
    this.dust.material.color.set(color);
    let made = 0;
    for (const d of this.dustData) {
      if (d.life > 0) continue;
      const a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 1.4;
      d.p.set(x + Math.cos(a) * 0.2, 0.05, z + Math.sin(a) * 0.2);
      d.v.set(Math.cos(a) * sp, 0.6 + Math.random() * 1.2, Math.sin(a) * sp);
      d.life = 0.5 + Math.random() * 0.4;
      if (++made >= count) break;
    }
  }

  // ---------- sizing / camera ----------
  resize(w, h, shiftX = 0, shiftY = 0) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // keep the board in frame on narrow screens
    const vw = w - Math.abs(shiftX) * 2, vh = h - Math.abs(shiftY) * 2;
    const a = vw / Math.max(1, vh);
    this.camera.fov = a < 0.6 ? 66 : a < 0.8 ? 58 : a < 1.2 ? 48 : 40;
    // shift the image so the board is centred in the area not covered by the HUD panels
    if (shiftX || shiftY) this.camera.setViewOffset(w, h, shiftX, shiftY, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    // pull the camera back on narrow screens
    const k = a < 0.75 ? 1.32 : a < 1.1 ? 1.12 : 1;
    if (this.viewScale && k !== this.viewScale && !this.camAnim) {
      const off = this.camera.position.clone().sub(this.controls.target).multiplyScalar(k / this.viewScale);
      this.camera.position.copy(this.controls.target).add(off);
    }
    this.viewScale = k;
    this.controls.maxDistance = 22 * k;
  }

  animateCamera(toPos, dur = 0.9) {
    const from = this.camera.position.clone();
    const target = this.controls.target.clone();
    // move along a sphere around the target for nicer orbits
    const sFrom = new THREE.Spherical().setFromVector3(from.clone().sub(target));
    const sTo = new THREE.Spherical().setFromVector3(toPos.clone().sub(target));
    let dTheta = sTo.theta - sFrom.theta;
    while (dTheta > Math.PI) dTheta -= Math.PI * 2;
    while (dTheta < -Math.PI) dTheta += Math.PI * 2;
    this.camAnim = { t: 0, dur, sFrom, sTo, dTheta, target };
  }
  viewFor(white, top = false) {
    const z = white ? 1 : -1, k = this.viewScale || 1;
    if (top) return new THREE.Vector3(0, 15.5 * k, 0.01 * z);
    // portrait screens look down more steeply so the whole board fits the width
    if (k > 1.3) return new THREE.Vector3(0, 13.2 * k, 7.6 * k * z);
    return new THREE.Vector3(0, 10.5 * k, 10.2 * k * z);
  }

  // ---------- pieces ----------
  placePiece(obj, sq) {
    const { x, z } = sqToXZ(sq);
    obj.position.set(x, BOARD_TOP, z);
    this.orient(obj);
  }
  orient(obj) {
    const d = obj.userData;
    if (d.type === 2) obj.rotation.y = d.white ? 0.75 : Math.PI + 0.75; // knights face forward and to the side, showing their profile
    else if (d.type === 6) obj.rotation.y = 0;
    else if (d.type === 3) obj.rotation.y = d.white ? 0 : Math.PI;
  }

  clearPieces() {
    for (let i = 0; i < 64; i++) if (this.pieces[i]) { this.factory.release(this.pieces[i]); this.pieces[i] = null; }
    for (const p of this.trayPieces) this.factory.release(p);
    this.trayPieces = [];
    this.tweens = this.tweens.filter(t => t.keep);
  }

  // Sync the whole board to a position (no animation). captured: { white: [codes], black: [codes] }
  setBoard(board, captured) {
    this.clearPieces();
    for (let s = 0; s < 64; s++) {
      const p = board[s];
      if (!p) continue;
      const o = this.factory.create(p);
      this.placePiece(o, s);
      this.scene.add(o);
      this.pieces[s] = o;
    }
    if (captured) {
      for (const p of captured.byWhite) this.addTrayPiece(p, false);
      for (const p of captured.byBlack) this.addTrayPiece(p, false);
    }
  }

  // tray slot for a captured piece: white's captures sit on the right tray, black's on the left
  traySlot(capturedByWhite, idx) {
    const side = capturedByWhite ? 1 : -1;
    const col = idx % 2, row = Math.floor(idx / 2);
    return new THREE.Vector3(side * 5.75 + (col - 0.5) * 0.7 * side, -0.155, side * (3.1 - row * 0.82));
  }
  addTrayPiece(p, animateFrom) {
    const byWhite = p < 0;
    const idx = this.trayPieces.filter(o => o.userData.byWhite === byWhite).length;
    const o = animateFrom || this.factory.create(p);
    o.userData.byWhite = byWhite;
    const slot = this.traySlot(byWhite, idx);
    if (!animateFrom) { o.position.copy(slot); this.orient(o); o.scale.setScalar(0.8); this.scene.add(o); }
    this.trayPieces.push(o);
    return slot;
  }

  tween(obj, dur, update, done) {
    const tw = { obj, t: 0, dur, update, done };
    this.tweens.push(tw);
    return tw;
  }

  // Animate a move. info: { from, to, captureSq, rookFrom, rookTo, promo (signed code) }
  animateMove(info, onDone) {
    const mover = this.pieces[info.from];
    let pending = 1;
    const finish = () => { if (--pending === 0 && onDone) onDone(); };
    // capture: lift the victim to the tray
    if (info.captureSq != null && this.pieces[info.captureSq]) {
      const victim = this.pieces[info.captureSq];
      this.pieces[info.captureSq] = null;
      const slot = this.addTrayPiece(victim.userData.piece, victim);
      const start = victim.position.clone();
      pending++;
      this.tween(victim, 0.75, (k) => {
        const e = ease(k);
        victim.position.lerpVectors(start, slot, e);
        victim.position.y = start.y + (slot.y - start.y) * e + Math.sin(Math.PI * Math.min(1, k * 1.05)) * 1.8;
        victim.rotation.z = Math.sin(k * Math.PI) * 0.35;
        victim.scale.setScalar(1 - 0.2 * e);
      }, () => { victim.rotation.z = 0; this.puff(slot.x, slot.z, 8); finish(); });
    }
    this.pieces[info.from] = null;
    if (mover) {
      const a = mover.position.clone(), bxz = sqToXZ(info.to);
      const b = new THREE.Vector3(bxz.x, BOARD_TOP, bxz.z);
      const dist = a.distanceTo(b);
      const lift = mover.userData.type === 2 ? 0.9 : Math.min(0.5, 0.12 + dist * 0.06);
      const dur = Math.min(0.55, 0.26 + dist * 0.045);
      this.tween(mover, dur, (k) => {
        const e = ease(k);
        mover.position.lerpVectors(a, b, e);
        mover.position.y = BOARD_TOP + Math.sin(Math.PI * e) * lift;
      }, () => {
        this.puff(b.x, b.z, 10);
        if (info.promo) {
          // swap pawn for the new piece with a little flourish
          this.factory.release(mover);
          const np = this.factory.create(info.promo);
          this.placePiece(np, info.to);
          np.scale.setScalar(0.01);
          this.scene.add(np);
          this.pieces[info.to] = np;
          pending++;
          this.tween(np, 0.4, (k) => np.scale.setScalar(Math.max(0.01, easeOut(k) * 1.0 + Math.sin(k * Math.PI) * 0.15)), () => { np.scale.setScalar(1); finish(); });
          this.puff(b.x, b.z, 30, 0xfff0b0);
        }
        finish();
      });
      this.pieces[info.to] = mover;
    }
    if (info.rookFrom != null) {
      const rook = this.pieces[info.rookFrom];
      this.pieces[info.rookFrom] = null;
      this.pieces[info.rookTo] = rook;
      if (rook) {
        const a = rook.position.clone(), r = sqToXZ(info.rookTo);
        const b = new THREE.Vector3(r.x, BOARD_TOP, r.z);
        pending++;
        this.tween(rook, 0.45, (k) => { const e = ease(k); rook.position.lerpVectors(a, b, e); rook.position.y = BOARD_TOP + Math.sin(Math.PI * e) * 0.6; }, finish);
      }
    }
  }

  // ---------- highlights ----------
  setSelected(sq) {
    this.selMesh.visible = sq != null && sq >= 0;
    if (this.selMesh.visible) { const { x, z } = sqToXZ(sq); this.selMesh.position.x = x; this.selMesh.position.z = z; }
  }
  setLastMove(from, to) {
    [from, to].forEach((s, i) => {
      const m = this.lastMeshes[i];
      m.visible = s != null && s >= 0;
      if (m.visible) { const { x, z } = sqToXZ(s); m.position.x = x; m.position.z = z; }
    });
  }
  setCheck(sq) {
    this.checkMesh.visible = sq != null && sq >= 0;
    if (this.checkMesh.visible) { const { x, z } = sqToXZ(sq); this.checkMesh.position.x = x; this.checkMesh.position.z = z; }
  }
  setHover(sq) {
    this.hoverMesh.visible = sq != null && sq >= 0;
    if (this.hoverMesh.visible) { const { x, z } = sqToXZ(sq); this.hoverMesh.position.x = x; this.hoverMesh.position.z = z; }
  }
  setMarkers(list) { // [{sq, capture}]
    for (const m of this.markers) this.hlGroup.remove(m);
    this.markers = [];
    for (const { sq, capture } of list) {
      const m = new THREE.Mesh(capture ? this.ringGeo : this.dotGeo, capture ? this.markCapMat : this.markMat);
      const { x, z } = sqToXZ(sq);
      m.position.set(x, 0.006, z);
      m.renderOrder = 2;
      this.hlGroup.add(m);
      this.markers.push(m);
    }
  }

  // ---------- badges ----------
  clearBadges() { for (const b of this.badges) this.scene.remove(b); this.badges = []; }
  showBadge(sq, cls) {
    this.clearBadges();
    if (!cls || !this.badgeTex[cls]) return;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.badgeTex[cls], depthTest: false, transparent: true }));
    const { x, z } = sqToXZ(sq);
    sp.position.set(x + 0.36, 1.25, z - 0.36);
    sp.scale.setScalar(0.01);
    sp.renderOrder = 10;
    this.scene.add(sp);
    this.badges.push(sp);
    this.tween(sp, 0.35, (k) => sp.scale.setScalar(0.62 * (easeOut(k) + Math.sin(k * Math.PI) * 0.25)), () => sp.scale.setScalar(0.62));
  }

  // ---------- arrows ----------
  clearArrows() { for (const a of this.arrows) { this.scene.remove(a); a.geometry.dispose(); a.material.dispose(); } this.arrows = []; }
  addArrow(from, to, color, opacity = 0.8, width = 0.16, yOff = 0) {
    const a = sqToXZ(from), b = sqToXZ(to);
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const head = 0.42, hw = width * 2.3;
    const s = new THREE.Shape();
    const L = len - 0.12;
    s.moveTo(0, -width / 2); s.lineTo(L - head, -width / 2); s.lineTo(L - head, -hw / 2); s.lineTo(L, 0);
    s.lineTo(L - head, hw / 2); s.lineTo(L - head, width / 2); s.lineTo(0, width / 2); s.closePath();
    const g = new THREE.ShapeGeometry(s);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, depthTest: false }));
    m.position.set(a.x, 0.02 + yOff, a.z);
    m.rotation.y = Math.atan2(-dz, dx);
    m.renderOrder = 5 + this.arrows.length;
    this.scene.add(m);
    this.arrows.push(m);
  }

  // ---------- picking ----------
  // Returns candidate squares under the pointer: pieces hit (nearest first), then the board square.
  pickAll(ndc) {
    this.raycaster.setFromCamera(ndc, this.camera);
    const objs = [], sqOf = new Map();
    for (let s = 0; s < 64; s++) if (this.pieces[s]) { objs.push(this.pieces[s].userData.body); sqOf.set(this.pieces[s].userData.body, s); }
    const out = [];
    for (const h of this.raycaster.intersectObjects(objs, false)) {
      const s = sqOf.get(h.object);
      if (s != null && !out.includes(s)) out.push(s);
    }
    const p = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.pickPlane, p)) {
      const f = Math.floor(p.x + 4), r = Math.floor(4 - p.z);
      if (f >= 0 && f < 8 && r >= 0 && r < 8 && !out.includes(r * 8 + f)) out.push(r * 8 + f);
    }
    return out;
  }
  pick(ndc) { const a = this.pickAll(ndc); return a.length ? a[0] : -1; }

  update(dt) {
    const lib = this.scene.userData.library;
    if (lib) { const t = (lib.flame.uniforms.t.value += dt); lib.glow.intensity = 240 + Math.sin(t * 9) * 22 + Math.sin(t * 23.7) * 16; }
    // tweens
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.update(k);
      if (k >= 1) { this.tweens.splice(i, 1); tw.done && tw.done(); }
    }
    // camera animation
    if (this.camAnim) {
      const c = this.camAnim;
      c.t += dt;
      const k = ease(Math.min(1, c.t / c.dur));
      const sp = new THREE.Spherical(
        c.sFrom.radius + (c.sTo.radius - c.sFrom.radius) * k,
        c.sFrom.phi + (c.sTo.phi - c.sFrom.phi) * k,
        c.sFrom.theta + c.dTheta * k,
      );
      this.camera.position.setFromSpherical(sp).add(c.target);
      this.camera.lookAt(c.target);
      if (c.t >= c.dur) this.camAnim = null;
    } else this.controls.update();
    // screen shake
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.5);
      const s = this.shake * 0.06;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
    }
    // dust particles
    const pos = this.dust.geometry.attributes.position.array;
    this.dustData.forEach((d, i) => {
      if (d.life > 0) {
        d.life -= dt;
        d.v.y -= 4 * dt;
        d.p.addScaledVector(d.v, dt);
        if (d.p.y < 0.01) { d.p.y = 0.01; d.v.multiplyScalar(0.4); }
        pos[i * 3] = d.p.x; pos[i * 3 + 1] = d.p.y; pos[i * 3 + 2] = d.p.z;
      } else { pos[i * 3 + 1] = -50; }
    });
    this.dust.geometry.attributes.position.needsUpdate = true;
    // check glow pulse
    if (this.checkMesh.visible) this.checkMesh.material.opacity = 0.7 + Math.sin(performance.now() * 0.008) * 0.3;
    for (const b of this.badges) b.position.y = 1.25 + Math.sin(performance.now() * 0.003) * 0.04;
    this.renderer.render(this.scene, this.camera);
  }
}
