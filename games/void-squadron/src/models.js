// Procedural models. All craft face -Z (forward), +Y up.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Clay } from '../../shared/sculpt.js';
import { panelTexture, glowTexture, rockTexture } from './textures.js';
import { mulberry32, fbm3 } from './util.js';

const V2 = THREE.Vector2;

// ---------- materials ----------
export function glowMat(hex, intensity = 3, opts = {}) {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(intensity), toneMapped: false, ...opts });
  return m;
}

// Additive flame shader for thrusters; uv.y = 1 at tip, 0 at base
export function flameMat(hex, intensity = 3) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(hex).multiplyScalar(intensity) }, uTime: { value: 0 }, uAmp: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uAmp; varying vec2 vUv;
      void main(){ float a = pow(1.0 - vUv.y, 1.6); float f = 0.8 + 0.2*sin(uTime*40.0 + vUv.y*20.0);
        vec3 c = mix(uColor, vec3(2.5), pow(1.0-vUv.y, 6.0));
        gl_FragColor = vec4(c * a * f * uAmp, a * uAmp); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  });
}

export function glowSprite(hex, scale = 1, intensity = 2) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color: new THREE.Color(hex).multiplyScalar(intensity), blending: THREE.AdditiveBlending,
    depthWrite: false, transparent: true, toneMapped: false,
  }));
  s.scale.setScalar(scale);
  return s;
}

const MATS = {};
function hullMat(key, opts) {
  if (MATS[key]) return MATS[key];
  const t = panelTexture(opts);
  const m = new THREE.MeshStandardMaterial({ map: t.map, roughnessMap: t.rough, metalness: opts.metal ?? 0.55, roughness: opts.rough ?? 0.55, color: 0xffffff });
  m.userData.hull = true;
  MATS[key] = m;
  return m;
}
function stdMat(key, color, metal = 0.6, rough = 0.4, extra = {}) {
  if (MATS[key]) return MATS[key];
  MATS[key] = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, ...extra });
  return MATS[key];
}
function canopyMat(tint = 0x0c1830) {
  return new THREE.MeshPhysicalMaterial({
    color: tint, metalness: 0.1, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03,
    transparent: true, opacity: 0.88, envMapIntensity: 2.2, emissive: 0x0a2040, emissiveIntensity: 0.4,
  });
}

// ---------- geometry helpers ----------
function lathe(profile, seg = 24) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new V2(Math.max(0.0001, r), y)), seg);
  g.rotateX(-Math.PI / 2); // +Y axis -> -Z (forward)
  return g;
}
function extrudeShape(pts, depth, bevel = 0.04) {
  const s = new THREE.Shape(pts.map(([x, y]) => new V2(x, y)));
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6 });
}
// planform wing: points are (x outward, f forward). Returns flat geometry in XZ, centered in Y.
function wingGeo(pts, thick = 0.12, bevel = 0.04) {
  const g = extrudeShape(pts, thick, bevel);
  g.rotateX(-Math.PI / 2);
  g.translate(0, -thick / 2, 0);
  return g;
}
// fin in the YZ plane: pts (back, up)
function finGeo(pts, thick = 0.06) {
  const g = extrudeShape(pts, thick, 0.02);
  g.rotateY(-Math.PI / 2);
  g.translate(thick / 2, 0, 0);
  return g;
}
function mesh(geo, mat, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow; m.receiveShadow = shadow;
  return m;
}

// Thruster: nozzle glow disc + additive flame cone + sprite
function thruster(color, radius, length) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.85, 20), glowMat(color, 2.5));
  disc.position.z = 0.01;
  g.add(disc);
  const coneGeo = new THREE.ConeGeometry(radius, length, 16, 1, true);
  coneGeo.translate(0, length / 2, 0);
  coneGeo.rotateX(Math.PI / 2);
  const fm = flameMat(color, 1.15);
  const cone = new THREE.Mesh(coneGeo, fm);
  cone.renderOrder = 5;
  g.add(cone);
  const inner = new THREE.Mesh(coneGeo, flameMat(0xffffff, 0.7));
  inner.scale.set(0.45, 0.45, 0.55);
  g.add(inner);
  const sp = glowSprite(color, radius * 4, 0.35);
  sp.position.z = 0.3;
  g.add(sp);
  g.name = 'thruster';
  g.userData.base = radius * 4;
  return g;
}
// Collect thruster groups once per model (cheap per-frame animation afterwards)
export function collectThrusters(root) {
  const list = [];
  root.traverse((o) => { if (o.name === 'thruster') list.push(o); });
  return list;
}
export function animateThrusters(list, t, throttle = 1) {
  for (const o of list) {
    const cone = o.children[1], inner = o.children[2], sp = o.children[3];
    const f = 0.85 + Math.sin(t * 50 + o.id) * 0.08 + Math.random() * 0.1;
    cone.scale.set(1, 1, throttle * f);
    inner.scale.set(0.45, 0.45, 0.55 * throttle * f);
    sp.scale.setScalar(o.userData.base * (0.6 + throttle * 0.4) * f);
    cone.material.uniforms.uTime.value = t;
    inner.material.uniforms.uTime.value = t;
  }
}

