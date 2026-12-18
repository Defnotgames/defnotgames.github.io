// Strike Zone — procedural models & textures (no asset files).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';
import { LANE, pinSpot } from './physics.js';

// ---------------------------------------------------------------- noise
const perm = new Uint8Array(512);
{
  let s = 1337;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
}
const fade = t => t * t * (3 - 2 * t);
function vnoise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const X = xi & 255, Y = yi & 255, Z = zi & 255;
  const h = (a, b, c) => perm[perm[perm[a] + b] + c] / 255;
  const u = fade(xf), v = fade(yf), w = fade(zf);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(h(X, Y, Z), h(X + 1, Y, Z), u), l(h(X, Y + 1, Z), h(X + 1, Y + 1, Z), u), v),
    l(l(h(X, Y, Z + 1), h(X + 1, Y, Z + 1), u), l(h(X, Y + 1, Z + 1), h(X + 1, Y + 1, Z + 1), u), v), w);
}
function fbm3(x, y, z, oct = 4) {
  let a = 0.5, f = 1, s = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise3(x * f, y * f, z * f); f *= 2.03; a *= 0.5; }
  return s / (1 - Math.pow(0.5, oct));
}
function rand(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296); }

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, srgb = true, rep = false) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// ---------------------------------------------------------------- balls
export const BALL_DESIGNS = [
  { name: 'Nebula', colors: ['#1a0638', '#7b2ff7', '#ff4fd8', '#59c3ff'], vein: 7, warp: 2.4 },
  { name: 'Inferno', colors: ['#1a0300', '#b31200', '#ff6a00', '#ffd04a'], vein: 6, warp: 2.0 },
  { name: 'Riptide', colors: ['#03162e', '#0a6fb5', '#28e0d0', '#e8fbff'], vein: 8, warp: 2.8 },
  { name: 'Jade King', colors: ['#020d06', '#0d6b3a', '#38c172', '#f7d774'], vein: 9, warp: 2.2 },
  { name: 'Onyx Pearl', colors: ['#050507', '#2b2d36', '#9aa3b5', '#f2f4ff'], vein: 10, warp: 3.0 },
  { name: 'Bubblegum', colors: ['#3a0a2a', '#ff5fa2', '#ffd1e8', '#6fe3ff'], vein: 5, warp: 1.8 },
];

const HOLE_DIRS = [
  { d: new THREE.Vector3(0, -0.32, 1).normalize(), r: 0.13 },        // thumb
  { d: new THREE.Vector3(-0.15, 0.40, 0.9).normalize(), r: 0.105 },  // middle
  { d: new THREE.Vector3(0.15, 0.40, 0.9).normalize(), r: 0.105 },   // ring
];
const hexRGB = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** Equirect ball texture: marbled 3D noise sampled on the sphere (seamless) with drilled holes. */
export function ballTextures(design, W = 768) {
  const H = W / 2;
  const c = canvas(W, H), b = canvas(W, H);
  const cx = c.getContext('2d'), bx = b.getContext('2d');
  const img = cx.createImageData(W, H), bimg = bx.createImageData(W, H);
  const cols = design.colors.map(hexRGB);
  const holes = HOLE_DIRS.map(h => ({ x: h.d.x, y: h.d.y, z: h.d.z, cr: Math.cos(h.r), cr2: Math.cos(h.r * 1.18) }));
  for (let py = 0; py < H; py++) {
    const th = (py + 0.5) / H * Math.PI;
    const st = Math.sin(th), ct = Math.cos(th);
    for (let px = 0; px < W; px++) {
      const ph = (px + 0.5) / W * Math.PI * 2;
      const x = -Math.cos(ph) * st, y = ct, z = Math.sin(ph) * st;
      const s = 1.6;
      const wx = fbm3(x * s + 5.2, y * s, z * s, 3), wy = fbm3(x * s, y * s + 1.7, z * s + 9.1, 3);
      const n = fbm3(x * 1.3 + wx * design.warp, y * 1.3 + wy * design.warp, z * 1.3, 4);
      const vein = Math.pow(Math.abs(Math.sin(n * design.vein * 3.14159)), 0.35);
      const t = Math.min(1, Math.max(0, n * 1.6 - 0.3));
      let r, g, bl;
      // three-band palette with veins of the brightest colour
      const a = t < 0.5 ? cols[0] : cols[1], bb = t < 0.5 ? cols[1] : cols[2];
      const k = t < 0.5 ? t * 2 : (t - 0.5) * 2;
      r = a[0] + (bb[0] - a[0]) * k; g = a[1] + (bb[1] - a[1]) * k; bl = a[2] + (bb[2] - a[2]) * k;
      const v = (1 - vein) * 0.85;
      r += (cols[3][0] - r) * v; g += (cols[3][1] - g) * v; bl += (cols[3][2] - bl) * v;
      // sparkle flecks
      const fl = vnoise3(x * 90, y * 90, z * 90);
      if (fl > 0.93) { const f = (fl - 0.93) * 8; r += 120 * f; g += 120 * f; bl += 120 * f; }
      let bump = 200;
      for (const h of holes) {
        const d = x * h.x + y * h.y + z * h.z;
        if (d > h.cr2) {
          if (d > h.cr) { // inside the hole: dark with a depth gradient
            const depth = (d - h.cr) / (1 - h.cr);
            const k2 = 0.08 + 0.1 * (1 - depth);
            r = 18 * k2 * 4; g = 16 * k2 * 4; bl = 20 * k2 * 4; bump = 20 + 30 * (1 - depth);
          } else { // bevelled lip
            const e = (d - h.cr2) / (h.cr - h.cr2);
            r *= 1 - 0.35 * e; g *= 1 - 0.35 * e; bl *= 1 - 0.35 * e; bump = 200 - 120 * e;
          }
        }
      }
      const i = (py * W + px) * 4;
      img.data[i] = Math.min(255, r); img.data[i + 1] = Math.min(255, g); img.data[i + 2] = Math.min(255, bl); img.data[i + 3] = 255;
      bimg.data[i] = bimg.data[i + 1] = bimg.data[i + 2] = bump; bimg.data[i + 3] = 255;
    }
  }
  cx.putImageData(img, 0, 0); bx.putImageData(bimg, 0, 0);
  // engraved logo
  cx.font = `bold ${Math.round(H * 0.06)}px system-ui, sans-serif`;
  cx.textAlign = 'center'; cx.fillStyle = 'rgba(255,255,255,0.55)';
  cx.fillText('STRIKE ZONE', W * 0.75, H * 0.52);
  cx.font = `bold ${Math.round(H * 0.045)}px system-ui, sans-serif`;
  cx.fillText('15', W * 0.75, H * 0.58);
  return { map: tex(c), bump: tex(b, false), canvas: c };
}

