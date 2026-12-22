// Buzzer Beater — procedural models: court, hoop, balls, rack, arena, crowd, lights.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries as _merge } from 'three/addons/utils/BufferGeometryUtils.js';
const mergeGeometries = (list) => _merge(list.map(g => (g.index ? g.toNonIndexed() : g)));
import * as TX from './textures.js';
import { RIM_Y, RIM_MAJOR, RIM_TUBE, BOARD, BALL_R } from './physics.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _up = V(0, 1, 0);

function strutGeo(a, b, r, seg = 10) {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(_up, b.clone().sub(a).normalize());
  g.applyQuaternion(q); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
function mesh(geo, mat, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = receive; return m;
}

// ---------------------------------------------------------------------------
export function buildCourt(scene) {
  const map = TX.courtTexture();
  const rough = TX.courtRoughness(); rough.wrapS = rough.wrapT = THREE.RepeatWrapping; rough.repeat.set(6, 6);
  const mat = new THREE.MeshPhysicalMaterial({
    map, roughness: 0.55, roughnessMap: rough, clearcoat: 0.4, clearcoatRoughness: 0.24, specularIntensity: 0.55, envMapIntensity: 0.22,
  });
  const floor = mesh(new THREE.PlaneGeometry(TX.COURT.size, TX.COURT.size), mat, { cast: false });
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(TX.COURT.x0 + TX.COURT.size / 2, 0, TX.COURT.z0 + TX.COURT.size / 2);
  scene.add(floor);
  // far half of the court (behind the camera) — mirrored texture so the replay cams see a full court
  const far = mesh(new THREE.PlaneGeometry(TX.COURT.size, 10.5), new THREE.MeshPhysicalMaterial({
    color: 0xc99a62, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.6,
  }), { cast: false });
  far.rotation.x = -Math.PI / 2; far.position.set(0, -0.001, 16 + 5.25);
  scene.add(far);
  const outer = mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ color: 0x0a0d15, roughness: 0.9 }), { cast: false });
  outer.rotation.x = -Math.PI / 2; outer.position.set(0, -0.01, 6);
  scene.add(outer);
  return floor;
}

