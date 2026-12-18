// Scene, sky/day cycle, skyline layers and chunk streaming visuals
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as MD from './models.js';
import * as TX from './textures.js';
import { mulberry32, LANE_W } from './sim.js';

const C = (h) => new THREE.Color(h);
// time-of-day keyframes over phase [0,1)
const KEYS = [
  { p: 0.00, top: '#3b7dd8', hor: '#bcdcf4', fog: '#b4d0e6', sun: '#fff1dc', sunI: 2.7, hs: '#cfe4ff', hg: '#71665a', hI: 0.95, el: 0.95, win: 0.05, stars: 0, sil: '#8aa5bf' },
  { p: 0.22, top: '#4a86d6', hor: '#cfe2f2', fog: '#c2d6e6', sun: '#fff0d6', sunI: 2.6, hs: '#d8e8ff', hg: '#71665a', hI: 0.9, el: 0.7, win: 0.08, stars: 0, sil: '#94a9bd' },
  { p: 0.36, top: '#2c3b80', hor: '#ff8f55', fog: '#d98665', sun: '#ff9548', sunI: 1.9, hs: '#ffb48c', hg: '#4b3a3a', hI: 0.7, el: 0.12, win: 0.65, stars: 0.1, sil: '#5b4366' },
  { p: 0.46, top: '#0b1030', hor: '#38305e', fog: '#2a2748', sun: '#c58cff', sunI: 0.7, hs: '#6a5aa0', hg: '#2a2430', hI: 0.45, el: 0.3, win: 1.0, stars: 0.7, sil: '#272846' },
  { p: 0.56, top: '#03050f', hor: '#161c3a', fog: '#12172e', sun: '#9fb4ff', sunI: 0.55, hs: '#4b5c9c', hg: '#1a1a24', hI: 0.4, el: 0.75, win: 1.15, stars: 1, sil: '#1a1f3a' },
  { p: 0.80, top: '#03050f', hor: '#161c3a', fog: '#12172e', sun: '#9fb4ff', sunI: 0.55, hs: '#4b5c9c', hg: '#1a1a24', hI: 0.4, el: 0.75, win: 1.15, stars: 1, sil: '#1a1f3a' },
  { p: 0.90, top: '#4b5fa8', hor: '#f4ad86', fog: '#cf9f8d', sun: '#ffbf86', sunI: 1.6, hs: '#ffc9a8', hg: '#4b4040', hI: 0.65, el: 0.15, win: 0.6, stars: 0.2, sil: '#6a5a78' },
  { p: 1.00, top: '#3b7dd8', hor: '#bcdcf4', fog: '#b4d0e6', sun: '#fff1dc', sunI: 2.7, hs: '#cfe4ff', hg: '#71665a', hI: 0.95, el: 0.95, win: 0.05, stars: 0, sil: '#8aa5bf' },
].map(k => ({ ...k, top: C(k.top), hor: C(k.hor), fog: C(k.fog), sun: C(k.sun), hs: C(k.hs), hg: C(k.hg), sil: C(k.sil) }));
export const CYCLE_M = 3200;

export class World {
  constructor(renderer, quality) {
    this.renderer = renderer; this.quality = quality;
    const scene = this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(renderer);
    this.envMap = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = this.envMap;
    scene.environmentIntensity = 0.45;
    pm.dispose();
    scene.fog = new THREE.Fog('#b4d0e6', 60, 330);
    this.M = MD.makeMats();
    this.U = MD.unitGeos();
    // lights
    this.hemi = new THREE.HemisphereLight('#cfe4ff', '#71665a', 0.9); scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight('#fff1dc', 2.6);
    sun.castShadow = true;
    const sm = quality.shadow;
    sun.shadow.mapSize.set(sm, sm);
    const sc = sun.shadow.camera; sc.left = -16; sc.right = 16; sc.top = 22; sc.bottom = -26; sc.near = 1; sc.far = 140;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    scene.add(sun); scene.add(sun.target);
    this.sunDir = new THREE.Vector3(0.4, 0.8, -0.5).normalize();
    this.buildSky();
    this.buildFar();
    this.buildStreet();
    // per-chunk groups
    this.chunkGroups = new Map();
    // coins
    this.coinGeo = MD.coinGeometry();
    this.coinMesh = new THREE.InstancedMesh(this.coinGeo, this.M.gold, 700);
    this.coinMesh.castShadow = true; this.coinMesh.frustumCulled = false; this.coinMesh.count = 0;
    scene.add(this.coinMesh);
    // power-up pool
    this.powerPool = [];
    // birds / drones
    this.buildFlyers();
    this.time = 0;
    this.tmpM = new THREE.Matrix4(); this.tmpQ = new THREE.Quaternion(); this.tmpE = new THREE.Euler(); this.tmpV = new THREE.Vector3(); this.tmpS = new THREE.Vector3(1, 1, 1);
  }