// ---------- player fighter ----------
const PLAYER_SCHEMES = [
  { base: '#8a95a5', accent: '#1f6bff', text: '01', glow: 0x4fb4ff, canopy: 0x0a1a38 },
  { base: '#a0917d', accent: '#ff6a12', text: '02', glow: 0xffa040, canopy: 0x2a1406 },
];
let hullGeo = null;
// Blended fuselage: nose, cockpit shoulders, intakes, engine pods and wing roots in one skin.
function fighterHull() {
  if (hullGeo) return hullGeo;
  const c = new Clay(), sq = [1, 0.72, 1];
  c.cone([0, -0.02, -2.75], [0, 0.0, -1.7], 0.045, 0.25, 0.05, 1, sq).cone([0, 0.0, -1.7], [0, 0.04, -0.4], 0.25, 0.43, 0.2, 1, sq)
    .cone([0, 0.04, -0.4], [0, 0.06, 0.9], 0.43, 0.44, 0.2, 1, sq).cone([0, 0.06, 0.9], [0, 0.0, 1.9], 0.44, 0.27, 0.2, 1, sq)
    .cone([0, 0.3, 0.1], [0, 0.22, 1.7], 0.16, 0.07, 0.22);
  c.pair(0, (s, m) => c
    .cone(m([0.7, -0.07, -0.3]), m([0.82, -0.12, 1.85]), 0.25, 0.26, 0.16, 1, [1, 0.92, 1])
    .cone(m([0.2, -0.02, -1.75]), m([1.15, -0.1, 0.5]), 0.12, 0.5, 0.12, 1, [1, 0.2, 1])
    .cone(m([0.9, -0.1, 0.4]), m([1.5, -0.08, 1.0]), 0.5, 0.35, 0.12, 1, [1, 0.17, 1])
    .box(m([0.72, -0.08, -0.62]), [0.19, 0.16, 0.24], 0.06, 0.03, -1)
    .cone(m([0.13, -0.19, -1.5]), m([0.36, -0.22, -0.2]), 0.015, 0.03, 0.03, -1));   // chine crease
  hullGeo = c.mesh([-2.0, -0.55, -2.9], [2.0, 0.65, 2.25], 0.05);
  const p = hullGeo.attributes.position, uv = hullGeo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + (p.getX(i) + p.getY(i) * 0.4) * 0.3, p.getZ(i) * 0.26 + 0.5);
  return hullGeo;
}
// Aerofoil wing from span fraction t0..t1. thick scales the section; c0..c1 limits the chord covered.
function loftWing(side, t0, t1, thick = 1, c0 = 0, c1 = 1) {
  const NS = 14, NC = 22, pos = [], uv = [], idx = [];
  for (let i = 0; i <= NS; i++) {
    const t = t0 + ((t1 - t0) * i) / NS, x = 0.75 + 2.45 * t, le = -0.75 + 1.9 * t, te = 1.95 - 0.12 * t, ch = te - le;
    const y = -0.1 + 0.2 * t, h = (0.13 * (1 - t) + 0.035) * thick;
    for (let j = 0; j <= NC; j++) {
      const a = (j / NC) * Math.PI * 2, u = c0 + (c1 - c0) * (0.5 - 0.5 * Math.cos(a)), up = Math.sin(a) >= 0 ? 1 : -1;
      const prof = 1.48 * Math.sqrt(u) - 0.63 * u - 1.758 * u * u + 1.4215 * u * u * u - 0.5075 * u ** 4 + 0.012;
      pos.push(side * x, y + up * prof * h * 1.7, le + u * ch - (c1 < 1 ? 0.015 : 0));
      uv.push(0.5 + side * x * 0.3, 0.5 + (le + u * ch) * 0.26);
      if (i < NS && j < NC) { const p = i * (NC + 1) + j, q = p + NC + 1; if (side > 0) idx.push(p, p + 1, q, q, p + 1, q + 1); else idx.push(p, q, p + 1, q, q + 1, p + 1); }
    }
  }
  for (const [row, flip] of [[0, false], [NS, true]]) { // close both ends
    const o = row * (NC + 1);
    for (let j = 1; j < NC - 1; j++) { const t = [o, o + j + 1, o + j]; if (flip !== side < 0) t.reverse(); idx.push(...t); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
export function buildPlayerShip(idx = 0) {
  const S = PLAYER_SCHEMES[idx];
  const hull = hullMat('player' + idx, { base: S.base, accent: S.accent, dark: '#20242c', text: S.text, seed: 11 + idx, metal: 0.35, rough: 0.4 });
  const trim = stdMat('trimDark', 0x262b33, 0.8, 0.3);
  const accent = stdMat('accent' + idx, new THREE.Color(S.accent), 0.5, 0.35);
  const g = new THREE.Group();

  g.add(mesh(fighterHull(), hull));
  const tip = mesh(new THREE.ConeGeometry(0.035, 0.7, 10).rotateX(-Math.PI / 2), trim);
  tip.position.z = -2.95; g.add(tip);
  // canopy
  const can = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  can.scale(0.33, 0.36, 1.0);
  const canopy = mesh(can, canopyMat(S.canopy), false);
  canopy.position.set(0, 0.2, -0.75); g.add(canopy);
  // canopy frame
  const frameCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.22, -1.75), new THREE.Vector3(0, 0.5, -1.1), new THREE.Vector3(0, 0.56, -0.5), new THREE.Vector3(0, 0.38, 0.2),
  ]);
  g.add(mesh(new THREE.TubeGeometry(frameCurve, 20, 0.03, 6), trim));
  const rim = mesh(new THREE.TorusGeometry(1, 0.035, 6, 32), trim);
  rim.scale.set(0.33, 1.0, 1.0); rim.rotation.x = Math.PI / 2; rim.position.set(0, 0.21, -0.75);
  g.add(rim);
  // wings (swept), slight dihedral
  for (const side of [1, -1]) {
    g.add(mesh(loftWing(side, 0, 1, 1), hull));
    g.add(mesh(loftWing(side, 0.72, 0.94, 1.12), accent));           // painted wing band
    g.add(mesh(loftWing(side, 0.05, 0.97, 1.2, 0.0, 0.05), trim));   // dark leading edge
    // wingtip cannon
    const cannon = mesh(new THREE.CylinderGeometry(0.07, 0.11, 2.0, 10).rotateX(Math.PI / 2), trim);
    cannon.position.set(side * 3.1, 0.05, 0.7); g.add(cannon);
    const pod = mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.7, 10).rotateX(Math.PI / 2), accent);
    pod.position.set(side * 3.1, 0.05, 1.2); g.add(pod);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), glowMat(0x80ff9a, 3));
    muzzle.position.set(side * 3.1, 0.05, -0.32); g.add(muzzle);
    // nav light
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), glowMat(side > 0 ? 0x30ff60 : 0xff3030, 2));
    nav.position.set(side * 3.28, 0.06, 1.45); g.add(nav);
    // tail fin (canted)
    const fin = mesh(finGeo([[-0.3, 0], [0.9, 0], [1.15, 1.05], [0.72, 1.1]]), hull);
    fin.position.set(side * 0.42, 0.2, 0.55);
    fin.rotation.z = -side * 0.35;
    g.add(fin);
    const mouth = mesh(new RoundedBoxGeometry(0.36, 0.3, 0.1, 3, 0.06), stdMat('intakeDark', 0x05070a, 0.2, 0.9));
    mouth.position.set(side * 0.735, -0.075, -0.42); g.add(mouth);
    for (let i = 0; i < 3; i++) { const vane = mesh(new THREE.BoxGeometry(0.012, 0.28, 0.2), trim); vane.position.set(side * (0.65 + i * 0.085), -0.075, -0.55); g.add(vane); }
    for (let i = 0; i < 10; i++) { // petal nozzle
      const a = (i / 10) * Math.PI * 2, pt = mesh(new RoundedBoxGeometry(0.14, 0.03, 0.34, 1, 0.01).translate(0, 0.27, 0).rotateX(0.12).rotateZ(a), trim);
      pt.position.set(side * 0.82, -0.12, 2.02); g.add(pt);
    }
    const nozzle = mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.25, 18, 1, true).rotateX(Math.PI / 2), trim);
    nozzle.position.set(side * 0.82, -0.12, 2.1); g.add(nozzle);
    const th = thruster(S.glow, 0.22, 1.6);
    th.position.set(side * 0.82, -0.12, 2.15);
    g.add(th);
  }
  // central exhaust
  const th = thruster(S.glow, 0.18, 1.1);
  th.position.set(0, 0.0, 1.95); g.add(th);
  g.userData.muzzles = [[3.1, 0.05, -0.4], [-3.1, 0.05, -0.4]];
  optimizeModel(g);
  g.scale.setScalar(0.8);
  return g;
}