// ---------------------------------------------------------------------------
export function buildHoop() {
  const group = new THREE.Group();
  const padTex = TX.padTexture('BUZZER BEATER'); padTex.wrapS = THREE.RepeatWrapping;
  const padMat = new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.75 });
  const padNavy = new THREE.MeshStandardMaterial({ color: 0x14234a, roughness: 0.7 });
  const padOrange = new THREE.MeshStandardMaterial({ color: 0xf26a1b, roughness: 0.6 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xb8bec8, metalness: 0.9, roughness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1f27, metalness: 0.6, roughness: 0.45 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: 0.9 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xff4f12, metalness: 0.55, roughness: 0.32 });

  // base unit (wheeled, padded)
  const base = mesh(new RoundedBoxGeometry(1.5, 1.0, 1.95, 4, 0.09), padMat);
  base.position.set(0, 0.52, -3.32); group.add(base);
  const baseTrim = mesh(new RoundedBoxGeometry(1.54, 0.08, 1.99, 2, 0.03), padOrange);
  baseTrim.position.set(0, 0.06, -3.32); group.add(baseTrim);
  for (const sx of [-0.62, 0.62]) for (const sz of [-4.15, -2.5]) {
    const w = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 16), rubber); w.rotation.z = Math.PI / 2;
    w.position.set(sx, 0.06, sz); group.add(w);
  }
  // padded post
  const post = mesh(new RoundedBoxGeometry(0.54, 2.05, 0.54, 3, 0.07), padNavy);
  post.position.set(0, 2.03, -3.02); group.add(post);
  const postBand = mesh(new RoundedBoxGeometry(0.56, 0.1, 0.56, 2, 0.04), padOrange);
  postBand.position.set(0, 2.85, -3.02); group.add(postBand);
  const postTop = mesh(new THREE.BoxGeometry(0.24, 1.35, 0.24), dark);
  postTop.position.set(0, 3.7, -3.02); group.add(postTop);
  // truss arm
  const arm = [];
  for (const s of [-1, 1]) {
    const tA = V(s * 0.12, 4.3, -3.0), tB = V(s * 0.32, 3.86, -0.5);
    const bA = V(s * 0.12, 3.25, -3.0), bB = V(s * 0.32, 3.2, -0.5);
    arm.push(strutGeo(tA, tB, 0.042), strutGeo(bA, bB, 0.036));
    for (let i = 0; i < 4; i++) {
      const t0 = i / 4, t1 = (i + 1) / 4;
      const top0 = tA.clone().lerp(tB, t0), bot1 = bA.clone().lerp(bB, t1);
      arm.push(strutGeo(top0, bot1, 0.016, 6));
      arm.push(strutGeo(top0, bA.clone().lerp(bB, t0), 0.016, 6));
    }
  }
  arm.push(strutGeo(V(-0.32, 3.86, -0.5), V(0.32, 3.86, -0.5), 0.03));
  arm.push(strutGeo(V(-0.32, 3.2, -0.5), V(0.32, 3.2, -0.5), 0.03));
  group.add(mesh(mergeGeometries(arm), dark));
  // steel frame behind the glass
  const frame = [];
  frame.push(new THREE.BoxGeometry(1.8, 0.05, 0.05).translate(0, BOARD.y1 - 0.06, -0.44));
  frame.push(new THREE.BoxGeometry(1.8, 0.05, 0.05).translate(0, BOARD.y0 + 0.06, -0.44));
  frame.push(new THREE.BoxGeometry(0.05, 1.0, 0.05).translate(-0.86, (BOARD.y0 + BOARD.y1) / 2, -0.44));
  frame.push(new THREE.BoxGeometry(0.05, 1.0, 0.05).translate(0.86, (BOARD.y0 + BOARD.y1) / 2, -0.44));
  frame.push(new THREE.BoxGeometry(0.7, 0.75, 0.04).translate(0, 3.5, -0.47));
  group.add(mesh(mergeGeometries(frame), dark));

  // glass backboard
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xcfe2f5, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.13, envMapIntensity: 0.9,
    depthWrite: false, side: THREE.FrontSide,
  });
  const glass = mesh(new THREE.BoxGeometry(BOARD.hw * 2, BOARD.y1 - BOARD.y0, BOARD.zf - BOARD.zb), glassMat, { cast: false, receive: false });
  glass.position.set(0, (BOARD.y0 + BOARD.y1) / 2, (BOARD.zf + BOARD.zb) / 2); glass.renderOrder = 2;
  group.add(glass);
  const lines = new THREE.Mesh(new THREE.PlaneGeometry(BOARD.hw * 2, BOARD.y1 - BOARD.y0),
    new THREE.MeshStandardMaterial({ map: TX.backboardTexture(), transparent: true, roughness: 0.4, depthWrite: false, emissive: 0xffffff, emissiveIntensity: 0.04, emissiveMap: null }));
  lines.material.emissiveMap = lines.material.map;
  lines.position.set(0, (BOARD.y0 + BOARD.y1) / 2, BOARD.zf + 0.002); lines.renderOrder = 3;
  group.add(lines);
  // aluminium edge trim
  const trim = [];
  const hh = (BOARD.y1 - BOARD.y0) / 2, cy = (BOARD.y0 + BOARD.y1) / 2, cz = (BOARD.zf + BOARD.zb) / 2;
  trim.push(new RoundedBoxGeometry(BOARD.hw * 2 + 0.05, 0.035, 0.045, 2, 0.012).translate(0, BOARD.y1, cz));
  trim.push(new RoundedBoxGeometry(0.035, hh * 2 + 0.03, 0.045, 2, 0.012).translate(-BOARD.hw - 0.01, cy, cz));
  trim.push(new RoundedBoxGeometry(0.035, hh * 2 + 0.03, 0.045, 2, 0.012).translate(BOARD.hw + 0.01, cy, cz));
  group.add(mesh(mergeGeometries(trim), steel));
  // board padding (bottom + lower sides)
  const pads = [];
  pads.push(new RoundedBoxGeometry(BOARD.hw * 2 + 0.12, 0.1, 0.11, 3, 0.04).translate(0, BOARD.y0 - 0.02, cz));
  pads.push(new RoundedBoxGeometry(0.1, 0.42, 0.11, 3, 0.04).translate(-BOARD.hw - 0.03, BOARD.y0 + 0.2, cz));
  pads.push(new RoundedBoxGeometry(0.1, 0.42, 0.11, 3, 0.04).translate(BOARD.hw + 0.03, BOARD.y0 + 0.2, cz));
  group.add(mesh(mergeGeometries(pads), padOrange));
  // LED strip around the glass (lights red at the buzzer)
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff1a1a, emissiveIntensity: 0, roughness: 0.4 });
  const led = [];
  led.push(new THREE.BoxGeometry(BOARD.hw * 2, 0.02, 0.01).translate(0, BOARD.y1 - 0.03, BOARD.zf + 0.006));
  led.push(new THREE.BoxGeometry(0.02, hh * 2 - 0.1, 0.01).translate(-BOARD.hw + 0.03, cy + 0.02, BOARD.zf + 0.006));
  led.push(new THREE.BoxGeometry(0.02, hh * 2 - 0.1, 0.01).translate(BOARD.hw - 0.03, cy + 0.02, BOARD.zf + 0.006));
  group.add(mesh(mergeGeometries(led), ledMat, { cast: false }));

  // shot clock on top
  const clock = TX.shotClockFace();
  const housing = mesh(new RoundedBoxGeometry(0.56, 0.32, 0.22, 3, 0.03), dark);
  housing.position.set(0, BOARD.y1 + 0.2, -0.47); group.add(housing);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.28), new THREE.MeshBasicMaterial({ map: clock.texture, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6) }));
  face.position.set(0, BOARD.y1 + 0.2, -0.358); group.add(face);
  const clockStem = mesh(new THREE.BoxGeometry(0.08, 0.1, 0.06), dark); clockStem.position.set(0, BOARD.y1 + 0.03, -0.46); group.add(clockStem);
  // red horn light on top of shot clock
  const hornMat = new THREE.MeshStandardMaterial({ color: 0x440000, emissive: 0xff2020, emissiveIntensity: 0 });
  const horn = mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 16), hornMat); horn.position.set(0, BOARD.y1 + 0.39, -0.47); group.add(horn);

  // breakaway rim assembly
  const bracket = [];
  bracket.push(new RoundedBoxGeometry(0.24, 0.2, 0.025, 2, 0.006).translate(0, RIM_Y - 0.05, BOARD.zf + 0.013));
  bracket.push(new RoundedBoxGeometry(0.13, 0.08, 0.15, 2, 0.01).translate(0, RIM_Y - 0.035, BOARD.zf + 0.095));
  for (const s of [-1, 1]) for (const yy of [-0.12, 0.02]) bracket.push(new THREE.CylinderGeometry(0.008, 0.008, 0.03, 8).rotateX(Math.PI / 2).translate(s * 0.09, RIM_Y + yy - 0.03, BOARD.zf + 0.03));
  group.add(mesh(mergeGeometries(bracket), rimMat));
  const springs = [];
  for (const s of [-1, 1]) {
    const pts = []; for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI * 12; pts.push(V(s * 0.04 + Math.cos(a) * 0.013, RIM_Y - 0.075 + i / 60 * 0.06, BOARD.zf + 0.11 + Math.sin(a) * 0.013)); }
    springs.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.0025, 5));
  }
  group.add(mesh(mergeGeometries(springs), steel, { cast: false }));

  const rimPivot = new THREE.Group();
  rimPivot.position.set(0, RIM_Y, BOARD.zf + 0.16);
  const pivotOff = -(BOARD.zf + 0.16);
  const ring = mesh(new THREE.TorusGeometry(RIM_MAJOR, RIM_TUBE, 14, 96), rimMat);
  ring.rotation.x = Math.PI / 2; ring.position.z = pivotOff; rimPivot.add(ring);
  // rim arm plate + net hooks
  const rimParts = [];
  rimParts.push(new RoundedBoxGeometry(0.15, 0.02, 0.09, 2, 0.006).translate(0, -0.004, -0.045));
  rimParts.push(new THREE.BoxGeometry(0.02, 0.05, 0.08).translate(-0.06, -0.03, 0.02));
  rimParts.push(new THREE.BoxGeometry(0.02, 0.05, 0.08).translate(0.06, -0.03, 0.02));
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const hk = new THREE.TorusGeometry(0.011, 0.0022, 5, 10);
    hk.rotateY(-a + Math.PI / 2);
    hk.translate(Math.cos(a) * RIM_MAJOR, -0.014, pivotOff + Math.sin(a) * RIM_MAJOR);
    rimParts.push(hk);
  }
  // under-rim support ring
  rimPivot.add(mesh(mergeGeometries(rimParts.map(g => g.index ? g.toNonIndexed() : g)), rimMat));
  group.add(rimPivot);

  return { group, rimPivot, clock, ledMat, hornMat, glassMat };
}

