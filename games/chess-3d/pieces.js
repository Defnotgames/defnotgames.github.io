// Grandmaster 3D — procedural Staunton chess pieces.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Clay } from '../shared/sculpt.js';

const SEG = 56;

// Chaikin-smoothed profile. pts: [r, y, sharp?]; sharp points are kept as hard corners.
function smoothProfile(pts, iters = 3) {
  let p = pts.map(([r, y, s], i) => ({ r, y, s: !!s || i === 0 || i === pts.length - 1 }));
  for (let k = 0; k < iters; k++) {
    const out = [];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      if (a.s) out.push(a);
      out.push({ r: a.r * 0.75 + b.r * 0.25, y: a.y * 0.75 + b.y * 0.25, s: false });
      out.push({ r: a.r * 0.25 + b.r * 0.75, y: a.y * 0.25 + b.y * 0.75, s: false });
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p.map(q => new THREE.Vector2(Math.max(0, q.r), q.y));
}

function arc(cx, cy, rad, a0, a1, n = 14) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = THREE.MathUtils.degToRad(a0 + (a1 - a0) * (i / n));
    out.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
  }
  return out;
}

function lathe(points) {
  const g = new THREE.LatheGeometry(points, SEG);
  g.computeVertexNormals();
  return g;
}

// Shared Staunton foot: wide rounded base, cove, and a bead.
function foot(R, h = 1) {
  return [
    [0, 0, 1], [R, 0, 1], [R, 0.035 * h], [R * 1.0, 0.055 * h], [R * 0.95, 0.075 * h],
    [R * 0.84, 0.088 * h], [R * 0.8, 0.105 * h], [R * 0.84, 0.122 * h], [R * 0.86, 0.14 * h],
    [R * 0.8, 0.158 * h], [R * 0.66, 0.172 * h],
  ];
}

function prep(g) {
  const ng = g.index ? g.toNonIndexed() : g;
  // keep only the attributes every part has
  for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv'].includes(k)) ng.deleteAttribute(k);
  if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
  return ng;
}
function merge(parts) { const g = mergeGeometries(parts.map(prep)); g.computeBoundingBox(); g.computeBoundingSphere(); return g; }

// ---------- pieces ----------
function pawnGeo() {
  const pts = [
    ...foot(0.29),
    [0.15, 0.2], [0.125, 0.27], [0.105, 0.35], [0.1, 0.39],
    [0.165, 0.405, 1], [0.175, 0.42], [0.165, 0.436, 1], [0.1, 0.45], [0.085, 0.47],
    ...arc(0, 0.59, 0.145, -58, 90, 16).slice(0),
  ];
  pts[pts.length - 1] = [0, pts[pts.length - 1][1], 1];
  return merge([lathe(smoothProfile(pts))]);
}

function rookGeo() {
  const pts = [
    ...foot(0.33),
    [0.2, 0.2], [0.185, 0.3], [0.175, 0.45], [0.18, 0.56], [0.2, 0.6],
    [0.235, 0.615, 1], [0.24, 0.635], [0.225, 0.65, 1], [0.205, 0.665], [0.215, 0.7], [0.235, 0.72, 1],
    [0.235, 0.83, 1], [0.165, 0.83, 1], [0.165, 0.78, 1], [0, 0.78, 1],
  ];
  const body = lathe(smoothProfile(pts, 2));
  // crenellated crown: 5 merlons as extruded ring sectors
  const parts = [body];
  const n = 5, gap = 0.36; // radians of gap
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2 + gap / 2, a1 = ((i + 1) / n) * Math.PI * 2 - gap / 2;
    const sh = new THREE.Shape();
    const ro = 0.235, ri = 0.165;
    sh.moveTo(Math.cos(a0) * ro, Math.sin(a0) * ro);
    sh.absarc(0, 0, ro, a0, a1, false);
    sh.lineTo(Math.cos(a1) * ri, Math.sin(a1) * ri);
    sh.absarc(0, 0, ri, a1, a0, true);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 2, curveSegments: 10 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0.83 - 0.004, 0);
    parts.push(g);
  }
  return merge(parts);
}

function bishopGeo() {
  const pts = [
    ...foot(0.31),
    [0.16, 0.2], [0.125, 0.3], [0.1, 0.42], [0.09, 0.55], [0.095, 0.6],
    [0.17, 0.615, 1], [0.18, 0.632], [0.17, 0.648, 1], [0.1, 0.66], [0.135, 0.675, 1], [0.14, 0.69], [0.1, 0.705, 1],
    [0.11, 0.73], [0.15, 0.79], [0.165, 0.85], [0.155, 0.91], [0.12, 0.97], [0.065, 1.02], [0.035, 1.04],
    [0.03, 1.05], ...arc(0, 1.09, 0.045, -50, 90, 10),
  ];
  pts[pts.length - 1] = [0, pts[pts.length - 1][1], 1];
  return merge([lathe(smoothProfile(pts, 2))]);
}

