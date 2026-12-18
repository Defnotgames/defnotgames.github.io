// Procedural models: materials, merge-builder, obstacles, rooftop props, pickups, drone
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';

// ───────────── shared materials ─────────────
export function makeMats() {
  const M = {};
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.8, metalness: 0 }, o));
  M.facade = [];
  for (let i = 0; i < TX.FACADE_COUNT; i++) {
    const t = TX.facadeTextures(i);
    M.facade.push(std({ map: t.map, emissiveMap: t.emissive, emissive: '#ffffff', emissiveIntensity: 0.1, roughness: 0.82 }));
  }
  M.roof = std({ map: TX.roofTexture(), roughness: 0.95, color: '#c9c4bc' });
  M.lane = new THREE.MeshStandardMaterial({ map: TX.laneTexture(), transparent: true, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  M.concrete = std({ color: '#9a948a', roughness: 0.9 });
  M.coping = std({ color: '#c7c1b5', roughness: 0.85 });
  M.metal = std({ color: '#b8c0c6', roughness: 0.38, metalness: 0.75 });
  M.dark = std({ color: '#33383e', roughness: 0.5, metalness: 0.6 });
  M.black = std({ color: '#1b1c1f', roughness: 0.7 });
  M.acBody = std({ color: '#dfe3e4', roughness: 0.42, metalness: 0.35 });
  M.grille = std({ map: TX.grilleTexture(), roughness: 0.5, metalness: 0.5 });
  M.galv = std({ color: '#a9b2b7', roughness: 0.32, metalness: 0.85 });
  M.copper = std({ color: '#c27a48', roughness: 0.35, metalness: 0.9 });
  M.hazard = std({ map: TX.hazardTexture(), roughness: 0.6 });
  M.chevron = std({ map: TX.chevronTexture(), roughness: 0.65, metalness: 0.4 });
  const corr = TX.corrugatedTexture();
  M.container = ['#c0392b', '#2471a3', '#d68910', '#1e8449'].map(c => std({ color: c, map: corr, roughness: 0.6, metalness: 0.35 }));
  M.wood = std({ color: '#7b5434', roughness: 0.9 });
  M.woodDark = std({ color: '#4d3320', roughness: 0.9 });
  M.red = std({ color: '#c8322a', roughness: 0.5, metalness: 0.3 });
  M.orange = std({ color: '#e0651c', roughness: 0.5, metalness: 0.4 });
  M.yellow = std({ color: '#f2b200', roughness: 0.5, metalness: 0.4 });
  M.white = std({ color: '#eeeeee', roughness: 0.6 });
  M.brick = std({ color: '#8a4a3a', roughness: 0.9 });
  M.stair = std({ color: '#b5a68e', roughness: 0.88 });
  M.glass = new THREE.MeshPhysicalMaterial({ color: '#8fb6d1', roughness: 0.08, metalness: 0.1, clearcoat: 1, emissive: '#ffd59a', emissiveIntensity: 0.0 });
  M.door = std({ map: TX.doorTexture(), roughness: 0.6 });
  M.ads = [];
  for (let i = 0; i < TX.AD_COUNT; i++) { const t = TX.adTexture(i); M.ads.push(std({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.15, roughness: 0.45 })); }
  M.bulb = std({ color: '#fff3d6', emissive: '#ffd28a', emissiveIntensity: 1.2 });
  M.redLight = std({ color: '#ff3b30', emissive: '#ff2015', emissiveIntensity: 2 });
  M.neon = ['#ff2d95', '#22e1ff', '#ffd23d', '#7dff5a'].map(c => std({ color: c, emissive: c, emissiveIntensity: 1.5 }));
  M.cable = std({ color: '#222', roughness: 0.6, metalness: 0.5 });
  M.ibeam = std({ color: '#c4471c', roughness: 0.55, metalness: 0.5 });
  M.gold = new THREE.MeshStandardMaterial({ color: '#ffc53a', metalness: 1, roughness: 0.22, emissive: '#7a4a00', emissiveIntensity: 0.35, bumpMap: TX.coinBump(), bumpScale: 2 });
  return M;
}

// ───────────── unit geometries ─────────────
const U = {};
export function unitGeos() {
  if (U.ok) return U;
  U.ok = true;
  U.box = new THREE.BoxGeometry(1, 1, 1);
  U.rbox = new RoundedBoxGeometry(1, 1, 1, 2, 0.08);
  U.cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
  U.cyl8 = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  U.cylOpen = new THREE.CylinderGeometry(0.5, 0.5, 1, 20, 1, true);
  U.sphere = new THREE.SphereGeometry(0.5, 14, 10);
  U.cone = new THREE.ConeGeometry(0.5, 1, 16);
  U.plane = new THREE.PlaneGeometry(1, 1);
  U.torus = new THREE.TorusGeometry(0.5, 0.08, 8, 24);
  U.dish = new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.32);
  // mushroom vent cap
  U.vent = new THREE.LatheGeometry([new THREE.Vector2(0, 0.42), new THREE.Vector2(0.32, 0.38), new THREE.Vector2(0.5, 0.25), new THREE.Vector2(0.46, 0.22), new THREE.Vector2(0.18, 0.24), new THREE.Vector2(0.16, 0), new THREE.Vector2(0.0, 0)], 16);
  // I-beam profile (in XY), extruded along Z
  const s = new THREE.Shape();
  const w = 0.5, h = 0.5, t = 0.08, web = 0.06;
  s.moveTo(-w / 2, -h / 2); s.lineTo(w / 2, -h / 2); s.lineTo(w / 2, -h / 2 + t); s.lineTo(web / 2, -h / 2 + t); s.lineTo(web / 2, h / 2 - t);
  s.lineTo(w / 2, h / 2 - t); s.lineTo(w / 2, h / 2); s.lineTo(-w / 2, h / 2); s.lineTo(-w / 2, h / 2 - t); s.lineTo(-web / 2, h / 2 - t);
  s.lineTo(-web / 2, -h / 2 + t); s.lineTo(-w / 2, -h / 2 + t); s.closePath();
  U.ibeam = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  U.ibeam.translate(0, 0, -0.5);
  // water tank: tapered staves with conical roof
  U.tank = new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.48, 0), new THREE.Vector2(0.5, 0.05), new THREE.Vector2(0.5, 0.95), new THREE.Vector2(0.47, 1.0), new THREE.Vector2(0.0, 1.0)], 20);
  U.tankRoof = new THREE.LatheGeometry([new THREE.Vector2(0.54, 0), new THREE.Vector2(0.5, 0.04), new THREE.Vector2(0.06, 0.42), new THREE.Vector2(0.0, 0.5)], 20);
  U.fan = (() => {
    const parts = [];
    for (let i = 0; i < 5; i++) {
      const b = new THREE.BoxGeometry(0.06, 0.012, 0.3); b.translate(0, 0, 0.17); b.rotateZ(0.0); b.rotateY(i * Math.PI * 2 / 5);
      const bb = b.toNonIndexed(); bb.rotateZ(0); parts.push(bb);
    }
    const hub = new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10).toNonIndexed(); parts.push(hub);
    return mergeGeometries(parts.map(clean));
  })();
  return U;
}