// ---------------------------------------------------------------------------
// Net render: instanced thin cylinders, one per diagonal cord.
export function buildNetMesh(net) {
  const geo = new THREE.CylinderGeometry(0.0042, 0.0042, 1, 5, 1, true).translate(0, 0.5, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.95, side: THREE.DoubleSide });
  const im = new THREE.InstancedMesh(geo, mat, net.edges.length + net.N * (net.K - 1));
  im.castShadow = true; im.frustumCulled = false;
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), m = new THREE.Matrix4();
  const hoops = [];
  for (let k = 1; k < net.K; k++) for (let i = 0; i < net.N; i++) hoops.push([k * net.N + i, k * net.N + (i + 1) % net.N]);
  // only draw the bottom hoop ring (the knot ring) plus cords
  const all = net.edges.concat(hoops.filter(h => h[0] >= (net.K - 1) * net.N));
  im.count = all.length;
  function update() {
    const p = net.pos;
    for (let i = 0; i < all.length; i++) {
      const [ia, ib] = all[i];
      a.set(p[ia * 3], p[ia * 3 + 1], p[ia * 3 + 2]); b.set(p[ib * 3], p[ib * 3 + 1], p[ib * 3 + 2]);
      d.subVectors(b, a); const len = d.length() || 1e-4; d.multiplyScalar(1 / len);
      q.setFromUnitVectors(_up, d); s.set(1, len, 1);
      m.compose(a, q, s); im.setMatrixAt(i, m);
    }
    im.instanceMatrix.needsUpdate = true;
  }
  update();
  return { mesh: im, update };
}