// ---------- enemies ----------
const ENEMY_PANEL = { base: '#4a4652', accent: '#c0182c', dark: '#16141a', seed: 31, metal: 0.65, rough: 0.45, grime: 0.5 };
function enemyHull() { return hullMat('enemy', { ...ENEMY_PANEL, text: 'Ж' }); }
function enemyHull2() { return hullMat('enemy2', { ...ENEMY_PANEL, base: '#6b6258', accent: '#d8a020', seed: 37, text: '' }); }

export function buildInterceptor() {
  const hull = enemyHull();
  const trim = stdMat('eTrim', 0x1a1820, 0.8, 0.3);
  const red = stdMat('eRed', 0x9a1020, 0.4, 0.35);
  const g = new THREE.Group();
  const body = lathe([[0, 2.0], [0.14, 1.6], [0.34, 0.6], [0.4, -0.2], [0.34, -1.0], [0.24, -1.3], [0, -1.32]], 16);
  body.scale(1, 0.6, 1);
  g.add(mesh(body, hull));
  for (const side of [1, -1]) {
    // forward-swept blade
    const pts = [[0.2, -0.9], [0.3, 0.1], [2.3, 0.9], [2.5, 0.55], [2.2, 0.3]].map(([x, f]) => [x * side, f]);
    const w = mesh(wingGeo(pts, 0.08, 0.03), hull);
    w.rotation.z = -side * 0.22;
    g.add(w);
    const tipFin = mesh(finGeo([[-0.6, -0.4], [0.3, -0.4], [0.1, 0.5]], 0.05), red);
    tipFin.position.set(side * 2.35, 0.45 * -side * 0.22 * 2.3, -0.4); g.add(tipFin);
    const gun = mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 6).rotateX(Math.PI / 2), trim);
    gun.position.set(side * 0.5, -0.12, -0.9); g.add(gun);
    const pod = mesh(lathe([[0, 0.6], [0.16, 0.4], [0.18, -0.4], [0.12, -0.6], [0, -0.6]], 10), trim);
    pod.position.set(side * 0.55, 0, 0.9); g.add(pod);
    const th = thruster(0xff3a20, 0.13, 0.9); th.position.set(side * 0.55, 0, 1.5); g.add(th);
  }
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), glowMat(0xff2030, 5));
  eye.position.set(0, 0.16, -1.1); eye.scale.set(1.2, 0.5, 1.6); g.add(eye);
  const spine = mesh(finGeo([[-0.8, 0], [1.0, 0], [1.2, 0.5], [0.3, 0.35]], 0.06), red);
  spine.position.set(0, 0.15, 0.2); g.add(spine);
  return g;
}