  // ───────── sky ─────────
  buildSky() {
    const geo = new THREE.SphereGeometry(950, 32, 16);
    this.skyU = { top: { value: C('#3b7dd8') }, hor: { value: C('#bcdcf4') }, sunDir: { value: new THREE.Vector3(0, 0.3, -1) }, sunCol: { value: C('#fff') }, night: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }`,
      fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float night; varying vec3 vDir;
        void main(){ float h = max(vDir.y, 0.0); vec3 c = mix(hor, top, pow(h, 0.55));
          if (vDir.y < 0.0) c = hor * (1.0 + vDir.y*0.6);
          float d = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
          c += sunCol * (pow(d, 600.0) * (2.5 - night*1.6) + pow(d, 12.0) * 0.35 * (1.0 - night*0.6));
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(geo, mat); this.sky.renderOrder = -10; this.sky.frustumCulled = false;
    this.scene.add(this.sky);
    // stars
    const n = 900, pos = new Float32Array(n * 3), rnd = mulberry32(7);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, y = 0.08 + rnd() * 0.92, r = Math.sqrt(1 - y * y);
      pos[i * 3] = Math.cos(a) * r * 900; pos[i * 3 + 1] = y * 900; pos[i * 3 + 2] = Math.sin(a) * r * 900;
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.starMat = new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.stars = new THREE.Points(sg, this.starMat); this.stars.frustumCulled = false; this.stars.renderOrder = -9;
    this.scene.add(this.stars);
    // moon
    const moonTex = TX.softDot();
    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, color: '#e8eeff', fog: false, transparent: true, depthWrite: false }));
    this.moon.scale.set(70, 70, 1); this.moon.renderOrder = -8;
    this.scene.add(this.moon);
    // horizon skyline rings
    this.rings = [];
    for (const [r, seed, h, y] of [[760, 11, 190, -40], [600, 23, 150, -50]]) {
      const t = TX.skylineTexture(seed, 256, r > 700 ? 1.2 : 1);
      t.map.repeat.set(3, 1); t.emissive.repeat.set(3, 1);
      const geo = new THREE.CylinderGeometry(r, r, h, 64, 1, true);
      const sil = new THREE.MeshBasicMaterial({ map: t.map, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false, color: '#8aa5bf' });
      const win = new THREE.MeshBasicMaterial({ map: t.emissive, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
      const m1 = new THREE.Mesh(geo, sil), m2 = new THREE.Mesh(geo, win);
      m1.position.y = m2.position.y = y + h / 2; m1.renderOrder = -7; m2.renderOrder = -6;
      m1.frustumCulled = m2.frustumCulled = false;
      this.scene.add(m1, m2);
      this.rings.push({ sil, win, m1, m2, far: r > 700 });
    }
  }

  // far instanced towers with true parallax (recycled along z)
  buildFar() {
    this.far = [];
    const rnd = mulberry32(31);
    this.farSpan = 900;
    for (let f = 0; f < TX.FACADE_COUNT; f++) {
      for (const [w, h] of [[14, 110], [22, 80]]) {
        const geo = new THREE.BoxGeometry(w, h, w);
        // box UVs in world units for this size
        const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
        for (let i = 0; i < pos.count; i++) {
          const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i));
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          if (ny > 0.5) uv.setXY(i, x / 8, z / 8); else if (nx > 0.5) uv.setXY(i, z / 8, y / 16); else uv.setXY(i, x / 8, y / 16);
        }
        geo.translate(0, -h / 2, 0); // origin at roof
        const n = 7;
        const mesh = new THREE.InstancedMesh(geo, this.M.facade[f], n);
        mesh.frustumCulled = false;
        const items = [];
        for (let i = 0; i < n; i++) {
          const side = rnd() < 0.5 ? -1 : 1;
          items.push({ x: side * (34 + rnd() * 120), y: -10 + rnd() * 55, z: -rnd() * this.farSpan, ry: (rnd() - 0.5) * 0.3 });
        }
        this.far.push({ mesh, items });
        this.scene.add(mesh);
      }
    }
  }

  buildStreet() {
    const m = new THREE.MeshStandardMaterial({ color: '#2a2b30', roughness: 1 });
    this.street = new THREE.Mesh(new THREE.PlaneGeometry(600, 1200), m);
    this.street.rotation.x = -Math.PI / 2; this.street.position.y = -64;
    this.scene.add(this.street);
  }

  buildFlyers() {
    this.flyers = [];
    const birdMat = new THREE.MeshStandardMaterial({ color: '#2b2b30', roughness: 0.8, side: THREE.DoubleSide });
    const droneBody = new THREE.MeshStandardMaterial({ color: '#33363c', roughness: 0.4, metalness: 0.6 });
    for (let i = 0; i < 12; i++) {
      const b = MD.birdModel(birdMat);
      b.visible = false; this.scene.add(b);
      this.flyers.push({ obj: b, kind: 'bird', active: false, t: Math.random() * 10 });
    }
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), droneBody));
      for (const [x, z] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.02, 12), droneBody); r.position.set(x, 0.08, z); g.add(r); }
      const l1 = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff3030' })); l1.position.set(-0.3, -0.05, 0); g.add(l1);
      const l2 = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: '#30ff60' })); l2.position.set(0.3, -0.05, 0); g.add(l2);
      g.visible = false; this.scene.add(g);
      this.flyers.push({ obj: g, kind: 'drone', active: false, t: Math.random() * 10, l1, l2 });
    }
    this.flockT = 3;
  }

  // ───────── time of day (per view) ─────────
  setTimeOfDay(dist, camPos) {
    const ph = ((dist + 400) / CYCLE_M) % 1;
    let a = KEYS[0], b = KEYS[1];
    for (let i = 0; i < KEYS.length - 1; i++) if (ph >= KEYS[i].p && ph <= KEYS[i + 1].p) { a = KEYS[i]; b = KEYS[i + 1]; break; }
    const k = (ph - a.p) / Math.max(1e-6, b.p - a.p);
    const s = k * k * (3 - 2 * k);
    const L = (x, y) => x + (y - x) * s;
    this.skyU.top.value.copy(a.top).lerp(b.top, s);
    this.skyU.hor.value.copy(a.hor).lerp(b.hor, s);
    this.scene.fog.color.copy(a.fog).lerp(b.fog, s);
    this.sun.color.copy(a.sun).lerp(b.sun, s);
    this.sun.intensity = L(a.sunI, b.sunI);
    this.hemi.color.copy(a.hs).lerp(b.hs, s); this.hemi.groundColor.copy(a.hg).lerp(b.hg, s); this.hemi.intensity = L(a.hI, b.hI);
    const win = L(a.win, b.win), stars = L(a.stars, b.stars), el = L(a.el, b.el);
    this.night = stars;
    this.skyU.night.value = stars;
    this.skyU.sunCol.value.copy(this.sun.color);
    // sun path: rises/sets ahead-left; at night this light is the moon
    const isNight = ph > 0.43 && ph < 0.87;
    const az = isNight ? 0.9 : -0.55 + ph * 0.6;
    const vis = Math.max(0.06, el);
    this.sunDir.set(Math.sin(az) * Math.cos(vis), Math.sin(vis), -Math.cos(az) * Math.cos(vis)).normalize();
    this.skyU.sunDir.value.copy(this.sunDir);
    if (isNight) this.skyU.sunCol.value.multiplyScalar(0.0);
    this.moon.visible = stars > 0.3;
    this.moon.material.opacity = Math.min(1, (stars - 0.3) * 2);
    this.starMat.opacity = stars;
    for (const m of this.M.facade) m.emissiveIntensity = win;
    for (const m of this.M.ads) m.emissiveIntensity = 0.12 + win * 0.55;
    this.M.bulb.emissiveIntensity = 0.4 + win * 2.4;
    for (const m of this.M.neon) m.emissiveIntensity = 0.6 + win * 2.2;
    this.M.glass.emissiveIntensity = win * 0.5;
    this.scene.environmentIntensity = 0.25 + this.hemi.intensity * 0.25;
    for (const r of this.rings) { r.sil.color.copy(a.sil).lerp(b.sil, s); r.win.opacity = Math.min(1, win * (r.far ? 0.6 : 0.8)); }
    this.scene.fog.near = 50; this.scene.fog.far = 300 - stars * 40;
    // place sky things around camera
    this.sky.position.copy(camPos); this.stars.position.copy(camPos);
    this.moon.position.set(camPos.x + this.sunDir.x * 800, camPos.y + Math.max(0.25, this.sunDir.y) * 800, camPos.z + this.sunDir.z * 800);
    for (const r of this.rings) { r.m1.position.x = r.m2.position.x = camPos.x; r.m1.position.z = r.m2.position.z = camPos.z; }
    this.street.position.x = camPos.x; this.street.position.z = camPos.z - 300;
    return ph;
  }

  placeSun(target) {
    const d = Math.max(0.35, this.sunDir.y);
    const dir = this.tmpV.set(this.sunDir.x, d, this.sunDir.z).normalize();
    this.sun.position.set(target.x + dir.x * 60, target.y + dir.y * 60, target.z + dir.z * 60);
    this.sun.target.position.copy(target);
    this.sun.target.updateMatrixWorld();
  }

  updateFar(camZ) {
    const m = this.tmpM, span = this.farSpan;
    for (const f of this.far) {
      for (let i = 0; i < f.items.length; i++) {
        const it = f.items[i];
        while (it.z > camZ + 60) it.z -= span;
        while (it.z < camZ - span + 60) it.z += span;
        this.tmpQ.setFromEuler(this.tmpE.set(0, it.ry, 0));
        m.compose(this.tmpV.set(it.x, it.y, it.z), this.tmpQ, this.tmpS.set(1, 1, 1));
        f.mesh.setMatrixAt(i, m);
      }
      f.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // ───────── chunks ─────────
  addChunk(chunk) {
    const M = this.M, U = this.U, B = new MD.Builder();
    const rnd = mulberry32(chunk.seed);
    const group = new THREE.Group();
    const fans = [];
    for (const bld of chunk.buildings) this.buildBuilding(B, bld, rnd);
    for (const b of chunk.boxes) {
      if (b.kind === 'hurdle') MD.buildHurdle(B, M, b);
      else if (b.kind === 'ac') MD.buildAC(B, M, b, fans);
      else if (b.kind === 'pipe') MD.buildPipe(B, M, b);
      else if (b.kind === 'board') MD.buildBoard(B, M, b, b.ad);
      else if (b.kind === 'tower') MD.buildTower(B, M, b, rnd);
      else if (b.kind === 'container') MD.buildContainer(B, M, b);
      else if (b.kind === 'beam') MD.buildBeam(B, M, b);
    }
    for (const r of chunk.ramps) MD.buildRamp(B, M, r);
    for (const z of chunk.zips) MD.buildZip(B, M, z);
    // gap edge warnings
    for (const h of chunk.holes) {
      for (const ez of [h[0], h[1]]) B.add(U.box, M.hazard, 0, 0.01, -ez + (ez === h[0] ? 0.2 : -0.2), 10.2, 0.02, 0.35, 0, 0, 0, { uvWorld: [1.2, 0.35], cast: false });
    }
    this.buildSideCity(B, chunk, rnd);
    B.build(group);
    for (const f of fans) group.add(f);
    group.userData.fans = fans;
    this.scene.add(group);
    this.chunkGroups.set(chunk.index, group);
  }

  removeChunk(chunk) {
    const g = this.chunkGroups.get(chunk.index);
    if (!g) return;
    this.scene.remove(g);
    g.traverse(o => { if (o.isMesh && o.geometry && !o.userData.shared && o.geometry !== this.U.fan) o.geometry.dispose(); });
    this.chunkGroups.delete(chunk.index);
  }

  clearChunks() { for (const [i, g] of [...this.chunkGroups]) this.removeChunk({ index: i }); }

  buildBuilding(B, bld, rnd0) {
    const M = this.M, U = this.U;
    const rnd = mulberry32(bld.style);
    const z0 = -bld.z0, z1 = -bld.z1, len = bld.z1 - bld.z0, zc = (z0 + z1) / 2;
    const fac = M.facade[Math.floor(rnd() * M.facade.length)];
    const off = Math.floor(rnd() * 8) / 4;
    B.add(U.box, fac, 0, -35.6, zc, 10.4, 70, len, 0, 0, 0, { uvWorld: [8, 16], uvOff: off, cast: false });
    B.add(U.plane, M.roof, 0, 0, zc, 10.4, len, 1, -Math.PI / 2, 0, 0, { uvWorld: [7, 7], cast: false });
    // cornice
    B.add(U.box, M.coping, 0, -0.32, zc, 10.75, 0.5, len + 0.02, 0, 0, 0, { cast: false });
    B.add(U.box, M.dark, 0, -0.72, zc, 10.6, 0.18, len + 0.01, 0, 0, 0, { cast: false });
    // parapets
    for (const s of [-1, 1]) {
      B.add(U.box, M.concrete, s * 5.05, 0.28, zc, 0.3, 0.56, len);
      B.add(U.box, M.coping, s * 5.05, 0.6, zc, 0.42, 0.08, len + 0.04);
    }
    // painted lane guides
    for (const lx of [-LANE_W / 2, LANE_W / 2]) {
      const w = 0.16;
      B.add(U.plane, M.lane, lx, 0.012, zc, w, len, 1, -Math.PI / 2, 0, 0, { uvWorld: [w, 4.5], uvOff: -(lx - w / 2) / w, cast: false });
    }
    // edge props outside the lanes
    for (const s of [-1, 1]) {
      // conduit pipe along parapet
      B.add(U.cyl8, M.galv, s * 4.72, 0.12, zc, 0.12, len, 0.12, Math.PI / 2, 0, 0);
      let z = 3 + rnd() * 4;
      while (z < len - 2) {
        const r = rnd(), zz = z0 - z;
        if (r < 0.22) { B.add(U.box, M.dark, s * 4.6, 1.4, zz, 0.08, 2.8, 0.08); B.add(U.box, M.dark, s * 4.35, 2.8, zz, 0.6, 0.06, 0.08); B.add(U.box, M.bulb, s * 4.1, 2.72, zz, 0.3, 0.06, 0.18, 0, 0, 0, { cast: false }); }
        else if (r < 0.36) MD.buildDish(B, M, s * 4.45, 0, zz, s > 0 ? -2.2 : 2.2, 0.8);
        else if (r < 0.56) { B.add(U.cyl, M.galv, s * 4.5, 0.35, zz, 0.3, 0.7, 0.3); B.add(U.vent, M.galv, s * 4.5, 0.62, zz, 0.55, 0.45, 0.55); }
        else if (r < 0.66) { B.add(U.rbox, M.acBody, s * 4.45, 0.4, zz, 0.7, 0.8, 1.1); B.add(U.plane, M.grille, s * 4.45 - s * 0.36, 0.42, zz, 0.9, 0.6, 1, 0, -s * Math.PI / 2, 0); }
        else if (r < 0.72) MD.buildAntenna(B, M, s * 4.55, 0, zz, 3.5 + rnd() * 3);
        z += 5 + rnd() * 7;
      }
    }
  }

  buildSideCity(B, chunk, rnd) {
    const M = this.M, U = this.U;
    for (const s of [-1, 1]) {
      let z = chunk.z0 + rnd() * 3;
      while (z < chunk.z1 - 4) {
        const d = Math.min(chunk.z1 - z, 9 + rnd() * 16);
        if (d < 5) break;
        const w = 8 + rnd() * 10;
        const x = s * (8.2 + rnd() * 5 + w / 2);
        const top = rnd() < 0.3 ? 4 + rnd() * 18 : -4 - rnd() * 22;
        const zc = -(z + d / 2);
        const fac = M.facade[Math.floor(rnd() * M.facade.length)];
        B.add(U.box, fac, x, (top - 75) / 2, zc, w, 75 + top, d, 0, 0, 0, { uvWorld: [8, 16], uvOff: Math.floor(rnd() * 4) / 4, cast: false });
        B.add(U.plane, M.roof, x, top + 0.01, zc, w, d, 1, -Math.PI / 2, 0, 0, { uvWorld: [7, 7], cast: false });
        B.add(U.box, M.coping, x, top + 0.2, zc - d / 2 + 0.15, w, 0.4, 0.3, 0, 0, 0, { cast: false });
        B.add(U.box, M.coping, x, top + 0.2, zc + d / 2 - 0.15, w, 0.4, 0.3, 0, 0, 0, { cast: false });
        B.add(U.box, M.coping, x - s * (w / 2 - 0.15), top + 0.2, zc, 0.3, 0.4, d, 0, 0, 0, { cast: false });
        const r = rnd();
        if (r < 0.28) MD.buildWaterTank(B, M, x + (rnd() - 0.5) * w * 0.4, top, zc + (rnd() - 0.5) * d * 0.3, 1.1 + rnd() * 0.5);
        else if (r < 0.42) MD.buildAntenna(B, M, x, top, zc, 6 + rnd() * 8);
        else if (r < 0.52 && top < 2) MD.buildCrane(B, M, x + s * 2, top, zc, 18 + rnd() * 10, 1, rnd);
        else if (r < 0.75) { for (let k = 0; k < 2; k++) { B.add(U.rbox, M.acBody, x + (rnd() - 0.5) * w * 0.5, top + 0.55, zc + (rnd() - 0.5) * d * 0.5, 1.6, 1.1, 1.4, 0, 0, 0, { cast: false }); } }
        if (top > -12 && rnd() < 0.35) MD.buildNeonSign(B, M, x - s * (w / 2 + 0.12), top - 3 - rnd() * 4, zc, -s * Math.PI / 2, Math.floor(rnd() * 4), Math.min(d - 1, 3 + rnd() * 3));
        if (top < -6 && rnd() < 0.3) MD.buildDish(B, M, x, top, zc, rnd() * 6, 1.6);
        z += d + 0.6 + rnd() * 4;
      }
    }
  }

  // ───────── per-frame ─────────
  update(dt, camPos, speedNorm, lead) {
    this.time += dt;
    for (const g of this.chunkGroups.values()) for (const f of g.userData.fans) f.rotation.y += dt * 9;
    const blink = (Math.sin(this.time * 3.2) > 0.2) ? 1 : 0.15;
    this.M.redLight.emissiveIntensity = 0.5 + blink * (1.5 + (this.night || 0) * 2.5);
    this.updateFar(camPos.z);
    this.updateFlyers(dt, camPos);
  }

  updateFlyers(dt, cam) {
    const night = (this.night || 0) > 0.5;
    this.flockT -= dt;
    if (this.flockT <= 0) {
      this.flockT = 9 + Math.random() * 9;
      const kind = night ? 'drone' : 'bird';
      const free = this.flyers.filter(f => f.kind === kind && !f.active);
      const count = kind === 'bird' ? Math.min(free.length, 4 + Math.floor(Math.random() * 5)) : Math.min(free.length, 1 + Math.floor(Math.random() * 2));
      const side = Math.random() < 0.5 ? -1 : 1;
      const bx = cam.x + side * (20 + Math.random() * 10), by = cam.y + 6 + Math.random() * 10, bz = cam.z - 70 - Math.random() * 40;
      for (let i = 0; i < count; i++) {
        const f = free[i];
        f.active = true; f.obj.visible = true;
        f.obj.position.set(bx + (Math.random() - 0.5) * 6, by + (Math.random() - 0.5) * 3, bz + (Math.random() - 0.5) * 8 - i * 1.5);
        f.v = new THREE.Vector3(-side * (7 + Math.random() * 3), (Math.random() - 0.3) * 0.8, kind === 'bird' ? 2 + Math.random() * 2 : 4);
        f.obj.rotation.y = Math.atan2(f.v.x, f.v.z) + Math.PI;
        f.life = 14;
      }
    }
    for (const f of this.flyers) {
      if (!f.active) continue;
      f.t += dt; f.life -= dt;
      f.obj.position.addScaledVector(f.v, dt);
      if (f.kind === 'bird') {
        const a = Math.sin(f.t * 11) * 0.7;
        f.obj.userData.wl.rotation.z = a; f.obj.userData.wr.rotation.z = -a;
        f.obj.position.y += Math.sin(f.t * 11) * 0.01;
      } else {
        const on = Math.sin(f.t * 8) > 0;
        f.l1.visible = on; f.l2.visible = !on;
      }
      if (f.life <= 0 || f.obj.position.z > cam.z + 20) { f.active = false; f.obj.visible = false; }
    }
  }

  // fill coin instances for one view
  fillCoins(track, player, flying, z0, z1, time) {
    const q = track.query(z0, z1);
    const m = this.tmpM, mesh = this.coinMesh;
    let n = 0;
    const rot = time * 3.2;
    for (const c of q.coins) {
      if (n >= 690) break;
      if (c.owner && c.owner !== player.id) continue;
      if (player.collected.has(c.id)) continue;
      this.tmpQ.setFromEuler(this.tmpE.set(0, rot + c.z * 0.05, 0));
      m.compose(this.tmpV.set(c.x, c.y + Math.sin(time * 4 + c.z) * 0.06, -c.z), this.tmpQ, this.tmpS.set(1, 1, 1));
      mesh.setMatrixAt(n++, m);
    }
    for (const f of flying) {
      if (n >= 700) break;
      this.tmpQ.setFromEuler(this.tmpE.set(0, rot * 3, 0));
      m.compose(this.tmpV.set(f.x, f.y, -f.z), this.tmpQ, this.tmpS.setScalar(Math.max(0.3, 1 - f.t * 1.5)));
      mesh.setMatrixAt(n++, m);
    }
    this.tmpS.set(1, 1, 1);
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  }

  fillPowers(track, player, z0, z1, time) {
    const q = track.query(z0, z1);
    let used = 0;
    for (const k of q.picks) {
      if (player.collected.has(k.id)) continue;
      let obj = this.powerPool.find(o => !o.userData.used && o.userData.type === k.type);
      if (!obj) { obj = MD.powerModel(k.type); this.scene.add(obj); this.powerPool.push(obj); }
      obj.userData.used = true; obj.visible = true;
      obj.position.set(k.x, k.y + 0.2 + Math.sin(time * 3 + k.z) * 0.15, -k.z);
      obj.userData.inner.rotation.y = time * 2.2;
      obj.userData.ring.rotation.z = time * 1.5;
      obj.userData.ring.scale.setScalar(1 + Math.sin(time * 5) * 0.06);
      used++;
    }
    for (const o of this.powerPool) { if (!o.userData.used) o.visible = false; o.userData.used = false; }
  }
}
