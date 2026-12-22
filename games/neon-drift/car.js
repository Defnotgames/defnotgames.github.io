// Procedural sports-car model. Built once (shared geometry), instanced per car with its own paint.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { merge as mergeGeometries } from './geo.js';
import * as TX from './textures.js';

export const CAR_COLORS = [
  { name: 'Magenta', paint: 0xd01a7a, neon: 0xff2bd6, css: '#ff2bd6' },
  { name: 'Cyan', paint: 0x0aa3c2, neon: 0x19e6ff, css: '#19e6ff' },
  { name: 'Sunburst', paint: 0xf07a12, neon: 0xffa030, css: '#ffa030' },
  { name: 'Volt', paint: 0x8fd11a, neon: 0xb6ff2b, css: '#b6ff2b' },
  { name: 'Violet', paint: 0x5b2bd6, neon: 0x9a6bff, css: '#9a6bff' },
  { name: 'Pearl', paint: 0xe8e8ee, neon: 0xf4f4ff, css: '#f4f4ff' },
  { name: 'Crimson', paint: 0xb3121e, neon: 0xff3040, css: '#ff3040' },
  { name: 'Midnight', paint: 0x12141c, neon: 0x26f0ff, css: '#7fa8ff' },
];

const WHEEL_R = 0.36;
const AX_F = 1.38, AX_R = -1.35, TRACK_HALF = 0.84;
let shared = null;