export function buildTurret() {
  const hull = enemyHull2();
  const trim = stdMat('eTrim', 0x1a1820, 0.8, 0.3);
  const g = new THREE.Group();
  const base = mesh(new THREE.CylinderGeometry(2.0, 2.5, 0.9, 6), hull);
  g.add(base);
  const plate = mesh(new THREE.CylinderGeometry(1.5, 1.9, 0.4, 6), trim);
  plate.position.y = 0.6; g.add(plate);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), glowMat(0xffa020, 4));
    l.position.set(Math.cos(a) * 2.15, 0.1, Math.sin(a) * 2.15); g.add(l);
    const strut = mesh(new THREE.BoxGeometry(0.3, 1.6, 0.3), trim);
    strut.position.set(Math.cos(a) * 1.9, -0.9, Math.sin(a) * 1.9); strut.rotation.z = Math.cos(a) * 0.3; strut.rotation.x = -Math.sin(a) * 0.3;
    if (i % 2 === 0) g.add(strut);
  }
  const yaw = new THREE.Group(); yaw.position.y = 0.8; g.add(yaw);
  const dome = mesh(new THREE.SphereGeometry(1.1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), hull);
  yaw.add(dome);
  const collar = mesh(new THREE.TorusGeometry(1.1, 0.12, 8, 24).rotateX(Math.PI / 2), trim);
  yaw.add(collar);
  const pitch = new THREE.Group(); pitch.position.y = 0.55; yaw.add(pitch);
  const housing = mesh(new RoundedBoxGeometry(1.4, 0.7, 1.2, 2, 0.15), trim);
  pitch.add(housing);
  for (const s of [-0.35, 0.35]) {
    const b = mesh(new THREE.CylinderGeometry(0.12, 0.15, 2.4, 10).rotateX(Math.PI / 2), trim);
    b.position.set(s, 0, -1.6); pitch.add(b);
    const mz = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 10).rotateX(Math.PI / 2), hull);
    mz.position.set(s, 0, -2.8); pitch.add(mz);
  }
  const eye = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.05), glowMat(0xff3020, 5));
  eye.position.set(0, 0.12, -0.62); pitch.add(eye);
  yaw.name = 'yaw'; pitch.name = 'pitch';
  return g;
}