// ---------------------------------------------------------------------------
let _ballGeo = null; const _ballMats = {};
export function ballMaterial(kind = 'std') {
  if (_ballMats[kind]) return _ballMats[kind];
  const texKind = kind === 'fire' ? 'std' : kind;
  const src = _ballMats['_tex_' + texKind] || (_ballMats['_tex_' + texKind] = TX.ballTextures(texKind));
  const m = new THREE.MeshStandardMaterial({ map: src.map, bumpMap: src.bump, bumpScale: 1.6, roughness: 0.72, metalness: 0 });
  if (kind === 'fire') { m.emissive = new THREE.Color(0xff5a10); m.emissiveIntensity = 0.55; }
  _ballMats[kind] = m; return m;
}
export function makeBallMesh(kind = 'std') {
  if (!_ballGeo) _ballGeo = new THREE.SphereGeometry(BALL_R, 48, 32);
  const m = mesh(_ballGeo, ballMaterial(kind), { receive: true });
  m.userData.kind = kind;
  return m;
}

// ---------------------------------------------------------------------------
// Ball rack: wheeled steel cart with two tilted rails; returns ball slot positions (local).
let _rackGeo = null;
export function buildRack() {
  if (!_rackGeo) {
    const tubes = [], blacks = [];
    const railY0 = 0.86, railY1 = 0.8, L = 0.68, zr = 0.085;
    for (const s of [-1, 1]) {
      // A-frame legs at each end
      for (const x of [-L - 0.06, L + 0.06]) {
        tubes.push(strutGeo(V(x, 0.1, s * 0.26), V(x, (x < 0 ? railY0 : railY1), s * zr), 0.018, 8));
        blacks.push(new THREE.CylinderGeometry(0.045, 0.045, 0.035, 14).rotateX(Math.PI / 2).translate(x, 0.05, s * 0.28));
      }
      tubes.push(strutGeo(V(-L - 0.1, railY0, s * zr), V(L + 0.1, railY1, s * zr), 0.016, 8));
      tubes.push(strutGeo(V(-L - 0.06, 0.32, s * 0.2), V(L + 0.06, 0.32, s * 0.2), 0.013, 6));
      tubes.push(strutGeo(V(-L - 0.06, 0.1, s * 0.26), V(L + 0.06, 0.1, s * 0.26), 0.016, 6));
    }
    for (const x of [-L - 0.06, L + 0.06]) tubes.push(strutGeo(V(x, 0.32, -0.2), V(x, 0.32, 0.2), 0.013, 6));
    // end stops
    tubes.push(strutGeo(V(L + 0.1, railY1 - 0.01, -zr), V(L + 0.1, railY1 + 0.1, 0), 0.012, 6));
    tubes.push(strutGeo(V(L + 0.1, railY1 - 0.01, zr), V(L + 0.1, railY1 + 0.1, 0), 0.012, 6));
    // lower tray holding spare balls look
    const tray = new RoundedBoxGeometry(L * 2 + 0.1, 0.025, 0.38, 2, 0.01).translate(0, 0.34, 0);
    _rackGeo = { tubes: mergeGeometries(tubes), blacks: mergeGeometries(blacks), tray };
  }
  const group = new THREE.Group();
  group.add(mesh(_rackGeo.tubes, new THREE.MeshStandardMaterial({ color: 0xc6ccd6, metalness: 0.9, roughness: 0.28 })));
  group.add(mesh(_rackGeo.blacks, new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.8 })));
  group.add(mesh(_rackGeo.tray, new THREE.MeshStandardMaterial({ color: 0x1b2233, metalness: 0.4, roughness: 0.5 })));
  const slots = [];
  for (let i = 0; i < 5; i++) {
    const x = 0.5 - i * 0.25; // slot 0 nearest the shooter side (+x), money ball last
    const t = (x + 0.68) / 1.36, ry = 0.86 + (0.8 - 0.86) * t;
    slots.push(V(x, ry + Math.sqrt(BALL_R * BALL_R - 0.085 * 0.085), 0));
  }
  return { group, slots };
}

