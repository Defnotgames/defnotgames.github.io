// Arena layouts, themes and arena construction.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';
import { normalMapFrom, worldTint } from '../shared/surface.js';

export const T = 2; // tile size in world units

// Top halves are mirrored (180° rotation) to build fair, point-symmetric arenas.
// '#' wall  'r' rock/pillar  'c' crate  'w' destructible wall  'o' explosive barrels
// 'E' enemy spawn  'V' versus spawn for player 2 (mirrors into 'P', player 1)
const LAYOUTS = [
  {
    theme: 'desert', name: 'Dune Outpost',
    top: [
      'E.........c..c........E.',
      '..rr..............V.rr..',
      '..r...ww....o....ww..r..',
      '......w...........w.....',
      '...c.....##...##.....c..',
      '........#.......#.......',
      '.cc..o.....cc.......o...',
      '....rr..w........w..r...',
    ],
    extraE: [[9, 23], [12, 23]],
    marks: [['star', 0, 0, 7, 0]],
  },
  {
    theme: 'snow', name: 'Frostbite Base',
    top: [
      'E.........ww..........E.',
      '...##.............V.##..',
      '...#..c..o....o..c...#..',
      '......c..........c......',
      '.ww.....rr....rr.....ww.',
      '........r......r........',
      '...c..ww..........ww..c.',
      '..........#..#..........',
    ],
    extraE: [[9, 23], [12, 23]],
    marks: [['heli', 0, 0, 7, 0]],
  },
  {
    theme: 'neon', name: 'Neon Foundry',
    top: [
      'E..........E...........E',
      '..#..c...........c..#V..',
      '..#..c..##.o.##..c..#...',
      '..........#...#.........',
      '....ww............ww....',
      '.rr.....cc....cc.....rr.',
      '.r....o..........o....r.',
      '........w..rr..w........',
    ],
    extraE: [[9, 23], [12, 23]],
    marks: [['arrow', -6, 0, 5, Math.PI / 2], ['arrow', 6, 0, 5, -Math.PI / 2], ['hazard', 0, -13, 3, 0]],
  },
];

function expand(L) {
  const rows = L.top.slice();
  for (let r = L.top.length - 1; r >= 0; r--) rows.push([...L.top[r]].reverse().map(ch => ch === 'E' ? '.' : ch === 'V' ? 'P' : ch).join(''));
  for (const [r, c] of L.extraE) rows[r] = rows[r].substring(0, c) + 'E' + rows[r].substring(c + 1);
  // put player 2 next to player 1
  outer: for (let r = 0; r < rows.length; r++) {
    const c = rows[r].indexOf('P');
    if (c < 0) continue;
    for (const [dr, dc] of [[0, 1], [0, -1], [-1, 0], [1, 0], [-1, 1]]) {
      const rr = r + dr, cc = c + dc;
      if (rows[rr] && rows[rr][cc] === '.') { rows[rr] = rows[rr].substring(0, cc) + 'Q' + rows[rr].substring(cc + 1); break outer; }
    }
  }
  const w = rows[0].length + 2;
  return ['#'.repeat(w), ...rows.map(r => '#' + r + '#'), '#'.repeat(w)];
}
export const MAPS = LAYOUTS.map(L => ({ ...L, rows: expand(L) }));

export const THEMES = {
  desert: {
    bg: 0xd9b884, fog: [0xd9b884, 55, 120], sun: [0xffe9c8, 2.1], sunDir: [-0.55, 1, 0.4], hemi: [0xfff3dc, 0x8a6a40, 0.45], env: 0.35, exposure: 0.88, bloom: 0.2, bloomT: 1.25,
    floorTex: TX.floorSand, floorMat: { roughness: 0.95, metalness: 0 }, ambient: 'dust',
  },
  snow: {
    bg: 0xc2cfdc, fog: [0xc2cfdc, 45, 105], sun: [0xeaf2ff, 1.9], sunDir: [0.45, 1, 0.5], hemi: [0xe2ebff, 0x6c7888, 0.55], env: 0.4, exposure: 0.78, bloom: 0.15, bloomT: 1.6,
    floorTex: TX.floorSnow, floorMat: { roughness: 0.82, metalness: 0 }, ambient: 'snow',
  },
  neon: {
    bg: 0x070712, fog: [0x0a0a1c, 40, 95], sun: [0x8b9cff, 1.0], sunDir: [-0.35, 1, -0.3], hemi: [0x5060b0, 0x140a20, 0.55], env: 0.4, exposure: 1.05, bloom: 0.6, bloomT: 0.82,
    floorTex: TX.floorNeon, floorMat: { roughness: 0.42, metalness: 0.55 }, ambient: 'embers',
  },
};

