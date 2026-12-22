// Articulated, code-animated runner character
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Clay, skinWeights } from '../shared/sculpt.js';

export const SKINS = [
  { id: 'dash', name: 'Dash', price: 0, desc: 'Orange hoodie, red scarf. The original.', hoodie: '#ff7a2f', trim: '#ffe0c2', pants: '#2c4777', shoes: '#f4f4f4', sole: '#e8323c', skin: '#e2a98a', hair: '#3b2416', scarf: '#e8323c', extra: 'scarf', hat: null },
  { id: 'neon', name: 'Neon', price: 400, desc: 'Night-shift visor with glowing trim.', hoodie: '#1e2030', trim: '#22e1ff', pants: '#16171f', shoes: '#22e1ff', sole: '#101018', skin: '#c98d6b', hair: '#0e0e12', scarf: '#22e1ff', extra: 'scarf', hat: 'visor', glow: '#22e1ff' },
  { id: 'courier', name: 'Courier', price: 900, desc: 'Delivery bag, cap, never late.', hoodie: '#ffc51f', trim: '#2a2a2a', pants: '#3a3d44', shoes: '#2b2b2b', sole: '#f2f2f2', skin: '#a8714e', hair: '#1c120c', scarf: '#2a2a2a', extra: 'backpack', hat: 'cap' },
  { id: 'shadow', name: 'Shadow', price: 1800, desc: 'Silent rooftop ninja. Long red scarf.', hoodie: '#23232a', trim: '#b3122e', pants: '#1a1a20', shoes: '#18181c', sole: '#b3122e', skin: '#d9a07c', hair: '#0b0b0d', scarf: '#c8102e', extra: 'longscarf', hat: 'mask' },
  { id: 'robo', name: 'Robo-7', price: 3500, desc: 'Chrome courier android. Built to run.', hoodie: '#c9ced6', trim: '#ff5a1f', pants: '#5c6470', shoes: '#30343a', sole: '#ff5a1f', skin: '#aeb6c0', hair: '#30343a', scarf: '#ff5a1f', extra: 'antenna', hat: 'robot', metal: true, glow: '#ff7a2f' },
];

const G = {};
function geos() {
  if (G.ok) return G;
  G.ok = true;
  G.ear = new THREE.SphereGeometry(0.03, 10, 8);
  G.eye = new THREE.SphereGeometry(0.026, 18, 14);
  G.pupil = new THREE.SphereGeometry(0.009, 12, 8);
  G.brow = new RoundedBoxGeometry(0.05, 0.012, 0.014, 2, 0.005);
  G.sock = new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12);
  G.lace = new RoundedBoxGeometry(0.058, 0.008, 0.009, 1, 0.003);
  G.smile = new THREE.TorusGeometry(0.03, 0.0042, 8, 18, Math.PI * 0.62).rotateZ(Math.PI * 1.19);
  G.iris = new THREE.SphereGeometry(0.0165, 16, 12);
  G.glint = new THREE.SphereGeometry(0.0038, 8, 6);
  G.emblem = new THREE.TorusGeometry(0.048, 0.007, 8, 28, Math.PI * 1.6);
  G.sHead = sculptHead(); G.sHair = sculptHair(); G.sHandL = sculptHand(-1); G.sHandR = sculptHand(1); G.sShoe = sculptShoe(); G.sSole = sculptSole();
  G.string = new THREE.CylinderGeometry(0.006, 0.006, 0.09, 4);
  G.scarfRing = new THREE.TorusGeometry(0.072, 0.034, 8, 18);
  G.scarfSeg = new RoundedBoxGeometry(0.11, 0.13, 0.022, 2, 0.01);
  G.pack = new RoundedBoxGeometry(0.3, 0.34, 0.17, 3, 0.05);
  G.packFlap = new RoundedBoxGeometry(0.31, 0.12, 0.18, 2, 0.04);
  G.strap = new THREE.BoxGeometry(0.035, 0.36, 0.02);
  G.capTop = new THREE.SphereGeometry(0.142, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  G.brim = new THREE.CylinderGeometry(0.1, 0.1, 0.012, 20, 1, false, Math.PI / 2, Math.PI);
  G.visor = new THREE.SphereGeometry(0.15, 22, 12, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.32, Math.PI * 0.22);
  G.helmet = new THREE.SphereGeometry(0.148, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.6);
  G.mask = new THREE.CylinderGeometry(0.134, 0.134, 0.09, 20, 1, true, Math.PI * 0.5, Math.PI);
  G.band = new THREE.TorusGeometry(0.135, 0.014, 6, 24);
  G.robohead = new RoundedBoxGeometry(0.24, 0.24, 0.25, 4, 0.06);
  G.roboVisor = new RoundedBoxGeometry(0.2, 0.06, 0.02, 2, 0.01);
  G.antenna = new THREE.CylinderGeometry(0.007, 0.007, 0.16, 5);
  G.ball = new THREE.SphereGeometry(0.02, 8, 6);
  G.jet = new THREE.CapsuleGeometry(0.06, 0.2, 4, 12);
  G.nozzle = new THREE.CylinderGeometry(0.04, 0.055, 0.06, 12, 1, true);
  G.flame = new THREE.ConeGeometry(0.05, 0.32, 10, 1, true);
  return G;
}