export function buildBomber() {
  const hull = enemyHull2();
  const trim = stdMat('eTrim', 0x1a1820, 0.8, 0.3);
  const g = new THREE.Group();
  const body = mesh(new RoundedBoxGeometry(2.6, 1.4, 6.0, 4, 0.5), hull);
  g.add(body);
  const nose = mesh(lathe([[0, 1.6], [0.6, 1.2], [1.0, 0.3], [1.1, 0]], 12), hull);
  nose.scale.set(1.1, 0.6, 1); nose.position.z = -2.8; g.add(nose);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.18, 0.6), glowMat(0xffb040, 2.5));
  glass.position.set(0, 0.45, -3.4); glass.rotation.x = 0.4; g.add(glass);
  for (const side of [1, -1]) {
    const w = mesh(wingGeo([[1.0, 1.2], [4.8, -0.6], [5.0, -1.6], [1.0, -2.4]].map(([x, f]) => [x * side, f]), 0.25, 0.06), hull);
    w.position.y = -0.1; g.add(w);
    const pod = mesh(lathe([[0, 1.9], [0.35, 1.6], [0.6, 0.8], [0.62, -1.4], [0.5, -1.8], [0, -1.8]], 16), trim);
    pod.position.set(side * 2.6, -0.45, 0.4); g.add(pod);
    const th = thruster(0xff5a20, 0.45, 2.2); th.position.set(side * 2.6, -0.45, 2.25); g.add(th);
    const intake = new THREE.Mesh(new THREE.CircleGeometry(0.3, 14), glowMat(0x401008, 1));
    intake.position.set(side * 2.6, -0.45, -1.5); intake.rotation.y = Math.PI; g.add(intake);
    const lt = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), glowMat(0xff2020, 5));
    lt.position.set(side * 4.9, -0.05, -1.0); g.add(lt);
  }
  const bay = mesh(new THREE.BoxGeometry(1.4, 0.2, 2.4), trim);
  bay.position.set(0, -0.75, 0.3); g.add(bay);
  const tail = mesh(finGeo([[0, 0], [1.8, 0], [2.4, 1.6], [1.6, 1.6]], 0.15), hull);
  tail.position.set(0, 0.6, 1.2); g.add(tail);
  const turret = mesh(new THREE.SphereGeometry(0.45, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), trim);
  turret.position.set(0, 0.7, -0.5); g.add(turret);
  return g;
}

export function buildMineLayer() {
  const hull = enemyHull();
  const trim = stdMat('eTrim', 0x1a1820, 0.8, 0.3);
  const g = new THREE.Group();
  const saucer = mesh(lathe([[0, 0.75], [0.5, 0.68], [0.9, 0.45], [1.6, 0.2], [2.1, 0.0], [1.7, -0.25], [0.8, -0.45], [0, -0.5]], 28), hull);
  saucer.rotation.x = Math.PI / 2; // lathe axis along Y
  g.add(saucer);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), canopyMat(0x401020));
  dome.position.y = 0.55; g.add(dome);
  const ring = new THREE.Group();
  ring.add(mesh(new THREE.TorusGeometry(2.4, 0.12, 8, 40).rotateX(Math.PI / 2), trim));
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), glowMat(i % 2 ? 0xff3030 : 0xffb020, 4));
    b.position.set(Math.cos(a) * 2.4, 0, Math.sin(a) * 2.4); ring.add(b);
  }
  g.add(ring);
  const chute = mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.8, 12), trim);
  chute.position.y = -0.7; g.add(chute);
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.3, 12).rotateX(Math.PI / 2), glowMat(0xff4020, 4));
  glow.position.y = -1.12; g.add(glow);
  ring.name = 'ring';
  return g;
}