// ---------------------------------------------------------------------------------------------
const geoCache = {};
const matCache = {};
function once(cache, key, fn) { return cache[key] || (cache[key] = fn()); }
const rb = (w, h, d, r = 0.06, s = 2) => new RoundedBoxGeometry(w, h, d, s, r);

function boulderGeo(seed, snowy) {
  const r = TX.rng(seed);
  let g = new THREE.IcosahedronGeometry(1, 7);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position, v = new THREE.Vector3();
  const offs = []; for (let k = 0; k < 6; k++) offs.push([r() * 6, r() * 6, r() * 6, 1 + r() * 2.5]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let n = 0; for (const [a, b, c, f] of offs) n += Math.sin(v.x * f + a) * Math.sin(v.y * f + b) * Math.sin(v.z * f + c) / f;
    n += 0.16 * Math.abs(Math.sin(v.x * 5.1 + offs[0][0]) * Math.sin(v.y * 6.3 + offs[1][0]) * Math.sin(v.z * 5.7)) - 0.05 * Math.abs(Math.sin(v.y * 13 + v.x * 3));
    v.multiplyScalar(1 + n * 0.5); v.y *= 0.8; if (v.y < -0.3) v.y = -0.3 + (v.y + 0.3) * 0.2;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const up = n.getY(i), sn = snowy && up > 0.5 ? 1 : 0, k = 0.85 + r() * 0.25;
    col.set(sn ? [1, 1, 1.03] : [k, k * 0.98, k * 0.95], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * 0.5 + p.getZ(i) * 0.2; uv[i * 2 + 1] = p.getY(i) * 0.6; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.translate(0, 0.3, 0);
  return g;
}

// Fort masonry: staggered courses of slightly uneven dressed stone with a battlement on top.
function masonryGeo() {
  const r = TX.rng(314), parts = [];
  const stone = (w, h, d, x, y, z) => {
    const g = rb(w - 0.03, h - 0.03, d - 0.03, 0.05, 2);
    g.translate(x + (r() - 0.5) * 0.03, y, z + (r() - 0.5) * 0.03);
    const n = g.attributes.position.count, k = 0.78 + r() * 0.3, col = new Float32Array(n * 3), uv = g.attributes.uv, ou = r(), ov = r(), p = g.attributes.position;
    for (let i = 0; i < n; i++) { const ao = 0.72 + 0.28 * Math.min(1, p.getY(i) / 0.7); col.set([k * ao, k * ao * (0.96 + r() * 0.01), k * ao * 0.94], i * 3); uv.setXY(i, uv.getX(i) * 0.45 + ou, uv.getY(i) * 0.3 + ov); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g.index ? g.toNonIndexed() : g);
  };
  const H = 0.5;
  for (let c = 0; c < 4; c++) {
    const y = H * (c + 0.5), s = c % 2 ? 0.35 : 0.65;
    for (const [z, d] of [[-0.5, 1], [0.5, 1]]) { const q = z < 0 ? s : 1 - s; stone(2 * q, H, d, -1 + q, y, z); stone(2 * (1 - q), H, d, 1 - (1 - q), y, z); }
  }
  stone(0.92, 0.42, 0.92, -0.52, 2.18, -0.52); stone(0.92, 0.42, 0.92, 0.52, 2.18, 0.52);
  return mergeGeometries(parts, false);
}

function barrelCluster() {
  const prof = [[0, 0], [0.36, 0], [0.38, 0.05], [0.38, 0.25], [0.4, 0.28], [0.38, 0.31], [0.38, 0.76], [0.4, 0.79], [0.38, 0.82], [0.38, 1.05], [0.36, 1.1], [0, 1.1]]
    .map(([a, b]) => new THREE.Vector2(a, b));
  const one = new THREE.LatheGeometry(prof, 20);
  const parts = [];
  for (const [x, z, s] of [[-0.42, -0.3, 1], [0.42, -0.25, 0.95], [0.0, 0.42, 1.05]]) {
    const g = one.clone(); g.scale(s, s, s); g.rotateY(Math.random() * 6); g.translate(x, 0, z); parts.push(g);
  }
  return mergeGeometries(parts, false);
}

function sandbagGeo() {
  const parts = [];
  for (let row = 0; row < 4; row++) {
    const n = row % 2 ? 2 : 3, w = row % 2 ? 0.95 : 0.66;
    for (let k = 0; k < n; k++) for (const z of [-0.45, 0.45]) {
      const g = rb(w * 0.98, 0.36, 0.86, 0.15, 3);
      g.translate(-0.97 + w / 2 + k * w + (row % 2 ? 0.02 : 0), 0.18 + row * 0.34, z);
      parts.push(g.index ? g.toNonIndexed() : g);
    }
  }
  return mergeGeometries(parts, false);
}

function palmParts(seed) {
  const r = TX.rng(seed);
  const pts = []; const lean = 0.5 + r() * 0.8, h = 4.5 + r() * 2.5;
  for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector3(lean * t * t, t * h, 0)); }
  const trunk = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.18, 8, false);
  const fronds = [];
  for (let k = 0; k < 8; k++) {
    const g = new THREE.PlaneGeometry(2.6, 0.55, 8, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 1.3; const y = p.getY(i); p.setXYZ(i, x, -x * x * 0.14, y * Math.sin(Math.PI * x / 2.6) * 1.1); }
    g.computeVertexNormals();
    g.rotateY(k / 8 * Math.PI * 2 + r()); g.rotateZ(0); g.translate(lean, h, 0);
    fronds.push(g);
  }
  return { trunk, fronds: mergeGeometries(fronds, false) };
}