function queenGeo() {
  const pts = [
    ...foot(0.34),
    [0.18, 0.2], [0.15, 0.3], [0.12, 0.45], [0.1, 0.62], [0.1, 0.72],
    [0.18, 0.74, 1], [0.19, 0.76], [0.18, 0.78, 1], [0.11, 0.795], [0.155, 0.81, 1], [0.16, 0.83], [0.12, 0.845, 1],
    [0.13, 0.9], [0.17, 0.98], [0.215, 1.06], [0.225, 1.08, 1], [0.2, 1.085], [0.13, 1.07], [0.11, 1.1],
    [0.075, 1.14], ...arc(0, 1.2, 0.06, -60, 90, 10),
  ];
  pts[pts.length - 1] = [0, pts[pts.length - 1][1], 1];
  const parts = [lathe(smoothProfile(pts, 2))];
  // coronet: 9 small balls around the rim
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const s = new THREE.SphereGeometry(0.03, 12, 8);
    s.translate(Math.cos(a) * 0.205, 1.1, Math.sin(a) * 0.205);
    parts.push(s);
  }
  return merge(parts);
}

function kingGeo() {
  const pts = [
    ...foot(0.35),
    [0.19, 0.2], [0.16, 0.32], [0.13, 0.5], [0.11, 0.66], [0.11, 0.78],
    [0.19, 0.8, 1], [0.2, 0.82], [0.19, 0.84, 1], [0.12, 0.855], [0.165, 0.87, 1], [0.17, 0.89], [0.13, 0.905, 1],
    [0.14, 0.96], [0.18, 1.04], [0.2, 1.12], [0.2, 1.14, 1], [0.13, 1.16], [0.1, 1.19, 1], [0.05, 1.2], [0, 1.2, 1],
  ];
  const parts = [lathe(smoothProfile(pts, 2))];
  // cross
  const cs = new THREE.Shape();
  const w = 0.035, arm = 0.1, top = 0.22, armY = 0.13;
  cs.moveTo(-w, 0); cs.lineTo(w, 0); cs.lineTo(w, armY - w); cs.lineTo(arm, armY - w); cs.lineTo(arm, armY + w);
  cs.lineTo(w, armY + w); cs.lineTo(w, top); cs.lineTo(-w, top); cs.lineTo(-w, armY + w); cs.lineTo(-arm, armY + w);
  cs.lineTo(-arm, armY - w); cs.lineTo(-w, armY - w); cs.closePath();
  const cross = new THREE.ExtrudeGeometry(cs, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 3 });
  cross.translate(0, 1.19, -0.02);
  parts.push(cross);
  return merge(parts);
}

function knightGeo() {
  const pts = [
    ...foot(0.33),
    [0.24, 0.19], [0.25, 0.21, 1], [0.235, 0.23], [0, 0.23, 1],
  ];
  const base = lathe(smoothProfile(pts, 2));

  // The horse is sculpted as one blended form (faces +x), then sits on the turned base.
  const c = new Clay(), flat = [1, 1, 0.8];
  c.cone([-0.01, 0.26, 0], [-0.075, 0.48, 0], 0.2, 0.165, 0.05, 1, flat)
    .cone([-0.075, 0.48, 0], [-0.08, 0.72, 0], 0.165, 0.128, 0.08, 1, flat)
    .cone([-0.08, 0.72, 0], [0.0, 0.92, 0], 0.128, 0.098, 0.08, 1, flat)
    .ball([0.075, 0.4, 0], [0.145, 0.16, 0.135], 0.08)              // chest
    .cone([0.03, 0.915, 0], [0.2, 0.78, 0], 0.098, 0.07, 0.06, 1, [1, 1, 0.92]) // skull to bridge
    .cone([0.2, 0.78, 0], [0.325, 0.665, 0], 0.068, 0.056, 0.05)     // bridge to muzzle
    .ball([0.325, 0.66, 0], [0.07, 0.062, 0.068], 0.04)              // nose
    .ball([0.285, 0.6, 0], [0.056, 0.036, 0.046], 0.035);            // chin
  c.pair(2, (s, m) => {
    c.ball(m([0.1, 0.795, 0.05]), [0.1, 0.092, 0.058], 0.045)        // cheek
      .cone(m([0.1, 0.92, 0.07]), m([0.185, 0.865, 0.066]), 0.02, 0.015, 0.03) // brow
      .cone(m([0.2, 0.8, 0.055]), m([0.3, 0.71, 0.048]), 0.016, 0.012, 0.03)   // facial crest
      .ball(m([0.15, 0.868, 0.095]), [0.034, 0.024, 0.022], 0.02, -1)  // eye socket
      .ball(m([0.148, 0.866, 0.077]), [0.024, 0.02, 0.017], 0.004)     // eyeball
      .ball(m([0.355, 0.682, 0.055]), [0.018, 0.013, 0.02], 0.014, -1) // nostril
      .cone(m([0.36, 0.622, 0.062]), m([0.245, 0.655, 0.075]), 0.008, 0.01, 0.012, -1) // mouth
      .cone(m([-0.005, 0.99, 0.05]), m([0.012, 1.1, 0.062]), 0.034, 0.009, 0.025) // ear
      .cone(m([0.026, 1.01, 0.063]), m([0.03, 1.07, 0.07]), 0.015, 0.006, 0.01, -1);
  });
  // mane: overlapping locks sweeping back and down from the crest
  const crest = [[0.035, 1.02], [-0.045, 1.0], [-0.11, 0.94], [-0.16, 0.865], [-0.195, 0.78], [-0.215, 0.69], [-0.225, 0.6], [-0.23, 0.51], [-0.225, 0.42]];
  crest.forEach(([x, y], i) => {
    const l = 0.095 + (i % 2) * 0.02;
    c.cone([x, y, 0], [x - 0.035, y - l, 0], 0.04, 0.02, 0.014);
    c.pair(2, (s, m) => c.cone(m([x + 0.02, y - 0.01, 0.03]), m([x + 0.012, y - l * 1.25, 0.082]), 0.03, 0.009, 0.012));
  });
  c.cone([0.05, 1.0, 0], [0.14, 0.925, 0], 0.028, 0.012, 0.012);      // forelock
  c.clip((x, y) => 0.215 - y, 0.004);
  return merge([base, c.mesh([-0.36, 0.19, -0.26], [0.46, 1.16, 0.26], 0.0125, 1)]);
}