// ---------------------------------------------------------------------------
// Crowd: one InstancedMesh; arm raise + jumping animated in the vertex shader.
function personGeometry() {
  const parts = [];
  const add = (g, skin, arm) => {
    g = g.index ? g.toNonIndexed() : g;
    const n = g.attributes.position.count;
    g.setAttribute('aSkin', new THREE.BufferAttribute(new Float32Array(n).fill(skin), 1));
    g.setAttribute('aArm', new THREE.BufferAttribute(new Float32Array(n).fill(arm), 1));
    parts.push(g);
  };
  const V = (r, y) => new THREE.Vector2(r, y);
  // torso with waist, chest and shoulders; hips and legs; neck and head; layered hair
  add(new THREE.LatheGeometry([V(0.0, 0.5), V(0.125, 0.5), V(0.13, 0.62), V(0.15, 0.78), V(0.168, 0.92), V(0.14, 1.02), V(0.06, 1.07), V(0, 1.08)], 9).scale(1.12, 1, 0.68), 0, 0);
  for (const s of [-1, 1]) add(new THREE.CapsuleGeometry(0.068, 0.4, 2, 6).translate(s * 0.078, 0.27, 0), 3, 0);
  add(new THREE.CylinderGeometry(0.042, 0.05, 0.1, 7, 1, true).translate(0, 1.1, 0), 1, 0);
  add(new THREE.SphereGeometry(0.1, 10, 8).scale(0.92, 1.14, 1).translate(0, 1.225, 0.004), 1, 0);
  add(new THREE.SphereGeometry(0.108, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.96, 1.1, 1.04).rotateX(-0.32).translate(0, 1.245, -0.008), 2, 0);
  for (const s of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.052, 0.13, 2, 6).rotateZ(s * 0.12).translate(s * 0.215, 0.9, 0), 0, s);   // sleeve
    add(new THREE.CapsuleGeometry(0.036, 0.27, 2, 6).rotateZ(s * 0.05).translate(s * 0.24, 0.7, 0), 1, s);     // forearm
    add(new THREE.SphereGeometry(0.046, 7, 5).translate(s * 0.25, 0.52, 0), 1, s);                             // hand
  }
  return mergeGeometries(parts);
}

