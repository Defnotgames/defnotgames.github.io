// Procedural tank, pickup and effect models.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';

const V3 = THREE.Vector3, V2 = THREE.Vector2;
let MATS = null;
export function mats() {
  if (MATS) return MATS;
  MATS = {
    dark: new THREE.MeshStandardMaterial({ color: 0x34373b, roughness: 0.55, metalness: 0.7, map: TX.grime() }),
    steel: new THREE.MeshStandardMaterial({ color: 0xa8aeb6, roughness: 0.3, metalness: 0.95 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1d1d1e, roughness: 0.9, metalness: 0.05 }),
    light: new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffe6a0, emissiveIntensity: 2.4, roughness: 0.2 }),
    red: new THREE.MeshStandardMaterial({ color: 0x440000, emissive: 0xff2010, emissiveIntensity: 1.8 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x1d2b38, roughness: 0.08, metalness: 0.9 }),
    skin: new THREE.MeshStandardMaterial({ color: 0xd9a77e, roughness: 0.7 }),
    cloth: new THREE.MeshStandardMaterial({ color: 0x4a5236, roughness: 0.9 }),
    bore: new THREE.MeshBasicMaterial({ color: 0x050505 }),
    glow: new THREE.MeshStandardMaterial({ color: 0x220800, emissive: 0xff5a10, emissiveIntensity: 3 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc8a050, roughness: 0.3, metalness: 1 }),
  };
  return MATS;
}

// ---- geometry helpers ------------------------------------------------------------------------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new V3(), _s = new V3();
class Parts {
  constructor() { this.g = {}; }
  add(key, geo, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') g.deleteAttribute(n);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.clearGroups();
    _m.compose(_p.set(...p), _q.setFromEuler(_e.set(...r)), _s.set(...s));
    g.applyMatrix4(_m);
    (this.g[key] ||= []).push(g);
    return this;
  }
  build() {
    const out = {};
    for (const k in this.g) { out[k] = mergeGeometries(this.g[k], false); out[k].computeBoundingSphere(); }
    return out;
  }
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const rbox = (w, h, d, r = 0.035, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
const cyl = (rt, rb, h, seg = 16) => new THREE.CylinderGeometry(rt, rb, h, seg);
const PI = Math.PI, HP = Math.PI / 2;

// Extrude a side-profile shape drawn in (z, y) along X, centred.
function extrudeX(shape, width, bevel = 0.03) {
  const d = Math.max(0.01, width - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, steps: 1, curveSegments: 6 });
  g.rotateY(-HP);
  g.translate(d / 2, 0, 0);
  return g;
}
// Extrude a top-view outline (x, forward) upward, base at y=0.
function extrudeUp(points, height, bevel = 0.06, segs = 3) {
  const s = new THREE.Shape(points.map(([x, z]) => new V2(x, z)));
  const d = Math.max(0.01, height - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: segs, steps: 1 });
  g.rotateX(HP);
  g.translate(0, d + bevel, 0);
  return g;
}
function barrelGeo(len, r, brake, evac) {
  const p = [[r * 1.4, 0], [r * 1.4, 0.12], [r * 1.12, 0.17], [r, len * 0.3]];
  if (evac) p.push([r * 0.98, len * 0.46], [r * 1.38, len * 0.5], [r * 1.38, len * 0.62], [r * 0.95, len * 0.66]);
  p.push([r * 0.9, len - (brake ? 0.22 : 0.04)]);
  if (brake) p.push([r * 1.5, len - 0.21], [r * 1.5, len], [r * 0.62, len]);
  else p.push([r * 1.12, len - 0.035], [r * 1.12, len], [r * 0.62, len]);
  p.push([r * 0.62, len - 0.06]);
  const g = new THREE.LatheGeometry(p.map(([a, b]) => new V2(a, b)), 18);
  g.rotateX(HP);
  return g;
}