// ---- sculpted body parts. Garments are single meshes skinned to the joints, so they bend instead of splitting.
const SPREAD_ARM = 1.05, SPREAD_LEG = 0.2; // sculpting pose: limbs held away from the body
function sculptHead() {
  const c = new Clay();
  c.ball([0, 0.125, 0.012], [0.112, 0.118, 0.122], 0.04).ball([0, 0.06, -0.03], [0.082, 0.07, 0.085], 0.07)
    .ball([0, 0.008, -0.072], [0.036, 0.024, 0.03], 0.05)            // chin
    .cone([0, 0.03, 0.02], [0, -0.07, 0.03], 0.05, 0.052, 0.03)       // neck
    .cone([0, 0.115, -0.108], [0, 0.082, -0.13], 0.011, 0.017, 0.022); // nose
  c.pair(0, (s, m) => {
    c.ball(m([0.048, 0.068, -0.082]), [0.034, 0.028, 0.026], 0.035)   // cheek
      .cone(m([0.022, 0.142, -0.112]), m([0.072, 0.142, -0.092]), 0.012, 0.01, 0.03)
      .ball(m([0.044, 0.112, -0.122]), [0.031, 0.027, 0.02], 0.018, -1) // eye socket
      .ball(m([0.112, 0.095, 0.012]), [0.014, 0.034, 0.024], 0.012)   // ear
      .ball(m([0.124, 0.097, 0.004]), [0.008, 0.02, 0.012], 0.008, -1);
  });
  return c.mesh([-0.15, -0.08, -0.17], [0.15, 0.27, 0.16], 0.0075);
}
function sculptHair() {
  const c = new Clay();
  c.ball([0, 0.135, 0.022], [0.126, 0.13, 0.133], 0.02);
  c._push((x, y, z) => Math.max(-z - 0.052 - Math.max(0, y - 0.15) * 1.1, 0) > 0 && y < 0.2 ? -0.02 : Math.hypot(Math.max(0, z + 0.06), Math.max(0, y - 0.19)) , 0.02, -1); // open the face
  c.clip((x, y, z) => 0.03 + Math.max(0, -z) * 0.9 - y, 0.02);
  // swept locks: fringe, crown and nape
  const L = [[-0.075, 0.2, -0.07, -0.105, 0.152, -0.105], [-0.045, 0.225, -0.075, -0.07, 0.168, -0.13], [-0.01, 0.235, -0.075, -0.03, 0.172, -0.142], [0.03, 0.235, -0.07, 0.02, 0.168, -0.14], [0.065, 0.215, -0.065, 0.072, 0.16, -0.122], [0.09, 0.185, -0.05, 0.108, 0.135, -0.082],
    [-0.05, 0.24, 0.0, -0.085, 0.27, 0.06], [0.0, 0.25, 0.0, -0.01, 0.29, 0.07], [0.05, 0.24, 0.0, 0.07, 0.272, 0.065], [-0.07, 0.19, 0.09, -0.1, 0.17, 0.155], [0.07, 0.19, 0.09, 0.1, 0.17, 0.155], [0, 0.2, 0.11, 0.0, 0.18, 0.175],
    [-0.05, 0.09, 0.12, -0.06, 0.03, 0.135], [0.05, 0.09, 0.12, 0.06, 0.03, 0.135], [0, 0.09, 0.13, 0, 0.02, 0.14], [-0.11, 0.14, 0.02, -0.122, 0.07, 0.03], [0.11, 0.14, 0.02, 0.122, 0.07, 0.03]];
  for (const l of L) c.cone(l.slice(0, 3), l.slice(3), 0.036, 0.007, 0.022);
  return c.mesh([-0.17, 0.0, -0.18], [0.17, 0.33, 0.21], 0.0085);
}
function sculptHand(s) { // relaxed runner's fist, wrist at the origin, pointing down
  const c = new Clay();
  c.cone([0, 0.03, 0], [0, -0.02, 0], 0.026, 0.028, 0.02).ball([0, -0.05, 0], [0.026, 0.042, 0.038], 0.025);
  for (let i = 0; i < 4; i++) {
    const z = -0.028 + i * 0.0185, y = -0.082 + Math.abs(i - 1.3) * 0.005;
    c.cone([s * 0.008, y + 0.012, z], [-s * 0.014, y, z], 0.0125, 0.0115, 0.006).cone([-s * 0.014, y, z], [-s * 0.03, y + 0.026, z], 0.0115, 0.0095, 0.006);
  }
  c.cone([-s * 0.012, -0.03, -0.034], [-s * 0.03, -0.062, -0.04], 0.013, 0.0105, 0.012);
  return c.mesh([-0.06, -0.12, -0.07], [0.06, 0.06, 0.065], 0.0055);
}
function sculptShoe() { // ankle at the origin, toe toward -z
  const c = new Clay();
  c.ball([0, -0.03, 0.01], [0.05, 0.058, 0.064], 0.03).cone([0, -0.028, -0.02], [0, -0.052, -0.13], 0.05, 0.04, 0.05, 1, [1.05, 0.85, 1]).ball([0, -0.055, -0.145], [0.052, 0.034, 0.05], 0.03)
    .cone([0, 0.03, 0.005], [0, 0.0, 0.0], 0.052, 0.054, 0.02).cone([0, 0.09, 0.008], [0, 0.03, 0.005], 0.04, 0.04, 0.008, -1)
    .cone([0, 0.03, -0.045], [0, -0.002, -0.095], 0.022, 0.024, 0.02);            // tongue
  c.clip((x, y) => -0.076 - y, 0.004);
  return c.mesh([-0.08, -0.09, -0.22], [0.08, 0.06, 0.1], 0.0075);
}
function sculptSole() {
  const c = new Clay();
  c.cone([0, -0.085, 0.022], [0, -0.085, -0.142], 0.06, 0.063, 0.01, 1, [1, 1, 1]);
  c.clip((x, y, z) => Math.abs(y + 0.0875 - Math.max(0, -z - 0.12) * 0.35) - 0.0165, 0.01);
  c.relief((x, y, z) => (y < -0.097 ? -0.004 * (Math.sin(z * 210) > 0 ? 1 : 0) : 0));
  return c.mesh([-0.08, -0.12, -0.23], [0.08, -0.04, 0.1], 0.0065);
}
function sculptHoodie(P) {
  const c = new Clay();
  c.ball([0, 1.31, 0.004], [0.178, 0.175, 0.125], 0.05).ball([0, 1.11, 0], [0.152, 0.17, 0.116], 0.1).cone([-0.15, 1.405, 0.008], [0.15, 1.405, 0.008], 0.066, 0.066, 0.07)
    .ball([0, 0.965, 0], [0.166, 0.06, 0.124], 0.05);                              // gathered hem
  c.pair(0, (s) => {
    const n = s < 0 ? 'L' : 'R', a = P['sh' + n], b = P['el' + n], d = P['wr' + n];
    c.cone(a, b, 0.072, 0.059, 0.05).cone(b, d, 0.06, 0.05, 0.03);
    const e = d.map((v, i) => v + (b[i] - v) * 0.12);
    c.cone(e, d, 0.046, 0.045, 0.004);                                            // cuff
  });
  // hood lying on the shoulders, with an opening round the neck
  c.ball([0, 1.475, 0.085], [0.122, 0.058, 0.085], 0.035).cone([-0.085, 1.475, -0.03], [-0.03, 1.425, -0.105], 0.03, 0.022, 0.025).cone([0.085, 1.475, -0.03], [0.03, 1.425, -0.105], 0.03, 0.022, 0.025)
    .ball([0, 1.54, 0.05], [0.082, 0.07, 0.075], 0.02, -1).cone([0, 1.4, 0], [0, 1.62, 0], 0.052, 0.064, 0.015, -1)
    .box([0, 1.08, -0.118], [0.088, 0.055, 0.022], 0.02, 0.012);                  // pouch pocket
  c.clip((x, y) => 0.915 - y, 0.012).cone([0, 0.86, 0], [0, 0.94, 0], 0.11, 0.09, 0.01, -1);
  // cloth folds at waist and elbows
  c.relief((x, y, z) => {
    const waist = Math.exp(-(((y - 1.04) / 0.07) ** 2)) * 0.006 * Math.sin(y * 120 + Math.sin(x * 22 + z * 14) * 1.6);
    const ax = Math.abs(x), el = Math.exp(-(((ax - Math.abs(P.elR[0])) / 0.05) ** 2)) * 0.005 * Math.sin(ax * 150 + z * 30);
    return waist + (ax > 0.25 ? el : 0);
  });
  return c.mesh([-0.75, 0.88, -0.17], [0.75, 1.56, 0.21], 0.0115);
}
function sculptPants(P) {
  const c = new Clay();
  c.ball([0, 0.93, 0], [0.158, 0.085, 0.113], 0.04);
  c.pair(0, (s) => {
    const n = s < 0 ? 'L' : 'R', a = P['hip' + n], b = P['kn' + n], d = P['an' + n], e = [b[0] + (d[0] - b[0]) * 0.93, b[1] + (d[1] - b[1]) * 0.93, 0];
    c.ball([a[0] * 0.8, a[1] - 0.005, 0.045], [0.08, 0.085, 0.075], 0.05).cone(a, b, 0.089, 0.066, 0.05).cone(b, e, 0.066, 0.05, 0.03)
      .cone([b[0], b[1] - 0.09, 0.02], [b[0] + (e[0] - b[0]) * 0.5, b[1] - 0.2, 0.012], 0.05, 0.045, 0.04)
      .box([a[0] + (b[0] - a[0]) * 0.45 + s * 0.078, a[1] - 0.19, 0.005], [0.016, 0.062, 0.045], 0.012, 0.012); // cargo pocket
  });
  c.relief((x, y, z) => {
    const kn = Math.exp(-(((y - P.knR[1]) / 0.05) ** 2)) * 0.005 * Math.sin(y * 140 + z * 24), cu = Math.exp(-(((y - 0.17) / 0.05) ** 2)) * 0.006 * Math.sin(y * 170 + z * 18 + x * 10);
    return kn + cu;
  });
  return c.mesh([-0.32, 0.08, -0.15], [0.32, 1.04, 0.16], 0.0115);
}