function pineParts() {
  const green = [], snow = [];
  const trunk = new THREE.CylinderGeometry(0.14, 0.2, 1.2, 8); trunk.translate(0, 0.6, 0);
  for (let i = 0; i < 4; i++) {
    const r = 1.6 - i * 0.32, y = 1.0 + i * 1.05;
    const c = new THREE.ConeGeometry(r, 1.7, 10); c.translate(0, y + 0.85, 0); green.push(c);
    const s = new THREE.ConeGeometry(r * 0.72, 0.7, 10); s.translate(0, y + 1.42, 0); snow.push(s);
  }
  return { trunk, green: mergeGeometries(green, false), snow: mergeGeometries(snow, false) };
}

function windowTex() {
  return once(matCache, 'windowsTex', () => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 128, 256);
    for (let y = 6; y < 256; y += 12) for (let x = 6; x < 128; x += 14) {
      if (Math.random() < 0.45) continue;
      const hue = Math.random() < 0.7 ? '#36d6ff' : (Math.random() < 0.5 ? '#ff3ab0' : '#ffd46a');
      g.fillStyle = hue; g.globalAlpha = 0.4 + Math.random() * 0.6; g.fillRect(x, y, 8, 5);
    }
    g.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  });
}

// Instanced helper: several mesh parts sharing one transform list.
function instanced(group, parts, mats4, { cast = true, receive = true } = {}) {
  const out = [];
  for (const { geo, mat } of parts) {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, mats4.length));
    m.count = mats4.length;
    mats4.forEach((M, i) => m.setMatrixAt(i, M));
    if (mats4.length) { m.setColorAt(0, new THREE.Color(1, 1, 1)); for (let i = 0; i < mats4.length; i++) m.setColorAt(i, new THREE.Color(1, 1, 1)); }
    m.castShadow = cast; m.receiveShadow = receive;
    m.computeBoundingSphere();
    group.add(m); out.push(m);
  }
  return out;
}
const _M = new THREE.Matrix4(), _Q = new THREE.Quaternion(), _E = new THREE.Euler(), _P = new THREE.Vector3(), _S = new THREE.Vector3();
function mat4(x, y, z, ry = 0, s = 1, sy = s, rx = 0, rz = 0) { return new THREE.Matrix4().compose(_P.set(x, y, z), _Q.setFromEuler(_E.set(rx, ry, rz)), _S.set(s, sy, s)); }