function clean(g) {
  let n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') n.deleteAttribute(k);
  if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2));
  n.morphAttributes = {};
  return n;
}

// ───────────── merge builder ─────────────
const _up = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
export class Builder {
  constructor() { this.lists = new Map(); }
  _push(mat, cast, g) {
    const key = mat.uuid + (cast ? 'c' : 'n');
    let l = this.lists.get(key); if (!l) { l = { mat, cast, geos: [] }; this.lists.set(key, l); }
    l.geos.push(g);
  }
  // add a geometry transformed by position/rotation/scale; uvWorld: tile size for box-projection UVs
  add(geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, opts = {}) {
    _p.set(x, y, z); _s.set(sx, sy, sz); _q.setFromEuler(_e.set(rx, ry, rz));
    _m.compose(_p, _q, _s);
    return this.addM(geo, mat, _m, opts);
  }
  // cylinder-like geo (y axis) stretched between two points
  seg(geo, mat, ax, ay, az, bx, by, bz, r, opts = {}) {
    _p.set(bx - ax, by - ay, bz - az); const L = _p.length(); _p.normalize();
    _q.setFromUnitVectors(_up, _p);
    _s.set(r * 2, L, r * 2); _p.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    _m.compose(_p, _q, _s);
    return this.addM(geo, mat, _m, opts);
  }
  addM(geo, mat, matrix, opts = {}) {
    const g = clean(geo.clone());
    g.applyMatrix4(matrix);
    if (opts.uvWorld) boxUV(g, opts.uvWorld[0], opts.uvWorld[1] || opts.uvWorld[0], opts.uvOff || 0);
    this._push(mat, opts.cast !== false, g);
    return g;
  }
  build(group, receive = true) {
    const meshes = [];
    for (const l of this.lists.values()) {
      const g = mergeGeometries(l.geos);
      for (const q of l.geos) q.dispose();
      if (!g) continue;
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, l.mat);
      mesh.castShadow = l.cast; mesh.receiveShadow = receive;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      group.add(mesh); meshes.push(mesh);
    }
    this.lists.clear();
    return meshes;
  }
}
// planar box projection on world coords
function boxUV(g, su, sv, off) {
  const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (ny >= nx && ny >= nz) uv.setXY(i, x / su + off, z / sv);
    else if (nx >= nz) uv.setXY(i, z / su * Math.sign(nor.getX(i) || 1) + off, y / sv);
    else uv.setXY(i, x / su * -Math.sign(nor.getZ(i) || 1) + off, y / sv);
  }
  uv.needsUpdate = true;
}