export function buildPieceGeometries() {
  return { 1: pawnGeo(), 2: knightGeo(), 3: bishopGeo(), 4: rookGeo(), 5: queenGeo(), 6: kingGeo() };
}

// Small geometries for details that use a separate (darker) material
export function buildDetailGeometries() {
  // the mitre cut: a thin dark wedge that only breaks the surface on one side of the head
  const slit = new THREE.TorusGeometry(0.158, 0.014, 6, 24, 1.5);
  slit.rotateZ(-0.75);           // centre the arc on +x
  slit.rotateX(Math.PI / 2);     // lay it around the mitre
  slit.rotateZ(0.6);             // tilt it into the classic diagonal cut
  slit.translate(0, 0.9, 0);
  return { slit };
}

function grainTexture(base, dark, light, seed = 1) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 256, 512);
  let s = seed * 9973;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = r() < 0.5 ? dark : light;
    g.globalAlpha = 0.05 + r() * 0.1;
    g.lineWidth = 0.5 + r() * 2.5;
    const x = r() * 256;
    g.beginPath(); g.moveTo(x, 0);
    for (let y = 0; y <= 512; y += 32) g.lineTo(x + Math.sin(y * 0.02 + i) * 6 + (r() - 0.5) * 3, y);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

export function buildPieceMaterials() {
  const ivory = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, map: grainTexture('#e6d6b4', '#c4aa7e', '#f5e8cc', 3), roughness: 0.32, metalness: 0,
    clearcoat: 1, clearcoatRoughness: 0.12, sheen: 0.3, sheenColor: new THREE.Color(0xfff2d8), envMapIntensity: 1.0,
  });
  const ebony = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, map: grainTexture('#2a1d16', '#120c09', '#4a3428', 7), roughness: 0.34, metalness: 0,
    clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.1,
  });
  const ivoryDetail = new THREE.MeshStandardMaterial({ color: 0x5c4630, roughness: 0.6 });
  const ebonyDetail = new THREE.MeshStandardMaterial({ color: 0x050302, roughness: 0.5 });
  const felt = new THREE.MeshStandardMaterial({ color: 0x1d4a2c, roughness: 1 });
  return { ivory, ebony, ivoryDetail, ebonyDetail, felt };
}

// Factory: create a piece object (Group) for piece code p (signed)
export class PieceFactory {
  constructor() {
    this.geo = buildPieceGeometries();
    this.detail = buildDetailGeometries();
    this.mat = buildPieceMaterials();
    this.feltGeo = new THREE.CircleGeometry(1, 40).rotateX(Math.PI / 2);
    this.pool = new Map();
  }
  create(p) {
    const key = p;
    const list = this.pool.get(key);
    if (list && list.length) { const o = list.pop(); o.visible = true; o.scale.setScalar(1); o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); return o; }
    const type = Math.abs(p), white = p > 0;
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.geo[type], white ? this.mat.ivory : this.mat.ebony);
    body.castShadow = true; body.receiveShadow = true;
    g.add(body);
    if (type === 3) {
      const slit = new THREE.Mesh(this.detail.slit, white ? this.mat.ivoryDetail : this.mat.ebonyDetail);
      slit.rotation.y = Math.PI / 4;
      g.add(slit);
    }
    const baseR = { 1: 0.29, 2: 0.33, 3: 0.31, 4: 0.33, 5: 0.34, 6: 0.35 }[type];
    const felt = new THREE.Mesh(this.feltGeo, this.mat.felt);
    felt.scale.setScalar(baseR * 0.93);
    felt.position.y = -0.001;
    felt.rotation.x = Math.PI; // face down
    g.add(felt);
    g.userData = { piece: p, type, white, body };
    if (type === 2) body.rotation.y = 0; // orientation set by the board
    return g;
  }
  release(o) {
    o.visible = false;
    if (o.parent) o.parent.remove(o);
    const k = o.userData.piece;
    if (!this.pool.has(k)) this.pool.set(k, []);
    this.pool.get(k).push(o);
  }
}