let _mineBlink;
export function mineBlinkMat() {
  if (!_mineBlink) _mineBlink = glowMat(0xff2020, 5);
  return _mineBlink;
}
export function buildMine() {
  const g = new THREE.Group();
  const trim = stdMat('mineMetal', 0x3a3540, 0.85, 0.3);
  const core = mesh(new THREE.IcosahedronGeometry(0.7, 1), trim);
  g.add(core);
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const pos = ico.attributes.position;
  const seen = new Set();
  const spikes = [];
  for (let i = 0; i < pos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i).normalize();
    const key = v.toArray().map((n) => n.toFixed(2)).join();
    if (seen.has(key)) continue; seen.add(key);
    const s = new THREE.ConeGeometry(0.13, 0.65, 6);
    s.translate(0, 0.85, 0);
    s.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v));
    spikes.push(s);
  }
  g.add(mesh(mergeGeometries(spikes), trim));
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.07, 6, 20), mineBlinkMat());
  g.add(band);
  return g;
}

export function buildMissile() {
  const g = new THREE.Group();
  const body = mesh(lathe([[0, 0.9], [0.14, 0.6], [0.16, -0.6], [0.12, -0.7], [0, -0.7]], 10), stdMat('missile', 0x6a6460, 0.7, 0.4), false);
  g.add(body);
  const tipMat = glowMat(0xff3020, 3);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), tipMat); tip.position.z = -0.85; g.add(tip);
  for (let i = 0; i < 4; i++) {
    const f = mesh(new THREE.BoxGeometry(0.02, 0.4, 0.35), stdMat('eTrim', 0x1a1820, 0.8, 0.3), false);
    f.position.z = 0.5; f.rotation.z = i * Math.PI / 2; f.position.x = Math.sin(i * Math.PI / 2) * 0.18; f.position.y = Math.cos(i * Math.PI / 2) * 0.18;
    g.add(f);
  }
  const th = thruster(0xffa040, 0.12, 1.0); th.position.z = 0.72; g.add(th);
  return g;
}

// Capital ship: returns group with userData.mounts (local positions for turrets/generators)
export function buildCapitalShip() {
  const hull = hullMat('capital', { base: '#5d5966', accent: '#b01830', dark: '#141218', seed: 51, metal: 0.6, rough: 0.5, text: 'K-7', grime: 0.7 });
  const trim = stdMat('eTrim', 0x1a1820, 0.8, 0.3);
  const g = new THREE.Group();
  // main hull: extruded side profile (y up, z length)
  const prof = [[-34, -2], [-30, -4], [20, -4.5], [30, -3.5], [32, 0], [30, 3], [14, 4], [-10, 3.5], [-28, 1.5]];
  const hullGeo = extrudeShape(prof.map(([z, y]) => [z, y]), 10, 0.6);
  { const uv = hullGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.05, uv.getY(i) * 0.05); }
  hullGeo.translate(0, 0, -5);
  hullGeo.rotateY(Math.PI / 2); // shape x -> -z... gives length along z
  g.add(mesh(hullGeo, hull));
  // greebles
  const gre = [];
  const rnd = mulberry32(5);
  for (let i = 0; i < 70; i++) {
    const w = 0.6 + rnd() * 2.4, h = 0.3 + rnd() * 1.2, d = 0.8 + rnd() * 4;
    const b = new THREE.BoxGeometry(w, h, d);
    const side = rnd() < 0.5 ? -1 : 1;
    if (rnd() < 0.55) b.translate((rnd() - 0.5) * 9, 3.2 + h / 2, -26 + rnd() * 48);
    else b.translate(side * (5.4 + w / 2 * 0.3), -2 + rnd() * 4, -26 + rnd() * 50);
    gre.push(b);
  }
  g.add(mesh(mergeGeometries(gre), trim));
  // superstructure + bridge
  const sup = mesh(new RoundedBoxGeometry(6, 3, 14, 2, 0.4), hull); sup.position.set(0, 5, 14); g.add(sup);
  const tower = mesh(new RoundedBoxGeometry(3.5, 4, 5, 2, 0.4), hull); tower.position.set(0, 8.2, 16); g.add(tower);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.4, 0.2), glowMat(0x7fd0ff, 3)); bridge.position.set(0, 9.2, 13.45); g.add(bridge);
  const ant = mesh(new THREE.CylinderGeometry(0.06, 0.1, 5, 6), trim); ant.position.set(0.8, 12.5, 17); g.add(ant);
  // hangar strips
  for (const side of [1, -1]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 30), glowMat(0xff5060, 2.5));
    strip.position.set(side * 5.65, -1, 0); g.add(strip);
    for (let i = 0; i < 8; i++) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.25, 0.8), glowMat(0xffd080, 2.5));
      w.position.set(side * 5.66, 1.4, -18 + i * 5); g.add(w);
    }
  }
  // engine block
  const eng = mesh(new RoundedBoxGeometry(11, 7, 6, 2, 0.6), trim); eng.position.set(0, 0, 33); g.add(eng);
  for (const [x, y] of [[-3, -1.6], [3, -1.6], [-3, 1.8], [3, 1.8]]) {
    const n = mesh(new THREE.CylinderGeometry(1.5, 1.9, 1.6, 20, 1, true).rotateX(Math.PI / 2), hull);
    n.position.set(x, y, 36.5); g.add(n);
    const th = thruster(0xff6a30, 1.4, 7); th.position.set(x, y, 37.2); g.add(th);
  }
  g.userData.mounts = {
    turrets: [[-3, 4.3, -16], [3, 4.3, -6], [-3, 4.3, 4], [3.2, 10.3, 22]],
    gens: [[-6.4, 0.5, -8], [6.4, 0.5, 6]],
  };
  return g;
}