function makeCrowd(spots, isMobile) {
  const geo = personGeometry();
  const n = spots.length;
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const uniforms = { uTime: { value: 0 }, uExcite: { value: 0.15 } };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime; sh.uniforms.uExcite = uniforms.uExcite;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aSkin; attribute float aArm; attribute float aPhase; attribute vec3 aSkinCol;
uniform float uTime; uniform float uExcite;`)
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
float ex = clamp(uExcite * (0.35 + 0.9 * fract(aPhase * 7.13)), 0.0, 1.0);
float jw = max(0.0, sin(uTime * (5.5 + fract(aPhase * 3.7) * 3.0) + aPhase * 40.0));
if (abs(aArm) > 0.5) {
  vec3 sh = vec3(aArm * 0.21, 1.0, 0.0);
  vec3 l = transformed - sh;
  float a = aArm * (0.12 + ex * (1.9 + 0.9 * jw) + 0.08 * sin(uTime * 2.0 + aPhase * 9.0));
  float c = cos(a), s = sin(a);
  l.xy = vec2(c * l.x - s * l.y, s * l.x + c * l.y);
  transformed = sh + l;
}
transformed.y += jw * jw * 0.22 * ex + sin(uTime * 1.4 + aPhase * 20.0) * 0.012;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
vec3 hair = mix(vec3(0.02, 0.014, 0.01), fract(aPhase * 13.7) > 0.72 ? vec3(0.42, 0.24, 0.08) : vec3(0.1, 0.05, 0.025), fract(aPhase * 5.3));
vec3 legs = mix(vec3(0.03, 0.05, 0.11), vec3(0.09, 0.085, 0.08), step(0.5, fract(aPhase * 3.1)));
vec3 skc = aSkin > 2.5 ? legs : aSkin > 1.5 ? hair : aSkinCol;
vColor.rgb = mix(vColor.rgb, skc, min(aSkin, 1.0)) * (0.55 + 0.45 * smoothstep(0.1, 0.9, position.y));`);
  };
  const im = new THREE.InstancedMesh(geo, mat, n);
  im.frustumCulled = false;
  const phase = new Float32Array(n), skin = new Float32Array(n * 3);
  const shirts = [0xf26a1b, 0xf26a1b, 0xf26a1b, 0x14234a, 0x14234a, 0x1d3a7a, 0xf4f1ea, 0xf4f1ea, 0xffb22e, 0xb3202f, 0x2a2e38, 0x3f7f5f, 0x7a4fa0, 0x5aa0d8];
  const skins = [0xf1c8a6, 0xe0ac86, 0xc68a62, 0x9c6644, 0x6e4630, 0x4a2f22];
  const c = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const sp = spots[i];
    q.setFromAxisAngle(_up, sp.yaw + (Math.random() - 0.5) * 0.3);
    const sc = 0.9 + Math.random() * 0.2; s.set(sc, sc * (0.92 + Math.random() * 0.16), sc);
    m.compose(sp.pos, q, s); im.setMatrixAt(i, m);
    c.setHex(shirts[(Math.random() * shirts.length) | 0]).offsetHSL(0, 0, (Math.random() - 0.5) * 0.08);
    im.setColorAt(i, c);
    c.setHex(skins[(Math.random() * skins.length) | 0]); c.toArray(skin, i * 3);
    phase[i] = Math.random();
  }
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));
  geo.setAttribute('aSkinCol', new THREE.InstancedBufferAttribute(skin, 3));
  return { mesh: im, uniforms };
}

// Tiered stand: rows step back along local -z, facing local +z. Returns crowd spots in world space.
function buildStand(geoLists, spots, { len, rows, base, x, z, yaw, density, seatA, seatB }) {
  const tmp = new THREE.Object3D(); tmp.position.set(x, 0, z); tmp.rotation.y = yaw; tmp.updateMatrix();
  const M = tmp.matrix;
  for (let r = 0; r < rows; r++) {
    const top = base + 0.45 * (r + 1), zc = -r * 0.9 - 0.45;
    geoLists.concrete.push(new THREE.BoxGeometry(len, top, 0.9).translate(0, top / 2, zc).applyMatrix4(M));
    const seat = r % 2 ? seatA : seatB;
    geoLists[seat].push(new THREE.BoxGeometry(len - 0.1, 0.1, 0.42).translate(0, top + 0.28, zc + 0.05).applyMatrix4(M));
    geoLists[seat].push(new THREE.BoxGeometry(len - 0.1, 0.42, 0.06).translate(0, top + 0.45, zc - 0.32).applyMatrix4(M));
    for (let sx = -len / 2 + 0.35; sx < len / 2 - 0.3; sx += 0.62) {
      if (Math.random() > density) continue;
      const p = new THREE.Vector3(sx + (Math.random() - 0.5) * 0.12, top, zc - 0.05).applyMatrix4(M);
      spots.push({ pos: p, yaw });
    }
  }
  // railing
  geoLists.rail.push(new THREE.BoxGeometry(len, 0.06, 0.06).translate(0, base + 1.0, 0.1).applyMatrix4(M));
  geoLists.fascia.push(new THREE.BoxGeometry(len, base + 0.02, 0.12).translate(0, (base) / 2, 0.06).applyMatrix4(M));
}