function themeParts(theme) {
  return once(geoCache, theme, () => {
    const P = {};
    const std = (o) => { if (o.map && !o.emissiveMap && !o.normalMap) o.normalMap = normalMapFrom(o.map, 2.2); return new THREE.MeshStandardMaterial(o); };
    if (theme === 'desert') {
      const blockMat = std({ map: TX.stone(), color: 0xe0b983, roughness: 0.92, vertexColors: true });
      P.wall = [{ geo: masonryGeo(), mat: blockMat, y: 0 }];
      P.rock = [{ geo: boulderGeo(11, false), mat: std({ vertexColors: true, color: 0xa88560, roughness: 0.95, map: TX.stone(), normalMap: normalMapFrom(TX.stone(), 3) }), y: 0, s: 1.15 }];
      P.crate = [{ geo: rb(1.7, 1.7, 1.7, 0.05), mat: std({ map: TX.wood(), roughness: 0.8 }), y: 0.85 }];
      P.crateTop = { geo: rb(0.9, 0.9, 0.9, 0.04), mat: P.crate[0].mat };
      P.dwall = [{ geo: rb(2, 1.5, 2, 0.05), mat: std({ map: TX.adobe(), roughness: 0.95 }), y: 0.75 }, { geo: rb(2.04, 0.12, 2.04, 0.04), mat: std({ map: TX.adobe(), color: 0xd8c2a0, roughness: 0.9 }), y: 1.55 }];
      P.barrel = [{ geo: barrelCluster(), mat: std({ map: TX.barrelTex('fuel'), roughness: 0.5, metalness: 0.4 }), y: 0 }];
      P.wallColor = 0xc9a46a; P.crateColor = 0xa5743f; P.dwallColor = 0xb98a5a;
    } else if (theme === 'snow') {
      P.wall = [{ geo: rb(2, 1.75, 2, 0.06), mat: std({ map: TX.concrete(), roughness: 0.85 }), y: 0.875 }, { geo: rb(2.05, 0.24, 2.05, 0.11, 3), mat: std({ color: 0xf4f8ff, roughness: 0.7 }), y: 1.8 }];
      P.rock = [{ geo: boulderGeo(23, true), mat: std({ vertexColors: true, color: 0x9aa2ab, roughness: 0.9, map: TX.stone(), normalMap: normalMapFrom(TX.stone(), 3) }), y: 0, s: 1.15 }];
      P.crate = [{ geo: rb(1.7, 1.7, 1.7, 0.05), mat: std({ map: TX.milCrate(), roughness: 0.7, metalness: 0.2 }), y: 0.85 }];
      P.crateTop = { geo: rb(0.9, 0.9, 0.9, 0.04), mat: P.crate[0].mat };
      P.dwall = [{ geo: sandbagGeo(), mat: std({ map: TX.canvasBag(), roughness: 0.95, color: 0xe8e4da }), y: 0 }];
      P.barrel = [{ geo: barrelCluster(), mat: std({ map: TX.barrelTex('fuel'), roughness: 0.5, metalness: 0.4 }), y: 0 }];
      P.wallColor = 0x9a9ea2; P.crateColor = 0x56604a; P.dwallColor = 0xb3a37f;
    } else {
      P.wall = [{ geo: rb(2, 2.4, 2, 0.05), mat: std({ map: TX.steel(), emissiveMap: TX.steelEmissive(), emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.4, metalness: 0.8 }), y: 1.2 }];
      const pil = new THREE.CylinderGeometry(0.78, 0.85, 3.2, 8); pil.translate(0, 1.6, 0);
      const bands = mergeGeometries([0.35, 2.85].map(y => { const g = new THREE.CylinderGeometry(0.87, 0.87, 0.07, 8); g.translate(0, y, 0); return g; }), false);
      P.rock = [{ geo: pil, mat: std({ map: TX.steel(), roughness: 0.4, metalness: 0.85 }), y: 0 }, { geo: bands, mat: std({ color: 0x111111, emissive: 0x12b8ff, emissiveIntensity: 1.1 }), y: 0 }];
      P.crate = [{ geo: rb(1.7, 1.7, 1.7, 0.05), mat: std({ map: TX.neonCrate(), emissiveMap: TX.neonCrateE(), emissive: 0xffffff, emissiveIntensity: 1.4, roughness: 0.5, metalness: 0.5 }), y: 0.85 }];
      P.crateTop = { geo: rb(0.9, 0.9, 0.9, 0.04), mat: P.crate[0].mat };
      P.dwall = [{ geo: rb(1.94, 1.6, 1.94, 0.06), mat: std({ map: TX.glassWall(), emissiveMap: TX.glassWallE(), emissive: 0xffffff, emissiveIntensity: 1.3, roughness: 0.15, metalness: 0.6 }), y: 0.8 }];
      P.barrel = [{ geo: barrelCluster(), mat: std({ map: TX.barrelTex('toxic'), emissive: 0x1aff50, emissiveIntensity: 0.25, roughness: 0.4, metalness: 0.5 }), y: 0 }];
      P.wallColor = 0x3d424e; P.crateColor = 0x6a40c0; P.dwallColor = 0x9d3cff;
    }
    return P;
  });
}