function mat(color, o = {}) { return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.75, metalness: 0 }, o)); }

export class Character {
  constructor(skinId = 'dash') {
    geos();
    this.root = new THREE.Group();
    this.flip = new THREE.Group(); this.flip.position.y = 0.9; this.root.add(this.flip);
    this.body = new THREE.Group(); this.body.position.y = -0.9; this.flip.add(this.body);
    this.j = {};
    this.parts = [];
    this.phase = 0; this.t = 0; this.cur = {}; this.djT = 9; this.deadT = 0; this.landT = 9;
    this.build();
    this.setSkin(skinId);
  }

  add(parent, geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true; mesh.receiveShadow = false;
    parent.add(mesh); this.parts.push(mesh);
    return mesh;
  }
  joint(name, parent, x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); this.j[name] = g; return g; }

  build() {
    const M = this.m = {
      hoodie: mat('#fff', { roughness: 0.85 }), trim: mat('#fff', { roughness: 0.6 }), pants: mat('#fff', { roughness: 0.9 }),
      shoes: mat('#fff', { roughness: 0.5 }), sole: mat('#fff', { roughness: 0.6 }), skin: mat('#fff', { roughness: 0.55 }),
      hair: mat('#fff', { roughness: 0.7 }), scarf: mat('#fff', { roughness: 0.9, side: THREE.DoubleSide }),
      eye: mat('#ffffff', { roughness: 0.25 }), pupil: mat('#141414', { roughness: 0.2 }), lips: mat('#6a2a26', { roughness: 0.5 }), iris: mat('#4a7a9a', { roughness: 0.2 }), glint: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      visor: new THREE.MeshPhysicalMaterial({ color: '#22e1ff', metalness: 0.2, roughness: 0.05, transmission: 0, transparent: true, opacity: 0.75, emissive: '#0a6a80', emissiveIntensity: 0.6, clearcoat: 1 }),
      helmet: mat('#2a2d3a', { roughness: 0.3, metalness: 0.6 }), pack: mat('#d73a22', { roughness: 0.7 }), strap: mat('#222', { roughness: 0.8 }),
      metal: mat('#9aa3ad', { roughness: 0.3, metalness: 0.9 }), glow: mat('#000', { emissive: '#ff7a2f', emissiveIntensity: 2.2 }),
      flame: new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
    };
    const j = this.j;
    const hips = this.joint('hips', this.body, 0, 0.94, 0);
    const spine = this.joint('spine', hips, 0, 0.06, 0);
    const chest = this.joint('chest', spine, 0, 0.2, 0);
    this.add(chest, G.string, M.trim, -0.035, 0.16, -0.137, 0.12); this.add(chest, G.string, M.trim, 0.035, 0.16, -0.137, 0.12);
    this.emblem = this.add(chest, G.emblem, M.trim, 0, 0.12, 0.134, 0.06);
    const neck = this.joint('neck', chest, 0, 0.3, 0);
    const head = this.joint('head', neck, 0, 0.1, 0);
    this.headGroup = new THREE.Group(); head.add(this.headGroup);
    const H = this.headGroup;
    this.headMesh = this.add(H, G.sHead, M.skin);
    this.hairMesh = this.add(H, G.sHair, M.hair);
    this.face = new THREE.Group(); H.add(this.face);
    this.add(this.face, G.smile, M.lips, 0, 0.066, -0.119, 0.18);
    for (const s of [-1, 1]) {
      this.add(this.face, G.eye, M.eye, s * 0.044, 0.112, -0.093, 0, -s * 0.22, 0, 1.05, 1.1, 0.55);
      this.add(this.face, G.iris, M.iris, s * 0.0425, 0.111, -0.1055, 0, -s * 0.16, 0, 1, 1, 0.4);
      this.add(this.face, G.pupil, M.pupil, s * 0.042, 0.111, -0.11, 0, 0, 0, 1, 1, 0.4);
      this.add(this.face, G.glint, M.glint, s * 0.042 - 0.005, 0.118, -0.1135);
      this.add(this.face, G.brow, M.hair, s * 0.046, 0.152, -0.114, 0.2, -s * 0.3, -s * 0.14);
    }
    // hats
    this.hats = {};
    const cap = new THREE.Group(); H.add(cap); this.hats.cap = cap;
    this.add(cap, G.capTop, M.trim, 0, 0.142, 0.012, 0.1, 0, 0, 0.92, 0.9, 1.0);
    this.add(cap, G.brim, M.trim, 0, 0.155, -0.105, -0.12, 0, 0, 1.02, 1, 1.05);
    const visor = new THREE.Group(); H.add(visor); this.hats.visor = visor;
    this.add(visor, G.helmet, M.helmet, 0, 0.11, 0.012, -0.2, 0, 0, 1.06, 1.06, 1.08);
    this.add(visor, G.visor, M.visor, 0, 0.11, 0.0, 0, Math.PI, 0, 1.07, 1.07, 1.1);
    const mask = new THREE.Group(); H.add(mask); this.hats.mask = mask;
    this.add(mask, G.mask, M.scarf, 0, 0.055, 0, 0, Math.PI, 0, 1, 1, 1.02);
    this.add(mask, G.band, M.scarf, 0, 0.16, 0.005, Math.PI / 2 + 0.25, 0, 0, 1, 1.05, 1);
    const robot = new THREE.Group(); H.add(robot); this.hats.robot = robot;
    for (let i = 0; i < 3; i++) this.add(robot, G.scarfRing, M.metal, 0, -0.01 - i * 0.035, 0.012, Math.PI / 2, 0, 0, 0.62, 0.62, 0.5);
    this.add(robot, G.robohead, M.metal, 0, 0.11, 0);
    this.add(robot, G.roboVisor, M.glow, 0, 0.12, -0.126);
    this.add(robot, G.antenna, M.metal, 0.07, 0.29, 0.03); this.add(robot, G.ball, M.glow, 0.07, 0.37, 0.03);
    this.add(robot, G.ear, M.metal, -0.125, 0.1, 0, 0, 0, Math.PI / 2, 1.4, 1.4, 1.4); this.add(robot, G.ear, M.metal, 0.125, 0.1, 0, 0, 0, Math.PI / 2, 1.4, 1.4, 1.4);

    // arms
    for (const s of [-1, 1]) {
      const n = s < 0 ? 'L' : 'R';
      const sh = this.joint('sh' + n, chest, s * 0.215, 0.2, 0.01);
      const el = this.joint('el' + n, sh, 0, -0.27, 0);
      const wr = this.joint('wr' + n, el, 0, -0.235, 0);
      this.add(wr, s < 0 ? G.sHandL : G.sHandR, M.skin);
    }
    // legs
    for (const s of [-1, 1]) {
      const n = s < 0 ? 'L' : 'R';
      const hp = this.joint('hip' + n, hips, s * 0.095, -0.05, 0);
      const kn = this.joint('kn' + n, hp, 0, -0.41, 0);
      this.add(kn, G.sock, M.trim, 0, -0.36, 0, 0, 0, 0, 0.72, 1.4, 0.72);
      const an = this.joint('an' + n, kn, 0, -0.4, 0);
      this.add(an, G.sShoe, M.shoes);
      this.add(an, G.sSole, M.sole);
      for (let k = 0; k < 4; k++) this.add(an, G.lace, M.trim, 0, 0.02 - k * 0.013, -0.066 - k * 0.018, 0.62);
    }
    this.wear();
    // scarf: ring + trailing chain
    this.scarfRoot = new THREE.Group(); neck.add(this.scarfRoot);
    this.add(this.scarfRoot, G.scarfRing, M.scarf, 0, 0.0, 0.0, Math.PI / 2, 0, 0, 1, 1, 0.9);
    this.scarfSegs = [];
    let par = new THREE.Group(); par.position.set(0.04, -0.01, 0.075); this.scarfRoot.add(par);
    for (let i = 0; i < 7; i++) {
      const g = new THREE.Group(); par.add(g);
      if (i > 0) g.position.y = -0.12;
      this.add(g, G.scarfSeg, M.scarf, 0, -0.06, 0, 0, 0, 0, 1 - i * 0.04, 1, 1);
      this.scarfSegs.push(g); par = g;
    }
    // backpack
    this.pack = new THREE.Group(); chest.add(this.pack);
    this.add(this.pack, G.pack, M.pack, 0, 0.08, 0.2);
    this.add(this.pack, G.packFlap, M.strap, 0, 0.22, 0.2);
    this.add(this.pack, G.strap, M.strap, -0.095, 0.1, -0.122, 0.1); this.add(this.pack, G.strap, M.strap, 0.095, 0.1, -0.122, 0.1);
    this.add(this.pack, G.strap, M.strap, -0.11, 0.25, 0.06, Math.PI / 2 - 0.2, 0, 0, 1, 0.4, 1); this.add(this.pack, G.strap, M.strap, 0.11, 0.25, 0.06, Math.PI / 2 - 0.2, 0, 0, 1, 0.4, 1);
    // jetpack
    this.jetpack = new THREE.Group(); chest.add(this.jetpack);
    this.flames = [];
    for (const s of [-1, 1]) {
      this.add(this.jetpack, G.jet, M.metal, s * 0.09, 0.08, 0.2);
      this.add(this.jetpack, G.nozzle, M.helmet, s * 0.09, -0.11, 0.2);
      const f = this.add(this.jetpack, G.flame, M.flame, s * 0.09, -0.3, 0.2, Math.PI, 0, 0);
      f.castShadow = false; this.flames.push(f);
    }
    this.jetpack.visible = false;
    // antenna for robot (extra)
    this.root.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
  }

  // Skin the hoodie and trousers to the joints.
  wear() {
    const j = this.j;
    for (const s of [-1, 1]) { const n = s < 0 ? 'L' : 'R'; j['sh' + n].rotation.z = s * SPREAD_ARM; j['hip' + n].rotation.z = s * SPREAD_LEG; }
    this.root.updateMatrixWorld(true);
    const P = {}, v = new THREE.Vector3();
    for (const n in j) P[n] = v.setFromMatrixPosition(j[n].matrixWorld).toArray();
    const bone = (n, a, b, r) => ({ n, a, b, r });
    const sets = {
      hoodie: [bone('spine', [0, 0.95, 0], [0, 1.14, 0], 0.15), bone('chest', [0, 1.24, 0], [0, 1.46, 0], 0.17), ...['L', 'R'].flatMap((n) => [bone('sh' + n, P['sh' + n], P['el' + n], 0.07), bone('el' + n, P['el' + n], P['wr' + n], 0.06)])],
      pants: [bone('hips', [-0.05, 0.96, 0], [0.05, 0.96, 0], 0.11), ...['L', 'R'].flatMap((n) => [bone('hip' + n, [P['hip' + n][0], P['hip' + n][1] - 0.06, 0], P['kn' + n], 0.08), bone('kn' + n, P['kn' + n], P['an' + n], 0.065)])],
    };
    if (!G.sHoodie) { G.sHoodie = skinWeights(sculptHoodie(P), sets.hoodie); G.sPants = skinWeights(sculptPants(P), sets.pants); }
    for (const [name, geo] of [['hoodie', G.sHoodie], ['pants', G.sPants]]) {
      const joints = sets[name].map((b) => j[b.n]);
      const mesh = new THREE.SkinnedMesh(geo, this.m[name]);
      mesh.castShadow = true;
      this.body.add(mesh); this.parts.push(mesh);
      mesh.updateMatrixWorld(true);
      mesh.bind(new THREE.Skeleton(joints, joints.map((o) => o.matrixWorld.clone().invert())), mesh.matrixWorld);
    }
    for (const s of [-1, 1]) { const n = s < 0 ? 'L' : 'R'; j['sh' + n].rotation.z = 0; j['hip' + n].rotation.z = 0; }
  }

  setSkin(id) {
    const s = SKINS.find(k => k.id === id) || SKINS[0];
    this.skin = s;
    const M = this.m;
    M.hoodie.color.set(s.hoodie); M.trim.color.set(s.trim); M.pants.color.set(s.pants);
    M.shoes.color.set(s.shoes); M.sole.color.set(s.sole); M.skin.color.set(s.skin); M.hair.color.set(s.hair); M.scarf.color.set(s.scarf);
    for (const m of [M.hoodie, M.pants, M.skin]) { m.metalness = s.metal ? 0.85 : 0; m.roughness = s.metal ? 0.32 : (m === M.skin ? 0.55 : 0.85); }
    M.trim.emissive.set(s.glow && !s.metal ? s.glow : '#000'); M.trim.emissiveIntensity = s.glow ? 1.4 : 0;
    M.shoes.emissive.set(s.id === 'neon' ? s.glow : '#000'); M.shoes.emissiveIntensity = s.id === 'neon' ? 0.6 : 0;
    M.glow.emissive.set(s.glow || '#ff7a2f');
    for (const k in this.hats) this.hats[k].visible = s.hat === k;
    const robot = s.hat === 'robot';
    this.headMesh.visible = !robot; this.face.visible = !robot;
    this.hairMesh.visible = !robot && s.hat !== 'visor' && s.hat !== 'cap';
    const scarf = s.extra === 'scarf' || s.extra === 'longscarf';
    this.scarfRoot.visible = scarf;
    this.scarfSegs.forEach((g, i) => { g.visible = s.extra === 'longscarf' ? true : i < 5; });
    this.pack.visible = s.extra === 'backpack';
    this.emblem.visible = s.extra === 'antenna';
  }

  // st: { mode, speed, vx, vy, grounded, dt, slide, airT, deathType, deathT, stumble }
  update(dt, st) {
    this.t += dt;
    const t = this.t;
    const j = this.j;
    const T = {}; // targets: name -> [x,y,z]
    const set = (n, x = 0, y = 0, z = 0) => { T[n] = [x, y, z]; };
    let hipsY = 0.94, rootRx = 0, rootRz = 0, rootRy = 0, flipX = 0, blend = 16;
    let scarfStream = Math.min(1, (st.speed || 0) / 18);
    const sp = st.speed || 0;
    this.jetpack.visible = st.mode === 'jet';
    if (st.mode === 'idle') {
      const b = Math.sin(t * 2.2);
      set('spine', 0.02 + b * 0.015); set('chest', 0.03 * b); set('neck', 0, Math.sin(t * 0.5) * 0.35, 0); set('head', -0.05 + Math.sin(t * 0.9) * 0.04);
      set('shL', 0.05, 0, -0.1 - b * 0.02); set('shR', 0.05, 0, 0.1 + b * 0.02); set('elL', 0.25); set('elR', 0.25);
      set('hipL', 0.02, 0.1, -0.04); set('hipR', -0.02, -0.1, 0.06); set('knL', -0.06); set('knR', -0.12); set('anL', 0.04); set('anR', 0.1);
      hipsY = 0.935 + b * 0.004; blend = 6; scarfStream = 0.08;
    } else if (st.mode === 'run' || st.mode === 'stumble') {
      const freq = 1.55 + sp * 0.036;
      this.phase += Math.PI * 2 * freq * dt;
      const ph = this.phase, s = Math.sin(ph), c = Math.cos(ph);
      const legAmp = 0.95, armAmp = 0.8;
      set('hipL', 0.12 + legAmp * s); set('hipR', 0.12 - legAmp * s);
      set('knL', -(0.22 + 1.55 * Math.pow(Math.max(0, c), 1.3) + 0.15 * Math.max(0, -c)));
      set('knR', -(0.22 + 1.55 * Math.pow(Math.max(0, -c), 1.3) + 0.15 * Math.max(0, c)));
      set('anL', 0.25 * Math.max(0, -s) - 0.25 * Math.max(0, c)); set('anR', 0.25 * Math.max(0, s) - 0.25 * Math.max(0, -c));
      set('shL', -armAmp * s, 0, -0.14); set('shR', armAmp * s, 0, 0.14);
      set('elL', 1.35 + 0.35 * s); set('elR', 1.35 - 0.35 * s);
      set('wrL', -0.2); set('wrR', -0.2);
      set('spine', -0.24, -0.12 * s, 0); set('chest', -0.06, -0.18 * s, 0); set('neck', 0.12, 0.12 * s); set('head', 0.08);
      set('hips', 0, 0.16 * s, 0);
      hipsY = 0.9 + 0.055 * Math.abs(c);
      if (st.mode === 'stumble') {
        const k = Math.min(1, st.stumble / 0.55);
        set('spine', -0.95 * k - 0.2, 0, 0.2 * Math.sin(t * 22)); set('neck', 0.4);
        set('shL', -1.6 + Math.sin(t * 24) * 0.9, 0, -0.7); set('shR', -1.2 + Math.cos(t * 24) * 0.9, 0, 0.7);
        set('elL', 0.4); set('elR', 0.5);
        hipsY = 0.84;
      }
      // landing squash
      if (this.landT < 0.18) { const q = 1 - this.landT / 0.18; hipsY -= 0.16 * q * Math.min(1, (st.landV || 10) / 20); T.knL[0] -= 0.6 * q; T.knR[0] -= 0.6 * q; T.hipL[0] += 0.5 * q; T.hipR[0] += 0.5 * q; }
    } else if (st.mode === 'air' || st.mode === 'djump' || st.mode === 'fastfall') {
      const vy = st.vy || 0;
      const tuck = Math.max(0, 1 - Math.abs(vy) / 9);
      const rising = vy > 0 ? Math.min(1, vy / 10) : 0;
      const falling = vy < 0 ? Math.min(1, -vy / 14) : 0;
      // leap: lead leg forward, trail leg back
      set('hipL', 1.0 * rising + 1.25 * tuck + 0.35 * falling, 0, -0.05);
      set('knL', -0.35 * rising - 1.9 * tuck - 0.35 * falling);
      set('hipR', -0.45 * rising + 1.1 * tuck + 0.1 * falling, 0, 0.05);
      set('knR', -1.3 * rising - 1.9 * tuck - 0.55 * falling);
      set('anL', -0.2); set('anR', 0.3);
      set('shL', -1.5 * rising - 0.6 * tuck - 0.3 * falling, 0, -0.35 - 0.7 * falling);
      set('shR', 0.9 * rising - 0.6 * tuck - 0.3 * falling, 0, 0.35 + 0.7 * falling);
      set('elL', 0.6 + 0.6 * tuck); set('elR', 0.9 + 0.5 * tuck);
      set('spine', -0.2 - 0.25 * tuck + 0.1 * falling); set('chest', -0.05); set('neck', 0.15 + 0.2 * tuck); set('head', 0.05);
      hipsY = 0.94;
      if (st.mode === 'djump' || this.djT < 0.5) {
        const k = Math.min(1, this.djT / 0.48);
        const e = k < 1 ? 1 - Math.pow(1 - k, 2.2) : 1;
        flipX = -Math.PI * 2 * e;
        if (k < 0.85) { set('hipL', 1.6); set('hipR', 1.5); set('knL', -2.2); set('knR', -2.2); set('shL', -0.4, 0, -0.3); set('shR', -0.4, 0, 0.3); set('elL', 1.8); set('elR', 1.8); set('spine', -0.6); set('neck', 0.4); }
        blend = 26;
      }
      if (st.mode === 'fastfall') {
        set('hipL', 0.15); set('hipR', -0.1); set('knL', -0.25); set('knR', -0.35);
        set('shL', -2.6, 0, -0.35); set('shR', -2.6, 0, 0.35); set('elL', 0.3); set('elR', 0.3); set('spine', 0.05);
        blend = 24;
      }
    } else if (st.mode === 'slide') {
      set('hips', 0, 0.1, 0);
      set('spine', 0.85); set('chest', 0.15); set('neck', -0.55); set('head', -0.35);
      set('hipL', 1.5, 0, -0.05); set('knL', -0.12); set('anL', -0.3);
      set('hipR', 0.95, 0, 0.12); set('knR', -2.1); set('anR', 0.4);
      set('shL', 0.35, 0, -0.75); set('elL', 0.25); set('shR', -1.1, 0, 0.35); set('elR', 1.1);
      hipsY = 0.36; blend = 22;
    } else if (st.mode === 'zip') {
      set('shL', -2.95, 0, -0.18); set('shR', -2.95, 0, 0.18); set('elL', 0.15); set('elR', 0.15); set('wrL', 0); set('wrR', 0);
      set('hipL', 0.35 + 0.18 * Math.sin(t * 3.2)); set('hipR', 0.15 + 0.18 * Math.sin(t * 3.2 + 1.2));
      set('knL', -0.6 - 0.2 * Math.sin(t * 3.2)); set('knR', -0.8);
      set('spine', 0.05); set('neck', -0.1); set('head', 0.1);
      hipsY = 0.94; scarfStream = 1;
    } else if (st.mode === 'jet') {
      flipX = -0.55;
      set('spine', -0.15); set('neck', 0.5); set('head', 0.15);
      set('hipL', -0.15 + 0.1 * Math.sin(t * 6)); set('hipR', -0.05 + 0.1 * Math.sin(t * 6 + 2)); set('knL', -0.55); set('knR', -0.8);
      set('shL', 0.25, 0, -0.55); set('shR', 0.25, 0, 0.55); set('elL', 0.4); set('elR', 0.4);
      hipsY = 0.94; scarfStream = 1;
      for (const f of this.flames) { const k = 0.8 + Math.random() * 0.5; f.scale.set(1, k, 1); }
    } else if (st.mode === 'dead') {
      this.deadT += dt;
      const dtT = this.deadT;
      if (st.deathType === 'fall') {
        flipX = Math.min(1.2, dtT * 1.2);
        set('shL', dtT * 16, 0, -0.6); set('shR', dtT * 16 + Math.PI, 0, 0.6); set('elL', 0.4); set('elR', 0.4);
        set('hipL', 0.6 * Math.sin(dtT * 14)); set('hipR', -0.6 * Math.sin(dtT * 14)); set('knL', -1); set('knR', -1);
        set('spine', -0.2); set('neck', 0.5); blend = 30;
      } else {
        const k = Math.min(1, dtT / 0.4);
        rootRx = (st.deathType === 'caught' ? 1.0 : 1.0) * (Math.PI / 2 - 0.12) * (1 - Math.pow(1 - k, 3));
        set('shL', -0.6, 0, -1.3); set('shR', -0.3, 0, 1.2); set('elL', 0.5); set('elR', 0.8);
        set('hipL', 0.4); set('hipR', 0.1); set('knL', -0.8); set('knR', -0.3);
        set('spine', 0.15); set('neck', -0.4); set('head', 0.2 * Math.sin(dtT * 3) * Math.max(0, 1 - dtT));
        hipsY = 0.94; blend = 14;
      }
    }
    if (st.mode !== 'dead') this.deadT = 0;
    // lean into lane changes
    if (st.mode !== 'dead' && st.mode !== 'idle') { rootRz = -THREE.MathUtils.clamp((st.vx || 0) * 0.045, -0.4, 0.4); rootRy = -THREE.MathUtils.clamp((st.vx || 0) * 0.03, -0.3, 0.3); }
    this.djT += dt; this.landT += dt;

    // apply with smoothing
    const k = 1 - Math.exp(-dt * blend);
    const names = ['hips', 'spine', 'chest', 'neck', 'head', 'shL', 'shR', 'elL', 'elR', 'wrL', 'wrR', 'hipL', 'hipR', 'knL', 'knR', 'anL', 'anR'];
    for (const n of names) {
      const tg = T[n] || [0, 0, 0];
      const c = this.cur[n] || (this.cur[n] = [0, 0, 0]);
      for (let i = 0; i < 3; i++) c[i] += (tg[i] - c[i]) * k;
      j[n].rotation.set(c[0], c[1], c[2]);
    }
    const ch = this.cur._h ?? 0.94; this.cur._h = ch + (hipsY - ch) * Math.min(1, k * 1.4);
    j.hips.position.y = this.cur._h;
    this.flip.rotation.x = flipX !== 0 || st.mode === 'jet' || st.mode === 'dead' ? flipX : this.flip.rotation.x * (1 - k);
    const rr = this.cur._r || (this.cur._r = [0, 0, 0]);
    rr[0] += (rootRx - rr[0]) * k; rr[1] += (rootRy - rr[1]) * k; rr[2] += (rootRz - rr[2]) * k;
    this.root.rotation.set(rr[0], rr[1], rr[2]);
    // scarf flutter
    const segs = this.scarfSegs;
    for (let i = 0; i < segs.length; i++) {
      const fl = Math.sin(t * 15 - i * 0.9) * (0.12 + 0.18 * scarfStream) + Math.sin(t * 7.3 - i * 0.5) * 0.06;
      segs[i].rotation.x = (i === 0 ? -(0.25 + 1.2 * scarfStream) - (this.cur.spine?.[0] || 0) * 0.8 : -0.05 * scarfStream) + fl * (i === 0 ? 0.3 : 1);
      segs[i].rotation.z = Math.sin(t * 9 - i) * 0.08 * scarfStream;
    }
  }
  onDoubleJump() { this.djT = 0; }
  onLand() { this.landT = 0; }
}