// ───────────── obstacle & prop builders (sim coords: z = -renderZ) ─────────────
// All builders take render-space positions (rz = -simZ).
export function buildHurdle(B, M, b) {
  const U = unitGeos();
  const zc = -(b.z0 + b.z1) / 2, w = b.hw * 2;
  B.add(U.cyl, M.galv, b.cx, 0.36, zc, 0.42, w, 0.42, 0, 0, Math.PI / 2);
  // seams
  for (let x = -w / 2 + 0.3; x < w / 2; x += 0.75) B.add(U.cyl, M.metal, b.cx + x, 0.36, zc, 0.45, 0.04, 0.45, 0, 0, Math.PI / 2);
  // hazard band
  B.add(U.cyl, M.hazard, b.cx, 0.36, zc, 0.43, Math.min(0.5, w * 0.3), 0.43, 0, 0, Math.PI / 2);
  // stands
  for (let x = -w / 2 + 0.25; x <= w / 2 - 0.2; x += Math.max(0.9, (w - 0.5) / Math.max(1, Math.round((w - 0.5) / 1.1)))) {
    B.add(U.box, M.dark, b.cx + x, 0.08, zc, 0.08, 0.16, 0.5);
    B.add(U.box, M.dark, b.cx + x, 0.17, zc, 0.06, 0.05, 0.46);
  }
  // mushroom vent on one end
  B.add(U.cyl, M.galv, b.cx + w / 2 - 0.15, 0.55, zc, 0.24, 0.4, 0.24);
  B.add(U.vent, M.galv, b.cx + w / 2 - 0.15, 0.68, zc, 0.65, 0.5, 0.65);
}

export function buildAC(B, M, b, fans) {
  const U = unitGeos();
  const zc = -(b.z0 + b.z1) / 2, x = b.cx;
  B.add(U.box, M.dark, x - 0.62, 0.07, zc, 0.12, 0.14, 1.6); B.add(U.box, M.dark, x + 0.62, 0.07, zc, 0.12, 0.14, 1.6);
  B.add(U.rbox, M.acBody, x, 0.7, zc, 1.62, 1.12, 1.5);
  // front & side grilles
  B.add(U.plane, M.grille, x, 0.68, zc + 0.755, 1.3, 0.8, 1);
  B.add(U.plane, M.grille, x - 0.815, 0.68, zc, 1.2, 0.8, 1, 0, -Math.PI / 2, 0);
  B.add(U.plane, M.grille, x + 0.815, 0.68, zc, 1.2, 0.8, 1, 0, Math.PI / 2, 0);
  // top fan housing
  B.add(U.cyl, M.dark, x, 1.27, zc, 1.05, 0.04, 1.05);
  B.add(U.torus, M.metal, x, 1.3, zc, 1.1, 1.1, 0.6, Math.PI / 2);
  for (let k = -2; k <= 2; k++) B.add(U.box, M.metal, x + k * 0.2, 1.31, zc, 0.02, 0.02, 1.02);
  // service panel, label, pipes
  B.add(U.box, M.metal, x + 0.5, 0.95, zc + 0.76, 0.35, 0.18, 0.02);
  B.add(U.box, M.red, x - 0.55, 1.05, zc + 0.76, 0.18, 0.06, 0.02);
  B.add(U.cyl8, M.copper, x + 0.86, 0.45, zc - 0.4, 0.07, 0.9, 0.07);
  B.add(U.cyl8, M.copper, x + 0.86, 0.04, zc - 0.65, 0.07, 0.5, 0.07, Math.PI / 2);
  if (fans) {
    const f = new THREE.Mesh(U.fan, M.dark);
    f.position.set(x, 1.28, zc); f.scale.setScalar(2.4); f.castShadow = true;
    fans.push(f);
  }
}