// ---------------------------------------------------------------------------------------------
export function buildArena(scene, index, renderer) {
  const def = MAPS[index % MAPS.length];
  const theme = THEMES[def.theme];
  const rows = def.rows, H = rows.length, W = rows[0].length;
  const group = new THREE.Group(); group.name = 'arena';
  const parts = themeParts(def.theme);
  const rnd = TX.rng(index * 977 + 13);

  const toWorld = (i, j) => ({ x: (i - W / 2 + 0.5) * T, z: (j - H / 2 + 0.5) * T });
  const grid = new Array(W * H).fill(null);
  const spawns = { P: null, Q: null, V: null, E: [] };
  const lists = { wall: [], rock: [], crate: [], crateTop: [], dwall: [], barrel: [] };
  const cells = [];

  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const ch = rows[j][i], { x, z } = toWorld(i, j);
    const add = (type, hp) => { const c = { type, hp, maxHp: hp, i, j, x, z, parts: [] }; grid[j * W + i] = c; cells.push(c); return c; };
    if (ch === '#') { const c = add('wall', Infinity); c.k = lists.wall.length; lists.wall.push({ c, M: mat4(x, 0, z, 0, 1, 0.92 + rnd() * 0.16) }); }
    else if (ch === 'r') { const c = add('rock', Infinity); lists.rock.push({ c, M: mat4(x, 0, z, rnd() * 6.28, 1.0, 0.9 + rnd() * 0.4) }); }
    else if (ch === 'c') {
      const c = add('crate', 2); const ry = (rnd() - 0.5) * 0.25;
      lists.crate.push({ c, M: mat4(x, 0, z, ry) });
      if (rnd() < 0.35) lists.crateTop.push({ c, M: mat4(x + (rnd() - 0.5) * 0.5, 1.7, z + (rnd() - 0.5) * 0.5, rnd() * 6) });
    }
    else if (ch === 'w') {
      const c = add('dwall', 4);
      const horiz = rows[j][i - 1] === 'w' || rows[j][i + 1] === 'w';
      lists.dwall.push({ c, M: mat4(x, 0, z, horiz ? 0 : Math.PI / 2) });
    }
    else if (ch === 'o') { const c = add('barrel', 1); lists.barrel.push({ c, M: mat4(x, 0, z, rnd() * 6) }); }
    else if (ch === 'P') spawns.P = { x, z, i, j };
    else if (ch === 'Q') spawns.Q = { x, z, i, j };
    else if (ch === 'V') spawns.V = { x, z, i, j };
    else if (ch === 'E') spawns.E.push({ x, z, i, j });
  }

  // instanced solids; each cell remembers its instance indices for removal/tinting
  const buildList = (key, partDefs) => {
    const list = lists[key];
    if (!list.length) return;
    for (const pd of partDefs) {
      const s = pd.s || 1;
      const Ms = list.map(({ M }) => { const m = M.clone(); const off = new THREE.Matrix4().compose(_P.set(0, pd.y, 0), _Q.identity(), _S.set(s, s, s)); return m.multiply(off); });
      const [mesh] = instanced(group, [{ geo: pd.geo, mat: pd.mat }], Ms);
      list.forEach(({ c }, k) => c.parts.push({ mesh, k }));
    }
  };
  buildList('wall', parts.wall);
  buildList('rock', parts.rock);
  buildList('crate', parts.crate);
  buildList('crateTop', [{ geo: parts.crateTop.geo, mat: parts.crateTop.mat, y: 0.45 }]);
  buildList('dwall', parts.dwall);
  buildList('barrel', parts.barrel);
  for (const c of cells) c.color = c.type === 'crate' ? parts.crateColor : c.type === 'dwall' ? parts.dwallColor : c.type === 'barrel' ? 0xb8261c : parts.wallColor;

  // ground
  const ft = theme.floorTex().clone(); ft.needsUpdate = true; ft.repeat.set(30, 30);
  const fm = new THREE.MeshStandardMaterial({ map: ft, ...theme.floorMat });
  fm.normalMap = normalMapFrom(ft, def.theme === 'snow' ? 3.5 : 2.6);
  if (def.theme !== 'neon') worldTint(fm, def.theme === 'desert'
    ? `float n = sfFbm(wp.xz * 0.11), t = sfFbm(wp.xz * 0.5 + 40.0); diffuseColor.rgb *= mix(vec3(0.74, 0.68, 0.6), vec3(1.12, 1.08, 1.02), n); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.28, 0.17), smoothstep(0.6, 0.78, t) * 0.4);`
    : `float n = sfFbm(wp.xz * 0.12); diffuseColor.rgb *= mix(vec3(0.76, 0.84, 0.95), vec3(1.05), n);`);
  if (def.theme === 'neon') { const e = TX.floorNeonEmissive().clone(); e.needsUpdate = true; e.repeat.set(30, 30); fm.emissiveMap = e; fm.emissive = new THREE.Color(0xffffff); fm.emissiveIntensity = 1.2; }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), fm);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; group.add(ground);

  // painted markings
  for (const [kind, x, z, s, rot] of def.marks) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshStandardMaterial({ map: TX.marking(kind), transparent: true, depthWrite: false, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2,
      emissive: kind === 'arrow' ? 0x20e0ff : 0x000000, emissiveMap: kind === 'arrow' ? TX.marking(kind) : null, emissiveIntensity: 1 }));
    m.rotation.x = -Math.PI / 2; m.rotation.z = rot; m.position.set(x, 0.015, z); m.receiveShadow = true; group.add(m);
  }

  decorate(group, def.theme, W * T, H * T, rnd);

  scene.add(group);
  const halfW = W * T / 2, halfH = H * T / 2;
  const arena = {
    def, theme, W, H, grid, cells, spawns, group,
    bounds: { minX: -halfW + T, maxX: halfW - T, minZ: -halfH + T, maxZ: halfH - T },
    toWorld,
    tileOf(x, z) { return { i: Math.floor(x / T + W / 2), j: Math.floor(z / T + H / 2) }; },
    cell(i, j) { if (i < 0 || j < 0 || i >= W || j >= H) return { type: 'wall', hp: Infinity }; return grid[j * W + i]; },
    cellAt(x, z) { const { i, j } = this.tileOf(x, z); return this.cell(i, j); },
    solidAt(x, z) { return !!this.cellAt(x, z); },
    removeCell(c) {
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (const { mesh, k } of c.parts) { mesh.setMatrixAt(k, zero); mesh.instanceMatrix.needsUpdate = true; }
      grid[c.j * W + c.i] = null;
    },
    tintCell(c, f) {
      const col = new THREE.Color(f, f * 0.95, f * 0.9);
      for (const { mesh, k } of c.parts) { mesh.setColorAt(k, col); mesh.instanceColor.needsUpdate = true; }
    },
    dispose() {
      scene.remove(group);
      group.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o === ground) { fm.map.dispose(); if (fm.emissiveMap) fm.emissiveMap.dispose(); fm.dispose(); } });
    },
  };
  return arena;
}