// ------------------------------------------------------------------ sculpted body
// The shell is one lofted surface: at every station along X a smooth cross-section runs from the
// sill, over the shoulder, to the centre line. Lights, vents and livery are patches sampled from the
// same surface, so they always hug the bodywork.
const ARCH_R = 0.445, ARCH_Y = 0.37, SILL = 0.2;
const NOSE = 2.36, REAR = -2.3;
function curve(keys) {
  return (x) => {
    let i = 0;
    while (i < keys.length - 2 && x > keys[i + 1][0]) i++;
    const p1 = keys[i], p2 = keys[i + 1], p0 = keys[i - 1] || p1, p3 = keys[i + 2] || p2;
    const h = p2[0] - p1[0], t = Math.max(0, Math.min(1, (x - p1[0]) / h));
    const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0] || 1)) * h, m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0] || 1)) * h;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
  };
}
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const shoulderY = curve([[-2.3, 0.84], [-1.9, 0.9], [-1.3, 0.93], [-0.7, 0.86], [0.2, 0.77], [0.9, 0.79], [1.4, 0.8], [1.9, 0.68], [2.36, 0.5]]);
const centreY = curve([[-2.3, 0.9], [-1.8, 0.95], [-1.2, 0.94], [0.2, 0.86], [0.85, 0.82], [1.5, 0.7], [2.0, 0.58], [2.36, 0.46]]);
const halfW = curve([[-2.3, 0.88], [-1.9, 0.98], [-1.3, 1.02], [-0.7, 0.95], [0.1, 0.9], [0.8, 0.94], [1.38, 1.0], [1.9, 0.93], [2.36, 0.8]]);
function lowerEdge(x) {
  let y = SILL + 0.05 * ss(1.9, 2.36, x) + 0.12 * ss(-1.9, -2.3, x);
  for (const ax of [AX_F, AX_R]) {
    const d = ARCH_R * ARCH_R - (x - ax) * (x - ax);
    if (d > 0) y = Math.max(y, ARCH_Y + Math.sqrt(d));
  }
  return y;
}
function bodyPoint(x, v, out) {
  const w = halfW(x), sh = shoulderY(x), cy = centreY(x), y0 = lowerEdge(x), L = (t) => y0 + (sh - y0) * t;
  const door = ss(-0.75, -0.2, x) * (1 - ss(0.45, 0.9, x));
  const power = ss(0.7, 1.1, x) * (1 - ss(1.9, 2.3, x)) * 0.035; // twin power bulges on the bonnet
  const P = [
    [w * 0.94, y0], [w * (0.985 - door * 0.035), L(0.28)], [w * (1.0 - door * 0.05), L(0.58)], [w * 1.0, L(0.84)],
    [w * 0.94, sh + 0.012], [w * 0.76, sh + (cy - sh) * 0.35 + 0.012], [w * 0.42, sh + (cy - sh) * 0.85 + power], [w * 0.16, cy + 0.004], [0, cy],
  ];
  const n = P.length - 1, f = Math.min(0.99999, Math.max(0, v)) * n, i = Math.floor(f), t = f - i;
  const mirror = [-P[n - 1][0], P[n - 1][1]];
  const p0 = P[i - 1] || P[0], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || mirror;
  const cr = (k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t);
  let z = cr(0), y = cr(1);
  // rounded nose and tail, plus a swept plan shape
  const endF = Math.max(0, (x - (NOSE - 0.12)) / 0.12), endR = Math.max(0, (REAR + 0.1 - x) / 0.1);
  const e = Math.min(1, Math.max(endF, endR)), k = 1 - 0.3 * (1 - Math.sqrt(Math.max(0, 1 - e * e)));
  const my = (y0 + cy) / 2;
  y = my + (y - my) * k; z *= 0.75 + 0.25 * k;
  const q = (z / w) * (z / w);
  out.set(x - 0.3 * q * ss(1.7, NOSE, x) + 0.14 * q * ss(-1.8, REAR, x), y, z);
  return out;
}
function gridGeometry(nu, nv, fn) {
  const pos = new Float32Array((nu + 1) * (nv + 1) * 3), uv = new Float32Array((nu + 1) * (nv + 1) * 2), idx = [], p = new THREE.Vector3();
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const o = i * (nv + 1) + j;
    fn(i / nu, j / nv, p); p.toArray(pos, o * 3); uv[o * 2] = i / nu; uv[o * 2 + 1] = j / nv;
    if (i < nu && j < nv) { const a = o, b = o + nv + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function flipFaces(g) {
  const i = g.index.array;
  for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; }
  g.computeVertexNormals();
  return g;
}
// patch of body surface pushed out by `off`; sz = +1 / -1 side
function patch(x0, x1, v0, v1, sz, off, nu = 14, nv = 6, skew = 0) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const g = gridGeometry(nu, nv, (u, w, out) => {
    const v = v0 + (v1 - v0) * w, x = x0 + (x1 - x0) * u + skew * w, d = 0.012;
    bodyPoint(x, v, a); bodyPoint(x + d, v, b); bodyPoint(x, Math.min(0.999, v + d), c);
    b.sub(a); c.sub(a); b.cross(c).normalize();
    if (b.z < 0 && v < 0.5) b.negate(); else if (b.y < 0 && v >= 0.5) b.negate();
    out.copy(a).addScaledVector(b, off);
    out.z *= sz;
  });
  return (x1 > x0) === (sz > 0) ? g : flipFaces(g);
}
function buildBody() {
  const xs = [];
  const span = (a, b, n) => { for (let i = 0; i < n; i++) xs.push(a + ((b - a) * i) / n); };
  const arch = (ax) => { const lim = Math.acos((SILL - ARCH_Y) / ARCH_R); for (let i = 0; i <= 26; i++) xs.push(ax + Math.sin(-lim + (2 * lim * i) / 26) * ARCH_R); };
  for (let i = 0; i < 6; i++) xs.push(REAR + 0.1 * (1 - Math.cos((i / 6) * Math.PI / 2)));
  span(REAR + 0.1, AX_R - ARCH_R, 6); arch(AX_R);
  span(AX_R + ARCH_R + 0.02, AX_F - ARCH_R, 22); arch(AX_F);
  span(AX_F + ARCH_R + 0.02, NOSE - 0.12, 8);
  for (let i = 0; i <= 7; i++) xs.push(NOSE - 0.12 + 0.12 * Math.sin((i / 7) * Math.PI / 2));
  xs.sort((a, b) => a - b);
  const NV = 44;
  const shell = gridGeometry(xs.length - 1, NV * 2, (u, w, p) => {
    const x = xs[Math.round(u * (xs.length - 1))], v = w * 2;
    if (v <= 1) bodyPoint(x, v, p); else { bodyPoint(x, 2 - v, p); p.z *= -1; }
  });
  const capEnd = (x, front) => {
    const g = gridGeometry(1, NV * 2, (u, w, p) => {
      const v = w * 2;
      if (v <= 1) bodyPoint(x, v, p); else { bodyPoint(x, 2 - v, p); p.z *= -1; }
      if (u > 0.5) { p.y = lowerEdge(x) + 0.02; p.z *= 0.96; }
    });
    return front ? g : flipFaces(g);
  };
  const g = {};
  const lip = [];
  for (const sz of [1, -1]) for (const ax of [AX_F, AX_R]) {
    // flared arch lip, so the wheel opening has thickness
    const lim = Math.acos((SILL - ARCH_Y) / ARCH_R), p = new THREE.Vector3();
    const l = gridGeometry(26, 5, (u, w, out) => {
      const a = -lim + 2 * lim * u, r = ARCH_R + 0.028 * Math.sin(w * Math.PI) - 0.012 * w;
      bodyPoint(ax + Math.sin(a) * ARCH_R, 0, p);
      out.set(ax + Math.sin(a) * r, ARCH_Y + Math.cos(a) * r, sz * (Math.abs(p.z) + 0.014 - w * 0.09));
    });
    lip.push(sz > 0 ? flipFaces(l) : l);
  }
  // mirrors on stalks
  const mirrors = [];
  for (const sz of [1, -1]) {
    const mg = new THREE.SphereGeometry(0.11, 16, 12).scale(0.75, 0.6, 1.05).translate(0.52, 1.0, sz * 0.95);
    mirrors.push(mg, new THREE.CylinderGeometry(0.014, 0.022, 0.2, 8).rotateX(sz * 1.0).translate(0.55, 0.93, sz * 0.86));
  }
  g.body = mergeGeometries([shell, capEnd(NOSE, true), capEnd(REAR, false), ...lip, ...mirrors]);

  // ---- greenhouse: stacked rounded rectangles leaning in toward the roof; the corners are the pillars
  const cabinPoint = (a, t, out, off = 0) => {
    const xf = 0.92 - 0.98 * t + 0.1 * t * t, xr = -1.78 + 0.78 * t - 0.1 * t * t, hw = 0.8 - 0.23 * t - 0.03 * t * t;
    const c = Math.cos(a), s = Math.sin(a), pw = 0.42 + 0.1 * t;
    const cx = (xf + xr) / 2, hl = (xf - xr) / 2;
    const ex = Math.sign(c) * Math.pow(Math.abs(c), pw), ez = Math.sign(s) * Math.pow(Math.abs(s), pw);
    const bow = 1 - 0.1 * ez * ez * (c > 0 ? 1 : 0.4);
    const y = 0.8 + 0.5 * t + 0.03 * (1 - ez * ez) * t;
    out.set(cx + ex * (hl + off) * bow, y, ez * (hw + off));
    return out;
  };
  const TAU = Math.PI * 2;
  g.glass = gridGeometry(96, 14, (u, w, p) => cabinPoint(-u * TAU, w, p));
  const strip = (a0, a1, t0, t1, off, n = 20, m = 5) => gridGeometry(n, m, (u, w, p) => cabinPoint(a1 + (a0 - a1) * u, t0 + (t1 - t0) * w, p, off));
  const pillars = [];
  for (const s of [1, -1]) {
    const S = (a, b, t0, t1, off) => (s > 0 ? strip(a, b, t0, t1, off) : strip(-b, -a, t0, t1, off));
    pillars.push(S(0.72, 1.06, 0, 1, 0.014), S(2.2, 2.62, 0, 1, 0.014)); // A and C pillars
  }
  const roof = gridGeometry(20, 64, (u, w, p) => {
    cabinPoint(-w * TAU, 1, p, 0.014);
    const cx = -0.47, k = u; // disc from rim (0) to centre (1) with a gentle dome
    p.x = p.x + (cx - p.x) * k; p.z *= 1 - k; p.y += (1.33 - p.y) * k;
    p.y += 0.055 * Math.sqrt(1 - (1 - k) * (1 - k)) + 0.004;
  });
  flipFaces(roof);
  const rn = roof.attributes.normal; // the innermost ring collapses to a point: give it a clean normal
  for (let i = 20 * 65; i < rn.count; i++) rn.setXYZ(i, 0, 1, 0);
  g.roof = mergeGeometries([roof, ...pillars, strip(0, TAU, 0.93, 1.01, 0.016, 96, 3)]);

  // ---- trim that follows the surface
  const dark = [], carbon = [], head = [], tail = [], neon = [], chrome = [], livery = [], decals = [];
  for (const sz of [1, -1]) {
    dark.push(patch(-0.8, -0.42, 0.24, 0.41, sz, 0.006, 10, 8, 0.12)); // side intake
    dark.push(patch(1.12, 1.62, 0.64, 0.75, sz, 0.007, 12, 4)); // bonnet vent
    dark.push(patch(2.02, 2.3, 0.5, 0.63, sz, 0.006, 10, 6)); // headlight housing
    dark.push(patch(0.76, 0.766, 0.06, 0.5, sz, 0.004, 1, 20, -0.06), patch(-0.36, -0.354, 0.06, 0.5, sz, 0.004, 1, 20, 0.05)); // door shuts
    dark.push(patch(0.8, 2.2, 0.578, 0.584, sz, 0.004, 26, 1)); // bonnet shut line
    for (let i = 0; i < 4; i++) carbon.push(patch(1.16 + i * 0.12, 1.2 + i * 0.12, 0.64, 0.75, sz, 0.02, 2, 4));
    for (let i = 0; i < 3; i++) carbon.push(patch(-0.72 + i * 0.1, -0.69 + i * 0.1, 0.25, 0.4, sz, 0.018, 2, 6, 0.12));
    head.push(patch(2.06, 2.27, 0.535, 0.56, sz, 0.013, 10, 2), patch(2.12, 2.27, 0.58, 0.6, sz, 0.013, 8, 2));
    neon.push(patch(1.98, 2.3, 0.488, 0.5, sz, 0.012, 14, 2)); // daytime running light
    neon.push(patch(-0.72, 0.84, 0.035, 0.062, sz, 0.008, 24, 2)); // sill strip
    livery.push(patch(0.84, 2.24, 0.86, 0.94, sz, 0.005, 30, 4), patch(-2.2, -1.82, 0.86, 0.94, sz, 0.005, 10, 4));
    decals.push(numberPatch(sz));
    carbon.push(new RoundedBoxGeometry(1.86, 0.07, 0.13, 2, 0.025).translate(0.0, 0.17, sz * 0.88)); // side skirt
    carbon.push(new RoundedBoxGeometry(0.3, 0.1, 0.025, 2, 0.01).rotateZ(-0.15).translate(2.1, 0.33, sz * 0.86)); // dive plane
    // swan-neck wing mounts and end plates
    const neck = new THREE.CatmullRomCurve3([new THREE.Vector3(-1.86, 0.9, sz * 0.48), new THREE.Vector3(-1.84, 1.18, sz * 0.48), new THREE.Vector3(-1.93, 1.32, sz * 0.48), new THREE.Vector3(-2.08, 1.3, sz * 0.48)]);
    carbon.push(new THREE.TubeGeometry(neck, 16, 0.024, 8));
    const ep = new THREE.Shape();
    ep.moveTo(-2.36, 1.08); ep.lineTo(-1.86, 1.12); ep.quadraticCurveTo(-1.8, 1.22, -1.88, 1.32); ep.lineTo(-2.34, 1.38); ep.closePath();
    carbon.push(new THREE.ExtrudeGeometry(ep, { depth: 0.02, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1 }).translate(0, 0, sz * 0.93 - 0.01));
    const ex = new THREE.LatheGeometry([[0.05, -0.12], [0.075, -0.12], [0.085, 0.1], [0.078, 0.13], [0.066, 0.12], [0.06, -0.05]].map((q) => new THREE.Vector2(q[0], q[1])), 20).rotateZ(Math.PI / 2).translate(-2.36, 0.4, sz * 0.24);
    chrome.push(ex, ex.clone().translate(0, 0, sz * 0.19));
    chrome.push(new THREE.SphereGeometry(0.085, 14, 10).scale(0.2, 0.62, 1.0).translate(0.45, 1.0, sz * 0.95)); // mirror glass
  }
  // rear fascia: black panel, full-width light bar, corner lights
  dark.push(new RoundedBoxGeometry(0.1, 0.24, 1.5, 3, 0.05).translate(-2.27, 0.67, 0));
  tail.push(new RoundedBoxGeometry(0.05, 0.045, 1.42, 2, 0.02).translate(-2.315, 0.71, 0));
  for (const sz of [1, -1]) {
    tail.push(new RoundedBoxGeometry(0.05, 0.11, 0.05, 2, 0.02).translate(-2.313, 0.655, sz * 0.69));
    tail.push(new RoundedBoxGeometry(0.05, 0.04, 0.34, 2, 0.018).translate(-2.313, 0.605, sz * 0.545));
  }
  // underbody, inner arches, diffuser, splitter, grille
  dark.push(new RoundedBoxGeometry(4.3, 0.14, 1.36, 2, 0.05).translate(0, 0.24, 0));
  for (const ax of [AX_F, AX_R]) {
    for (const sz of [1, -1]) {
      const well = new THREE.CylinderGeometry(ARCH_R - 0.012, ARCH_R - 0.03, 0.2, 28, 1, true).rotateX(sz * Math.PI / 2).translate(ax, ARCH_Y, sz * 0.8);
      const wi = well.index.array; for (let k = 0; k < wi.length; k += 3) { const t = wi[k]; wi[k] = wi[k + 1]; wi[k + 1] = t; }
      const n = well.attributes.normal; for (let k = 0; k < n.count; k++) n.setXYZ(k, -n.getX(k), -n.getY(k), -n.getZ(k));
      dark.push(well);
    }
    dark.push(new THREE.BoxGeometry(0.9, 0.42, 1.2).translate(ax, 0.4, 0));
  }
  dark.push(new RoundedBoxGeometry(0.1, 0.15, 1.1, 3, 0.045).translate(2.3, 0.34, 0));
  for (let i = 0; i < 9; i++) carbon.push(new THREE.BoxGeometry(0.04, 0.14, 0.018).translate(2.345, 0.34, -0.48 + i * 0.12));
  carbon.push(new RoundedBoxGeometry(0.42, 0.2, 1.56, 2, 0.05).translate(-2.13, 0.32, 0));
  for (const z of [-0.6, -0.36, -0.12, 0.12, 0.36, 0.6]) carbon.push(new RoundedBoxGeometry(0.46, 0.18, 0.025, 1, 0.01).rotateZ(-0.16).translate(-2.24, 0.22, z));
  const sp = new THREE.Shape();
  sp.moveTo(1.9, -0.94); sp.quadraticCurveTo(2.2, -0.92, 2.36, -0.6); sp.quadraticCurveTo(2.5, 0, 2.36, 0.6); sp.quadraticCurveTo(2.2, 0.92, 1.9, 0.94); sp.closePath();
  carbon.push(new THREE.ExtrudeGeometry(sp, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 14 }).rotateX(Math.PI / 2).translate(0, 0.19, 0));
  // engine-cover louvres behind the rear glass
  for (let i = 0; i < 4; i++) carbon.push(new RoundedBoxGeometry(0.07, 0.025, 0.78 - i * 0.04, 1, 0.01).rotateZ(0.35).translate(-1.7 - i * 0.1, 0.965 - i * 0.004, 0));
  // wiper cowl
  dark.push(new RoundedBoxGeometry(0.14, 0.03, 1.1, 2, 0.012).rotateZ(-0.15).translate(0.93, 0.83, 0));
  g.dark = mergeGeometries(dark); g.carbonParts = mergeGeometries(carbon); g.head = mergeGeometries(head); g.tail = mergeGeometries(tail);
  g.neon = mergeGeometries(neon); g.chrome = mergeGeometries(chrome); g.livery = mergeGeometries(livery); g.decals = mergeGeometries(decals);
  // aerofoil wing
  const w = new THREE.Shape();
  w.moveTo(-2.32, 1.33); w.quadraticCurveTo(-2.08, 1.27, -1.9, 1.245); w.quadraticCurveTo(-1.85, 1.25, -1.87, 1.275); w.quadraticCurveTo(-2.06, 1.32, -2.32, 1.345); w.closePath();
  g.wing = new THREE.ExtrudeGeometry(w, { depth: 1.84, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -0.92);
  return g;
}
function numberPatch(sz) {
  const g = patch(-0.18, 0.36, 0.1, 0.42, sz, 0.007, 10, 8);
  if (sz < 0) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, 1 - u.getX(i)); }
  return g;
}