export function buildPipe(B, M, b) {
  const U = unitGeos();
  const zc = -(b.z0 + b.z1) / 2, w = b.hw * 2 + 0.6;
  B.add(U.cyl, M.galv, b.cx, 1.25, zc, 0.38, w, 0.38, 0, 0, Math.PI / 2);
  for (let x = -w / 2 + 0.4; x < w / 2; x += 1.2) B.add(U.cyl, M.dark, b.cx + x, 1.25, zc, 0.46, 0.06, 0.46, 0, 0, Math.PI / 2);
  // hazard sleeves at each lane centre
  for (let k = 0; k < b.n; k++) B.add(U.cyl, M.hazard, b.cx + (k - (b.n - 1) / 2) * 2.2, 1.25, zc, 0.4, 0.5, 0.4, 0, 0, Math.PI / 2);
  // supports at both ends
  for (const sgn of [-1, 1]) {
    const px = b.cx + sgn * (w / 2 - 0.05);
    B.add(U.box, M.dark, px, 0.72, zc, 0.12, 1.44, 0.12);
    B.add(U.box, M.dark, px, 0.03, zc, 0.4, 0.06, 0.4);
    B.add(U.box, M.dark, px, 1.25, zc, 0.16, 0.46, 0.46);
    // elbow down into roof
    B.add(U.cyl, M.galv, px + sgn * 0.25, 0.7, zc, 0.3, 1.1, 0.3);
  }
}

export function buildBoard(B, M, b, adIndex) {
  const U = unitGeos();
  const zc = -(b.z0 + b.z1) / 2, w = b.hw * 2 + 0.3;
  // lower truss (hazard)
  B.add(U.box, M.hazard, b.cx, 1.22, zc, w, 0.3, 0.3, 0, 0, 0, { uvWorld: [1.6, 0.3] });
  // panel frame and face
  const ph = 2.4, py = 1.37 + ph / 2;
  B.add(U.box, M.dark, b.cx, py, zc - 0.05, w, ph + 0.12, 0.16);
  const ad = M.ads[adIndex % M.ads.length];
  B.add(U.plane, ad, b.cx, py, zc + 0.035, w - 0.16, ph - 0.1, 1);
  // back bracing
  for (let x = -w / 2 + 0.5; x < w / 2; x += 1.4) B.add(U.box, M.metal, b.cx + x, py, zc - 0.2, 0.06, ph, 0.06);
  B.add(U.box, M.metal, b.cx, py, zc - 0.2, w, 0.06, 0.06);
  // posts
  for (const sgn of [-1, 1]) {
    const px = b.cx + sgn * (w / 2 + 0.05);
    B.add(U.box, M.dark, px, (py + ph / 2) / 2, zc - 0.05, 0.14, py + ph / 2, 0.14);
    B.add(U.box, M.dark, px, 0.04, zc - 0.05, 0.5, 0.08, 0.5);
  }
  // spotlights on top
  for (let x = -w / 2 + 0.6; x < w / 2; x += 1.5) {
    B.add(U.box, M.dark, b.cx + x, py + ph / 2 + 0.06, zc + 0.15, 0.05, 0.05, 0.5);
    B.add(U.cyl, M.dark, b.cx + x, py + ph / 2 + 0.05, zc + 0.42, 0.16, 0.18, 0.16, 0.6);
    B.add(U.cyl, M.bulb, b.cx + x, py + ph / 2 - 0.02, zc + 0.47, 0.12, 0.02, 0.12, 0.6, 0, 0, { cast: false });
  }
}

export function buildTower(B, M, b, rnd) {
  const U = unitGeos();
  const z0 = -b.z0, z1 = -b.z1, len = b.z1 - b.z0, zc = (z0 + z1) / 2, w = b.hw * 2;
  const wall = b.style === 0 ? M.brick : M.stair;
  B.add(U.box, wall, b.cx, 1.55, zc, w - 0.04, 3.1, len, 0, 0, 0, { uvWorld: [2, 2] });
  // roof slab with overhang
  B.add(U.box, M.coping, b.cx, 3.15, zc, w + 0.1, 0.12, len + 0.1);
  // door on the front with lamp
  B.add(U.plane, M.door, b.cx, 1.1, z0 + 0.005, 0.95, 2.1, 1);
  B.add(U.box, M.dark, b.cx, 2.35, z0 + 0.1, 0.5, 0.08, 0.2);
  B.add(U.sphere, M.bulb, b.cx, 2.28, z0 + 0.15, 0.14, 0.1, 0.14, 0, 0, 0, { cast: false });
  // edge trims
  B.add(U.box, M.dark, b.cx - w / 2, 1.55, z0, 0.06, 3.1, 0.06); B.add(U.box, M.dark, b.cx + w / 2, 1.55, z0, 0.06, 3.1, 0.06);
  // rooftop stuff on top
  if (len > 8 && b.style === 1) buildWaterTank(B, M, b.cx, 3.21, zc - len * 0.25, 0.8);
  else if (len > 5) { B.add(U.cyl, M.galv, b.cx + 0.4, 3.5, zc, 0.35, 0.6, 0.35); B.add(U.vent, M.galv, b.cx + 0.4, 3.75, zc, 0.6, 0.4, 0.6); }
}

