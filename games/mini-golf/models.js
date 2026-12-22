// Putt Planet — procedural world: islands, holes, props, ocean, sky.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as TX from './textures.js';
import { normalMapFrom, worldTint } from '../shared/surface.js';
import { moverPose, BALL_R, CUP_R } from './physics.js';

const PI = Math.PI;
export const SEA_Y = -0.7;
export const SUN_DIR = new THREE.Vector3(-0.55, 0.78, 0.35).normalize();

function rnd(seed) { let s = seed * 9301 + 49297; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }

// ------------------------------------------------------------ geometry builder
class GeoBuilder {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.col = null; }
  tri(a, b, c, ua, ub, uc, n, cols, orientOnly = false) {
    // ensure winding matches desired normal n (if provided)
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (n && nx * n[0] + ny * n[1] + nz * n[2] < 0) { [b, c] = [c, b]; [ub, uc] = [uc, ub]; if (cols) cols = [cols[0], cols[2], cols[1]]; nx = -nx; ny = -ny; nz = -nz; }
    const L = Math.hypot(nx, ny, nz) || 1;
    const N = (n && !orientOnly) ? n : [nx / L, ny / L, nz / L];
    this.pos.push(...a, ...b, ...c);
    this.nrm.push(...N, ...N, ...N);
    this.uv.push(...ua, ...ub, ...uc);
    if (cols) { this.col = this.col || []; this.col.push(...cols[0], ...cols[1], ...cols[2]); }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
  get empty() { return this.pos.length === 0; }
}

function inPoly(poly, x, z) {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const cr = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (cr > 1e-7) { if (sign < 0) return false; sign = 1; } else if (cr < -1e-7) { if (sign > 0) return false; sign = -1; }
  }
  return true;
}

