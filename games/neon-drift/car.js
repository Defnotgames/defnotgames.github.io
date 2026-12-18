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
const AX_F = 1.38, AX_R = -1.35, TRACK_HALF = 0.83;
let shared = null;

function buildShared() {
  const g = {};
  // ---- body shell: side profile (x forward, y up) extruded across the width
  const s = new THREE.Shape();
  const ay = 0.38, ar = 0.5, by = 0.22;
  const a0 = Math.asin((by - ay) / ar);
  s.moveTo(-2.05, by);
  s.lineTo(AX_R - ar * Math.cos(a0), by);
  s.absarc(AX_R, ay, ar, Math.PI - a0, a0, true);
  s.lineTo(AX_F - ar * Math.cos(a0), by);
  s.absarc(AX_F, ay, ar, Math.PI - a0, a0, true);
  s.lineTo(2.16, 0.24);
  s.quadraticCurveTo(2.36, 0.28, 2.34, 0.45);
  s.lineTo(2.22, 0.6);
  s.quadraticCurveTo(1.6, 0.75, 0.7, 0.86);
  s.lineTo(-1.6, 0.92);
  s.quadraticCurveTo(-2.12, 0.95, -2.24, 0.86);
  s.lineTo(-2.3, 0.6);
  s.quadraticCurveTo(-2.33, 0.28, -2.05, by);
  const depth = 1.6, bt = 0.15;
  g.body = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bt, bevelSize: 0.08, bevelSegments: 4, curveSegments: 18 });
  g.body.translate(0, 0, -depth / 2);
  g.bodyHalfW = depth / 2 + bt;

  // ---- glasshouse
  const c = new THREE.Shape();
  c.moveTo(-1.62, 0.9);
  c.lineTo(0.78, 0.86);
  c.quadraticCurveTo(0.25, 1.2, -0.15, 1.27);
  c.lineTo(-0.95, 1.29);
  c.quadraticCurveTo(-1.42, 1.22, -1.8, 0.93);
  c.lineTo(-1.62, 0.9);
  const cd = 1.12;
  g.cabin = new THREE.ExtrudeGeometry(c, { depth: cd, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.07, bevelSegments: 4, curveSegments: 14 });
  g.cabin.translate(0, 0, -cd / 2);

  // roof panel (paint) sits on the glass
  const r = new THREE.Shape();
  r.moveTo(0.02, 1.3);
  r.quadraticCurveTo(-0.15, 1.36, -0.45, 1.37);
  r.lineTo(-0.95, 1.37);
  r.quadraticCurveTo(-1.2, 1.34, -1.3, 1.28);
  r.lineTo(0.02, 1.3);
  g.roof = new THREE.ExtrudeGeometry(r, { depth: 1.2, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.03, bevelSegments: 3, curveSegments: 10 });
  g.roof.translate(0, -0.03, -0.6);

  // ---- details
  g.splitter = new RoundedBoxGeometry(0.5, 0.06, 1.9, 2, 0.02).translate(2.18, 0.17, 0);
  g.grille = new RoundedBoxGeometry(0.12, 0.16, 1.15, 2, 0.04).translate(2.39, 0.34, 0);
  g.diffuser = mergeGeometries([
    new RoundedBoxGeometry(0.4, 0.18, 1.6, 2, 0.04).translate(-2.26, 0.3, 0),
    ...[-0.5, -0.17, 0.17, 0.5].map((z) => new THREE.BoxGeometry(0.42, 0.14, 0.04).translate(-2.34, 0.24, z)),
  ]);
  g.skirt = new RoundedBoxGeometry(2.0, 0.1, 0.1, 2, 0.03);
  g.mirror = mergeGeometries([
    new RoundedBoxGeometry(0.22, 0.12, 0.2, 2, 0.04).translate(0, 0, 0.1),
    new THREE.BoxGeometry(0.06, 0.04, 0.14).translate(0.02, -0.05, 0),
  ]);
  g.headlight = new RoundedBoxGeometry(0.34, 0.07, 0.46, 2, 0.03);
  g.drl = new RoundedBoxGeometry(0.05, 0.03, 0.5, 1, 0.012);
  g.taillight = new RoundedBoxGeometry(0.06, 0.08, 1.7, 2, 0.03);
  g.tailSide = new RoundedBoxGeometry(0.2, 0.08, 0.06, 1, 0.025);
  g.exhaust = new THREE.CylinderGeometry(0.06, 0.07, 0.25, 14, 1, true).rotateZ(Math.PI / 2);
  g.exhaustIn = new THREE.CircleGeometry(0.055, 14).rotateY(-Math.PI / 2);
  g.wing = new RoundedBoxGeometry(0.42, 0.05, 1.78, 2, 0.02);
  g.wingPlate = new RoundedBoxGeometry(0.46, 0.2, 0.035, 1, 0.015);
  g.wingStand = new RoundedBoxGeometry(0.12, 0.3, 0.04, 1, 0.015);
  g.decal = new THREE.PlaneGeometry(0.48, 0.48);
  g.stripe = new THREE.PlaneGeometry(1.6, 0.06);
  g.crease = new THREE.BoxGeometry(3.3, 0.025, 0.012);
  g.intake = new RoundedBoxGeometry(0.5, 0.14, 0.05, 2, 0.03);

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
  add(g.cabin, pick(m.glass));
  add(g.roof, colorIdx === 7 || colorIdx === 5 ? pick(m.carbon) : paint);
  add(g.splitter, pick(m.carbon));
  add(g.grille, pick(m.black), 0, 0, 0, model, false);
  add(g.diffuser, pick(m.carbon));
  for (const sz of [-1, 1]) {
    add(g.skirt, pick(m.carbon), 0, 0.2, sz * 0.93);
    const mir = add(g.mirror, paint, 0.42, 1.0, sz * 0.86);
    if (sz < 0) mir.scale.z = -1;
    const hl = add(g.headlight, pick(m.head), 2.16, 0.655, sz * 0.6, model, false);
    hl.rotation.z = -0.36;
    const drl = add(g.drl, neonMat, 2.26, 0.5, sz * 0.58, model, false);
    drl.rotation.z = -0.9;
    add(g.tailSide, tailMat, -2.3, 0.74, sz * 0.84, model, false);
    add(g.exhaust, pick(m.chrome), -2.38, 0.3, sz * 0.42, model, false);
    add(g.exhaustIn, pick(m.exhaustIn), -2.45, 0.3, sz * 0.42, model, false);
    add(g.wingPlate, pick(m.carbon), -2.02, 1.18, sz * 0.88);
    add(g.wingStand, pick(m.carbon), -1.98, 1.02, sz * 0.5);
    const intake = add(g.intake, pick(m.black), -0.95, 0.62, sz * (g.bodyHalfW - 0.005), model, false);
    intake.rotation.y = 0;
    if (!ghost) {
      const dt = TX.numberTexture(number, scheme.css);
      const dm = new THREE.MeshStandardMaterial({ map: dt, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
      const d = add(g.decal, dm, 0.05, 0.6, sz * (g.bodyHalfW + 0.004), model, false);
      if (sz < 0) d.rotation.y = Math.PI;
      const st = add(g.stripe, neonMat, -0.2, 0.33, sz * (g.bodyHalfW + 0.004), model, false);
      if (sz < 0) st.rotation.y = Math.PI;
    }
  }
  add(g.taillight, tailMat, -2.37, 0.74, 0, model, false);
  add(g.wing, paint, -2.0, 1.3, 0);
  for (const sz of [-1, 1]) add(g.crease, pick(m.chrome), -0.3, 0.8, sz * (g.bodyHalfW + 0.002), model, false);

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