const ballCache = new Map();
let ballGeo = null;
export function makeBallMaterial(idx) {
  if (ballCache.has(idx)) return ballCache.get(idx);
  const t = ballTextures(BALL_DESIGNS[idx]);
  const m = new THREE.MeshPhysicalMaterial({
    map: t.map, bumpMap: t.bump, bumpScale: 2.5, roughness: 0.22, metalness: 0.0,
    clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.1,
  });
  ballCache.set(idx, m);
  return m;
}
export function makeBall(idx) {
  ballGeo ??= new THREE.SphereGeometry(LANE.ballRadius, 64, 40);
  const mesh = new THREE.Mesh(ballGeo, makeBallMaterial(idx));
  mesh.castShadow = true;
  return mesh;
}
/** Small preview swatch (data URL) for menus. */
export function ballSwatch(idx) {
  const t = ballTextures(BALL_DESIGNS[idx], 160);
  return t.canvas.toDataURL('image/png');
}

// ---------------------------------------------------------------- pins
const IN = 0.0254;
const PIN_PROFILE = [ // [height", diameter"]
  [0, 2.03], [0.375, 2.47], [0.75, 2.83], [1.375, 3.36], [2.25, 3.91], [3.375, 4.51], [4.5, 4.766],
  [5.875, 4.56], [7.25, 3.70], [8.625, 2.47], [9.375, 1.97], [10.0, 1.80], [10.875, 1.87],
  [11.75, 2.09], [12.5, 2.40], [13.5, 2.55], [14.0, 2.38], [14.5, 1.86], [14.8, 1.15], [15.0, 0.0],
];
let pinGeo = null, pinMat = null;
export function pinGeometry() {
  if (pinGeo) return pinGeo;
  const curve = new THREE.CatmullRomCurve3(PIN_PROFILE.map(([h, d]) => new THREE.Vector3(d / 2 * IN, h * IN, 0)));
  const pts = [new THREE.Vector2(0, 0)];
  for (const p of curve.getPoints(70)) pts.push(new THREE.Vector2(Math.max(0, p.x), p.y));
  pts[pts.length - 1].x = 0;
  const g = new THREE.LatheGeometry(pts, 40);
  // V coordinate by height so stripes land exactly.
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setY(i, pos.getY(i) / LANE.pinHeight);
  g.computeVertexNormals();
  g.translate(0, -LANE.pinCOM, 0); // origin at centre of mass (matches the physics body)
  pinGeo = g;
  return g;
}
export function pinMaterial() {
  if (pinMat) return pinMat;
  const W = 512, H = 1024;
  const c = canvas(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#fffdf7'); g.addColorStop(1, '#f4efe4');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // subtle lacquer variation
  for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(200,190,170,${Math.random() * 0.04})`; x.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 30, 1 + Math.random() * 3); }
  const yAt = h => H - (h / 15) * H; // inches -> canvas row (flipY)
  x.fillStyle = '#d0101e';
  x.fillRect(0, yAt(9.95), W, yAt(9.35) - yAt(9.95));
  x.fillRect(0, yAt(10.55), W, yAt(10.3) - yAt(10.55));
  // Crown logo on the belly, front & back.
  for (const cxp of [W * 0.25, W * 0.75]) {
    const cy = yAt(5.2);
    x.save(); x.translate(cxp, cy); x.scale(1, 1.6);
    x.fillStyle = '#d0101e';
    x.beginPath();
    x.moveTo(-34, 14); x.lineTo(-38, -16); x.lineTo(-18, 0); x.lineTo(0, -22); x.lineTo(18, 0); x.lineTo(38, -16); x.lineTo(34, 14); x.closePath(); x.fill();
    x.fillRect(-34, 17, 68, 6);
    x.restore();
    x.fillStyle = '#d0101e'; x.font = 'bold 30px system-ui, sans-serif'; x.textAlign = 'center';
    x.save(); x.translate(cxp, yAt(3.6)); x.scale(1, 1.5); x.fillText('SZ', 0, 0); x.restore();
  }
  pinMat = new THREE.MeshPhysicalMaterial({
    map: tex(c), roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.0,
  });
  return pinMat;
}
export function makePin() {
  const m = new THREE.Mesh(pinGeometry(), pinMaterial());
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

// ---------------------------------------------------------------- lane wood
function woodCanvas(W, H, boards, seed, tint = [1, 1, 1]) {
  const c = canvas(W, H), x = c.getContext('2d');
  const r = rand(seed);
  const bw = W / boards;
  for (let i = 0; i < boards; i++) {
    const base = 0.86 + r() * 0.14;
    const hue = 0.9 + r() * 0.15;
    const R = 222 * base * tint[0], G = 176 * base * hue * tint[1], B = 118 * base * hue * tint[2];
    x.fillStyle = `rgb(${R | 0},${G | 0},${B | 0})`;
    x.fillRect(i * bw, 0, bw + 1, H);
    // grain streaks
    for (let k = 0; k < 26; k++) {
      const gx = i * bw + r() * bw;
      x.strokeStyle = `rgba(${90 + r() * 40 | 0},${55 + r() * 25 | 0},${25},${0.05 + r() * 0.12})`;
      x.lineWidth = 0.6 + r() * 1.6;
      x.beginPath(); x.moveTo(gx, 0);
      const amp = r() * 2.2, freq = 0.002 + r() * 0.01, ph = r() * 6;
      for (let y = 0; y <= H; y += 32) x.lineTo(gx + Math.sin(y * freq + ph) * amp, y);
      x.stroke();
    }
    // board joins (end seams) at random places
    const joins = 1 + (r() * 2 | 0);
    for (let j = 0; j < joins; j++) {
      const jy = r() * H;
      x.fillStyle = 'rgba(60,35,15,0.35)'; x.fillRect(i * bw, jy, bw, 1.5);
    }
    // board line
    x.fillStyle = 'rgba(70,40,18,0.55)'; x.fillRect(i * bw, 0, 1.2, H);
  }
  return c;
}

export function laneMaterials() {
  const wood = tex(woodCanvas(512, 2048, 39, 7), true, true);
  const deck = tex(woodCanvas(512, 512, 39, 21, [1.03, 1.0, 0.95]), true, true);
  const approach = tex(woodCanvas(512, 1024, 39, 99, [0.92, 0.86, 0.8]), true, true);
  const lane = new THREE.MeshPhysicalMaterial({ map: wood, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.6 });
  const deckM = new THREE.MeshPhysicalMaterial({ map: deck, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.1, envMapIntensity: 0.6 });
  const appM = new THREE.MeshPhysicalMaterial({ map: approach, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 0.5 });
  return { lane, deck: deckM, approach: appM, woodTex: wood, deckTex: deck, approachTex: approach };
}

/** Add a planar-reflection term to a lane material. */
export function addReflection(mat, uniforms) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.reflTex = uniforms.reflTex;
    sh.uniforms.reflMatrix = uniforms.reflMatrix;
    sh.uniforms.reflStrength = uniforms.reflStrength;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 reflMatrix;\nvarying vec4 vReflUv;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvReflUv = reflMatrix * modelMatrix * vec4( transformed, 1.0 );');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D reflTex;\nuniform float reflStrength;\nvarying vec4 vReflUv;')
      .replace('#include <opaque_fragment>', `
        {
          vec2 ruv = vReflUv.xy / vReflUv.w;
          vec3 rc = texture2D(reflTex, ruv).rgb * 0.4;
          rc += texture2D(reflTex, ruv + vec2(0.0016, 0.0)).rgb * 0.15;
          rc += texture2D(reflTex, ruv - vec2(0.0016, 0.0)).rgb * 0.15;
          rc += texture2D(reflTex, ruv + vec2(0.0, 0.0035)).rgb * 0.15;
          rc += texture2D(reflTex, ruv - vec2(0.0, 0.0035)).rgb * 0.15;
          float nv = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
          float fres = mix(0.16, 0.85, pow(1.0 - nv, 4.0));
          outgoingLight = outgoingLight * (1.0 - fres * 0.35 * reflStrength) + rc * fres * reflStrength;
        }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'refl-' + mat.uuid;
}

// Lane markings (arrows, dots, foul line) as merged geometry lying just above the surface.
function laneMarkings() {
  const hw = LANE.halfWidth, bw = (2 * hw) / 39;
  const boardX = b => hw - (b - 0.5) * bw; // board 1 = right edge
  const geos = [];
  const tri = (x, z, w, l) => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, -l); s.closePath();
    const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); g.translate(x, 0.0015, z);
    geos.push(g);
  };
  const dot = (x, z, r = 0.009) => { const g = new THREE.CircleGeometry(r, 14); g.rotateX(-Math.PI / 2); g.translate(x, 0.0015, z); geos.push(g); };
  const ft = 0.3048;
  [[5, 12.5], [10, 13.5], [15, 14.5], [20, 15.5], [25, 14.5], [30, 13.5], [35, 12.5]].forEach(([b, f]) => tri(boardX(b), -f * ft, bw * 0.9, 0.16));
  [3, 5, 8, 11, 14, 26, 29, 32, 35, 37].forEach(b => dot(boardX(b), -7 * ft));
  [3, 5, 8, 11, 14, 20, 26, 29, 32, 35, 37].forEach(b => { dot(boardX(b), 0.05 + 2 * ft, 0.011); dot(boardX(b), 12 * ft, 0.013); dot(boardX(b), 15 * ft, 0.013); });
  // range finders (long thin)
  for (const b of [10, 30]) { const g = new THREE.PlaneGeometry(0.008, 0.6); g.rotateX(-Math.PI / 2); g.translate(boardX(b), 0.0015, -38 * ft); geos.push(g); }
  // pin spots
  for (let i = 0; i < 10; i++) { const sp = pinSpot(i); dot(sp.x, sp.z, 0.028); }
  const m = BGU.mergeGeometries(geos);
  const mesh = new THREE.Mesh(m, new THREE.MeshStandardMaterial({ color: 0x5a1a0e, roughness: 0.35 }));
  mesh.receiveShadow = true;
  // foul line
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(2 * hw + 0.5, 0.012), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4 }));
  fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0.0016, 0);
  const grp = new THREE.Group(); grp.add(mesh, fl);
  return grp;
}