export function buildArena(scene, isMobile) {
  const lists = { concrete: [], seatR: [], seatN: [], rail: [], fascia: [] };
  const spots = [];
  const density = isMobile ? 0.5 : 0.88;
  const rows = 13;
  buildStand(lists, spots, { len: 26, rows, base: 1.0, x: 0, z: -6.2, yaw: 0, density, seatA: 'seatR', seatB: 'seatN' });
  buildStand(lists, spots, { len: 27, rows, base: 1.0, x: -11, z: 6.5, yaw: Math.PI / 2, density, seatA: 'seatN', seatB: 'seatR' });
  buildStand(lists, spots, { len: 27, rows, base: 1.0, x: 11, z: 6.5, yaw: -Math.PI / 2, density, seatA: 'seatN', seatB: 'seatR' });
  buildStand(lists, spots, { len: 26, rows, base: 1.0, x: 0, z: 27, yaw: Math.PI, density: density * 0.8, seatA: 'seatR', seatB: 'seatN' });
  const mats = {
    concrete: new THREE.MeshStandardMaterial({ color: 0x1a1e28, roughness: 0.9 }),
    seatR: new THREE.MeshStandardMaterial({ color: 0x8c1d2b, roughness: 0.6 }),
    seatN: new THREE.MeshStandardMaterial({ color: 0x15244d, roughness: 0.6 }),
    rail: new THREE.MeshStandardMaterial({ color: 0x999fa8, metalness: 0.8, roughness: 0.3 }),
    fascia: new THREE.MeshStandardMaterial({ color: 0x0b0f1a, roughness: 0.6 }),
  };
  for (const k in lists) {
    const m = new THREE.Mesh(mergeGeometries(lists[k]), mats[k]);
    m.receiveShadow = true; scene.add(m);
  }
  const crowd = makeCrowd(spots, isMobile);
  scene.add(crowd.mesh);

  // enclosing bowl + upper-deck crowd backdrop
  const shell = new THREE.Mesh(new THREE.BoxGeometry(64, 30, 70), new THREE.MeshStandardMaterial({ color: 0x07090f, roughness: 1, side: THREE.BackSide }));
  shell.position.set(0, 14.5, 8); scene.add(shell);
  const back = TX.crowdBackdropTexture();
  const upperMat = new THREE.MeshLambertMaterial({ map: back, color: 0x8890a0 });
  const upper = (w, h, x, y, z, ry) => {
    const t = back.clone(); t.repeat.set(w / 12, 1); t.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), upperMat.clone()); m.material.map = t;
    m.position.set(x, y, z); m.rotation.y = ry; m.rotation.x = -0.35; scene.add(m);
  };
  upper(32, 5, 0, 9.4, -19.6, 0);
  upper(34, 5, -22.5, 9.4, 6.5, Math.PI / 2);
  upper(34, 5, 22.5, 9.4, 6.5, -Math.PI / 2);
  upper(32, 5, 0, 9.4, 39, Math.PI);

  // LED ribbon boards (courtside + upper fascia)
  const ribbon = TX.ribbonTexture();
  const ribbonMat = new THREE.MeshBasicMaterial({ map: ribbon, toneMapped: false, color: new THREE.Color(1.7, 1.7, 1.7) });
  const ledBoard = (w, h, x, y, z, ry, rep) => {
    const t = ribbon.clone(); t.repeat.set(rep, 1); t.needsUpdate = true;
    const mat = ribbonMat.clone(); mat.map = t;
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h + 0.06, 0.18), new THREE.MeshStandardMaterial({ color: 0x0a0b0f, roughness: 0.5 }));
    box.position.set(x, y, z); box.rotation.y = ry; scene.add(box);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    face.position.set(0, 0, 0.091); box.add(face);
    return t;
  };
  const ribbons = [
    ledBoard(15, 0.8, 0, 0.47, -5.25, 0, 0.85),
    ledBoard(20, 0.8, -9.95, 0.47, 6, Math.PI / 2, 1.1),
    ledBoard(20, 0.8, 9.95, 0.47, 6, -Math.PI / 2, 1.1),
    ledBoard(26, 0.7, 0, 7.3, -17.95, 0, 1.4),
  ];

  // banners from the rafters
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 3.4), new THREE.MeshStandardMaterial({ map: TX.bannerTexture(i), roughness: 0.85, side: THREE.DoubleSide }));
    b.position.set(-8.75 + i * 3.5, 15.2, -15.5); scene.add(b);
  }
  // centre-hung scoreboard
  const sb = new THREE.Group();
  sb.add(new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.8, 4.6), new THREE.MeshStandardMaterial({ color: 0x0b0d12, metalness: 0.5, roughness: 0.5 })));
  const sbTex = TX.scoreboardTexture();
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.5), new THREE.MeshBasicMaterial({ map: sbTex, toneMapped: false, color: new THREE.Color(1.5, 1.5, 1.5) }));
    f.rotation.y = i * Math.PI / 2; f.position.set(Math.sin(i * Math.PI / 2) * 2.31, 0, Math.cos(i * Math.PI / 2) * 2.31); sb.add(f);
  }
  const ringMat = new THREE.MeshBasicMaterial({ map: ribbon, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6) });
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.45, 32, 1, true), ringMat); ring.position.y = -1.7; sb.add(ring);
  sb.position.set(0, 13.5, 12.7); scene.add(sb);

  // rafters / light truss with emissive fixtures
  const truss = [], fixtures = [];
  for (const x of [-9, 9]) truss.push(new THREE.BoxGeometry(0.4, 0.4, 34).translate(x, 19, 6));
  for (let z = -10; z <= 22; z += 4) truss.push(new THREE.BoxGeometry(18.4, 0.3, 0.3).translate(0, 19, z));
  for (const x of [-9, 9]) for (let z = -8; z <= 20; z += 2.2) fixtures.push(new THREE.BoxGeometry(0.5, 0.18, 0.5).translate(x, 18.7, z));
  scene.add(new THREE.Mesh(mergeGeometries(truss), new THREE.MeshStandardMaterial({ color: 0x1c2029, metalness: 0.6, roughness: 0.5 })));
  scene.add(new THREE.Mesh(mergeGeometries(fixtures), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.7, 3.2), toneMapped: false })));

  return { crowd, ribbons };
}