export function buildShieldGen() {
  const g = new THREE.Group();
  const trim = stdMat('eTrim', 0x1a1820, 0.8, 0.3);
  const base = mesh(new THREE.CylinderGeometry(1.4, 1.8, 1, 12).rotateZ(Math.PI / 2), trim);
  g.add(base);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(1.3, 20, 14), glowMat(0x50a0ff, 2.2, { transparent: true, opacity: 0.85 }));
  orb.position.x = 0; g.add(orb);
  const cage = mesh(new THREE.TorusGeometry(1.5, 0.1, 6, 24), trim);
  g.add(cage);
  const cage2 = cage.clone(); cage2.rotation.y = Math.PI / 2; g.add(cage2);
  cage.name = 'spin';
  return g;
}

// ---------- asteroids ----------
const ASTEROID_GEOS = [];
export function asteroidGeos() {
  if (ASTEROID_GEOS.length) return ASTEROID_GEOS;
  for (let k = 0; k < 6; k++) {
    let geo = new THREE.IcosahedronGeometry(1, 4);
    geo.deleteAttribute('normal'); geo.deleteAttribute('uv');
    geo = mergeVertices(geo);
    const p = geo.attributes.position;
    const col = new Float32Array(p.count * 3);
    const sx = 0.75 + (k % 3) * 0.15, sy = 0.7 + ((k + 1) % 3) * 0.12;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = fbm3(x * 1.3 + k * 7, y * 1.3, z * 1.3, 5, k * 13);
      const cr = fbm3(x * 3.2, y * 3.2 + k, z * 3.2, 3, 99 + k);
      const crater = cr > 0.3 ? -(cr - 0.3) * 0.6 : 0;
      const r = 1 + n * 0.42 + crater;
      p.setXYZ(i, x * r * sx * 1.15, y * r * sy, z * r);
      const shade = 0.55 + n * 0.5 + crater * 1.2;
      col[i * 3] = 0.52 * shade; col[i * 3 + 1] = 0.47 * shade; col[i * 3 + 2] = 0.43 * shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), l = Math.hypot(x, y, z) || 1;
      uv[i * 2] = 0.5 + Math.atan2(z, x) / (2 * Math.PI); uv[i * 2 + 1] = 0.5 + Math.asin(y / l) / Math.PI;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    ASTEROID_GEOS.push(geo);
  }
  return ASTEROID_GEOS;
}
let _rockMat;
export function rockMat() {
  if (!_rockMat) {
    const t = rockTexture(4, [150, 138, 128]);
    t.repeat.set(3, 2);
    _rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: t, bumpMap: t, bumpScale: 3, roughness: 0.92, metalness: 0.05 });
  }
  return _rockMat;
}