export function buildWaterTank(B, M, x, y, z, s = 1) {
  const U = unitGeos();
  for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) B.add(U.box, M.dark, x + dx * s, y + 0.9 * s, z + dz * s, 0.1 * s, 1.8 * s, 0.1 * s);
  B.add(U.box, M.dark, x, y + 1.8 * s, z, 1.5 * s, 0.1 * s, 1.5 * s);
  B.add(U.tank, M.wood, x, y + 1.85 * s, z, 1.7 * s, 2.0 * s, 1.7 * s);
  for (let k = 0; k < 3; k++) B.add(U.torus, M.dark, x, y + (2.15 + k * 0.6) * s, z, 1.72 * s, 1.72 * s, 0.5 * s, Math.PI / 2);
  B.add(U.tankRoof, M.woodDark, x, y + 3.85 * s, z, 1.85 * s, 1.4 * s, 1.85 * s);
  B.add(U.box, M.dark, x + 0.86 * s, y + 2.4 * s, z, 0.04 * s, 2.6 * s, 0.25 * s);
}

export function buildContainer(B, M, b) {
  const U = unitGeos();
  const z0 = -b.z0, z1 = -b.z1, len = b.z1 - b.z0, zc = (z0 + z1) / 2, w = b.hw * 2;
  const n = b.n || 1;
  for (let k = 0; k < n; k++) {
    const cx = b.cx + (k - (n - 1) / 2) * 2.2, cw = n > 1 ? 2.16 : w;
    const mat = M.container[(b.color + k) % M.container.length];
    B.add(U.box, mat, cx, 1.3, zc, cw - 0.06, 2.6, len, 0, 0, 0, { uvWorld: [0.9, 2.6] });
    // corner posts & rails
    for (const sx of [-1, 1]) {
      B.add(U.box, M.dark, cx + sx * (cw / 2 - 0.04), 1.3, z0 - 0.06, 0.1, 2.6, 0.12);
      B.add(U.box, M.dark, cx + sx * (cw / 2 - 0.04), 1.3, z1 + 0.06, 0.1, 2.6, 0.12);
      B.add(U.box, M.dark, cx + sx * (cw / 2 - 0.02), 2.56, zc, 0.08, 0.1, len);
      B.add(U.box, M.dark, cx + sx * (cw / 2 - 0.02), 0.05, zc, 0.08, 0.1, len);
    }
    // door bars at the back end
    for (let i = -1; i <= 1; i += 2) B.add(U.cyl8, M.metal, cx + i * 0.35, 1.3, z1 - 0.02, 0.05, 2.3, 0.05);
  }
}

export function buildRamp(B, M, r) {
  const U = unitGeos();
  const len = r.z1 - r.z0, h = r.y1 - r.y0, ang = Math.atan2(h, len), sl = Math.hypot(len, h);
  const zc = -(r.z0 + r.z1) / 2, w = r.hw * 2;
  B.add(U.box, M.chevron, r.cx, h / 2 - 0.06, zc, w, 0.12, sl, ang, 0, 0, { uvWorld: [2.2, 2.2] });
  // side rails + trusses underneath
  for (const sx of [-1, 1]) {
    const x = r.cx + sx * (w / 2 + 0.03);
    B.add(U.box, M.yellow, x, h / 2 + 0.05, zc, 0.06, 0.1, sl, ang);
    for (let k = 1; k < 4; k++) { const zz = -r.z0 - len * k / 4, hh = h * k / 4; B.add(U.box, M.dark, x, hh / 2, zz, 0.08, hh, 0.08); }
  }
  B.add(U.box, M.dark, r.cx, 0.02, -r.z0 - 0.1, w, 0.04, 0.4);
}

export function buildBeam(B, M, b) {
  const U = unitGeos();
  const len = b.z1 - b.z0, zc = -(b.z0 + b.z1) / 2;
  B.add(U.ibeam, M.ibeam, b.cx, -0.25, zc, 2.0, 1.0, len);
  // rivet plates
  for (let z = 0.6; z < len; z += 2.2) B.add(U.box, M.dark, b.cx, -0.01, -b.z0 - z, 0.9, 0.03, 0.2);
  // crane cables to a spreader bar overhead
  const top = 14;
  for (const f of [0.25, 0.75]) {
    const zz = -b.z0 - len * f;
    B.add(U.cyl8, M.cable, b.cx - 0.4, top / 2, zz, 0.035, top, 0.035, 0, 0, -0.05);
    B.add(U.cyl8, M.cable, b.cx + 0.4, top / 2, zz, 0.035, top, 0.035, 0, 0, 0.05);
  }
  B.add(U.box, M.yellow, b.cx, top, zc, 0.3, 0.3, len * 0.6);
  B.add(U.cyl8, M.cable, b.cx, top + 10, zc, 0.06, 20, 0.06);
}