// Closed track belt following a rounded side profile, UV v measured in links.
function trackGeometry(L, width = 0.34, th = 0.055) {
  const pts = [[-L + 0.28, 0.035], [L - 0.3, 0.035], [L + 0.1, 0.2], [L + 0.07, 0.44], [L - 0.18, 0.54],
    [-L + 0.18, 0.54], [-L - 0.08, 0.42], [-L - 0.1, 0.2]].map(([z, y]) => new V3(0, y, z));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
  const N = 120, len = curve.getLength(), links = Math.round(len / 0.16);
  const pos = [], nor = [], uv = [];
  const P = [], Nn = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, p = curve.getPointAt(t % 1), tg = curve.getTangentAt(t % 1);
    P.push(p); Nn.push(new V3(0, -tg.z, tg.y).normalize());
  }
  const hw = width / 2;
  const quad = (a, b, c, d, na, nb, nc, nd, ua, ub, uc, ud) => {
    for (const [v, n, u] of [[a, na, ua], [b, nb, ub], [c, nc, uc], [b, nb, ub], [d, nd, ud], [c, nc, uc]]) {
      pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); uv.push(u[0], u[1]);
    }
  };
  const X = new V3(1, 0, 0), NX = new V3(-1, 0, 0);
  for (let i = 0; i < N; i++) {
    const p0 = P[i], p1 = P[i + 1], n0 = Nn[i], n1 = Nn[i + 1];
    const v0 = i / N * links, v1 = (i + 1) / N * links;
    const o = (p, x) => new V3(x, p.y, p.z);
    const inn = (p, n, x) => new V3(x, p.y - n.y * th, p.z - n.z * th);
    // outer surface
    quad(o(p0, -hw), o(p1, -hw), o(p0, hw), o(p1, hw), n0, n1, n0, n1, [0, v0], [0, v1], [1, v0], [1, v1]);
    // inner surface
    const m0 = n0.clone().negate(), m1 = n1.clone().negate();
    quad(inn(p0, n0, hw), inn(p1, n1, hw), inn(p0, n0, -hw), inn(p1, n1, -hw), m0, m1, m0, m1, [0.45, v0], [0.45, v1], [0.55, v0], [0.55, v1]);
    // sides
    quad(o(p0, hw), o(p1, hw), inn(p0, n0, hw), inn(p1, n1, hw), X, X, X, X, [0, v0], [0, v1], [0.08, v0], [0.08, v1]);
    quad(inn(p0, n0, -hw), inn(p1, n1, -hw), o(p0, -hw), o(p1, -hw), NX, NX, NX, NX, [0, v0], [0, v1], [0.08, v0], [0.08, v1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

// ---- tank definitions ------------------------------------------------------------------------
export const KINDS = {
  player:   { L: 1.05, W: 0.8,  H: 0.82, wheels: 5, wr: 0.2,  turret: 'cast',    ts: 1.0,  bLen: 1.6,  bR: 0.075, brake: true,  evac: true,  crew: true,  ant: 1, drums: true,  scale: 1.0 },
  standard: { L: 1.05, W: 0.8,  H: 0.82, wheels: 5, wr: 0.2,  turret: 'cast',    ts: 1.0,  bLen: 1.5,  bR: 0.072, brake: false, evac: true,  crew: false, ant: 1, drums: true,  scale: 1.0 },
  scout:    { L: 0.9,  W: 0.66, H: 0.7,  wheels: 4, wr: 0.19, turret: 'dome',    ts: 0.85, bLen: 1.35, bR: 0.05,  brake: false, evac: false, crew: false, ant: 2, cans: true,   scale: 0.92 },
  heavy:    { L: 1.28, W: 0.96, H: 0.92, wheels: 6, wr: 0.21, turret: 'box',     ts: 1.2,  bLen: 1.8,  bR: 0.1,   brake: true,  evac: true,  crew: false, ant: 1, skirt: true,  scale: 1.04 },
  rapid:    { L: 1.0,  W: 0.78, H: 0.8,  wheels: 5, wr: 0.2,  turret: 'gatling', ts: 0.92, bLen: 1.25, bR: 0.03,  brake: false, evac: false, crew: false, ant: 1, skirt: false, scale: 1.0 },
  boss:     { L: 1.45, W: 1.12, H: 1.0,  wheels: 7, wr: 0.22, turret: 'boss',    ts: 1.3,  bLen: 2.0,  bR: 0.1,   brake: true,  evac: true,  crew: false, ant: 2, skirt: true,  glow: true, scale: 1.45 },
};

const templates = {};
function template(kind) {
  if (templates[kind]) return templates[kind];
  const P = KINDS[kind];
  const { L, W, H } = P;
  const hull = new Parts(), tur = new Parts(), gun = new Parts(), spin = new Parts();
  const tx = W - 0.17;

  // lower hull between the tracks
  const ls = new THREE.Shape();
  ls.moveTo(-L + 0.04, 0.17); ls.lineTo(L - 0.34, 0.17); ls.lineTo(L + 0.02, 0.58); ls.lineTo(-L - 0.02, 0.58); ls.closePath();
  hull.add('body', extrudeX(ls, 2 * (W - 0.34), 0.02));
  // upper hull with sloped glacis
  const gA = [L + 0.14, 0.56], gB = [L - 0.32, H];
  const us = new THREE.Shape();
  us.moveTo(-L - 0.02, 0.56); us.lineTo(gA[0], gA[1]); us.lineTo(gB[0], gB[1]); us.lineTo(-L + 0.22, H); us.lineTo(-L - 0.05, H - 0.15); us.closePath();
  hull.add('body', extrudeX(us, 2 * W - 0.02, 0.035));
  const gTheta = Math.atan2(gB[1] - gA[1], gA[0] - gB[0]);
  const gMid = [(gA[0] + gB[0]) / 2, (gA[1] + gB[1]) / 2];
  const gN = [Math.sin(gTheta), Math.cos(gTheta)]; // (z, y)
  // driver hatch + periscopes on glacis
  hull.add('body', cyl(0.13, 0.14, 0.04, 18), [-0.22 * W, gMid[1] + gN[1] * 0.04, gMid[0] + gN[0] * 0.04 - 0.06], [gTheta, 0, 0]);
  hull.add('glass', box(0.1, 0.05, 0.03), [-0.22 * W, gB[1] + 0.025, gB[0] - 0.01], [0, 0, 0]);
  hull.add('glass', box(0.1, 0.05, 0.03), [-0.22 * W + 0.13, gB[1] + 0.025, gB[0] - 0.01]);
  // headlights
  for (const sx of [-1, 1]) {
    hull.add('dark', cyl(0.07, 0.07, 0.12, 14), [sx * (W - 0.16), 0.66, L + 0.0], [HP, 0, 0]);
    hull.add('light', cyl(0.055, 0.055, 0.02, 14), [sx * (W - 0.16), 0.66, L + 0.065], [HP, 0, 0]);
    hull.add('dark', new THREE.TorusGeometry(0.055, 0.016, 6, 10), [sx * 0.32, 0.38, L + 0.04], [0, HP, 0]);
    // tail lights + exhausts
    hull.add('red', box(0.09, 0.05, 0.03), [sx * (W - 0.12), H - 0.2, -L - 0.065]);
    hull.add('dark', cyl(0.055, 0.06, 0.24, 12), [sx * (W - 0.42), H - 0.12, -L - 0.12], [HP + 0.25, 0, 0]);
    hull.add('bore', cyl(0.035, 0.035, 0.02, 10), [sx * (W - 0.42), H - 0.09, -L - 0.24], [HP + 0.25, 0, 0]);
    // mudflaps
    hull.add('rubber', box(0.3, 0.16, 0.025), [sx * tx, 0.47, -L - 0.08]);
    // stowage bins on the deck edges
    hull.add('body', rbox(0.22, 0.15, 0.62, 0.03), [sx * (W - 0.15), H + 0.075, -L + 0.62]);
    hull.add('dark', box(0.23, 0.02, 0.02), [sx * (W - 0.15), H + 0.1, -L + 0.4]);
    hull.add('dark', box(0.23, 0.02, 0.02), [sx * (W - 0.15), H + 0.1, -L + 0.84]);
  }
  // engine grille
  for (let i = 0; i < 6; i++) hull.add('dark', box(2 * W - 0.75, 0.025, 0.045), [0, H + 0.012, -L + 0.28 + i * 0.09]);
  hull.add('dark', rbox(2 * W - 0.7, 0.03, 0.62, 0.01), [0, H + 0.002, -L + 0.5]);
  if (P.drums) for (const sx of [-1, 1]) {
    hull.add('dark', cyl(0.13, 0.13, 0.36, 16), [sx * 0.22, H - 0.04, -L - 0.17], [0, 0, HP]);
    hull.add('steel', cyl(0.135, 0.135, 0.03, 16), [sx * 0.22 + 0.1 * sx, H - 0.04, -L - 0.17], [0, 0, HP]);
  }
  if (P.cans) for (const sx of [-1, 1]) {
    hull.add('cloth', rbox(0.1, 0.24, 0.17, 0.02), [sx * (W - 0.05), H - 0.03, -L + 0.2]);
  }
  if (kind === 'heavy' || kind === 'boss') { // spare track links on glacis
    for (let i = 0; i < 4; i++) hull.add('dark', box(0.6, 0.03, 0.1), [0.25 * W, gMid[1] + gN[1] * 0.03 + (i - 1.5) * 0.04, gMid[0] + gN[0] * 0.03 - (i - 1.5) * 0.08], [gTheta, 0, 0]);
  }
  if (P.skirt) for (const sx of [-1, 1]) {
    const n = 4, seg = (2 * L) / n;
    for (let i = 0; i < n; i++) {
      const z = -L + seg * (i + 0.5);
      hull.add('body', rbox(0.06, 0.32, seg - 0.04, 0.02), [sx * (W + 0.03), 0.38, z]);
      for (const dz of [-seg / 3, seg / 3]) hull.add('steel', cyl(0.025, 0.025, 0.02, 8), [sx * (W + 0.065), 0.47, z + dz], [0, 0, HP]);
    }
  }
  if (P.glow) for (const sx of [-1, 1]) {
    for (let i = 0; i < 4; i++) hull.add('glow', box(0.04, 0.05, 0.22), [sx * (W - 0.02), H - 0.18, -L + 0.4 + i * 0.3]);
    hull.add('dark', new THREE.ConeGeometry(0.07, 0.3, 8), [sx * 0.45, 0.45, L + 0.2], [HP, 0, 0]);
    hull.add('dark', new THREE.ConeGeometry(0.07, 0.3, 8), [sx * 0.15, 0.4, L + 0.22], [HP, 0, 0]);
  }

  // running gear (static, the belt scrolls)
  const wr = P.wr;
  for (const sx of [-1, 1]) {
    for (let i = 0; i < P.wheels; i++) {
      const z = -L + 0.32 + i * ((2 * L - 0.66) / (P.wheels - 1));
      hull.add('rubber', cyl(wr, wr, 0.24, 20), [sx * tx, wr + 0.04, z], [0, 0, HP]);
      hull.add('steel', cyl(wr * 0.62, wr * 0.62, 0.26, 16), [sx * tx, wr + 0.04, z], [0, 0, HP]);
      hull.add('dark', cyl(wr * 0.22, wr * 0.22, 0.29, 8), [sx * tx, wr + 0.04, z], [0, 0, HP]);
    }
    hull.add('dark', cyl(0.18, 0.18, 0.28, 12), [sx * tx, 0.33, L - 0.02], [0, 0, HP]);
    hull.add('steel', cyl(0.08, 0.08, 0.31, 8), [sx * tx, 0.33, L - 0.02], [0, 0, HP]);
    hull.add('dark', cyl(0.15, 0.15, 0.26, 12), [sx * tx, 0.3, -L - 0.02], [0, 0, HP]);
    for (const z of [-L * 0.4, L * 0.35]) hull.add('steel', cyl(0.05, 0.05, 0.2, 8), [sx * tx, 0.44, z], [0, 0, HP]);
  }

  // ---- turret ---------------------------------------------------------------------------------
  const ts = P.ts;
  const S = (pts) => pts.map(([x, z]) => [x * ts, z * ts]);
  let tTop = 0.44 * ts, gunPos = [0, 0.22 * ts, 0.66 * ts], antPos = [[0.38 * ts, tTop, -0.6 * ts]], decal = { x: 0.66 * ts, y: 0.22 * ts, z: -0.1 * ts, w: 0.36 };
  let muzzles = [[0, 0, P.bLen + 0.05]];
  tur.add('dark', cyl(0.52 * ts, 0.56 * ts, 0.08, 24), [0, 0.02, 0]);
  if (P.turret === 'cast' || P.turret === 'gatling') {
    tur.add('body', extrudeUp(S([[0.3, 0.62], [0.55, 0.25], [0.58, -0.35], [0.42, -0.72], [-0.42, -0.72], [-0.58, -0.35], [-0.55, 0.25], [-0.3, 0.62]]), 0.42 * ts, 0.09, 3));
    tur.add('body', rbox(0.46 * ts, 0.3 * ts, 0.22, 0.05), [0, 0.22 * ts, 0.64 * ts]);
    // cupola with vision blocks and an open hatch
    const cx = -0.22 * ts, cz = -0.12 * ts;
    tur.add('body', cyl(0.17, 0.19, 0.13, 20), [cx, tTop + 0.06, cz]);
    for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; tur.add('glass', box(0.06, 0.045, 0.03), [cx + Math.sin(a) * 0.18, tTop + 0.08, cz + Math.cos(a) * 0.18], [0, a, 0]); }
    tur.add('dark', cyl(0.16, 0.16, 0.035, 20), [cx, tTop + 0.2, cz - 0.2], [-1.25, 0, 0]);
    if (P.crew) {
      tur.add('skin', new THREE.SphereGeometry(0.085, 14, 10), [cx, tTop + 0.2, cz]);
      tur.add('cloth', new THREE.SphereGeometry(0.1, 14, 8, 0, PI * 2, 0, HP), [cx, tTop + 0.23, cz]);
      tur.add('cloth', cyl(0.12, 0.14, 0.1, 12), [cx, tTop + 0.12, cz]);
    }
    tur.add('dark', cyl(0.14, 0.14, 0.03, 18), [0.24 * ts, tTop + 0.015, -0.18 * ts]);
    // smoke launchers
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++)
      tur.add('dark', cyl(0.035, 0.035, 0.15, 8), [sx * 0.53 * ts, 0.32 * ts, (0.18 - i * 0.09) * ts], [-0.9, 0, sx * -0.5]);
    // bustle rack
    tur.add('dark', rbox(0.95 * ts, 0.04, 0.3, 0.01), [0, 0.12 * ts, -0.86 * ts]);
    tur.add('cloth', rbox(0.8 * ts, 0.16, 0.22, 0.06), [0, 0.22 * ts, -0.84 * ts]);
    for (const sx of [-0.45, 0, 0.45]) tur.add('dark', box(0.02, 0.18, 0.02), [sx * ts, 0.2 * ts, -0.99 * ts]);
    if (P.turret === 'gatling') {
      for (const sx of [-1, 1]) {
        tur.add('dark', cyl(0.17, 0.17, 0.22, 18), [sx * 0.66 * ts, 0.22 * ts, -0.12 * ts], [0, 0, HP]);
        tur.add('brass', cyl(0.12, 0.12, 0.24, 18), [sx * 0.66 * ts, 0.22 * ts, -0.12 * ts], [0, 0, HP]);
      }
      decal = null;
    }
  } else if (P.turret === 'dome') {
    const prof = [[0.0, 0.4], [0.2, 0.39], [0.34, 0.34], [0.43, 0.24], [0.47, 0.1], [0.46, 0]].map(([r, y]) => new V2(r * ts, y * ts));
    tur.add('body', new THREE.LatheGeometry(prof.reverse(), 28));
    tur.add('body', cyl(0.1, 0.12, 0.22, 14), [0, 0.18 * ts, 0.42 * ts], [HP, 0, 0]);
    tur.add('dark', cyl(0.12, 0.12, 0.03, 16), [-0.12, 0.38 * ts, -0.05]);
    tur.add('dark', cyl(0.08, 0.08, 0.14, 12), [0.36 * ts, 0.3 * ts, 0.15], [HP, 0, 0]);
    tur.add('light', cyl(0.065, 0.065, 0.02, 12), [0.36 * ts, 0.3 * ts, 0.225], [HP, 0, 0]);
    tTop = 0.38 * ts; gunPos = [0, 0.18 * ts, 0.48 * ts];
    antPos = [[0.25, tTop - 0.05, -0.3], [-0.25, tTop - 0.05, -0.3]];
    decal = { x: 0.43 * ts, y: 0.12 * ts, z: -0.1, w: 0.26, rotZ: 0 };
  } else if (P.turret === 'box') {
    tur.add('body', extrudeUp(S([[0.22, 0.82], [0.62, 0.42], [0.66, -0.4], [0.52, -0.82], [-0.52, -0.82], [-0.66, -0.4], [-0.62, 0.42], [-0.22, 0.82]]), 0.36 * ts, 0.03, 1));
    tur.add('body', extrudeUp(S([[0.18, 0.55], [0.48, 0.3], [0.5, -0.35], [-0.5, -0.35], [-0.48, 0.3], [-0.18, 0.55]]), 0.08, 0.02, 1), [0, 0.36 * ts, 0]);
    tTop = 0.44 * ts;
    for (const sx of [-1, 1]) {
      tur.add('body', rbox(0.07, 0.3 * ts, 0.7 * ts, 0.02), [sx * 0.72 * ts, 0.2 * ts, 0.02 * ts], [0, sx * 0.08, 0]);
      for (let i = 0; i < 3; i++) tur.add('steel', cyl(0.025, 0.025, 0.02, 8), [sx * 0.765 * ts, 0.26 * ts, (-0.2 + i * 0.2) * ts], [0, 0, HP]);
    }
    tur.add('body', rbox(0.6 * ts, 0.34 * ts, 0.28, 0.04), [0, 0.2 * ts, 0.84 * ts]);
    tur.add('dark', cyl(0.2, 0.22, 0.14, 18), [-0.25 * ts, tTop + 0.07, -0.25 * ts]);
    tur.add('dark', cyl(0.025, 0.025, 0.5, 8), [-0.25 * ts, tTop + 0.2, -0.0], [HP, 0, 0]);
    tur.add('dark', box(0.08, 0.1, 0.18), [-0.25 * ts, tTop + 0.18, -0.25 * ts]);
    gunPos = [0, 0.2 * ts, 0.92 * ts];
    antPos = [[0.45 * ts, tTop, -0.65 * ts]];
    decal = { x: 0.77 * ts, y: 0.2 * ts, z: 0.0, w: 0.4, rotY: 0.08 };
  } else if (P.turret === 'boss') {
    tur.add('body', extrudeUp(S([[0.45, 0.95], [0.88, 0.5], [0.95, -0.5], [0.7, -0.95], [-0.7, -0.95], [-0.95, -0.5], [-0.88, 0.5], [-0.45, 0.95]]), 0.4 * ts, 0.04, 1));
    tur.add('dark', extrudeUp(S([[0.3, 0.6], [0.6, 0.3], [0.6, -0.5], [-0.6, -0.5], [-0.6, 0.3], [-0.3, 0.6]]), 0.1, 0.02, 1), [0, 0.4 * ts, 0]);
    tTop = 0.5 * ts;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) tur.add('glow', box(0.03, 0.05, 0.3), [sx * 0.97 * ts, (0.12 + i * 0.09) * ts, -0.1 * ts]);
      tur.add('body', rbox(0.32, 0.26, 0.5, 0.05), [sx * 1.08 * ts, 0.3 * ts, 0.15 * ts]);
      tur.add('dark', cyl(0.035, 0.035, 0.5, 10), [sx * 1.08 * ts, 0.3 * ts, 0.15 * ts + 0.45], [HP, 0, 0]);
      tur.add('dark', new THREE.ConeGeometry(0.06, 0.25, 8), [sx * 0.6 * ts, 0.25 * ts, 1.0 * ts], [HP, 0, 0]);
    }
    tur.add('body', rbox(0.95 * ts, 0.36 * ts, 0.3, 0.05), [0, 0.22 * ts, 0.95 * ts]);
    // radar mast
    tur.add('dark', cyl(0.03, 0.04, 0.45, 8), [0.4 * ts, tTop + 0.22, -0.55 * ts]);
    const dish = new THREE.LatheGeometry([[0.02, 0], [0.12, 0.03], [0.24, 0.1], [0.26, 0.12]].map(([a, b]) => new V2(a, b)), 20);
    tur.add('steel', dish, [0.4 * ts, tTop + 0.48, -0.55 * ts], [1.1, 0.4, 0]);
    tur.add('glow', box(0.5, 0.03, 0.04), [0, tTop + 0.02, -0.9 * ts]);
    gunPos = [0, 0.22 * ts, 1.05 * ts];
    antPos = [[-0.6 * ts, tTop, -0.7 * ts], [-0.75 * ts, tTop, -0.6 * ts]];
    muzzles = [[-0.26, 0, P.bLen + 0.05], [0.26, 0, P.bLen + 0.05]];
    decal = { x: 0.96 * ts, y: 0.25 * ts, z: 0.45, w: 0.5 };
  }

  // ---- gun ------------------------------------------------------------------------------------
  if (P.turret === 'gatling') {
    gun.add('body', cyl(0.15, 0.17, 0.34, 18), [0, 0, 0.12], [HP, 0, 0]);
    gun.add('dark', cyl(0.12, 0.12, 0.05, 18), [0, 0, 0.32], [HP, 0, 0]);
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = i / n * PI * 2;
      spin.add('dark', cyl(0.028, 0.03, P.bLen - 0.2, 10), [Math.cos(a) * 0.075, Math.sin(a) * 0.075, 0.2 + (P.bLen - 0.2) / 2], [HP, 0, 0]);
      spin.add('bore', cyl(0.016, 0.016, 0.01, 6), [Math.cos(a) * 0.075, Math.sin(a) * 0.075, P.bLen + 0.001], [HP, 0, 0]);
    }
    spin.add('steel', cyl(0.12, 0.12, 0.05, 16), [0, 0, P.bLen * 0.55], [HP, 0, 0]);
    spin.add('steel', cyl(0.12, 0.12, 0.05, 16), [0, 0, P.bLen - 0.08], [HP, 0, 0]);
  } else {
    for (const m of muzzles) {
      gun.add('dark', barrelGeo(P.bLen, P.bR, P.brake, P.evac), [m[0], 0, 0]);
      gun.add('bore', cyl(P.bR * 0.6, P.bR * 0.6, 0.01, 12), [m[0], 0, P.bLen - 0.012], [HP, 0, 0]);
    }
    gun.add('body', cyl(0.14 * P.ts, 0.14 * P.ts, 0.26, 16), [0, 0, 0.02], [HP, 0, 0]);
  }

  const tpl = {
    P, tx, hull: hull.build(), tur: tur.build(), gun: gun.build(), spin: Object.keys(spin.g).length ? spin.build() : null,
    track: trackGeometry(L), gunPos, muzzles, antPos, tTop, decal,
  };
  templates[kind] = tpl;
  return tpl;
}