// ---------- power-ups ----------
function letterSprite(ch, color) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.font = 'bold 92px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#fff'; g.shadowColor = color; g.shadowBlur = 18;
  g.fillText(ch, 64, 70);
  const t = new THREE.CanvasTexture(c);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6) }));
  s.scale.setScalar(1.3);
  return s;
}
export function buildPowerUp(kind) {
  const col = { shield: 0x40ff90, laser: 0x40a0ff, bomb: 0xff4050 }[kind];
  const ch = { shield: 'S', laser: 'L', bomb: 'B' }[kind];
  const g = new THREE.Group();
  const metal = stdMat('puMetal', 0xd8dde4, 0.9, 0.15);
  const ring = new THREE.Group();
  ring.add(mesh(new THREE.TorusGeometry(1.2, 0.12, 10, 32), metal, false));
  const inner = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.05, 6, 32), glowMat(col, 4));
  inner.scale.setScalar(0.88); ring.add(inner);
  for (let i = 0; i < 4; i++) {
    const n = mesh(new THREE.BoxGeometry(0.25, 0.3, 0.3), metal, false);
    const a = i * Math.PI / 2; n.position.set(Math.cos(a) * 1.2, Math.sin(a) * 1.2, 0); ring.add(n);
  }
  g.add(ring);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 1), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.4, metalness: 0.3, roughness: 0.2 }));
  g.add(core);
  g.add(glowSprite(col, 4, 1.2));
  const l = letterSprite(ch, '#' + new THREE.Color(col).getHexString()); l.position.y = 0; l.position.z = 0.6; g.add(l);
  ring.name = 'ring'; core.name = 'core';
  return g;
}

// ---------- debris chunks ----------
let _debrisGeos;
export function debrisGeos() {
  if (_debrisGeos) return _debrisGeos;
  _debrisGeos = [
    new THREE.TetrahedronGeometry(0.5, 0), new THREE.BoxGeometry(0.7, 0.2, 0.5), new THREE.BoxGeometry(0.3, 0.3, 0.9),
    wingGeo([[0, 0], [0.9, -0.2], [0.3, -0.8]], 0.06, 0),
  ];
  return _debrisGeos;
}
export function debrisMat() { return stdMat('debris', 0x55505a, 0.7, 0.45, { emissive: 0x200800, emissiveIntensity: 1 }); }

// Clone a template, giving it private copies of hull materials so per-instance hit flash works.
export function instantiate(template) {
  const c = template.clone(true);
  const map = new Map();
  c.traverse((o) => {
    if (o.isMesh && o.material && o.material.userData && o.material.userData.hull) {
      if (!map.has(o.material)) { const m = o.material.clone(); m.userData = { hull: true }; map.set(o.material, m); }
      o.material = map.get(o.material);
    }
  });
  c.userData.flashMats = [...map.values()];
  return c;
}
export function setFlash(root, k) {
  const mats = root.userData.flashMats;
  if (!mats || !mats.length) return;
  for (const m of mats) { m.emissive.setRGB(k * 1.6, k * 1.2, k); m.emissiveIntensity = 1; }
}

// Merge the static direct-child meshes of a model by material to cut draw calls.
export function optimizeModel(root) {
  const byMat = new Map();
  for (const c of [...root.children]) {
    if (!c.isMesh || c.name || c.children.length) continue;
    if (!byMat.has(c.material)) byMat.set(c.material, []);
    byMat.get(c.material).push(c);
  }
  for (const [mat, list] of byMat) {
    if (list.length < 2) continue;
    const geos = [];
    for (const m of list) {
      m.updateMatrix();
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.applyMatrix4(m.matrix);
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    for (const m of list) root.remove(m);
    const mm = new THREE.Mesh(merged, mat);
    mm.castShadow = list.some((m) => m.castShadow); mm.receiveShadow = true;
    root.add(mm);
  }
  return root;
}

const TEMPLATES = {};
const BUILDERS = { interceptor: buildInterceptor, turret: buildTurret, bomber: buildBomber, minelayer: buildMineLayer, mine: buildMine, missile: buildMissile, capital: buildCapitalShip, gen: buildShieldGen };
export function spawnModel(type) {
  if (!TEMPLATES[type]) TEMPLATES[type] = optimizeModel(BUILDERS[type]());
  const m = instantiate(TEMPLATES[type]);
  m.userData.mounts = TEMPLATES[type].userData.mounts;
  return m;
}

export { mesh, lathe, wingGeo, finGeo, extrudeShape, hullMat, stdMat, enemyHull, enemyHull2, thruster };