export function buildZip(B, M, zp) {
  const U = unitGeos();
  const z0 = -zp.z0, z1 = -zp.z1;
  for (const [z, s] of [[z0 + 0.2, 1], [z1 - 0.2, -1]]) {
    // A-frame pole
    B.add(U.box, M.red, zp.x - 1.0, 2.6, z, 0.18, 5.4, 0.18, 0, 0, -0.18);
    B.add(U.box, M.red, zp.x + 1.0, 2.6, z, 0.18, 5.4, 0.18, 0, 0, 0.18);
    B.add(U.box, M.red, zp.x, 5.15, z, 1.2, 0.2, 0.25);
    B.add(U.box, M.red, zp.x, 2.6, z, 1.9, 0.12, 0.14);
    B.add(U.cyl, M.dark, zp.x, 4.85, z, 0.3, 0.15, 0.3, Math.PI / 2);
    B.add(U.sphere, M.redLight, zp.x, 5.35, z, 0.16, 0.16, 0.16, 0, 0, 0, { cast: false });
    // base plates & hazard
    B.add(U.box, M.hazard, zp.x - 1.45, 0.08, z, 0.6, 0.16, 0.6); B.add(U.box, M.hazard, zp.x + 1.45, 0.08, z, 0.6, 0.16, 0.6);
  }
  // sagging cable as segments
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = i / n, b2 = (i + 1) / n;
    const ya = zp.y + 0.2 - 0.5 * Math.sin(Math.PI * a), yb = zp.y + 0.2 - 0.5 * Math.sin(Math.PI * b2);
    const za = z0 + (z1 - z0) * a, zb = z0 + (z1 - z0) * b2;
    B.seg(U.cyl8, M.cable, zp.x, ya, za, zp.x, yb, zb, 0.03, { cast: false });
  }
}

export function buildDish(B, M, x, y, z, ry, s = 1) {
  const U = unitGeos();
  B.add(U.cyl8, M.dark, x, y + 0.4 * s, z, 0.06 * s, 0.8 * s, 0.06 * s);
  B.add(U.dish, M.white, x, y + 0.85 * s, z, 1.1 * s, 0.6 * s, 1.1 * s, -1.1, ry, 0);
  B.add(U.cyl8, M.dark, x + Math.sin(ry) * 0.25 * s, y + 1.0 * s, z + Math.cos(ry) * 0.25 * s, 0.025 * s, 0.5 * s, 0.025 * s, 0.9, ry, 0);
}

export function buildAntenna(B, M, x, y, z, h = 5) {
  const U = unitGeos();
  B.add(U.cyl8, M.metal, x, y + h / 2, z, 0.08, h, 0.08);
  for (let k = 1; k < 4; k++) B.add(U.box, M.metal, x, y + h * k / 4.2, z, 0.9 - k * 0.18, 0.03, 0.03);
  B.add(U.sphere, M.redLight, x, y + h + 0.06, z, 0.14, 0.14, 0.14, 0, 0, 0, { cast: false });
  // guy wires
  for (const [dx, dz] of [[0.9, 0], [-0.9, 0], [0, 0.9]]) {
    B.seg(U.cyl8, M.cable, x, y + h * 0.6, z, x + dx, y, z + dz, 0.012, { cast: false });
  }
}

export function buildCrane(B, M, x, y, z, h, dir, rnd) {
  const U = unitGeos();
  // lattice mast
  const w = 1.4;
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.add(U.box, M.yellow, x + dx * w / 2, y + h / 2, z + dz * w / 2, 0.12, h, 0.12);
  for (let yy = 1.2; yy < h; yy += 1.6) {
    B.add(U.box, M.yellow, x, y + yy, z - w / 2, w, 0.07, 0.07); B.add(U.box, M.yellow, x, y + yy, z + w / 2, w, 0.07, 0.07);
    B.add(U.box, M.yellow, x - w / 2, y + yy, z, 0.07, 0.07, w); B.add(U.box, M.yellow, x + w / 2, y + yy, z, 0.07, 0.07, w);
    B.add(U.box, M.yellow, x, y + yy + 0.8, z - w / 2, 0.06, 2.1, 0.06, 0, 0, 0.75); B.add(U.box, M.yellow, x, y + yy + 0.8, z + w / 2, 0.06, 2.1, 0.06, 0, 0, -0.75);
  }
  // jib and counter-jib
  // jib runs along the street (z) so it never hangs over the lanes
  const jl = 22, cl = 8;
  B.add(U.box, M.yellow, x, y + h + 0.4, z - dir * jl / 2, 0.9, 0.5, jl);
  B.add(U.box, M.yellow, x, y + h + 0.4, z + dir * cl / 2, 0.9, 0.5, cl);
  B.add(U.box, M.concrete, x, y + h - 0.4, z + dir * (cl - 1), 1.2, 1.4, 1.8);
  B.add(U.box, M.yellow, x, y + h + 2.2, z, 0.6, 3.6, 0.6);
  B.seg(U.cyl8, M.cable, x, y + h + 4.0, z, x, y + h + 0.6, z - dir * jl, 0.03, { cast: false });
  B.seg(U.cyl8, M.cable, x, y + h + 4.0, z, x, y + h + 0.6, z + dir * (cl - 1), 0.03, { cast: false });
  B.add(U.box, M.white, x, y + h - 0.4, z - dir * 0.9, 1.3, 1.2, 1.2);
  B.add(U.sphere, M.redLight, x, y + h + 0.8, z - dir * jl, 0.25, 0.25, 0.25, 0, 0, 0, { cast: false });
  B.add(U.sphere, M.redLight, x, y + h + 4.1, z, 0.25, 0.25, 0.25, 0, 0, 0, { cast: false });
  // hook line
  const hz = z - dir * jl * (0.45 + rnd() * 0.4), hl = 6 + rnd() * 8;
  B.add(U.cyl8, M.cable, x, y + h - hl / 2, hz, 0.03, hl, 0.03);
  B.add(U.box, M.yellow, x, y + h - hl - 0.3, hz, 0.3, 0.6, 0.5);
}