// ---------------------------------------------------------------------------
export function buildLights(scene, isMobile) {
  scene.add(new THREE.HemisphereLight(0x8fa4d8, 0x2a1d12, 0.35));
  const key = new THREE.SpotLight(0xfff3e2, 330, 60, 0.62, 0.55, 1.6);
  key.position.set(0, 18.5, 7); key.target.position.set(0, 0, 3.2);
  key.castShadow = true; key.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
  key.shadow.bias = -0.0002; key.shadow.normalBias = 0.02; key.shadow.radius = 3; key.shadow.camera.near = 6; key.shadow.camera.far = 30;
  scene.add(key, key.target);
  const hoopSpot = new THREE.SpotLight(0xffffff, 60, 40, 0.22, 0.7, 1.6);
  hoopSpot.position.set(0, 16, 4.5); hoopSpot.target.position.set(0, 3.3, -0.4);
  hoopSpot.castShadow = !isMobile; hoopSpot.shadow.mapSize.set(1024, 1024); hoopSpot.shadow.bias = -0.0003; hoopSpot.shadow.radius = 2;
  scene.add(hoopSpot, hoopSpot.target);
  const fill = new THREE.DirectionalLight(0xc8d6ff, 0.35); fill.position.set(-6, 10, 18); scene.add(fill);
  const stands = new THREE.SpotLight(0xffd8a8, 160, 60, 1.0, 0.8, 1.4); stands.position.set(0, 18, 0); stands.target.position.set(0, 3, -12); scene.add(stands, stands.target);

  // volumetric-looking light cones
  const coneTex = TX.coneTexture();
  const coneMat = new THREE.MeshBasicMaterial({ map: coneTex, color: 0xfff0d8, transparent: true, opacity: 0.045, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const mkCone = (from, to, r) => {
    const h = from.distanceTo(to);
    const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 40, 1, true), coneMat);
    c.position.copy(from).lerp(to, 0.5);
    c.quaternion.setFromUnitVectors(_up, from.clone().sub(to).normalize());
    c.renderOrder = 6; scene.add(c);
  };
  mkCone(V(0, 16, 4.5), V(0, 4.2, 0.2), 1.5);
  mkCone(V(-9, 18.6, -1), V(-6.5, 7, -3), 1.6);
  mkCone(V(9, 18.6, -1), V(6.5, 7, -3), 1.6);
  return { key, hoopSpot };
}
