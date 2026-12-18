// Articulated, code-animated runner character
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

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
  G.pelvis = new RoundedBoxGeometry(0.33, 0.19, 0.21, 3, 0.07);
  G.belly = new THREE.CapsuleGeometry(0.14, 0.1, 6, 14);
  G.chest = new THREE.CapsuleGeometry(0.165, 0.14, 6, 16);
  G.neck = new THREE.CylinderGeometry(0.048, 0.055, 0.11, 10);
  G.head = new THREE.SphereGeometry(0.13, 24, 18);
  G.hair = new THREE.SphereGeometry(0.139, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.56);
  G.fringe = new THREE.ConeGeometry(0.035, 0.09, 6);
  G.ear = new THREE.SphereGeometry(0.03, 10, 8);
  G.eye = new THREE.SphereGeometry(0.021, 12, 10);
  G.pupil = new THREE.SphereGeometry(0.012, 10, 8);
  G.brow = new RoundedBoxGeometry(0.05, 0.012, 0.014, 2, 0.005);
  G.nose = new THREE.SphereGeometry(0.019, 10, 8);
  G.mouth = new THREE.TorusGeometry(0.026, 0.006, 6, 12, Math.PI);
  G.upper = new THREE.CapsuleGeometry(0.056, 0.17, 5, 12);
  G.fore = new THREE.CapsuleGeometry(0.048, 0.15, 5, 12);
  G.cuff = new THREE.CylinderGeometry(0.052, 0.052, 0.035, 12);
  G.hand = new RoundedBoxGeometry(0.075, 0.095, 0.05, 2, 0.022);
  G.thumb = new THREE.CapsuleGeometry(0.016, 0.035, 3, 6);
  G.thigh = new THREE.CapsuleGeometry(0.078, 0.25, 5, 12);
  G.shin = new THREE.CapsuleGeometry(0.063, 0.25, 5, 12);
  G.sock = new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12);
  G.shoe = new RoundedBoxGeometry(0.115, 0.095, 0.25, 3, 0.04);
  G.sole = new RoundedBoxGeometry(0.125, 0.035, 0.27, 2, 0.015);
  G.lace = new THREE.BoxGeometry(0.08, 0.008, 0.016);
  G.hood = new THREE.TorusGeometry(0.11, 0.048, 8, 16, Math.PI * 1.2);
  G.pocket = new RoundedBoxGeometry(0.2, 0.08, 0.02, 2, 0.01);
  G.zip = new THREE.BoxGeometry(0.012, 0.26, 0.012);
  G.string = new THREE.CylinderGeometry(0.006, 0.006, 0.09, 4);
  G.scarfRing = new THREE.TorusGeometry(0.072, 0.034, 8, 18);
  G.scarfSeg = new RoundedBoxGeometry(0.11, 0.13, 0.022, 2, 0.01);
  G.pack = new RoundedBoxGeometry(0.3, 0.34, 0.17, 3, 0.05);
  G.packFlap = new RoundedBoxGeometry(0.31, 0.12, 0.18, 2, 0.04);
  G.strap = new THREE.BoxGeometry(0.035, 0.36, 0.02);
  G.capTop = new THREE.SphereGeometry(0.142, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  G.brim = new THREE.CylinderGeometry(0.1, 0.1, 0.012, 16, 1, false, -Math.PI / 2, Math.PI);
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
      eye: mat('#ffffff', { roughness: 0.25 }), pupil: mat('#141414', { roughness: 0.2 }), mouth: mat('#7a2a2a'),
      visor: new THREE.MeshPhysicalMaterial({ color: '#22e1ff', metalness: 0.2, roughness: 0.05, transmission: 0, transparent: true, opacity: 0.75, emissive: '#0a6a80', emissiveIntensity: 0.6, clearcoat: 1 }),
      helmet: mat('#2a2d3a', { roughness: 0.3, metalness: 0.6 }), pack: mat('#d73a22', { roughness: 0.7 }), strap: mat('#222', { roughness: 0.8 }),
      metal: mat('#9aa3ad', { roughness: 0.3, metalness: 0.9 }), glow: mat('#000', { emissive: '#ff7a2f', emissiveIntensity: 2.2 }),
      flame: new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
    };
    const j = this.j;
    const hips = this.joint('hips', this.body, 0, 0.94, 0);
    this.add(hips, G.pelvis, M.pants, 0, 0, 0);
    const spine = this.joint('spine', hips, 0, 0.06, 0);
    this.add(spine, G.belly, M.hoodie, 0, 0.1, 0, 0, 0, 0, 1.12, 1, 0.82);
    this.add(spine, G.pocket, M.trim, 0, 0.06, -0.118, -0.12);
    const chest = this.joint('chest', spine, 0, 0.2, 0);
    this.add(chest, G.chest, M.hoodie, 0, 0.1, 0, 0, 0, 0, 1.17, 1, 0.8);
    this.add(chest, G.zip, M.trim, 0, 0.06, -0.133);
    this.add(chest, G.string, M.trim, -0.04, 0.2, -0.13, 0.1); this.add(chest, G.string, M.trim, 0.04, 0.2, -0.13, 0.1);
    this.hood = this.add(chest, G.hood, M.hoodie, 0, 0.27, 0.07, -1.2, 0, Math.PI * 0.9);
    const neck = this.joint('neck', chest, 0, 0.3, 0);
    this.add(neck, G.neck, M.skin, 0, 0.04, 0);
    const head = this.joint('head', neck, 0, 0.1, 0);
    this.headGroup = new THREE.Group(); head.add(this.headGroup);
    const H = this.headGroup;
    this.headMesh = this.add(H, G.head, M.skin, 0, 0.1, 0, 0, 0, 0, 0.94, 1.08, 1);
    this.hairMesh = this.add(H, G.hair, M.hair, 0, 0.115, 0.012, -0.35);
    this.fringe = [];
    for (let i = 0; i < 5; i++) this.fringe.push(this.add(H, G.fringe, M.hair, -0.07 + i * 0.035, 0.19, -0.095, -2.0, 0, (i - 2) * 0.18));
    this.add(H, G.ear, M.skin, -0.122, 0.09, 0.01, 0, 0, 0, 0.6, 1, 1); this.add(H, G.ear, M.skin, 0.122, 0.09, 0.01, 0, 0, 0, 0.6, 1, 1);
    this.face = new THREE.Group(); H.add(this.face);
    for (const s of [-1, 1]) {
      this.add(this.face, G.eye, M.eye, s * 0.047, 0.11, -0.112, 0, 0, 0, 1, 1.15, 0.7);
      this.add(this.face, G.pupil, M.pupil, s * 0.047, 0.108, -0.128);
      this.add(this.face, G.brow, M.hair, s * 0.048, 0.152, -0.118, 0.2, 0, -s * 0.12);
    }
    this.add(this.face, G.nose, M.skin, 0, 0.08, -0.13, 0, 0, 0, 1, 1, 1.2);
    this.add(this.face, G.mouth, M.mouth, 0, 0.045, -0.118, 0, 0, Math.PI);
    // hats
    this.hats = {};
    const cap = new THREE.Group(); H.add(cap); this.hats.cap = cap;
    this.add(cap, G.capTop, M.trim, 0, 0.12, 0.0, -0.15, 0, 0, 1.0, 0.95, 1.05);
    this.add(cap, G.brim, M.trim, 0, 0.165, -0.15, 0.1, 0, 0, 1, 1, 1.4);
    const visor = new THREE.Group(); H.add(visor); this.hats.visor = visor;
    this.add(visor, G.helmet, M.helmet, 0, 0.1, 0.01, -0.2);
    this.add(visor, G.visor, M.visor, 0, 0.1, 0.0, 0, Math.PI, 0);
    const mask = new THREE.Group(); H.add(mask); this.hats.mask = mask;
    this.add(mask, G.mask, M.scarf, 0, 0.055, 0, 0, Math.PI, 0, 1, 1, 1.02);
    this.add(mask, G.band, M.scarf, 0, 0.16, 0.005, Math.PI / 2 + 0.25, 0, 0, 1, 1.05, 1);
    const robot = new THREE.Group(); H.add(robot); this.hats.robot = robot;
    this.add(robot, G.robohead, M.metal, 0, 0.11, 0);
    this.add(robot, G.roboVisor, M.glow, 0, 0.12, -0.126);
    this.add(robot, G.antenna, M.metal, 0.07, 0.29, 0.03); this.add(robot, G.ball, M.glow, 0.07, 0.37, 0.03);
    this.add(robot, G.ear, M.metal, -0.125, 0.1, 0, 0, 0, Math.PI / 2, 1.4, 1.4, 1.4); this.add(robot, G.ear, M.metal, 0.125, 0.1, 0, 0, 0, Math.PI / 2, 1.4, 1.4, 1.4);

    // arms
    for (const s of [-1, 1]) {
      const n = s < 0 ? 'L' : 'R';
      const sh = this.joint('sh' + n, chest, s * 0.215, 0.2, 0.01);
      this.add(sh, G.upper, M.hoodie, 0, -0.12, 0);
      const el = this.joint('el' + n, sh, 0, -0.27, 0);
      this.add(el, G.fore, M.hoodie, 0, -0.1, 0);
      this.add(el, G.cuff, M.trim, 0, -0.2, 0);
      const wr = this.joint('wr' + n, el, 0, -0.235, 0);
      this.add(wr, G.hand, M.skin, 0, -0.045, 0);
      this.add(wr, G.thumb, M.skin, -s * 0.03, -0.03, -0.03, 0.4, 0, s * 0.5);
    }
    // legs
    for (const s of [-1, 1]) {
      const n = s < 0 ? 'L' : 'R';
      const hp = this.joint('hip' + n, hips, s * 0.095, -0.05, 0);
      this.add(hp, G.thigh, M.pants, 0, -0.2, 0);
      const kn = this.joint('kn' + n, hp, 0, -0.41, 0);
      this.add(kn, G.shin, M.pants, 0, -0.19, 0);
      this.add(kn, G.sock, M.trim, 0, -0.35, 0);
      const an = this.joint('an' + n, kn, 0, -0.4, 0);
      this.add(an, G.shoe, M.shoes, 0, -0.035, -0.055);
      this.add(an, G.sole, M.sole, 0, -0.078, -0.055);
      for (let k = 0; k < 3; k++) this.add(an, G.lace, M.trim, 0, 0.012 - k * 0.006, -0.1 - k * 0.035, -0.3);
    }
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
    this.add(this.pack, G.strap, M.strap, -0.11, 0.1, -0.08, 0.12); this.add(this.pack, G.strap, M.strap, 0.11, 0.1, -0.08, 0.12);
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
    for (const f of this.fringe) f.visible = !robot && s.hat !== 'visor';
    const scarf = s.extra === 'scarf' || s.extra === 'longscarf';
    this.scarfRoot.visible = scarf;
    this.scarfSegs.forEach((g, i) => { g.visible = s.extra === 'longscarf' ? true : i < 5; });
    this.pack.visible = s.extra === 'backpack';
    this.hood.visible = !s.metal;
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