export function buildNeonSign(B, M, x, y, z, ry, idx, w = 4) {
  const U = unitGeos();
  const neon = M.neon[idx % M.neon.length];
  B.add(U.box, M.dark, x, y, z, w, 1.4, 0.2, 0, ry, 0);
  const c = Math.cos(ry), s = Math.sin(ry);
  // glowing letter bars
  const n = Math.floor(w / 0.55);
  for (let i = 0; i < n; i++) {
    const off = -w / 2 + 0.35 + i * 0.55;
    const hh = 0.4 + ((i * 37) % 5) * 0.12;
    B.add(U.box, neon, x + c * off + s * 0.13, y, z - s * off + c * 0.13, 0.1, hh, 0.06, 0, ry, 0, { cast: false });
  }
  B.add(U.box, neon, x + s * 0.13, y - 0.62, z + c * 0.13, w * 0.9, 0.06, 0.06, 0, ry, 0, { cast: false });
}

// ───────────── coin geometry ─────────────
export function coinGeometry() {
  const pts = [new THREE.Vector2(0, 0.035), new THREE.Vector2(0.26, 0.035), new THREE.Vector2(0.3, 0.06), new THREE.Vector2(0.33, 0.05), new THREE.Vector2(0.34, 0), new THREE.Vector2(0.33, -0.05), new THREE.Vector2(0.3, -0.06), new THREE.Vector2(0.26, -0.035), new THREE.Vector2(0, -0.035)];
  const g = new THREE.LatheGeometry(pts, 28);
  g.rotateX(Math.PI / 2);
  // planar UV for emblem bump
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, 0.5 + pos.getX(i) / 0.68, 0.5 + pos.getY(i) / 0.68);
  g.computeVertexNormals();
  return g;
}