// Scenery outside the playfield
function decorate(group, theme, aw, ah, rnd) {
  const ring = (n, minD, maxD, tall = false) => {
    const out = [];
    let guard = 0;
    while (out.length < n && guard++ < n * 30) {
      const x = (rnd() - 0.5) * (aw + maxD * 2), z = (rnd() - 0.5) * (ah + maxD * 2);
      const dx = Math.max(0, Math.abs(x) - aw / 2), dz = Math.max(0, Math.abs(z) - ah / 2), d = Math.max(dx, dz);
      if (d < minD || d > maxD) continue;
      if (tall && z > ah / 2 && dz < 14) continue;
      out.push([x, z]);
    }
    return out;
  };
  const std = (o) => new THREE.MeshStandardMaterial(o);
  if (theme === 'desert') {
    const palm = once(geoCache, 'palm', () => palmParts(5));
    const trunkMat = once(matCache, 'trunk', () => std({ color: 0x7a5a3a, roughness: 0.95, map: TX.adobe() }));
    const leafMat = once(matCache, 'leaf', () => std({ color: 0x4f8a2e, roughness: 0.8, side: THREE.DoubleSide }));
    const pts = ring(22, 2.5, 16, true);
    const Ms = pts.map(([x, z]) => mat4(x, 0, z, rnd() * 6.28, 0.8 + rnd() * 0.5));
    instanced(group, [{ geo: palm.trunk, mat: trunkMat }, { geo: palm.fronds, mat: leafMat }], Ms, { receive: false });
    const rock = once(geoCache, 'drock', () => boulderGeo(77, false));
    const rockMat = once(matCache, 'drockm', () => std({ vertexColors: true, color: 0xa88560, roughness: 0.95, map: TX.stone(), normalMap: normalMapFrom(TX.stone(), 3) }));
    instanced(group, [{ geo: rock, mat: rockMat }], ring(26, 0.5, 18).map(([x, z]) => mat4(x, 0, z, rnd() * 6, 0.6 + rnd() * 1.6)));
    const dune = once(geoCache, 'dune', () => new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2));
    const duneMat = once(matCache, 'dunem', () => { const t = TX.floorSand().clone(); t.needsUpdate = true; t.repeat.set(3, 3); return std({ map: t, roughness: 1 }); });
    instanced(group, [{ geo: dune, mat: duneMat }], ring(16, 8, 30).map(([x, z]) => { const s = 6 + rnd() * 10; return new THREE.Matrix4().compose(_P.set(x, -0.2, z), _Q.setFromEuler(_E.set(0, rnd() * 6, 0)), _S.set(s * 1.6, 1.2 + rnd() * 2.5, s)); }), { cast: false });
  } else if (theme === 'snow') {
    const pine = once(geoCache, 'pine', pineParts);
    const tm = once(matCache, 'ptrunk', () => std({ color: 0x4a3526, roughness: 0.95 }));
    const gm = once(matCache, 'pgreen', () => std({ color: 0x24452f, roughness: 0.9 }));
    const sm = once(matCache, 'psnow', () => std({ color: 0xf6f9ff, roughness: 0.75 }));
    const Ms = ring(70, 1.0, 22, true).map(([x, z]) => mat4(x, 0, z, rnd() * 6.28, 0.7 + rnd() * 0.7));
    instanced(group, [{ geo: pine.trunk, mat: tm }, { geo: pine.green, mat: gm }, { geo: pine.snow, mat: sm }], Ms, { receive: false });
    const rock = once(geoCache, 'srock', () => boulderGeo(41, true));
    const rockMat = once(matCache, 'srockm', () => std({ vertexColors: true, color: 0x8a929b, roughness: 0.9, map: TX.stone(), normalMap: normalMapFrom(TX.stone(), 3) }));
    instanced(group, [{ geo: rock, mat: rockMat }], ring(20, 0.5, 14).map(([x, z]) => mat4(x, 0, z, rnd() * 6, 0.6 + rnd() * 1.3)));
    // fuel tanks
    const tank = once(geoCache, 'ftank', () => { const g = new THREE.CapsuleGeometry(1.2, 3.5, 6, 18); g.rotateZ(Math.PI / 2); g.translate(0, 1.4, 0); return g; });
    const tankMat = once(matCache, 'ftankm', () => std({ color: 0x8b9a7a, roughness: 0.6, metalness: 0.4, map: TX.grime() }));
    instanced(group, [{ geo: tank, mat: tankMat }], [mat4(-aw / 2 - 4, 0, -6, 0.1), mat4(-aw / 2 - 4, 0, -1, 0.05), mat4(aw / 2 + 5, 0, 8, 1.5)]);
  } else {
    const win = windowTex();
    const towerMat = once(matCache, 'tower', () => std({ color: 0x1a1d28, roughness: 0.5, metalness: 0.7, emissiveMap: win, emissive: 0xffffff, emissiveIntensity: 1.3, map: win }));
    const tower = once(geoCache, 'tower', () => { const g = new THREE.BoxGeometry(4, 12, 4); g.translate(0, 6, 0); return g; });
    instanced(group, [{ geo: tower, mat: towerMat }], ring(26, 4, 26, true).map(([x, z]) => new THREE.Matrix4().compose(_P.set(x, 0, z), _Q.identity(), _S.set(0.8 + rnd() * 0.8, 0.5 + rnd() * 1.8, 0.8 + rnd() * 0.8))), { receive: false });
    const pipe = once(geoCache, 'pipe', () => { const g = new THREE.CylinderGeometry(0.45, 0.45, 1, 16); g.rotateX(Math.PI / 2); return g; });
    const pipeMat = once(matCache, 'pipem', () => std({ color: 0x5a6070, roughness: 0.35, metalness: 0.9 }));
    const Ms = [];
    for (const sx of [-1, 1]) for (let k = 0; k < 2; k++) Ms.push(new THREE.Matrix4().compose(_P.set(sx * (aw / 2 + 1.2 + k * 1.1), 0.5 + k * 0.4, 0), _Q.identity(), _S.set(1, 1, ah + 10)));
    for (const sz of [-1, 1]) Ms.push(new THREE.Matrix4().compose(_P.set(0, 0.6, sz * (ah / 2 + 1.4)), _Q.setFromEuler(_E.set(0, Math.PI / 2, 0)), _S.set(1, 1, aw + 10)));
    instanced(group, [{ geo: pipe, mat: pipeMat }], Ms);
    const ringG = once(geoCache, 'pring', () => { const g = new THREE.TorusGeometry(0.5, 0.06, 6, 16); return g; });
    const glowM = once(matCache, 'pglow', () => std({ color: 0x111111, emissive: 0xff2fa8, emissiveIntensity: 2.4 }));
    const Rs = [];
    for (const sx of [-1, 1]) for (let z = -ah / 2; z <= ah / 2; z += 4) Rs.push(mat4(sx * (aw / 2 + 1.2), 0.5, z));
    instanced(group, [{ geo: ringG, mat: glowM }], Rs, { cast: false });
    const stack = once(geoCache, 'stack', () => { const g = new THREE.CylinderGeometry(2.2, 3, 9, 24, 1, true); g.translate(0, 4.5, 0); return g; });
    const stackMat = once(matCache, 'stackm', () => std({ color: 0x2a2e3a, roughness: 0.6, metalness: 0.6, side: THREE.DoubleSide, map: TX.steel() }));
    instanced(group, [{ geo: stack, mat: stackMat }], [mat4(-aw / 2 - 9, 0, ah / 2 + 6), mat4(aw / 2 + 10, 0, -ah / 2 - 5, 0, 1.2)]);
  }
}