const antGeo = new THREE.CylinderGeometry(0.006, 0.012, 1.15, 5); antGeo.translate(0, 0.575, 0);
const antTipGeo = new THREE.SphereGeometry(0.022, 8, 6);
const flagGeo = new THREE.PlaneGeometry(0.22, 0.13); flagGeo.translate(0.11, 0, 0);
const decalGeo = new THREE.PlaneGeometry(1, 0.5);

function meshesFrom(geos, bodyMat, parent, cast = true) {
  const M = mats();
  for (const k in geos) {
    const m = new THREE.Mesh(geos[k], k === 'body' ? bodyMat : M[k]);
    m.castShadow = cast && k !== 'light' && k !== 'bore' && k !== 'red' && k !== 'glass';
    m.receiveShadow = true;
    parent.add(m);
  }
}

// Build a fully assembled tank instance.
export function createTank(kind, color, label = '', opts = {}) {
  const tpl = template(kind), P = tpl.P;
  const owned = [];
  const own = (mat) => { owned.push(mat); return mat; };
  const bodyMat = new THREE.MeshStandardMaterial({ color, map: TX.grime(), roughness: 0.55, metalness: 0.22, emissive: 0x000000 });
  const treadMats = [0, 1].map(() => {
    const t = TX.tread().clone(); t.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map: t, color: 0xa0a0a0, roughness: 0.75, metalness: 0.55, side: THREE.DoubleSide });
  });
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  meshesFrom(tpl.hull, bodyMat, body);
  const tracks = [-1, 1].map((sx, i) => {
    const m = new THREE.Mesh(tpl.track, treadMats[i]); m.position.x = sx * tpl.tx; m.castShadow = true; m.receiveShadow = true; body.add(m); return m;
  });
  const turret = new THREE.Group(); turret.position.set(0, P.H, 0.02); body.add(turret);
  meshesFrom(tpl.tur, bodyMat, turret);
  const gunPivot = new THREE.Group(); gunPivot.position.set(...tpl.gunPos); turret.add(gunPivot);
  const recoil = new THREE.Group(); gunPivot.add(recoil);
  meshesFrom(tpl.gun, bodyMat, recoil);
  let spinner = null;
  if (tpl.spin) { spinner = new THREE.Group(); recoil.add(spinner); meshesFrom(tpl.spin, bodyMat, spinner); }
  const muzzles = tpl.muzzles.map(([x, y, z]) => { const o = new THREE.Object3D(); o.position.set(x, y, z); recoil.add(o); return o; });
  const antennas = tpl.antPos.map((p, i) => {
    const piv = new THREE.Group(); piv.position.set(...p); turret.add(piv);
    const a = new THREE.Mesh(antGeo, mats().dark); piv.add(a);
    const tip = new THREE.Mesh(antTipGeo, mats().dark); tip.position.y = 1.15; piv.add(tip);
    if (i === 0 && opts.flag) {
      const f = new THREE.Mesh(flagGeo, own(new THREE.MeshStandardMaterial({ color: opts.flag, side: THREE.DoubleSide, roughness: 0.8, emissive: opts.flag, emissiveIntensity: 0.25 })));
      f.position.y = 1.0; piv.add(f); piv.userData.flag = f;
    }
    return piv;
  });
  if (label && tpl.decal) {
    const d = tpl.decal;
    const dm = own(new THREE.MeshStandardMaterial({ map: TX.numberDecal(label, opts.decalColor || '#efeee2'), transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(decalGeo, dm);
      m.scale.setScalar(d.w);
      m.position.set(sx * (d.x + 0.004), d.y, d.z);
      m.rotation.y = sx * HP + (d.rotY || 0) * sx;
      turret.add(m);
    }
  }
  root.scale.setScalar(P.scale);
  return { root, body, turret, gunPivot, recoil, spinner, muzzles, antennas, tracks, treadMats, bodyMat, P, kind, owned };
}

export function disposeTank(t) {
  t.bodyMat.dispose();
  for (const m of t.treadMats) { m.map.dispose(); m.dispose(); }
  for (const m of t.owned) m.dispose();
}

// ---- pickups ---------------------------------------------------------------------------------
export const PICKUP_COLORS = { repair: 0x39ff7a, rapid: 0xffd23a, ap: 0xff4a3a, speed: 0x3ad8ff };
const pickupCache = {};
function pickupParts(type) {
  if (pickupCache[type]) return pickupCache[type];
  const icon = new Parts();
  if (type === 'repair') {
    icon.add('icon', rbox(0.52, 0.17, 0.17, 0.05)); icon.add('icon', rbox(0.17, 0.52, 0.17, 0.05));
  } else if (type === 'rapid') {
    const s = new THREE.Shape([[0.05, 0.32], [-0.2, -0.02], [-0.02, -0.02], [-0.08, -0.32], [0.2, 0.06], [0.02, 0.06], [0.12, 0.32]].map(([x, y]) => new V2(x, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 });
    g.translate(0, 0, -0.04); icon.add('icon', g);
  } else if (type === 'ap') {
    icon.add('brass', cyl(0.09, 0.09, 0.34, 16), [0, -0.08, 0]);
    icon.add('icon', new THREE.LatheGeometry([[0.0, 0.25], [0.04, 0.22], [0.08, 0.14], [0.09, 0.0]].map(([a, b]) => new V2(a, b)), 16), [0, 0.08, 0]);
    icon.add('dark', cyl(0.1, 0.1, 0.03, 16), [0, -0.25, 0]);
  } else if (type === 'speed') {
    const s = new THREE.Shape([[-0.22, -0.05], [0, 0.17], [0.22, -0.05], [0.22, -0.17], [0, 0.05], [-0.22, -0.17]].map(([x, y]) => new V2(x, y)));
    for (const dy of [-0.1, 0.12]) { const g = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 }); g.translate(0, dy, -0.04); icon.add('icon', g); }
  }
  const base = new Parts();
  base.add('dark', cyl(0.62, 0.7, 0.1, 6), [0, 0.05, 0]);
  base.add('steel', cyl(0.5, 0.5, 0.11, 6), [0, 0.06, 0]);
  pickupCache[type] = { icon: icon.build(), base: base.build() };
  return pickupCache[type];
}
const beamGeo = new THREE.CylinderGeometry(0.45, 0.55, 2.4, 20, 1, true); beamGeo.translate(0, 1.2, 0);
const ringGeo = new THREE.TorusGeometry(0.6, 0.035, 8, 6); ringGeo.rotateX(HP);
const pickupMats = {};
export function createPickup(type) {
  const col = PICKUP_COLORS[type];
  if (!pickupMats[type]) pickupMats[type] = {
    icon: new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.2 }),
    beam: new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  };
  const pm = pickupMats[type], M = mats();
  const parts = pickupParts(type);
  const g = new THREE.Group();
  for (const k in parts.base) { const m = new THREE.Mesh(parts.base[k], M[k]); m.receiveShadow = true; g.add(m); }
  const ring = new THREE.Mesh(ringGeo, pm.icon); ring.position.y = 0.12; g.add(ring);
  const icon = new THREE.Group(); icon.position.y = 0.9; g.add(icon);
  for (const k in parts.icon) { const m = new THREE.Mesh(parts.icon[k], k === 'icon' ? pm.icon : M[k]); m.castShadow = true; icon.add(m); }
  const beam = new THREE.Mesh(beamGeo, pm.beam); g.add(beam);
  g.userData = { icon, beam, ring };
  return g;
}

// ---- shield bubble ---------------------------------------------------------------------------
export function shieldMaterial(color = 0x4fd8ff) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, opacity: { value: 1 }, time: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 color; uniform float opacity; uniform float time; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ float f = pow(1.0-abs(dot(vN,vV)), 2.2);
        float bands = smoothstep(0.85,1.0, sin(vP.y*14.0 - time*6.0)*0.5+0.5)*0.35;
        gl_FragColor = vec4(color*(f*1.5+0.06+bands*f)*opacity, 1.0); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
}
export const shieldGeo = new THREE.SphereGeometry(1.55, 32, 18);

// ---- shells ----------------------------------------------------------------------------------
export const shellCoreGeo = new THREE.SphereGeometry(0.1, 10, 8);
export const shellGlowGeo = new THREE.SphereGeometry(0.22, 10, 8);