// ------------------------------------------------------------ materials
export function makeMaterials(envMap) {
  const turf = TX.turfTextures(), grass = TX.grassTextures(), sand = TX.sandTextures();
  const wood = TX.woodTextures(), darkWood = TX.woodTextures([120, 78, 46]);
  const M = {};
  M.turf = new MeshStd({ map: turf.map, normalMap: turf.normal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.92 });
  M.grass = worldTint(new MeshStd({ map: grass.map, normalMap: grass.normal, roughness: 1 }), 'float n = sfFbm(wp.xz * 0.5); diffuseColor.rgb *= mix(vec3(0.66, 0.78, 0.6), vec3(1.12, 1.08, 0.86), n);');
  M.blade = new MeshStd({ color: 0xffffff, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  M.wind = { value: 0 };
  M.blade.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = M.wind;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vec2 wo = instanceMatrix[3].xz; float wk = position.y * position.y * 34.0;
      transformed.x += (sin(uWind * 1.7 + wo.x * 1.1 + wo.y * 0.7) * 0.05 + sin(uWind * 4.3 + wo.x * 5.0) * 0.015) * wk; transformed.z += cos(uWind * 1.3 + wo.y * 1.4) * 0.03 * wk;`);
  };
  M.sand = new MeshStd({ color: 0xf2d39a, map: sand.map, normalMap: sand.normal, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  M.rail = new MeshStd({ map: wood.map, normalMap: wood.normal, roughness: 0.62, color: 0xffffff });
  M.darkWood = new MeshStd({ map: darkWood.map, normalMap: darkWood.normal, roughness: 0.75 });
  M.plank = new MeshStd({ map: TX.plankTexture(), roughness: 0.8 });
  M.skirt = new MeshStd({ map: TX.skirtTexture(), roughness: 1 });
  M.islandSide = new MeshStd({ vertexColors: true, map: TX.rockTexture(), roughness: 0.95 });
  M.rock = new MeshStd({ color: 0x9a9184, roughness: 0.9, flatShading: true, map: TX.rockTexture() });
  M.rock.normalMap = normalMapFrom(M.rock.map, 3);
  M.bush = new MeshStd({ color: 0x7fb85a, roughness: 0.9, map: grass.map, normalMap: grass.normal });
  M.leaf = new MeshStd({ map: TX.leafTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75, color: 0xd8ffc0 });
  M.trunk = new MeshStd({ map: darkWood.map, color: 0xcaa27a, roughness: 0.9 });
  M.coconut = new MeshStd({ color: 0x5a3a1c, roughness: 0.6 });
  M.white = new MeshStd({ color: 0xf6f3ea, roughness: 0.5 });
  M.cupLiner = new MeshStd({ color: 0xf2f2f2, roughness: 0.4, side: THREE.BackSide });
  M.cupBottom = new MeshStd({ color: 0x2b2b2b, roughness: 0.9 });
  M.metal = new MeshStd({ color: 0xd8dde2, metalness: 1, roughness: 0.22 });
  M.darkMetal = new MeshStd({ color: 0x44484f, metalness: 0.8, roughness: 0.35 });
  M.red = new THREE.MeshPhysicalMaterial({ color: 0xe0413a, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  M.yellow = new THREE.MeshPhysicalMaterial({ color: 0xf5c33b, roughness: 0.35, clearcoat: 0.8 });
  M.blue = new THREE.MeshPhysicalMaterial({ color: 0x2f7fd6, roughness: 0.35, clearcoat: 0.8 });
  M.hazard = new MeshStd({ map: TX.hazardTexture(), roughness: 0.5 });
  M.plaster = new MeshStd({ map: TX.plasterTexture(), roughness: 0.9 });
  M.roof = new MeshStd({ map: TX.shingleTexture(), roughness: 0.8 });
  M.stone = new MeshStd({ map: TX.stoneBlockTexture(), roughness: 0.9 });
  M.dark = new MeshStd({ color: 0x23201d, roughness: 0.8 });
  M.glass = new THREE.MeshPhysicalMaterial({ color: 0x9ff0e0, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.38, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide });
  M.loopTrack = new THREE.MeshPhysicalMaterial({ color: 0xff6a3d, roughness: 0.32, clearcoat: 1, side: THREE.DoubleSide });
  M.sail = new MeshStd({ color: 0xf3ead6, roughness: 0.9, side: THREE.DoubleSide });
  M.lamp = new MeshStd({ color: 0xfff3c0, emissive: 0xffd76a, emissiveIntensity: 1.6, roughness: 0.2 });
  M.flowers = new MeshStd({ vertexColors: true, roughness: 0.7 });
  M.teeMat = new MeshStd({ map: TX.textTexture((ctx, w, h) => {
    ctx.fillStyle = '#1f5e2c'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 6; ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = 'bold 42px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('TEE', w / 2, h / 2 + 2);
  }), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  for (const k in M) if (envMap && M[k].isMeshStandardMaterial) M[k].envMapIntensity = 0.55;
  return M;
}
class MeshStd extends THREE.MeshStandardMaterial {}

// ------------------------------------------------------------ hole construction
function edgeKey(a, b) {
  const k = p => `${p[0].toFixed(3)},${p[1].toFixed(3)},${p[2].toFixed(3)}`;
  const ka = k(a), kb = k(b);
  return ka < kb ? ka + '|' + kb : kb + '|' + ka;
}

function buildTurf(h) {
  const B = { turf: new GeoBuilder(), sand: new GeoBuilder(), wood: new GeoBuilder() };
  const skirt = new GeoBuilder();
  const edgeCount = new Map();
  for (const s of h.surfaces) {
    const P = s.pts3;
    for (let i = 0; i < P.length; i++) { const k = edgeKey(P[i], P[(i + 1) % P.length]); edgeCount.set(k, (edgeCount.get(k) || 0) + 1); }
  }
  const up = [0, 1, 0];
  for (const s of h.surfaces) {
    const yOf = (x, z) => s.a + s.b * x + s.c * z + (s.type === 'sand' ? 0.006 : 0);
    const uvs = s.type === 'wood' ? (x, z) => [x * 0.6, z * 0.45] : (x, z) => [x * 0.5, z * 0.5];
    const g = B[s.type] || B.turf;
    const holes = (s.type === 'turf') ? h.turfHoles.filter(t => inPoly(s.poly, t.x, t.z)) : [];
    if (holes.length) {
      const shape = new THREE.Shape(s.poly.map(([x, z]) => new THREE.Vector2(x, z)));
      for (const t of holes) { const p = new THREE.Path(); p.absarc(t.x, t.z, t.r, 0, PI * 2, true); shape.holes.push(p); }
      const sg = new THREE.ShapeGeometry(shape, 28);
      const pa = sg.attributes.position, idx = sg.index.array;
      for (let i = 0; i < idx.length; i += 3) {
        const v = [0, 1, 2].map(j => { const x = pa.getX(idx[i + j]), z = pa.getY(idx[i + j]); return [x, yOf(x, z), z]; });
        g.tri(v[0], v[1], v[2], uvs(v[0][0], v[0][2]), uvs(v[1][0], v[1][2]), uvs(v[2][0], v[2][2]), s.n);
      }
      sg.dispose();
    } else {
      const P = s.poly.map(([x, z]) => [x, yOf(x, z), z]);
      for (let i = 1; i < P.length - 1; i++) g.tri(P[0], P[i], P[i + 1], uvs(P[0][0], P[0][2]), uvs(P[i][0], P[i][2]), uvs(P[i + 1][0], P[i + 1][2]), s.n);
    }
    if (s.type === 'sand') continue;
    // skirts on open edges
    const P = s.pts3;
    let cx = 0, cz = 0; for (const p of P) { cx += p[0]; cz += p[2]; } cx /= P.length; cz /= P.length;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      if (edgeCount.get(edgeKey(a, b)) > 1) continue;
      const ex = b[0] - a[0], ez = b[2] - a[2], L = Math.hypot(ex, ez);
      if (L < 1e-4) continue;
      let nx = ez / L, nz = -ex / L;
      const mx = (a[0] + b[0]) / 2 - cx, mz = (a[2] + b[2]) / 2 - cz;
      if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; }
      const bot = -0.8;
      const A = [a[0], a[1], a[2]], Bv = [b[0], b[1], b[2]], C = [b[0], bot, b[2]], D = [a[0], bot, a[2]];
      const u0 = (a[0] * -nz + a[2] * nx) * 0.5, u1 = u0 + L * 0.5;
      const n = [nx, 0, nz];
      skirt.tri(A, Bv, C, [u0, 1], [u1, 1], [u1, 1 - (b[1] - bot) / 2], n);
      skirt.tri(A, C, D, [u0, 1], [u1, 1 - (b[1] - bot) / 2], [u0, 1 - (a[1] - bot) / 2], n);
    }
  }
  return { turf: B.turf.empty ? null : B.turf.build(), sand: B.sand.empty ? null : B.sand.build(), wood: B.wood.empty ? null : B.wood.build(), skirt: skirt.build() };
}

function buildRails(h) {
  const g = new GeoBuilder();
  const posts = [];
  const pieces = h.walls.filter(w => !w.invisible);
  for (let i = 0; i < pieces.length; i++) {
    const w = pieces[i];
    const ex = w.x1 - w.x0, ez = w.z1 - w.z0, L = Math.hypot(ex, ez);
    const dx = ex / L, dz = ez / L, nx = -dz, nz = dx;
    const th = w.th, ext = th * 0.45;
    const x0 = w.x0 - dx * ext, z0 = w.z0 - dz * ext, x1 = w.x1 + dx * ext, z1 = w.z1 + dz * ext;
    // profile (lateral, fromTop) — bottom handled separately
    const prof = [[-th / 2, null], [-th / 2, 0.035], [-th / 2 + 0.018, 0.008], [-th / 6, 0], [th / 6, 0], [th / 2 - 0.018, 0.008], [th / 2, 0.035], [th / 2, null]];
    const pt = (end, k) => {
      const [lat, ft] = prof[k];
      const x = (end ? x1 : x0) + nx * lat, z = (end ? z1 : z0) + nz * lat;
      const top = end ? w.t1 : w.t0, base = (end ? w.b1 : w.b0) - 0.08;
      return [x, ft === null ? base : top - ft, z];
    };
    for (let k = 0; k < prof.length - 1; k++) {
      const a = pt(0, k), b = pt(0, k + 1), c = pt(1, k + 1), d = pt(1, k);
      const v0 = k / (prof.length - 1), v1 = (k + 1) / (prof.length - 1);
      const midY = ((w.t0 + w.t1) / 2 + (w.b0 + w.b1) / 2) / 2;
      const hint = [(a[0] + b[0] + c[0]) / 3 - (x0 + x1) / 2, (a[1] + b[1] + c[1]) / 3 - midY, (a[2] + b[2] + c[2]) / 3 - (z0 + z1) / 2];
      g.tri(a, b, c, [0, v0], [0, v1], [L * 1.2, v1], hint, null, true);
      g.tri(a, c, d, [0, v0], [L * 1.2, v1], [L * 1.2, v0], hint, null, true);
    }
    // caps
    for (const end of [0, 1]) {
      const n = end ? [dx, 0, dz] : [-dx, 0, -dz];
      const ps = prof.map((_, k) => pt(end, k));
      for (let k = 1; k < ps.length - 1; k++) g.tri(ps[0], ps[k], ps[k + 1], [0, 0], [0.1, 0.1], [0.1, 0], n);
    }
    // corner posts where direction changes noticeably, and at open ends
    const prev = pieces[i - 1];
    const joined = prev && Math.abs(prev.x1 - w.x0) < 1e-4 && Math.abs(prev.z1 - w.z0) < 1e-4;
    if (!joined) posts.push([w.x0, w.b0, w.z0, w.t0]);
    else {
      const pdx = prev.x1 - prev.x0, pdz = prev.z1 - prev.z0, pl = Math.hypot(pdx, pdz);
      const dot = (pdx * dx + pdz * dz) / pl;
      if (dot < 0.94) posts.push([w.x0, w.b0, w.z0, w.t0]);
    }
    const next = pieces[i + 1];
    const njoined = next && Math.abs(next.x0 - w.x1) < 1e-4 && Math.abs(next.z0 - w.z1) < 1e-4;
    if (!njoined) posts.push([w.x1, w.b1, w.z1, w.t1]);
  }
  return { rails: g.empty ? null : g.build(), posts };
}

// rounded island outline: Minkowski sum of a convex polygon with a disc
function roundedOutline(core, m) {
  let pts = core.slice();
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
  if (area < 0) pts = pts.reverse();
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[(i - 1 + n) % n], c = pts[i], q = pts[(i + 1) % n];
    const n0 = [c[1] - p[1], -(c[0] - p[0])], n1 = [q[1] - c[1], -(q[0] - c[0])];
    let a0 = Math.atan2(n0[1], n0[0]), a1 = Math.atan2(n1[1], n1[0]);
    while (a1 < a0) a1 += PI * 2;
    if (a1 - a0 > PI * 1.5) a1 = a0; // reflex — shouldn't happen for convex input
    const segs = Math.max(1, Math.ceil((a1 - a0) / 0.22));
    for (let k = 0; k <= segs; k++) {
      const a = a0 + (a1 - a0) * k / segs;
      out.push([c[0] + Math.cos(a) * m, c[1] + Math.sin(a) * m, a]);
    }
  }
  return out;
}

function buildIsland(isl, seed) {
  const r = rnd(seed);
  const rows = [
    { off: 0, y: -0.12, col: [0.47, 0.66, 0.3] },
    { off: 0.08, y: -0.19, col: [0.33, 0.5, 0.2] },
    { off: 0.16, y: -0.27, col: [0.46, 0.34, 0.22] },
    { off: 0.3, y: -0.45, col: [0.56, 0.5, 0.42] },
    { off: 0.5, y: -0.62, col: [0.9, 0.81, 0.6] },
    { off: 0.95, y: -0.78, col: [0.84, 0.76, 0.56] },
    { off: 2.2, y: -1.6, col: [0.55, 0.6, 0.52] },
  ];
  const outlines = rows.map(rw => roundedOutline(isl.core, isl.m + rw.off));
  const N = outlines[0].length;
  const jit = Array.from({ length: N }, () => r());
  const pos = [], col = [], uv = [];
  const per = [0];
  for (let i = 1; i < N; i++) per.push(per[i - 1] + Math.hypot(outlines[0][i][0] - outlines[0][i - 1][0], outlines[0][i][1] - outlines[0][i - 1][1]));
  outlines.forEach((ol, ri) => {
    ol.forEach((p, i) => {
      const j = (ri === 2 || ri === 3) ? (jit[i] - 0.5) * 0.14 : 0;
      const a = p[2];
      pos.push(p[0] + Math.cos(a) * j, rows[ri].y + (ri === 3 ? (jit[(i + 3) % N] - 0.5) * 0.08 : 0), p[1] + Math.sin(a) * j);
      const v = 0.9 + jit[(i * 7) % N] * 0.2;
      col.push(Math.pow(rows[ri].col[0] * v, 2.2), Math.pow(rows[ri].col[1] * v, 2.2), Math.pow(rows[ri].col[2] * v, 2.2));
      uv.push(per[i] * 0.35, -rows[ri].y * 0.9);
    });
  });
  const idx = [];
  for (let ri = 0; ri < rows.length - 1; ri++) for (let i = 0; i < N; i++) {
    const a = ri * N + i, b = ri * N + (i + 1) % N, c = (ri + 1) * N + (i + 1) % N, d = (ri + 1) * N + i;
    idx.push(a, d, c, a, c, b);
  }
  const side = new THREE.BufferGeometry();
  side.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  side.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  side.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  side.setIndex(idx);
  side.computeVertexNormals();
  // fix winding if normals point inward
  const nrm = side.attributes.normal;
  let cx = 0, cz = 0; for (const p of outlines[0]) { cx += p[0]; cz += p[1]; } cx /= N; cz /= N;
  const test = (pos[N * 3 * 2] - cx) * nrm.getX(N * 2) + (pos[N * 3 * 2 + 2] - cz) * nrm.getZ(N * 2);
  if (test < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; side.setIndex(idx); side.computeVertexNormals(); }
  // top cap
  const top = new GeoBuilder();
  const C = [cx, -0.12, cz];
  const o = outlines[0];
  for (let i = 0; i < N; i++) {
    const a = [o[i][0], -0.12, o[i][1]], b = [o[(i + 1) % N][0], -0.12, o[(i + 1) % N][1]];
    top.tri(C, a, b, [C[0] * 0.25, C[2] * 0.25], [a[0] * 0.25, a[2] * 0.25], [b[0] * 0.25, b[2] * 0.25], [0, 1, 0]);
  }
  return { side, top: top.build(), outlines, center: [cx, cz] };
}

function ringStrip(outerA, outerB, yA, yB, uScale = 0.5) {
  // strip between two outlines with same vertex count; u along perimeter
  const N = outerA.length;
  const pos = [], uv = [], idx = [];
  let per = 0;
  for (let i = 0; i <= N; i++) {
    const a = outerA[i % N], b = outerB[i % N];
    if (i > 0) { const p = outerA[(i - 1) % N]; per += Math.hypot(a[0] - p[0], a[1] - p[1]); }
    pos.push(a[0], yA, a[1], b[0], yB, b[1]);
    uv.push(per * uScale, 0, per * uScale, 1);
  }
  for (let i = 0; i < N; i++) { const a = i * 2, b = a + 1, c = a + 3, d = a + 2; idx.push(a, b, c, a, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------ props
const shared = {};
function palmGeos() {
  if (shared.palm) return shared.palm;
  const trunkParts = [];
  const pts = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector3(Math.sin(t * 1.4) * 0.55, t * 3.1, Math.sin(t * 2.2) * 0.08)); }
  const curve = new THREE.CatmullRomCurve3(pts);
  const segs = 11;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const a = curve.getPoint(t0), b = curve.getPoint(t1);
    const len = a.distanceTo(b);
    const rb = 0.17 - t0 * 0.07, rt = rb * 0.8;
    const cg = new THREE.CylinderGeometry(rt, rb, len * 1.04, 9, 1);
    cg.translate(0, len / 2, 0);
    const dir = b.clone().sub(a).normalize();
    cg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    cg.translate(a.x, a.y, a.z);
    trunkParts.push(cg);
  }
  const trunk = mergeGeometries(trunkParts);
  const top = curve.getPoint(1);
  const leaves = [];
  const nL = 9;
  for (let i = 0; i < nL; i++) {
    const len = 1.7 + (i % 3) * 0.25;
    const pg = new THREE.PlaneGeometry(len, 0.55, 12, 2);
    pg.rotateX(-PI / 2);
    const p = pg.attributes.position;
    for (let k = 0; k < p.count; k++) {
      let x = p.getX(k) + len / 2, z = p.getZ(k);
      const t = x / len;
      const y = 0.35 * t - t * t * (0.9 + (i % 2) * 0.3) - Math.abs(z) * 0.35;
      p.setXYZ(k, x, y, z * (0.35 + Math.sin(t * PI) * 0.75));
    }
    pg.computeVertexNormals();
    pg.rotateZ(0.15 + (i % 3) * 0.08);
    pg.rotateY(i / nL * PI * 2 + (i % 2) * 0.2);
    pg.translate(top.x, top.y, top.z);
    leaves.push(pg);
  }
  const leaf = mergeGeometries(leaves);
  const nuts = [];
  for (let i = 0; i < 3; i++) {
    const s = new THREE.SphereGeometry(0.1, 10, 8);
    const a = i / 3 * PI * 2;
    s.translate(top.x + Math.cos(a) * 0.12, top.y - 0.12, top.z + Math.sin(a) * 0.12);
    nuts.push(s);
  }
  shared.palm = { trunk, leaf, nuts: mergeGeometries(nuts), top };
  return shared.palm;
}
function rockGeo(seed) {
  shared.rocks = shared.rocks || [];
  if (shared.rocks[seed % 3]) return shared.rocks[seed % 3];
  const r = rnd(seed + 3);
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  const disp = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!disp.has(k)) disp.set(k, 0.75 + r() * 0.45);
    const d = disp.get(k);
    p.setXYZ(i, p.getX(i) * d, p.getY(i) * d * 0.62, p.getZ(i) * d);
  }
  g.computeVertexNormals();
  g.translate(0, 0.25, 0);
  shared.rocks[seed % 3] = g;
  return g;
}
function bushGeo() {
  if (shared.bush) return shared.bush;
  const r = rnd(7);
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.IcosahedronGeometry(0.35 + r() * 0.2, 1);
    const a = r() * PI * 2, d = i === 0 ? 0 : 0.3 + r() * 0.15;
    g.translate(Math.cos(a) * d, 0.3 + r() * 0.25, Math.sin(a) * d);
    parts.push(g);
  }
  shared.bush = mergeGeometries(parts);
  return shared.bush;
}
function flowersGeo() {
  if (shared.flowers) return shared.flowers;
  const r = rnd(17);
  const parts = [];
  const palette = [[1, 0.45, 0.6], [1, 0.85, 0.3], [1, 1, 1], [0.75, 0.5, 1], [1, 0.55, 0.3]];
  const colorize = (g, c) => {
    c = c.map(v => Math.pow(v, 2.2));
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set(c, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  };
  const mound = new THREE.SphereGeometry(0.55, 14, 8, 0, PI * 2, 0, PI / 2);
  mound.scale(1, 0.35, 1);
  parts.push(colorize(mound.toNonIndexed(), [0.3, 0.55, 0.22]));
  for (let i = 0; i < 14; i++) {
    const a = r() * PI * 2, d = Math.sqrt(r()) * 0.45;
    const x = Math.cos(a) * d, z = Math.sin(a) * d, y = 0.19 * Math.sqrt(1 - (d / 0.55) ** 2);
    const c = palette[(r() * palette.length) | 0];
    const f = new THREE.IcosahedronGeometry(0.065, 0);
    f.scale(1, 0.6, 1);
    f.translate(x, y + 0.06, z);
    parts.push(colorize(f, c));
    const cen = new THREE.IcosahedronGeometry(0.028, 0);
    cen.translate(x, y + 0.1, z);
    parts.push(colorize(cen, [1, 0.9, 0.2]));
  }
  shared.flowers = mergeGeometries(parts);
  return shared.flowers;
}

function makeSign(h, M) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.0, 0.09), M.darkWood);
  post.position.y = 0.5; g.add(post);
  const board = new THREE.Mesh(new RoundedBoxGeometry(1.25, 0.72, 0.07, 2, 0.03), M.rail);
  board.position.y = 1.05; g.add(board);
  const t = TX.textTexture((ctx, w, hh) => {
    ctx.fillStyle = '#f7efdc'; ctx.fillRect(0, 0, w, hh);
    ctx.fillStyle = '#2b6a3a'; ctx.beginPath(); ctx.arc(64, hh / 2, 48, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 60px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(h.number), 64, hh / 2 + 3);
    ctx.fillStyle = '#3a2a1a'; ctx.textAlign = 'left';
    ctx.font = 'bold 30px system-ui, sans-serif';
    const name = h.name.length > 14 ? h.name.slice(0, 14) + '…' : h.name;
    ctx.fillText(name, 126, hh / 2 - 18);
    ctx.font = '26px system-ui, sans-serif'; ctx.fillStyle = '#7a4a24';
    ctx.fillText('PAR ' + h.par, 126, hh / 2 + 22);
  }, 384, 220);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.62), new MeshStd({ map: t, roughness: 0.8 }));
  face.position.set(0, 1.05, 0.04); g.add(face);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function makeFence(M) {
  const g = new THREE.Group();
  const pk = new THREE.BoxGeometry(0.08, 0.5, 0.04); pk.translate(0, 0.25, 0);
  const parts = [];
  for (let i = 0; i < 6; i++) { const p = pk.clone(); p.translate(i * 0.22 - 0.55, 0, 0); parts.push(p); }
  const rail = new THREE.BoxGeometry(1.35, 0.05, 0.03);
  const r1 = rail.clone(); r1.translate(0, 0.15, -0.03); const r2 = rail.clone(); r2.translate(0, 0.36, -0.03);
  parts.push(r1, r2);
  const m = new THREE.Mesh(mergeGeometries(parts), M.white); m.castShadow = true;
  g.add(m); g.rotation.y = PI / 2;
  return g;
}

function makeUmbrella(M) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.6, 8), M.white); pole.position.y = 0.8; g.add(pole);
  const tex = TX.textTexture((ctx, w, h) => { for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? '#fff6e8' : '#ef5a4a'; ctx.fillRect(i * w / 8, 0, w / 8 + 1, h); } }, 256, 16);
  const top = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.38, 16, 1, true), new MeshStd({ map: tex, side: THREE.DoubleSide, roughness: 0.8 }));
  top.position.y = 1.62; g.add(top);
  const towel = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.01, 1.1), new MeshStd({ map: TX.textTexture((ctx, w, h) => { for (let i = 0; i < 6; i++) { ctx.fillStyle = ['#3aa0e0', '#fff', '#f5c33b'][i % 3]; ctx.fillRect(0, i * h / 6, w, h / 6 + 1); } }, 32, 64) }));
  towel.position.set(0.55, 0.005, 0.2); g.add(towel);
  g.rotation.z = 0.08;
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function makeBuoy(M) {
  const pts = [[0, -0.3], [0.18, -0.25], [0.24, 0], [0.2, 0.15], [0.08, 0.32], [0.03, 0.55], [0, 0.6]].map(([x, y]) => new THREE.Vector2(x, y));
  const tex = TX.stripeTexture(['#ffffff', '#e23d32'], 6);
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 16), new MeshStd({ map: tex, roughness: 0.5 }));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), M.lamp); lamp.position.y = 0.6;
  const g = new THREE.Group(); g.add(m, lamp); m.castShadow = true;
  return g;
}

function makeBoat(M) {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-1.0, 0.35); shape.lineTo(1.2, 0.35); shape.quadraticCurveTo(0.9, -0.2, 0.3, -0.25); shape.lineTo(-0.9, -0.2); shape.quadraticCurveTo(-1.05, 0.1, -1.0, 0.35);
  const hullG = new THREE.ExtrudeGeometry(shape, { depth: 0.7, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.1, bevelSegments: 3, curveSegments: 10 });
  hullG.translate(0, 0, -0.35);
  const hull = new THREE.Mesh(hullG, new MeshStd({ color: 0x2f6fb5, roughness: 0.5 }));
  const deck = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.05, 0.75), M.plank); deck.position.y = 0.4;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 2.6, 8), M.white); mast.position.set(0.1, 1.7, 0);
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(0, 2.2); sh.lineTo(1.2, 0.1); sh.lineTo(0, 0);
  const sail = new THREE.Mesh(new THREE.ShapeGeometry(sh), M.sail); sail.position.set(0.16, 0.6, 0);
  const sh2 = new THREE.Shape(); sh2.moveTo(0, 0); sh2.lineTo(0, 1.9); sh2.lineTo(-0.9, 0.1); sh2.lineTo(0, 0);
  const jib = new THREE.Mesh(new THREE.ShapeGeometry(sh2), new MeshStd({ color: 0xef5a4a, side: THREE.DoubleSide })); jib.position.set(0.04, 0.6, 0);
  g.add(hull, deck, mast, sail, jib);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function makeLighthouse(M) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(rockGeo(1), M.rock); base.scale.set(1.35, 0.9, 1.35); base.position.y = -0.25; g.add(base);
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.4, 20), M.stone); plinth.position.y = 0.2; g.add(plinth);
  const prof = [[0.8, 0], [0.74, 1.2], [0.66, 2.6], [0.56, 4.0], [0.56, 4.1]].map(([x, y]) => new THREE.Vector2(x, y));
  const stripes = TX.stripeTexture(['#ffffff', '#d8342c'], 7);
  stripes.wrapS = stripes.wrapT = THREE.ClampToEdgeWrapping;
  const tower = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), new MeshStd({ map: stripes, roughness: 0.55 }));
  tower.position.y = 0.4; g.add(tower);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.78, 0.12, 24), M.darkMetal); deck.position.y = 4.55; g.add(deck);
  const rail = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.018, 6, 32), M.darkMetal); rail.rotation.x = PI / 2; rail.position.y = 4.85; g.add(rail);
  const bars = [];
  for (let i = 0; i < 16; i++) { const b = new THREE.CylinderGeometry(0.012, 0.012, 0.3, 4); const a = i / 16 * PI * 2; b.translate(Math.cos(a) * 0.82, 4.7, Math.sin(a) * 0.82); bars.push(b); }
  g.add(new THREE.Mesh(mergeGeometries(bars), M.darkMetal));
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.6, 16), M.lamp); lantern.position.y = 4.92; g.add(lantern);
  const frame = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.6, 8, 1, true), new MeshStd({ color: 0x2a2e33, wireframe: true })); frame.position.y = 4.92; g.add(frame);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.5, 16), M.red); roof.position.y = 5.47; g.add(roof);
  const fin = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), M.darkMetal); fin.position.y = 5.76; g.add(fin);
  const door = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.6, 0.1, 2, 0.04), M.darkWood); door.position.set(0, 0.7, 0.78); g.add(door);
  for (const [y, a] of [[1.9, 0.6], [3.1, -2.2], [2.5, 2.6]]) {
    const r = 0.73 - (y - 0.4) * 0.05;
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.06), M.dark);
    w.position.set(Math.sin(a) * r, y, Math.cos(a) * r); w.rotation.y = a; g.add(w);
  }
  // light beam
  const beamG = new THREE.ConeGeometry(0.9, 9, 16, 1, true);
  beamG.translate(0, -4.5, 0); beamG.rotateZ(PI / 2);
  const beamM = new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(beamG, beamM);
  const beamPivot = new THREE.Group(); beamPivot.position.y = 4.92; beamPivot.add(beam);
  const beam2 = beam.clone(); beam2.rotation.y = PI; beamPivot.add(beam2);
  g.add(beamPivot);
  g.userData.beam = beamPivot;
  g.traverse(o => { if (o.isMesh && o.material !== beamM) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

function makeWindmill(M) {
  const g = new THREE.Group();
  // base with arched tunnel: profile in XY, extruded along z
  const s = new THREE.Shape();
  s.moveTo(-1.55, 0); s.lineTo(-0.45, 0); s.lineTo(-0.45, 0.32); s.absarc(0, 0.32, 0.45, PI, 0, true); s.lineTo(0.45, 0); s.lineTo(1.55, 0);
  s.lineTo(1.55, 0.85); s.lineTo(-1.55, 0.85); s.lineTo(-1.55, 0);
  const bg = new THREE.ExtrudeGeometry(s, { depth: 1.6, bevelEnabled: false, curveSegments: 16 });
  // uvs in world-ish scale
  const base = new THREE.Mesh(bg, M.stone);
  base.position.z = -7.8; g.add(base);
  const capG = new RoundedBoxGeometry(3.3, 0.14, 1.8, 2, 0.05);
  const cap = new THREE.Mesh(capG, M.darkWood); cap.position.set(0, 0.92, -7.0); g.add(cap);
  // tower
  const prof = [[0.78, 0], [0.7, 1.2], [0.6, 2.25]].map(([x, y]) => new THREE.Vector2(x, y));
  const tower = new THREE.Mesh(new THREE.LatheGeometry(prof, 8), M.plaster);
  tower.position.set(0, 0.99, -7.0); g.add(tower);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.0, 8), M.roof);
  roof.position.set(0, 3.7, -7.0); roof.rotation.y = PI / 8; g.add(roof);
  for (const [y, x] of [[1.55, 0], [2.65, 0]]) {
    const win = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.34, 0.08, 2, 0.03), M.dark);
    const r = 0.74 - (y - 0.99) * 0.08;
    win.position.set(x, y, -7.0 + r * Math.cos(PI / 8)); g.add(win);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.1), M.white); sill.position.set(x, y - 0.19, win.position.z + 0.02); g.add(sill);
  }
  // sails
  const hub = new THREE.Group();
  hub.position.set(0, 2.05, -6.0);
  const hubM = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.3, 12), M.darkWood); hubM.rotation.x = PI / 2; hub.add(hubM);
  const cap2 = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), M.red); cap2.position.z = 0.16; hub.add(cap2);
  const bladeParts = [], sailParts = [];
  for (let i = 0; i < 4; i++) {
    const a = i * PI / 2;
    const spar = new THREE.BoxGeometry(1.95, 0.07, 0.06); spar.translate(0.975, 0, 0);
    const lat = [spar];
    for (let k = 0; k < 7; k++) { const sl = new THREE.BoxGeometry(0.035, 0.5, 0.03); sl.translate(0.6 + k * 0.21, 0.22, 0.02); lat.push(sl); }
    const edge = new THREE.BoxGeometry(1.35, 0.035, 0.03); edge.translate(1.27, 0.47, 0.02); lat.push(edge);
    const lg = mergeGeometries(lat); lg.rotateZ(a); bladeParts.push(lg);
    const sp = new THREE.PlaneGeometry(1.3, 0.42); sp.translate(1.27, 0.24, 0.0); sp.rotateZ(a); sailParts.push(sp);
  }
  const blades = new THREE.Mesh(mergeGeometries(bladeParts), M.darkWood);
  const sails = new THREE.Mesh(mergeGeometries(sailParts), M.sail);
  const rot = new THREE.Group(); rot.add(blades, sails); rot.position.z = 0.05;
  hub.add(rot);
  g.add(hub);
  g.userData.rotor = rot;
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

function makePendulum(m, M) {
  const g = new THREE.Group();
  g.position.set(m.px, 0, m.pz);
  const postG = new THREE.CylinderGeometry(0.07, 0.09, m.pivotY + 0.15, 10); postG.translate(0, (m.pivotY + 0.15) / 2, 0);
  for (const sx of [-1.78, 1.78]) { const p = new THREE.Mesh(postG, M.darkWood); p.position.x = sx; g.add(p); }
  const beam = new THREE.Mesh(new RoundedBoxGeometry(3.8, 0.16, 0.16, 2, 0.04), M.darkWood); beam.position.y = m.pivotY + 0.1; g.add(beam);
  const swing = new THREE.Group(); swing.position.y = m.pivotY;
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, m.L - 0.2, 8), M.metal); rod.position.y = -(m.L - 0.2) / 2; swing.add(rod);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(m.bobH, m.bobH, m.hx * 2, 18), M.red); head.rotation.z = PI / 2; head.position.y = -m.L; swing.add(head);
  for (const sx of [-1, 1]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(m.bobH + 0.012, m.bobH + 0.012, 0.05, 18), M.metal);
    band.rotation.z = PI / 2; band.position.set(sx * (m.hx - 0.06), -m.L, 0); swing.add(band);
  }
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 10), M.metal); pin.rotation.x = PI / 2; swing.add(pin);
  g.add(swing);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { group: g, update: (t) => { swing.rotation.z = moverPose(m, t).theta; } };
}

function makeSlider(m, M) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new RoundedBoxGeometry(m.hx * 2, m.hgt, m.hz * 2, 3, 0.07), M.hazard);
  box.position.y = m.y0 + m.hgt / 2; box.castShadow = true; box.receiveShadow = true;
  g.add(box);
  const eyes = new THREE.Group();
  for (const sx of [-0.14, 0.14]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), M.white); e.position.set(sx, 0.06, m.hz); e.scale.z = 0.5; eyes.add(e);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), M.dark); p.position.set(sx, 0.06, m.hz + 0.025); eyes.add(p);
  }
  eyes.position.y = m.y0 + m.hgt / 2; g.add(eyes);
  // track rail
  const rail = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(m.ax) * 2 + m.hx * 2, 0.012, 0.08), M.darkMetal);
  rail.position.set(m.cx, m.y0 + 0.006, m.cz);
  const out = new THREE.Group(); out.add(g, rail);
  return { group: out, update: (t) => { const p = moverPose(m, t); g.position.set(p.x, 0, p.z); } };
}

function makeSpinner(m, M) {
  const g = new THREE.Group(); g.position.set(m.cx, m.y0, m.cz);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.5, 14), M.blue); post.position.y = 0.25; g.add(post);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), M.yellow); knob.position.y = 0.52; g.add(knob);
  const arm = new THREE.Group(); arm.position.y = 0.13;
  const log = new THREE.Mesh(new THREE.CylinderGeometry(m.th / 2, m.th / 2, m.L * 2, 12), M.darkWood); log.rotation.z = PI / 2; arm.add(log);
  for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.SphereGeometry(m.th / 2 + 0.01, 10, 8), M.yellow); c.position.x = s * m.L; arm.add(c); }
  const st = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 8, 16), M.metal); st.rotation.x = PI / 2; arm.add(st);
  g.add(arm);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { group: g, update: (t) => { arm.rotation.y = -moverPose(m, t).angle; } };
}

function makeBumper(c, M) {
  const g = new THREE.Group(); g.position.set(c.x, c.y0, c.z);
  const prof = [[0, 0], [c.r + 0.04, 0], [c.r + 0.04, 0.05], [c.r * 0.82, 0.08], [c.r * 0.82, 0.2], [c.r + 0.02, 0.22], [c.r + 0.02, 0.27], [c.r * 0.6, 0.33], [0, 0.34]].map(([x, y]) => new THREE.Vector2(x, y));
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 24), M.metal); g.add(body);
  const ringMat = new MeshStd({ color: 0xff4fa0, emissive: 0xff2f7f, emissiveIntensity: 0.35, roughness: 0.3 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(c.r * 0.9, 0.05, 10, 24), ringMat); ring.rotation.x = PI / 2; ring.position.y = 0.14; g.add(ring);
  const capMat = new MeshStd({ color: 0xffe14f, emissive: 0xffb020, emissiveIntensity: 0.3, roughness: 0.25 });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(c.r * 0.62, 18, 10, 0, PI * 2, 0, PI / 2), capMat); cap.position.y = 0.27; g.add(cap);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  let flash = 0;
  return { group: g, c, hit: () => { flash = 1; }, update: (t, dt) => {
    flash = Math.max(0, flash - dt * 3);
    ringMat.emissiveIntensity = 0.35 + flash * 3; capMat.emissiveIntensity = 0.3 + flash * 2.5;
    const s = 1 + flash * 0.12; g.scale.set(s, 1 - flash * 0.08, s);
  } };
}

function makePost(c, M) {
  const g = new THREE.Group(); g.position.set(c.x, c.y0, c.z);
  if (c.kind === 'rock') {
    const r = new THREE.Mesh(rockGeo(Math.round(c.x * 10 + c.z)), M.rock); r.scale.set(c.r * 1.15, c.r * 1.3, c.r * 1.15); r.position.y = -0.05;
    r.castShadow = true; g.add(r);
  } else {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(c.r, c.r * 1.05, c.h + 0.1, 14), M.darkWood); p.position.y = (c.h + 0.1) / 2 - 0.05; p.castShadow = true; g.add(p);
    const top = new THREE.Mesh(new THREE.SphereGeometry(c.r * 1.05, 14, 8, 0, PI * 2, 0, PI / 2), M.yellow); top.position.y = c.h + 0.05; g.add(top);
  }
  return { group: g };
}

function makeLoop(pa, M) {
  const g = new THREE.Group();
  const v = pa.vis, cy = v.center[1], cz = v.center[2];
  const pts = pa.pts;
  const W = 0.19;
  const pos = [], idx = [], rl = [], rr = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    let nx = 0, ny = 1, nz = 0;
    if (pa.kappa[i] > 0) { ny = (cy - p[1]); nz = (cz - p[2]); const L = Math.hypot(ny, nz); ny /= L; nz /= L; }
    const off = BALL_R + 0.012;
    const bx = p[0] - nx * off, by = p[1] - ny * off, bz = p[2] - nz * off;
    pos.push(bx - W, by, bz, bx + W, by, bz);
    rl.push(new THREE.Vector3(bx - W, by + ny * 0.07, bz + nz * 0.07));
    rr.push(new THREE.Vector3(bx + W, by + ny * 0.07, bz + nz * 0.07));
    if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  rg.setIndex(idx); rg.computeVertexNormals();
  const ribbon = new THREE.Mesh(rg, M.loopTrack); ribbon.castShadow = true; ribbon.receiveShadow = true; g.add(ribbon);
  for (const r of [rl, rr]) {
    const tg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(r), 160, 0.03, 8, false);
    const t = new THREE.Mesh(tg, M.metal); t.castShadow = true; g.add(t);
  }
  // supports
  for (const sx of [-0.42, 0.92]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, cy + v.LR + 0.1, 8), M.darkMetal);
    post.position.set(sx, (cy + v.LR + 0.1) / 2, cz); post.castShadow = true; g.add(post);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.34, 8), M.darkMetal);
  bar.rotation.z = PI / 2; bar.position.set(0.25, cy + v.LR + 0.12, cz); g.add(bar);
  const ballTop = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), M.yellow); ballTop.position.set(-0.42, cy + v.LR + 0.15, cz); g.add(ballTop);
  const b2 = ballTop.clone(); b2.position.x = 0.92; g.add(b2);
  return g;
}

function makePipe(pa, M) {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(pa.pts.map(p => new THREE.Vector3(p[0], p[1], p[2])));
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 140, 0.17, 16, false), M.glass);
  tube.renderOrder = 2;
  g.add(tube);
  const L = curve.getLength();
  for (let s = 0.6; s < L - 0.1; s += 0.7) {
    const t = s / L, p = curve.getPointAt(t), d = curve.getTangentAt(t);
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.025, 8, 20), M.blue);
    r.position.copy(p); r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d); r.castShadow = true; g.add(r);
  }
  const end = pa.pts[pa.pts.length - 1];
  const er = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 8, 20), M.blue); er.position.set(end[0], end[1], end[2]); g.add(er);
  return g;
}

function makeCup(h, M) {
  const g = new THREE.Group();
  const c = h.cup;
  g.position.set(c.x, c.y, c.z);
  const liner = new THREE.Mesh(new THREE.CylinderGeometry(CUP_R, CUP_R, 0.24, 28, 1, true), M.cupLiner); liner.position.y = -0.12; g.add(liner);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(CUP_R, 28), M.cupBottom); bottom.rotation.x = -PI / 2; bottom.position.y = -0.23; g.add(bottom);
  const rim = new THREE.Mesh(new THREE.RingGeometry(CUP_R, CUP_R + 0.018, 32), M.white); rim.rotation.x = -PI / 2; rim.position.y = 0.003; g.add(rim);
  // flag
  const pin = new THREE.Group();
  const poleTex = TX.stripeTexture(['#ffffff', '#e23d32'], 10);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.55, 8), new MeshStd({ map: poleTex, roughness: 0.4 }));
  pole.position.y = 0.55; pole.castShadow = true; pin.add(pole);
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M.yellow); top.position.y = 1.33; pin.add(top);
  const flagTex = TX.textTexture((ctx, w, hh) => {
    ctx.fillStyle = '#e8413a'; ctx.fillRect(0, 0, w, hh);
    ctx.fillStyle = '#ffd34d'; ctx.fillRect(0, hh - 14, w, 14);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 84px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(h.number), w / 2, hh / 2 - 4);
  }, 192, 128);
  const fg = new THREE.PlaneGeometry(0.56, 0.36, 14, 6); fg.translate(0.28, 0, 0);
  const flag = new THREE.Mesh(fg, new MeshStd({ map: flagTex, side: THREE.DoubleSide, roughness: 0.8 }));
  flag.position.y = 1.13; flag.castShadow = true; pin.add(flag);
  g.add(pin);
  const base = fg.attributes.position.array.slice();
  return {
    group: g, pin, flag,
    wave(t) {
      const p = fg.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = base[i * 3], y = base[i * 3 + 1];
        const k = x / 0.56;
        p.setZ(i, Math.sin(t * 5 + x * 9 + y * 2) * 0.05 * k + Math.sin(t * 2.3 + x * 4) * 0.03 * k);
        p.setY(i, y - k * k * 0.03);
      }
      p.needsUpdate = true; fg.computeVertexNormals();
    },
  };
}

function makeMouth(t, h, M) {
  const g = new THREE.Group();
  const y = h.plateau ? h.plateau.y : 0;
  g.position.set(t.x, y, t.z);
  const liner = new THREE.Mesh(new THREE.CylinderGeometry(t.r, t.r, 0.4, 24, 1, true), new MeshStd({ color: 0x2a3a40, side: THREE.BackSide })); liner.position.y = -0.2; g.add(liner);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(t.r, 24), M.dark); bottom.rotation.x = -PI / 2; bottom.position.y = -0.38; g.add(bottom);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(t.r + 0.02, 0.035, 8, 28), M.blue); rim.rotation.x = PI / 2; rim.position.y = 0.01; g.add(rim);
  const arrowTex = TX.textTexture((ctx, w, hh) => { ctx.clearRect(0, 0, w, hh); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.moveTo(w / 2, 6); ctx.lineTo(w - 8, hh - 6); ctx.lineTo(8, hh - 6); ctx.fill(); }, 64, 64);
  for (let i = 0; i < 4; i++) {
    const a = i * PI / 2;
    const ar = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshBasicMaterial({ map: arrowTex, transparent: true, depthWrite: false }));
    ar.rotation.x = -PI / 2; ar.rotation.z = a + PI;
    ar.position.set(Math.sin(a) * 0.42, 0.004, Math.cos(a) * 0.42);
    g.add(ar);
  }
  return g;
}

function makeBridge(h, M) {
  // posts under the wooden bridge
  const g = new THREE.Group();
  const s = h.surfaces.find(s => s.type === 'wood');
  if (!s) return g;
  const xs = [s.minx + 0.05, s.maxx - 0.05];
  for (let z = s.minz + 0.4; z < s.maxz; z += 1.0) for (const x of xs) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.0, 8), M.darkWood); p.position.set(x, -0.45, z); p.castShadow = true; g.add(p);
  }
  return g;
}

// ------------------------------------------------------------ hole assembly
// Real blades on the rough around the fairway (never on the playing surface).
let tuftGeo = null;
function tuft() {
  if (tuftGeo) return tuftGeo;
  const r = rnd(5), pos = [], col = [], nor = [];
  for (let b = 0; b < 7; b++) {
    const a = r() * PI * 2, d = r() * 0.05, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.07 + r() * 0.075, w = 0.007 + r() * 0.005, t = r() * PI, lx = Math.cos(a) * 0.035, lz = Math.sin(a) * 0.035;
    const wx = Math.cos(t) * w, wz = Math.sin(t) * w, m = 0.55;
    const A = [x - wx, 0, z - wz], B = [x + wx, 0, z + wz], C = [x + wx * 0.7 + lx * 0.35, h * m, z + wz * 0.7 + lz * 0.35], D = [x - wx * 0.7 + lx * 0.35, h * m, z - wz * 0.7 + lz * 0.35], E = [x + lx, h, z + lz];
    const lo = [0.05, 0.13, 0.025], mi = [0.16, 0.36, 0.06], hi = [0.42, 0.6, 0.16];
    for (const [v, c] of [[A, lo], [B, lo], [C, mi], [A, lo], [C, mi], [D, mi], [D, mi], [C, mi], [E, hi]]) { pos.push(...v); col.push(...c); nor.push(0, 1, 0); }
  }
  tuftGeo = new THREE.BufferGeometry();
  tuftGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tuftGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); tuftGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return tuftGeo;
}
function buildGrass(h, M) {
  const touch = matchMedia('(pointer: coarse)').matches, r = rnd(h.number * 31 + 7), at = [];
  const busy = (x, z) => {
    for (const [ox, oz] of [[0, 0], [0.17, 0], [-0.17, 0], [0, 0.17], [0, -0.17]]) for (const s of h.surfaces) if (inPoly(s.poly, x + ox, z + oz)) return true;
    return false;
  };
  for (const iv of h.islandViews) {
    const g = iv.top, p = g.attributes.position, ix = g.index ? g.index.array : null, n = ix ? ix.length : p.count;
    const V = (k) => { const i = ix ? ix[k] : k; return [p.getX(i), p.getY(i), p.getZ(i)]; };
    for (let k = 0; k < n; k += 3) {
      const a = V(k), b = V(k + 1), c = V(k + 2), area = Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])) / 2;
      let m = area * (touch ? 9 : 30); m = Math.floor(m) + (r() < m % 1 ? 1 : 0);
      while (m-- > 0) {
        let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const x = a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v, z = a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v;
        if (!busy(x, z)) at.push([x, a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v, z]);
      }
    }
  }
  if (!at.length) return null;
  const im = new THREE.InstancedMesh(tuft(), M.blade, at.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  at.forEach(([x, y, z], i) => {
    const k = 0.7 + r() * 0.8; q.setFromAxisAngle(up, r() * PI * 2); m.compose(new THREE.Vector3(x, y - 0.004, z), q, new THREE.Vector3(k, k * (0.8 + r() * 0.5), k)); im.setMatrixAt(i, m);
    im.setColorAt(i, c.setRGB(0.85 + r() * 0.4, 0.85 + r() * 0.3, 0.7 + r() * 0.4));
  });
  im.receiveShadow = true; im.computeBoundingSphere();
  return im;
}

export function buildHoleView(h, M) {
  const group = new THREE.Group();
  group.position.set(h.offset[0], 0, h.offset[1]);
  const dyn = { movers: [], bumpers: [], cup: null, windmill: null, lighthouse: null, sway: [], bob: [] };

  // islands
  h.islandViews = [];
  h.islands.forEach((isl, i) => {
    const iv = buildIsland(isl, h.number * 13 + i);
    const top = new THREE.Mesh(iv.top, M.grass); top.receiveShadow = true;
    const side = new THREE.Mesh(iv.side, M.islandSide); side.receiveShadow = true;
    group.add(top, side);
    h.islandViews.push(iv);
  });

  const lawn = buildGrass(h, M); if (lawn) group.add(lawn);

  const T = buildTurf(h);
  if (T.turf) { const m = new THREE.Mesh(T.turf, M.turf); m.receiveShadow = true; group.add(m); }
  if (T.sand) { const m = new THREE.Mesh(T.sand, M.sand); m.receiveShadow = true; group.add(m); }
  if (T.wood) { const m = new THREE.Mesh(T.wood, M.plank); m.receiveShadow = true; m.castShadow = true; group.add(m); }
  const sk = new THREE.Mesh(T.skirt, M.skirt); sk.receiveShadow = true; group.add(sk);

  const R = buildRails(h);
  if (R.rails) { const m = new THREE.Mesh(R.rails, M.rail); m.castShadow = true; m.receiveShadow = true; group.add(m); }
  if (R.posts.length) {
    const pg = new THREE.CylinderGeometry(0.085, 0.085, 1, 10);
    const capG = new THREE.SphereGeometry(0.085, 10, 6, 0, PI * 2, 0, PI / 2);
    const inst = new THREE.InstancedMesh(pg, M.darkWood, R.posts.length);
    const caps = new THREE.InstancedMesh(capG, M.darkWood, R.posts.length);
    const mt = new THREE.Matrix4();
    R.posts.forEach(([x, b, z, t], i) => {
      const hh = t - b + 0.12;
      mt.compose(new THREE.Vector3(x, b - 0.06 + hh / 2, z), new THREE.Quaternion(), new THREE.Vector3(1, hh, 1)); inst.setMatrixAt(i, mt);
      mt.compose(new THREE.Vector3(x, b - 0.06 + hh, z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)); caps.setMatrixAt(i, mt);
    });
    inst.castShadow = true; caps.castShadow = true;
    group.add(inst, caps);
  }

  // tee mat
  const tee = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.42), M.teeMat);
  tee.rotation.x = -PI / 2; tee.position.set(h.tee[0], h.teeY + 0.002, h.tee[1] + 0.05); tee.receiveShadow = true;
  group.add(tee);

  dyn.cup = makeCup(h, M); group.add(dyn.cup.group);
  for (const t of h.turfHoles.slice(1)) group.add(makeMouth(t, h, M));

  for (const c of h.circles) {
    if (c.hidden) continue;
    if (c.kick) { const b = makeBumper(c, M); group.add(b.group); dyn.bumpers.push(b); }
    else group.add(makePost(c, M).group);
  }
  for (const m of h.movers) {
    let v = null;
    if (m.type === 'pendulum') v = makePendulum(m, M);
    else if (m.type === 'slider') v = makeSlider(m, M);
    else if (m.type === 'spinner') v = makeSpinner(m, M);
    else if (m.type === 'windmill') {
      const wm = makeWindmill(M); group.add(wm);
      const rotor = wm.userData.rotor;
      v = { group: new THREE.Group(), update: (t) => { rotor.rotation.z = moverPose(m, t).angle; } };
    }
    if (v) { group.add(v.group); dyn.movers.push(v); }
  }
  for (const pa of h.paths) group.add(pa.kind === 'loop' ? makeLoop(pa, M) : makePipe(pa, M));
  group.add(makeBridge(h, M));
  if (h.lighthouse) {
    const lh = makeLighthouse(M); lh.position.set(h.lighthouse.x, -0.12, h.lighthouse.z); group.add(lh);
    dyn.lighthouse = lh;
  }

  // props
  const palm = palmGeos();
  for (const p of h.props) {
    let o;
    const y = -0.12;
    if (p.t === 'palm') {
      o = new THREE.Group();
      const tr = new THREE.Mesh(palm.trunk, M.trunk); tr.castShadow = true;
      const lf = new THREE.Mesh(palm.leaf, M.leaf); lf.castShadow = true;
      const nu = new THREE.Mesh(palm.nuts, M.coconut);
      const crown = new THREE.Group(); crown.position.copy(palm.top); lf.position.copy(palm.top).negate(); nu.position.copy(palm.top).negate();
      crown.add(lf, nu);
      o.add(tr, crown);
      o.scale.setScalar(p.s || 1); o.rotation.y = p.r || 0;
      dyn.sway.push({ obj: crown, ph: p.x * 1.7 + p.z });
    } else if (p.t === 'rock') {
      o = new THREE.Mesh(rockGeo(Math.round(Math.abs(p.x * 7 + p.z * 3))), M.rock); o.scale.setScalar(p.s || 0.6); o.rotation.y = p.x; o.castShadow = true; o.receiveShadow = true;
    } else if (p.t === 'bush') {
      o = new THREE.Mesh(bushGeo(), M.bush); o.scale.setScalar(p.s || 0.8); o.rotation.y = p.z; o.castShadow = true;
    } else if (p.t === 'flowers') {
      o = new THREE.Mesh(flowersGeo(), M.flowers); o.rotation.y = p.x * 2;
    } else if (p.t === 'sign') {
      o = makeSign(h, M); o.rotation.y = 0.35;
    } else if (p.t === 'fence') o = makeFence(M);
    else if (p.t === 'umbrella') o = makeUmbrella(M);
    else if (p.t === 'buoy') { o = makeBuoy(M); dyn.bob.push({ obj: o, ph: p.x, base: SEA_Y + 0.05 }); }
    else if (p.t === 'boat') { o = makeBoat(M); o.rotation.y = 0.6; dyn.bob.push({ obj: o, ph: p.z, base: SEA_Y - 0.05, boat: true }); }
    if (!o) continue;
    o.position.set(p.x, (p.t === 'buoy' || p.t === 'boat') ? SEA_Y : y, p.z);
    group.add(o);
  }
  return { group, dyn };
}

export function updateHoleView(view, t, dt, active) {
  const d = view.dyn;
  for (const m of d.movers) m.update(t, dt);
  for (const b of d.bumpers) b.update(t, dt);
  if (active) d.cup.wave(t);
  if (d.lighthouse) d.lighthouse.userData.beam.rotation.y = t * 0.8;
  for (const s of d.sway) { s.obj.rotation.z = Math.sin(t * 1.1 + s.ph) * 0.035; s.obj.rotation.x = Math.sin(t * 0.8 + s.ph * 1.3) * 0.025; }
  for (const b of d.bob) {
    b.obj.position.y = b.base + Math.sin(t * 1.4 + b.ph) * 0.05;
    b.obj.rotation.z = Math.sin(t * 1.1 + b.ph) * (b.boat ? 0.05 : 0.12);
    if (b.boat) b.obj.rotation.x = Math.sin(t * 0.9 + b.ph) * 0.03;
  }
}

// ------------------------------------------------------------ ocean & sky
export function makeSky() {
  const g = new THREE.SphereGeometry(900, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: SUN_DIR.clone() } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `varying vec3 vDir; uniform vec3 sunDir;
      void main(){
        float h = vDir.y;
        vec3 top = vec3(0.20,0.47,0.86), mid = vec3(0.52,0.78,0.97), hor = vec3(0.96,0.90,0.80), low = vec3(0.55,0.78,0.86);
        vec3 c = h > 0.0 ? mix(hor, mid, smoothstep(0.0,0.18,h)) : mix(hor, low, smoothstep(0.0,-0.08,h));
        c = mix(c, top, smoothstep(0.18, 0.75, h));
        float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
        c += vec3(1.0,0.86,0.6) * pow(s, 18.0) * 0.35 + vec3(1.0,0.95,0.85) * pow(s, 900.0) * 2.0;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

export function makeOcean() {
  const g = new THREE.PlaneGeometry(1800, 1800, 1, 1);
  g.rotateX(-PI / 2);
  const m = new THREE.ShaderMaterial({
    transparent: false,
    uniforms: {
      time: { value: 0 }, sunDir: { value: SUN_DIR.clone() },
      fogColor: { value: new THREE.Color(0xf2e6cf) }, fogNear: { value: 90 }, fogFar: { value: 700 },
      deep: { value: new THREE.Color(0x0c5a86) }, shallow: { value: new THREE.Color(0x29b6c6) }, skyCol: { value: new THREE.Color(0xbfe3f5) },
    },
    vertexShader: `varying vec3 vWorld; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform float time; uniform vec3 sunDir, fogColor, deep, shallow, skyCol; uniform float fogNear, fogFar;
      varying vec3 vWorld;
      vec2 wv(vec2 p, vec2 d, float f, float s, float a){ float ph = dot(p,d)*f + time*s; return d * cos(ph) * a * f; }
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec2 p = vWorld.xz;
        float dist = length(cameraPosition - vWorld);
        float lod = 1.0 - smoothstep(18.0, 110.0, dist);
        vec2 g = wv(p, normalize(vec2(1.0,0.3)), 0.35, 1.3, 0.13) + wv(p, normalize(vec2(-0.4,1.0)), 0.6, 1.9, 0.08) + wv(p, normalize(vec2(0.7,-0.8)), 1.3, 2.7, 0.03);
        // travelling ripples from the slope of three noise layers
        vec2 q = p + g * 0.6; float e = 0.08;
        for (int i = 0; i < 3; i++) {
          float k = i == 0 ? 1.1 : (i == 1 ? 2.7 : 6.1), a = i == 0 ? 0.085 : (i == 1 ? 0.045 : 0.024);
          vec2 u = q * k + vec2(time * 0.55, -time * 0.38) * (i == 1 ? -1.0 : 1.0); float c0 = noise(u);
          g += vec2(noise(u + vec2(e, 0.0)) - c0, noise(u + vec2(0.0, e)) - c0) / e * a * lod;
        }
        vec3 N = normalize(vec3(-g.x, 1.0, -g.y)), V = normalize(cameraPosition - vWorld);
        float ndv = max(dot(N, V), 0.0), fres = 0.03 + 0.97 * pow(1.0 - ndv, 5.0);
        float swell = noise(p * 0.07 + time * 0.03) * 0.6 + noise(p * 0.19 - time * 0.05) * 0.4;
        vec3 col = mix(shallow, deep, clamp(0.35 + swell * 0.75, 0.0, 1.0));
        // caustic web in the lit water, then light passing through the crests
        vec2 cp = p * 1.5 + g * 2.0; float ca = 1.0 - abs(noise(cp + time * 0.35) * 2.0 - 1.0); ca *= 1.0 - abs(noise(cp * 1.4 - time * 0.3 + 9.0) * 2.0 - 1.0);
        col += vec3(0.35, 0.75, 0.7) * pow(ca, 5.0) * 0.5 * lod;
        col += shallow * max(0.0, dot(g, normalize(sunDir.xz))) * 0.45;
        vec3 R = reflect(-V, N); vec3 sky = mix(vec3(0.93, 0.95, 0.96), vec3(0.32, 0.62, 0.9), smoothstep(0.0, 0.55, max(R.y, 0.0)));
        col = mix(col, sky, clamp(fres, 0.0, 1.0));
        float sd = max(dot(R, normalize(sunDir)), 0.0);
        col += vec3(1.0, 0.94, 0.8) * (pow(sd, 420.0) * 5.0 + pow(sd, 40.0) * 0.16);
        float crest = smoothstep(0.78, 0.92, noise(q * 0.55 + time * 0.12)) * smoothstep(0.45, 0.8, noise(q * 5.0 - time * 0.4)); col = mix(col, vec3(1.0), crest * 0.4 * lod);
        float f = smoothstep(fogNear, fogFar, length(cameraPosition - vWorld));
        col = mix(col, fogColor, f);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.y = SEA_Y;
  mesh.renderOrder = -5;
  return mesh;
}

export function makeShores(course, scene) {
  // shallow-water halo + animated foam ring around each island
  const foamTex = TX.textTexture((ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * w, y = h * (0.25 + Math.random() * 0.5), r = 3 + Math.random() * 9;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const gr = ctx.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,255,255,0.0)'); gr.addColorStop(0.15, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.15)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
  }, 256, 64);
  foamTex.wrapS = THREE.RepeatWrapping;
  const foamMat = new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, depthWrite: false, opacity: 0.85 });
  const halo = new THREE.MeshBasicMaterial({ color: 0x5fe0d2, transparent: true, depthWrite: false, opacity: 0.5, vertexColors: true });
  for (const h of course) {
    for (const iv of h.islandViews) {
      const ol = (off) => iv.outlines[0].map(p => { const a = p[2]; return [p[0] + Math.cos(a) * off, p[1] + Math.sin(a) * off]; });
      const foam = new THREE.Mesh(ringStrip(ol(0.62), ol(1.25), SEA_Y + 0.012, SEA_Y + 0.012, 0.35), foamMat);
      foam.position.set(h.offset[0], 0, h.offset[1]); foam.renderOrder = 1;
      scene.add(foam);
      const hg = ringStrip(ol(0.62), ol(4.5), SEA_Y + 0.006, SEA_Y + 0.006);
      const n = hg.attributes.position.count, colors = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const k = i % 2 ? 0 : 1; colors.set([k, k, k], i * 3); }
      hg.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      halo.blending = THREE.AdditiveBlending;
      const hm = new THREE.Mesh(hg, halo); hm.position.copy(foam.position); hm.renderOrder = 0;
      scene.add(hm);
    }
  }
  return { foamTex };
}

export function makeClouds(scene) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xdfe9f5, emissiveIntensity: 0.4 });
  const r = rnd(99);
  const clouds = [];
  for (let i = 0; i < 16; i++) {
    const parts = [];
    const n = 5 + (r() * 4 | 0);
    for (let k = 0; k < n; k++) {
      const s = new THREE.IcosahedronGeometry(2.4 + r() * 2.2, 5);
      s.scale(1.3, 0.75, 1);
      s.translate((k - n / 2) * 2.6 + r() * 1.5, r() * 1.4, r() * 2.5);
      parts.push(s);
    }
    const m = new THREE.Mesh(mergeGeometries(parts), mat);
    m.position.set(-120 + r() * 520, 34 + r() * 22, -130 + r() * 230);
    m.scale.setScalar(0.8 + r() * 0.9);
    scene.add(m); clouds.push(m);
  }
  return clouds;
}