// ───────────── power-up models ─────────────
export function powerModel(type) {
  const g = new THREE.Group();
  const std = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.35, metalness: 0.5 }, o));
  const tint = { magnet: '#ff4b4b', shield: '#3fa9ff', jet: '#ffb020', double: '#b45bff' }[type];
  const inner = new THREE.Group(); g.add(inner);
  if (type === 'magnet') {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.1, 12, 24, Math.PI), std('#e2262b', { metalness: 0.3 }));
    arc.rotation.z = Math.PI; inner.add(arc);
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.18, 14), std('#e2262b', { metalness: 0.3 })); leg.position.set(s * 0.28, 0.09, 0); inner.add(leg);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.14, 14), std('#e8eef2', { metalness: 0.9, roughness: 0.2 })); tip.position.set(s * 0.28, 0.25, 0); inner.add(tip);
    }
    inner.position.y = -0.05;
  } else if (type === 'shield') {
    const s = new THREE.Shape();
    s.moveTo(0, 0.36); s.quadraticCurveTo(0.2, 0.3, 0.3, 0.32); s.lineTo(0.3, 0.02); s.quadraticCurveTo(0.28, -0.25, 0, -0.38); s.quadraticCurveTo(-0.28, -0.25, -0.3, 0.02); s.lineTo(-0.3, 0.32); s.quadraticCurveTo(-0.2, 0.3, 0, 0.36);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 3 });
    geo.translate(0, 0, -0.04);
    inner.add(new THREE.Mesh(geo, std('#2b8cff', { metalness: 0.7, roughness: 0.25 })));
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.4, 0.2), std('#ffffff', { metalness: 0.2 })); inner.add(cross);
    const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.2), std('#ffffff', { metalness: 0.2 })); cross2.position.y = 0.06; inner.add(cross2);
  } else if (type === 'jet') {
    for (const s of [-1, 1]) {
      const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.3, 6, 14), std('#d9dde2', { metalness: 0.85, roughness: 0.25 })); tank.position.x = s * 0.13; inner.add(tank);
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.1, 12), std('#333')); noz.position.set(s * 0.13, -0.3, 0); inner.add(noz);
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.25, 10), new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })); fl.position.set(s * 0.13, -0.47, 0); fl.rotation.x = Math.PI; inner.add(fl);
    }
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.2), std('#ff9a1f', { metalness: 0.2 })); inner.add(strap);
  } else {
    const disk = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 28), std('#8f3bff', { metalness: 0.6, roughness: 0.25 }));
    disk.rotation.x = Math.PI / 2; inner.add(disk);
    const lbl = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ map: TX.iconTexture('double'), transparent: true }));
    lbl.position.z = 0.045; inner.add(lbl);
    const lbl2 = lbl.clone(); lbl2.rotation.y = Math.PI; lbl2.position.z = -0.045; inner.add(lbl2);
  }
  inner.traverse(o => { if (o.isMesh) o.castShadow = true; });
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.6, 24, 16), new THREE.MeshPhysicalMaterial({ color: tint, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0, clearcoat: 1, emissive: tint, emissiveIntensity: 0.35, depthWrite: false }));
  g.add(bubble);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.025, 6, 40), new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.rotation.x = Math.PI / 2; g.add(ring);
  g.userData = { inner, ring, bubble, type };
  return g;
}

// ───────────── chaser drone ─────────────
export function droneModel() {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: '#2b2f36', roughness: 0.35, metalness: 0.7 });
  const shell = new THREE.MeshStandardMaterial({ color: '#e9ecef', roughness: 0.3, metalness: 0.3 });
  const red = new THREE.MeshStandardMaterial({ color: '#ff1a1a', emissive: '#ff1a1a', emissiveIntensity: 3 });
  const core = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.22, 0.9, 3, 0.08), shell); g.add(core);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), body); dome.position.y = 0.1; g.add(dome);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), red); eye.position.set(0, -0.05, -0.45); g.add(eye);
  const lens = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 8, 20), body); lens.position.set(0, -0.05, -0.44); g.add(lens);
  const rotors = [];
  for (const [x, z] of [[-0.62, -0.55], [0.62, -0.55], [-0.62, 0.55], [0.62, 0.55]]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x) * 1.3, 0.06, 0.1), body);
    arm.position.set(x / 2, 0.02, z / 2); arm.rotation.y = Math.atan2(z, x) * -1; arm.scale.x = 1; arm.lookAt(0, 0.02, 0); arm.rotateY(Math.PI / 2); g.add(arm);
    const mot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.14, 12), body); mot.position.set(x, 0.06, z); g.add(mot);
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 6, 28), shell); guard.position.set(x, 0.1, z); guard.rotation.x = Math.PI / 2; g.add(guard);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.01, 0.07), body); blade.position.set(x, 0.14, z); g.add(blade);
    const blur = new THREE.Mesh(new THREE.CircleGeometry(0.32, 24), new THREE.MeshBasicMaterial({ color: '#cfd6de', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
    blur.rotation.x = -Math.PI / 2; blur.position.set(x, 0.15, z); g.add(blur);
    rotors.push(blade);
  }
  const beam = new THREE.Mesh(new THREE.ConeGeometry(1.4, 5, 24, 1, true), new THREE.MeshBasicMaterial({ color: '#ff6b5b', transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.set(0, -0.4, -2.6); beam.rotation.x = -Math.PI / 2 - 0.45; g.add(beam);
  const light = new THREE.PointLight('#ff3020', 6, 8, 2); light.position.set(0, -0.2, -0.6); g.add(light);
  g.traverse(o => { if (o.isMesh && o !== beam) o.castShadow = true; });
  g.userData = { rotors, eye, light, beam };
  return g;
}

// ───────────── birds ─────────────
export function birdModel(mat) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.22, 4, 8), mat); body.rotation.x = Math.PI / 2; g.add(body);
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.08, 0.55, 0, 0.05, 0, 0, 0.14, 0, 0, -0.08, 0, 0, 0.14, 0.55, 0, 0.05], 3));
  wingGeo.computeVertexNormals();
  const wl = new THREE.Mesh(wingGeo, mat); const wr = new THREE.Mesh(wingGeo, mat); wr.scale.x = -1;
  g.add(wl, wr);
  g.userData = { wl, wr };
  return g;
}