// ---------------------------------------------------------------- neon & signage
function neonMat(color, intensity = 3) {
  return new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: intensity, roughness: 0.4 });
}
function neonTube(points, color, radius = 0.018, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'catmullrom', 0.1);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(24, points.length * 12), radius, 8, closed), neonMat(color));
}

function maskingTexture(laneNo) {
  const W = 1024, H = 512;
  const c = canvas(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#120424'); g.addColorStop(1, '#2a0b45');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // retro starburst rays
  x.save(); x.translate(W / 2, H * 1.05);
  for (let i = 0; i < 18; i++) {
    x.rotate(Math.PI / 18);
    x.fillStyle = i % 2 ? 'rgba(255,80,200,0.10)' : 'rgba(80,200,255,0.07)';
    x.beginPath(); x.moveTo(0, 0); x.lineTo(-60, -H * 1.3); x.lineTo(60, -H * 1.3); x.closePath(); x.fill();
  }
  x.restore();
  // sparkles
  const r = rand(laneNo * 31 + 5);
  for (let i = 0; i < 60; i++) {
    const sx = r() * W, sy = r() * H, s = 1 + r() * 3;
    x.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.5})`;
    x.beginPath(); x.arc(sx, sy, s, 0, Math.PI * 2); x.fill();
  }
  // lane number
  x.font = 'italic 900 130px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 10; x.strokeStyle = '#ffde59'; x.strokeText(String(laneNo), W / 2, H * 0.56);
  x.fillStyle = '#ff3fb4'; x.fillText(String(laneNo), W / 2, H * 0.56);
  // checker strip
  for (let i = 0; i < 32; i++) { x.fillStyle = i % 2 ? '#ffde59' : '#14051f'; x.fillRect(i * W / 32, H - 26, W / 32, 13); x.fillStyle = i % 2 ? '#14051f' : '#ffde59'; x.fillRect(i * W / 32, H - 13, W / 32, 13); }
  return tex(c);
}

function signTexture(text, sub) {
  const W = 1024, H = 256;
  const c = canvas(W, H), x = c.getContext('2d');
  x.clearRect(0, 0, W, H);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = 'italic 900 150px system-ui, sans-serif';
  x.shadowColor = '#ff2fb0'; x.shadowBlur = 24;
  x.fillStyle = '#ffd1f2'; x.fillText(text, W / 2, H * 0.45);
  if (sub) { x.font = 'bold 44px system-ui, sans-serif'; x.shadowColor = '#3fe6ff'; x.fillStyle = '#c9fbff'; x.fillText(sub, W / 2, H * 0.88); }
  const t = tex(c);
  return t;
}

function carpetTexture() {
  const W = 512, H = 512;
  const c = canvas(W, H), x = c.getContext('2d');
  x.fillStyle = '#0c0a1d'; x.fillRect(0, 0, W, H);
  const r = rand(77);
  const cols = ['#ff3fb4', '#3fe6ff', '#ffde59', '#7a5cff'];
  for (let i = 0; i < 70; i++) {
    x.strokeStyle = cols[i % 4]; x.lineWidth = 3 + r() * 3; x.globalAlpha = 0.7;
    const px = r() * W, py = r() * H, t = r() * 3;
    x.beginPath();
    if (t < 1) { x.arc(px, py, 8 + r() * 16, 0, Math.PI * 2); }
    else if (t < 2) { x.moveTo(px - 18, py); x.lineTo(px - 6, py - 12); x.lineTo(px + 6, py + 6); x.lineTo(px + 18, py - 6); }
    else { for (let k = 0; k < 5; k++) { const a = k * 1.2566 - Math.PI / 2; x.lineTo(px + Math.cos(a) * 14, py + Math.sin(a) * 14); x.lineTo(px + Math.cos(a + 0.628) * 6, py + Math.sin(a + 0.628) * 6); } x.closePath(); }
    x.stroke();
  }
  x.globalAlpha = 1;
  return tex(c, true, true);
}

function wallTexture() {
  const W = 512, H = 256;
  const c = canvas(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#140726'); g.addColorStop(0.6, '#1e0b3a'); g.addColorStop(1, '#09030f');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.lineWidth = 6;
  [['#ff3fb4', 0.55], ['#3fe6ff', 0.65], ['#ffde59', 0.75]].forEach(([col, yy]) => {
    x.strokeStyle = col; x.globalAlpha = 0.5; x.beginPath();
    for (let px = 0; px <= W; px += 8) x.lineTo(px, H * yy + Math.sin(px / W * Math.PI * 4) * 14);
    x.stroke();
  });
  x.globalAlpha = 1;
  return tex(c, true, true);
}

// ---------------------------------------------------------------- the alley
export const LANE_PITCH = 1.78;
export const RETURN_Z = 0.2;
function idleScreen(n) {
  const c = canvas(512, 256), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 512, 256); g.addColorStop(0, '#1b0b4a'); g.addColorStop(1, '#0a2a5a');
  x.fillStyle = g; x.fillRect(0, 0, 512, 256);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = 'italic 900 64px system-ui, sans-serif'; x.fillStyle = '#ff3fb4'; x.fillText('LANE ' + n, 256, 100);
  x.font = 'bold 30px system-ui, sans-serif'; x.fillStyle = '#3fe6ff'; x.fillText('★ OPEN BOWL ★', 256, 170);
  x.fillStyle = 'rgba(0,0,0,0.2)'; for (let y = 0; y < 256; y += 4) x.fillRect(0, y, 512, 1);
  return tex(c);
}
export function buildAlley(scene, reflUniforms) {
  const out = {};
  const mats = laneMaterials();
  addReflection(mats.lane, reflUniforms);
  addReflection(mats.deck, reflUniforms);
  addReflection(mats.approach, reflUniforms);
  const hw = LANE.halfWidth, gw = LANE.gutterWidth;
  const laneLen = -LANE.headPinZ - 0.4; // lane boards up to the pin deck
  const reflective = [];

  const gutterMat = new THREE.MeshStandardMaterial({ color: 0x1c1e26, metalness: 0.5, roughness: 0.45, side: THREE.DoubleSide });
  const cappingMat = new THREE.MeshPhysicalMaterial({ color: 0x1b1430, roughness: 0.35, clearcoat: 0.6 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x9aa0b0, metalness: 0.9, roughness: 0.25 });
  const kickMat = new THREE.MeshStandardMaterial({ color: 0x150b22, roughness: 0.5, metalness: 0.2 });

  // Shared geometries for a lane unit.
  const laneGeo = new THREE.PlaneGeometry(2 * hw, laneLen, 1, 1); laneGeo.rotateX(-Math.PI / 2); laneGeo.translate(0, 0, -laneLen / 2);
  { const uv = laneGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * laneLen / 4.6); }
  const dLen = -LANE.deckEndZ - laneLen;
  const deckGeo = new THREE.PlaneGeometry(2 * hw, dLen); deckGeo.rotateX(-Math.PI / 2); deckGeo.translate(0, 0, -laneLen - dLen / 2);
  { const uv = deckGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * dLen / 1.1); }
  const appLen = LANE.approachStart;
  const appGeo = new THREE.PlaneGeometry(LANE_PITCH, appLen); appGeo.rotateX(-Math.PI / 2); appGeo.translate(0, 0, appLen / 2);
  { const uv = appGeo.attributes.uv; for (let i = 0; i < uv.count; i++) { uv.setY(i, uv.getY(i) * appLen / 4.6); uv.setX(i, uv.getX(i) * LANE_PITCH / (2 * hw)); } }
  const gutLen = -LANE.deckEndZ;
  const gutterGeo = new THREE.CylinderGeometry(gw / 2, gw / 2, gutLen, 18, 1, true, Math.PI / 2, Math.PI);
  gutterGeo.rotateX(-Math.PI / 2); gutterGeo.translate(0, 0, -gutLen / 2);
  // Divider capping between lanes.
  const capW = LANE_PITCH - 2 * hw - 2 * gw;
  const capGeo = new RoundedBoxGeometry(capW, 0.08, gutLen - 0.4, 2, 0.02); capGeo.translate(0, 0.0, -gutLen / 2 - 0.2);
  const kickGeo = new RoundedBoxGeometry(capW + 0.02, 0.9, 2.4, 2, 0.03); kickGeo.translate(0, 0.42, -18.85);
  const markings = laneMarkings();
  const tailGeo = new THREE.BoxGeometry(2 * hw, 0.05, 0.08); tailGeo.translate(0, -0.025, LANE.deckEndZ - 0.04);
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0e, roughness: 0.6 });

  const lanes = [];
  const NL = 2; // neighbours each side
  for (let li = -NL; li <= NL; li++) {
    const g = new THREE.Group();
    g.position.x = li * LANE_PITCH;
    const lane = new THREE.Mesh(laneGeo, mats.lane); lane.receiveShadow = true;
    const deck = new THREE.Mesh(deckGeo, mats.deck); deck.receiveShadow = true;
    const app = new THREE.Mesh(appGeo, mats.approach); app.receiveShadow = true;
    reflective.push(lane, deck, app);
    g.add(lane, deck, app, markings.clone(), new THREE.Mesh(tailGeo, tailMat));
    for (const s of [-1, 1]) {
      const gut = new THREE.Mesh(gutterGeo, gutterMat);
      gut.position.set(s * (hw + gw / 2), 0.03 - LANE.gutterDepth + gw / 2 - 0.03, 0);
      gut.receiveShadow = true;
      g.add(gut);
    }
    // capping on the right of each lane (and left of the leftmost)
    const capX = hw + gw + capW / 2;
    for (const s of li === -NL ? [-1, 1] : [1]) {
      const cap = new THREE.Mesh(capGeo, cappingMat); cap.position.set(s * capX, -0.01, 0); cap.receiveShadow = true;
      const kick = new THREE.Mesh(kickGeo, kickMat); kick.position.set(s * capX, 0, 0); kick.castShadow = true;
      // neon strip along the kickback top
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 2.3), neonMat(li % 2 ? 0x3fe6ff : 0xff3fb4, 2.5));
      strip.position.set(s * capX, 0.88, -18.85);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(capW * 0.3, 0.012, gutLen - 0.6), trimMat);
      trim.position.set(s * capX, 0.032, -gutLen / 2 - 0.2);
      g.add(cap, kick, strip, trim);
    }
    scene.add(g);
    lanes.push(g);
  }
  out.lanes = lanes;
  out.reflective = reflective;

  // Pit: black curtain backdrop + pit floor.
  const pitW = (2 * NL + 1) * LANE_PITCH + 0.4;
  const curtain = new THREE.Mesh(new THREE.PlaneGeometry(pitW, 1.6), new THREE.MeshStandardMaterial({ color: 0x050407, roughness: 0.95 }));
  curtain.position.set(0, 0.5, -20.9); scene.add(curtain);
  const pit = new THREE.Mesh(new THREE.PlaneGeometry(pitW, 1.8), new THREE.MeshStandardMaterial({ color: 0x0a090c, roughness: 0.9 }));
  pit.rotation.x = -Math.PI / 2; pit.position.set(0, -0.32, -20.1); scene.add(pit);

  // Masking unit spanning all lanes.
  const mask = new THREE.Group();
  const maskBox = new THREE.Mesh(new THREE.BoxGeometry(pitW, 1.9, 3.6), new THREE.MeshStandardMaterial({ color: 0x0d0618, roughness: 0.8 }));
  maskBox.position.set(0, 0.78 + 0.95, -17.72 - 1.8);
  mask.add(maskBox);
  for (let li = -NL; li <= NL; li++) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(LANE_PITCH - 0.04, 1.6), new THREE.MeshStandardMaterial({
      map: maskingTexture(12 + li), emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0, roughness: 0.6,
    }));
    panel.material.emissiveMap = panel.material.map; panel.material.emissiveIntensity = 0.55;
    panel.position.set(li * LANE_PITCH, 1.62, -17.715);
    mask.add(panel);
    // neon zig-zag tube along the bottom edge & arch
    const zz = [];
    for (let k = 0; k <= 8; k++) zz.push(new THREE.Vector3(li * LANE_PITCH - 0.8 + k * 0.2, 0.92 + (k % 2) * 0.08, -17.69));
    mask.add(neonTube(zz, li % 2 ? 0x3fe6ff : 0xff3fb4, 0.012));
    const arc = [];
    for (let k = 0; k <= 16; k++) { const a = Math.PI * k / 16; arc.push(new THREE.Vector3(li * LANE_PITCH + Math.cos(a) * 0.62, 1.55 + Math.sin(a) * 0.55, -17.69)); }
    mask.add(neonTube(arc, 0xffde59, 0.012));
  }
  // lower lip bar
  const lip = new THREE.Mesh(new THREE.BoxGeometry(pitW, 0.06, 0.1), trimMat); lip.position.set(0, 0.8, -17.72); mask.add(lip);
  scene.add(mask);

  // Big neon sign above the masking units.
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.15), new THREE.MeshBasicMaterial({ map: signTexture('STRIKE ZONE', '★ COSMIC BOWL ★'), transparent: true, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6) }));
  sign.position.set(0, 2.95, -17.6); scene.add(sign);

  // Pinsetter parts on our lane (x = 0).
  const setter = new THREE.Group();
  const sweepGeo = new RoundedBoxGeometry(2 * hw + 2 * gw + 0.04, 0.16, 0.05, 2, 0.015);
  const sc = canvas(512, 32), sx = sc.getContext('2d');
  for (let i = 0; i < 32; i++) { sx.fillStyle = i % 2 ? '#111' : '#f5c518'; sx.beginPath(); sx.moveTo(i * 16, 32); sx.lineTo(i * 16 + 16, 0); sx.lineTo(i * 16 + 32, 0); sx.lineTo(i * 16 + 16, 32); sx.fill(); }
  const sweep = new THREE.Mesh(sweepGeo, new THREE.MeshStandardMaterial({ map: tex(sc), metalness: 0.3, roughness: 0.4 }));
  sweep.castShadow = true;
  sweep.position.set(0, 1.2, -17.9);
  setter.add(sweep);
  // Arms for the sweep bar.
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.9), trimMat);
    arm.position.set(s * (hw + gw), 0.0, -0.45);
    sweep.add(arm);
  }
  // Setting table with pin cups.
  const table = new THREE.Group();
  const plate = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.05, 1.05, 2, 0.02), new THREE.MeshStandardMaterial({ color: 0x3a3f4c, metalness: 0.6, roughness: 0.45 }));
  plate.position.set(0, 0.06, -18.75);
  table.add(plate);
  const cupGeo = new THREE.CylinderGeometry(0.05, 0.045, 0.05, 16, 1, true);
  for (let i = 0; i < 10; i++) {
    const sp = pinSpot(i);
    const cup = new THREE.Mesh(cupGeo, trimMat); cup.position.set(sp.x, 0.02, sp.z); table.add(cup);
  }
  table.position.y = 1.6;
  setter.add(table);
  scene.add(setter);
  out.sweep = sweep; out.table = table;

  // Static pins on neighbouring lanes (instanced).
  const nPins = new THREE.InstancedMesh(pinGeometry(), pinMaterial(), NL * 2 * 10);
  nPins.castShadow = true;
  const m4 = new THREE.Matrix4();
  let k = 0;
  for (let li = -NL; li <= NL; li++) {
    if (li === 0) continue;
    for (let i = 0; i < 10; i++) {
      const sp = pinSpot(i);
      m4.makeTranslation(li * LANE_PITCH + sp.x, LANE.pinCOM, sp.z);
      nPins.setMatrixAt(k++, m4);
    }
  }
  scene.add(nPins);
  out.neighbourPins = nPins;

  // Floor beyond the approaches (carpet), ceiling, side walls.
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(pitW + 2, 10), new THREE.MeshStandardMaterial({ map: carpetTexture(), roughness: 0.95 }));
  carpet.material.map.repeat.set(5, 4);
  carpet.rotation.x = -Math.PI / 2; carpet.position.set(0, -0.12, LANE.approachStart + 5); carpet.receiveShadow = true;
  scene.add(carpet);
  const step = new THREE.Mesh(new THREE.BoxGeometry(pitW, 0.12, 0.12), trimMat); step.position.set(0, -0.06, LANE.approachStart); scene.add(step);

  const wallMat = new THREE.MeshStandardMaterial({ map: wallTexture(), roughness: 0.85 });
  wallMat.map.repeat.set(6, 1);
  for (const s of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(32, 3.6), wallMat);
    wall.rotation.y = -s * Math.PI / 2; wall.position.set(s * (pitW / 2 + 0.6), 1.6, -7); scene.add(wall);
    // neon tube along the wall
    const pts = []; for (let z = 8; z >= -20; z -= 1) pts.push(new THREE.Vector3(s * (pitW / 2 + 0.58), 2.7, z));
    scene.add(neonTube(pts, s > 0 ? 0x3fe6ff : 0xff3fb4, 0.02));
  }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(pitW + 2, 34), new THREE.MeshStandardMaterial({ color: 0x07050d, roughness: 0.9 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 3.6, -7); scene.add(ceil);
  // Ceiling neon arches every few metres.
  const archMat = [neonMat(0xff3fb4, 2.2), neonMat(0x3fe6ff, 2.2), neonMat(0x9b6bff, 2.2)];
  for (let i = 0; i < 6; i++) {
    const z = 3 - i * 3.6;
    const arch = new THREE.Mesh(new THREE.TorusGeometry(pitW / 2, 0.025, 6, 64, Math.PI), archMat[i % 3]);
    arch.scale.set(1, 0.16, 1); arch.position.set(0, 3.4, z);
    scene.add(arch);
  }
  // Light boxes over lanes.
  const lbGeo = new THREE.BoxGeometry(0.9, 0.06, 1.6);
  const lbMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff1d6, emissiveIntensity: 0.45 });
  const lb = new THREE.InstancedMesh(lbGeo, lbMat, (2 * NL + 1) * 4);
  k = 0;
  for (let li = -NL; li <= NL; li++) for (let j = 0; j < 4; j++) { m4.makeTranslation(li * LANE_PITCH, 3.55, -2 - j * 4.2); lb.setMatrixAt(k++, m4); }
  scene.add(lb);

  // Ball return between our lane and the right neighbour.
  const ret = new THREE.Group();
  const hoodMat = new THREE.MeshPhysicalMaterial({ color: 0x6a2bd6, roughness: 0.25, clearcoat: 1, metalness: 0.2 });
  const hood = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.34, 0.5, 4, 0.1), hoodMat);
  hood.position.set(0, 0.26, 0); hood.castShadow = true;
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.24, 0.05), new THREE.MeshStandardMaterial({ color: 0x050505 }));
  mouth.position.set(0, 0.22, 0.25); mouth.scale.set(0.8, 0.8, 1);
  const railCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.12, 0.2, 0.3), new THREE.Vector3(-0.13, 0.2, 1.3), new THREE.Vector3(0, 0.2, 1.5), new THREE.Vector3(0.13, 0.2, 1.3), new THREE.Vector3(0.12, 0.2, 0.3)]);
  const rail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 40, 0.02, 8), trimMat);
  const base = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.18, 1.3, 2, 0.04), hoodMat); base.position.set(0, 0.09, 0.9);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 1.2), neonMat(0x3fe6ff, 2)); glow.position.set(0, 0.005, 0.9);
  ret.add(hood, mouth, rail, base, glow);
  // A couple of house balls resting on the return.
  [[1, 0.55], [5, 0.85], [3, 1.15]].forEach(([d, z]) => { const b = makeBall(d); b.position.set(0, 0.18 + LANE.ballRadius - 0.02, z); b.rotation.set(d, d * 2, 0); ret.add(b); });
  ret.position.set(LANE_PITCH / 2, 0, RETURN_Z);
  scene.add(ret);
  out.ballReturn = ret;

  // Overhead score monitor above the approach.
  const mon = new THREE.Group();
  const mc = canvas(1024, 512);
  const monTex = tex(mc);
  const frame = new THREE.Mesh(new RoundedBoxGeometry(1.75, 0.95, 0.08, 3, 0.03), new THREE.MeshStandardMaterial({ color: 0x0d0d12, roughness: 0.4, metalness: 0.4 }));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.64, 0.84), new THREE.MeshBasicMaterial({ map: monTex, toneMapped: false }));
  screen.position.z = 0.042;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.8), trimMat); pole.position.y = 0.85;
  mon.add(frame, screen, pole);
  mon.position.set(0.0, 2.45, -3.4); mon.rotation.x = 0.28;
  scene.add(mon);
  // Neighbour monitors (decorative).
  for (const s of [-1, 1]) { const m2 = mon.clone(); m2.position.x = s * LANE_PITCH; m2.children[1].material = new THREE.MeshBasicMaterial({ map: idleScreen(12 + s), toneMapped: false }); scene.add(m2); }
  out.monitorCanvas = mc; out.monitorTex = monTex;

  // Settee / seating silhouettes behind the approach.
  const seatMat = new THREE.MeshPhysicalMaterial({ color: 0xc2185b, roughness: 0.4, clearcoat: 0.5 });
  for (let li = -NL; li <= NL; li++) {
    const seat = new THREE.Mesh(new RoundedBoxGeometry(1.3, 0.45, 0.6, 3, 0.1), seatMat);
    seat.position.set(li * LANE_PITCH, 0.12, LANE.approachStart + 2.2); scene.add(seat);
    const back = new THREE.Mesh(new RoundedBoxGeometry(1.3, 0.6, 0.18, 3, 0.08), seatMat);
    back.position.set(li * LANE_PITCH, 0.45, LANE.approachStart + 2.5); scene.add(back);
  }
  return out;
}

// ---------------------------------------------------------------- aim guide
export function makeGuide() {
  const mat = new THREE.MeshBasicMaterial({ color: 0x5ff7ff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  return {
    mesh,
    set(points, color) {
      // dashed ribbon of quads following the path
      const pos = [], idx = [];
      const w = 0.018;
      let n = 0;
      for (let i = 0; i < points.length - 1; i++) {
        if (i % 2) continue;
        const [x0, z0] = points[i], [x1, z1] = points[i + 1];
        const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1;
        const nx = -dz / L * w, nz = dx / L * w;
        pos.push(x0 + nx, 0.004, z0 + nz, x0 - nx, 0.004, z0 - nz, x1 + nx, 0.004, z1 + nz, x1 - nx, 0.004, z1 - nz);
        idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
        n += 4;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      mesh.geometry.dispose(); mesh.geometry = g;
      if (color) mat.color.set(color);
    },
  };
}