function buildShared() {
  const g = {};
  Object.assign(g, buildBody());
  g.decal = null;

  // ---- wheel: lathe-turned tyre, multi-spoke rim, disc + caliper
  const tp = [];
  const tw = 0.15;
  tp.push(new THREE.Vector2(0.25, -tw * 0.92));
  tp.push(new THREE.Vector2(0.31, -tw));
  tp.push(new THREE.Vector2(0.345, -tw * 0.95));
  tp.push(new THREE.Vector2(WHEEL_R, -tw * 0.7));
  tp.push(new THREE.Vector2(WHEEL_R + 0.004, 0));
  tp.push(new THREE.Vector2(WHEEL_R, tw * 0.7));
  tp.push(new THREE.Vector2(0.345, tw * 0.95));
  tp.push(new THREE.Vector2(0.31, tw));
  tp.push(new THREE.Vector2(0.25, tw * 0.92));
  g.tyre = new THREE.LatheGeometry(tp, 28).rotateX(Math.PI / 2);
  const spokes = [];
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const len = k % 2 ? 0.2 : 0.21;
    const sp = new THREE.BoxGeometry(len, 0.035, 0.03).translate(0.13, 0, 0.11).rotateZ(a);
    spokes.push(sp);
  }
  g.rim = mergeGeometries([
    new THREE.CylinderGeometry(0.255, 0.255, 0.26, 24, 1, true).rotateX(Math.PI / 2),
    new THREE.TorusGeometry(0.245, 0.018, 6, 24).translate(0, 0, 0.125),
    new THREE.CylinderGeometry(0.06, 0.07, 0.06, 12).rotateX(Math.PI / 2).translate(0, 0, 0.115),
    ...spokes,
  ]);
  g.disc = new THREE.CylinderGeometry(0.2, 0.2, 0.03, 20).rotateX(Math.PI / 2).translate(0, 0, 0.02);
  g.caliper = new RoundedBoxGeometry(0.12, 0.17, 0.07, 1, 0.025).translate(0, 0.14, 0.05);
  g.innerDark = new THREE.CircleGeometry(0.25, 20).translate(0, 0, -0.08);

  // ---- FX planes
  g.glow = new THREE.PlaneGeometry(5.2, 2.8).rotateX(-Math.PI / 2);
  g.shadow = new THREE.PlaneGeometry(2.5, 5.0).rotateX(-Math.PI / 2);
  g.beam = new THREE.PlaneGeometry(8, 18).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2).translate(11.5, 0, 0);
  g.flame = new THREE.ConeGeometry(0.1, 1, 10, 1, true).rotateZ(Math.PI / 2).translate(-0.5, 0, 0);

  // ---- shared materials
  const m = {};
  m.glass = new THREE.MeshPhysicalMaterial({ color: 0x0a0d14, metalness: 0.2, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6 });
  m.black = new THREE.MeshStandardMaterial({ color: 0x0c0c10, roughness: 0.55, metalness: 0.3 });
  m.carbon = new THREE.MeshStandardMaterial({ color: 0x15161c, roughness: 0.35, metalness: 0.6 });
  m.tyre = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.92, metalness: 0 });
  m.rim = new THREE.MeshStandardMaterial({ color: 0xc8ccd6, roughness: 0.22, metalness: 1 });
  m.rimDark = new THREE.MeshStandardMaterial({ color: 0x2a2c34, roughness: 0.3, metalness: 1 });
  m.disc = new THREE.MeshStandardMaterial({ color: 0x5a5a60, roughness: 0.4, metalness: 0.9 });
  m.chrome = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.15, metalness: 1 });
  m.head = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdff2ff, emissiveIntensity: 5 });
  m.innerDark = new THREE.MeshBasicMaterial({ color: 0x050505 });
  m.exhaustIn = new THREE.MeshBasicMaterial({ color: 0x110805 });
  m.shadow = new THREE.MeshBasicMaterial({ map: TX.blobShadowTexture(), transparent: true, depthWrite: false, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -3 });
  m.beam = new THREE.MeshBasicMaterial({ map: TX.beamTexture(), color: 0xcfe6ff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
  m.glowTex = TX.radialTexture([[0, 'rgba(255,255,255,0.9)'], [0.5, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]);
  g.m = m;
  return g;
}

// Ghost car material set: translucent holographic
let ghostMat = null;
function getGhostMat() {
  if (!ghostMat) ghostMat = new THREE.MeshStandardMaterial({ color: 0x66e6ff, emissive: 0x19c8ff, emissiveIntensity: 0.8, transparent: true, opacity: 0.32, depthWrite: false, roughness: 0.3 });
  return ghostMat;
}

export function createCarMesh(colorIdx, number, { ghost = false } = {}) {
  if (!shared) shared = buildShared();
  const g = shared, m = g.m;
  const scheme = CAR_COLORS[colorIdx % CAR_COLORS.length];
  const paint = ghost ? getGhostMat() : new THREE.MeshPhysicalMaterial({ color: scheme.paint, metalness: 0.55, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 });
  const tailMat = ghost ? getGhostMat() : new THREE.MeshStandardMaterial({ color: 0x330005, emissive: 0xff0820, emissiveIntensity: 2.2 });
  const neonMat = ghost ? getGhostMat() : new THREE.MeshStandardMaterial({ color: 0x000000, emissive: scheme.neon, emissiveIntensity: 2.5 });
  const pick = (mat) => (ghost ? getGhostMat() : mat);

  const root = new THREE.Group();
  const bodyRig = new THREE.Group(); // body roll/pitch
  root.add(bodyRig);
  const model = new THREE.Group(); // model space: +X forward
  model.rotation.y = -Math.PI / 2;
  bodyRig.add(model);
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = model, cast = true) => {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    o.castShadow = cast && !ghost;
    parent.add(o);
    return o;
  };
  add(g.body, paint);
  add(g.glass, pick(m.glass), 0, 0, 0, model, false);
  add(g.dark, pick(m.black));
  add(g.carbonParts, pick(m.carbon));
  add(g.roof, colorIdx === 7 || colorIdx === 5 ? pick(m.carbon) : paint);
  add(g.wing, paint);
  add(g.head, pick(m.head), 0, 0, 0, model, false);
  add(g.tail, tailMat, 0, 0, 0, model, false);
  add(g.neon, neonMat, 0, 0, 0, model, false);
  add(g.chrome, pick(m.chrome), 0, 0, 0, model, false);
  if (!ghost) {
    const stripeMat = new THREE.MeshPhysicalMaterial({ color: colorIdx === 5 ? 0x15161c : 0xf2f2f6, metalness: 0.2, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05 });
    add(g.livery, stripeMat, 0, 0, 0, model, false);
    const dm = new THREE.MeshStandardMaterial({ map: TX.numberTexture(number, scheme.css), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
    add(g.decals, dm, 0, 0, 0, model, false);
  }

  // wheels (not part of the body rig so the body can roll over them)
  const wheelRig = new THREE.Group();
  wheelRig.rotation.y = -Math.PI / 2;
  root.add(wheelRig);
  const wheels = [];
  for (const [wx, wz, front] of [[AX_F, TRACK_HALF, true], [AX_F, -TRACK_HALF, true], [AX_R, TRACK_HALF, false], [AX_R, -TRACK_HALF, false]]) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, WHEEL_R, wz);
    wheelRig.add(pivot);
    const holder = new THREE.Group();
    if (wz < 0) holder.rotation.y = Math.PI;
    pivot.add(holder);
    const spin = new THREE.Group();
    holder.add(spin);
    add(g.tyre, pick(m.tyre), 0, 0, 0, spin);
    add(g.rim, pick(colorIdx % 2 ? m.rimDark : m.rim), 0, 0, 0, spin);
    add(g.disc, pick(m.disc), 0, 0, 0, spin, false);
    add(g.innerDark, pick(m.innerDark), 0, 0, 0, holder, false);
    if (!ghost) add(g.caliper, neonMat, 0, 0, 0, holder, false);
    wheels.push({ pivot, spin, front, sign: wz < 0 ? 1 : -1 });
  }

  // FX
  let glow = null, beam = null, shadow = null;
  const flames = [];
  if (!ghost) {
    const glowMat = new THREE.MeshBasicMaterial({ map: m.glowTex, color: scheme.neon, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    glow = add(g.glow, glowMat, 0, 0.05, 0, wheelRig, false);
    shadow = add(g.shadow, m.shadow, 0, 0.03, 0, root, false);
    beam = add(g.beam, m.beam, 0, 0.04, 0, wheelRig, false);
    const flameMat = new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    for (const sz of [-1, 1]) {
      const fl = add(g.flame, flameMat, -2.48, 0.3, sz * 0.42, model, false);
      fl.visible = false;
      flames.push(fl);
    }
  }
  return { root, bodyRig, model, wheels, tailMat, neonMat, glow, beam, shadow, flames, paint, scheme, ghost };
}

const _e = new THREE.Euler(0, 0, 0, 'YXZ');
// Sync a car mesh with simulation state. dt for visual smoothing.
export function syncCarMesh(mesh, car, dt, time) {
  const r = mesh.root;
  r.position.set(car.x, car.y, car.z);
  // pitch from grade, roll from bank
  const pitch = -Math.atan(car.grade) * Math.cos(0); // grade along track; approximate
  const align = Math.sin(car.h) * car.trackTx + Math.cos(car.h) * car.trackTz; // 1 when aligned
  _e.set(pitch * align, car.h, -car.bank * align, 'YXZ');
  r.quaternion.setFromEuler(_e);
  // body roll / pitch from forces
  const latAcc = car.yawRate * car.vF;
  const tgtRoll = Math.max(-0.07, Math.min(0.07, latAcc * 0.0022)) + (car.drifting ? car.driftDir * -0.03 : 0);
  const tgtPitch = car.braking > 0 && car.vF > 2 ? 0.025 : car.throttle > 0 && car.vF < 30 ? -0.018 : 0;
  mesh._roll = (mesh._roll || 0) + (tgtRoll - (mesh._roll || 0)) * Math.min(1, dt * 8);
  mesh._pitch = (mesh._pitch || 0) + (tgtPitch - (mesh._pitch || 0)) * Math.min(1, dt * 6);
  const kerbBuzz = car.onKerb && car.vF > 5 ? Math.sin(time * 70) * 0.012 : 0;
  mesh.bodyRig.rotation.set(mesh._pitch, 0, mesh._roll);
  mesh.bodyRig.position.y = kerbBuzz + (car.offroad ? Math.sin(time * 45) * 0.02 * Math.min(1, car.vF / 20) : 0);
  for (const w of mesh.wheels) {
    w.spin.rotation.z = car.wheelSpin * w.sign;
    if (w.front) w.pivot.rotation.y = car.drifting ? car.driftDir * 0.32 - car.steer * 0.15 : -car.steer * 0.45;
  }
  if (!mesh.ghost) {
    const brake = car.braking > 0 && car.vF > 1;
    mesh.tailMat.emissiveIntensity = brake ? 7 : 2.2;
    const boost = car.boosting;
    for (const f of mesh.flames) {
      f.visible = boost;
      if (boost) {
        f.scale.set(0.9 + Math.random() * 0.8, 1 + Math.random() * 0.4, 1 + Math.random() * 0.4);
        f.material.color.setHex(car.boostTimer > 0 ? 0xff6a2b : 0x66ccff);
      }
    }
    if (mesh.glow) mesh.glow.material.opacity = 0.45 + (boost ? 0.3 : 0) + (car.drifting ? 0.15 : 0);
  }
}
