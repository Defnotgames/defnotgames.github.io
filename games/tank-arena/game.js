// Tank Arena — main game module.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createTank, disposeTank, createPickup, shieldMaterial, shieldGeo, shellCoreGeo, shellGlowGeo, PICKUP_COLORS } from './models.js';
import { buildArena, MAPS, THEMES, T } from './maps.js';
import { Particles, Decals, Debris, Rings, FlashLights } from './fx.js';
import { findPath, los, findCover, randomFreeTile } from './ai.js';
import { Sfx } from './audio.js';
import * as TX from './textures.js';

const GAME_ID = 'tank-arena';
const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const rand = (a, b) => a + Math.random() * (b - a);

function saveBest(id, value, higherIsBetter = true) {
  try {
    const all = JSON.parse(localStorage.getItem('dng-best-v1')) || {};
    const prev = all[id];
    if (prev === undefined || (higherIsBetter ? value > prev : value < prev)) {
      all[id] = value; localStorage.setItem('dng-best-v1', JSON.stringify(all)); return true;
    }
  } catch {}
  return false;
}
function getBest() { try { return (JSON.parse(localStorage.getItem('dng-best-v1')) || {})[GAME_ID]; } catch { return undefined; } }

// ---------------------------------------------------------------------------------------------
// Renderer & scene
// ---------------------------------------------------------------------------------------------
const canvas = $('#game');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  if (!renderer.getContext()) throw new Error('no gl');
} catch (e) {
  $('#nogl').classList.remove('hidden'); $('#menu').classList.add('hidden');
  throw e;
}
const isTouch = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches);
const lowPower = isTouch && Math.min(screen.width, screen.height) < 900;
if (isTouch) document.body.classList.add('touch');
renderer.setPixelRatio(Math.min(devicePixelRatio, lowPower ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.5, 320);
camera.position.set(0, 30, 20); camera.lookAt(0, 0, 0);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();

const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.5);
sun.castShadow = true;
const SM = lowPower ? 1024 : 2048;
sun.shadow.mapSize.set(SM, SM);
Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 140 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035; sun.shadow.radius = 3;
scene.add(sun); scene.add(sun.target);

let composer = null, bloom = null;
if (!lowPower) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.3, 0.45, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
}

// FX systems
const fxAdd = new Particles(scene, 2600, { additive: true, tex: TX.softDot() });
const fxSmoke = new Particles(scene, 1800, { additive: false, tex: TX.smokePuff() });
const scorches = new Decals(scene, 60, TX.scorch(), { alpha: 0.85 });
const prints = new Decals(scene, 900, TX.trackMark(), { alpha: 0.42 });
const debris = new Debris(scene, 220);
const rings = new Rings(scene, 12);
const flashes = new FlashLights(scene, 3);

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  if (composer) { composer.setSize(w, h); bloom.resolution.set(w / 2, h / 2); }
  const s = renderer.domElement.height * 0.5 * camera.projectionMatrix.elements[5];
  fxAdd.setScale(s); fxSmoke.setScale(s);
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 200));
resize();

// ---------------------------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------------------------
const STATS = {
  player:   { hp: 100, speed: 5.4, turn: 3.4, tRate: 7, reload: 0.55, shellSpeed: 21, dmg: 25, radius: 1.0 },
  scout:    { hp: 40,  speed: 6.2, turn: 3.6, tRate: 3.0, reload: 1.6, shellSpeed: 17, dmg: 10, radius: 0.85, score: 100, color: 0xb59c62, range: 15, pref: 7, strafe: 1.0 },
  standard: { hp: 75,  speed: 4.2, turn: 2.5, tRate: 2.4, reload: 1.9, shellSpeed: 18, dmg: 15, radius: 1.0, score: 150, color: 0x59672f, range: 17, pref: 10, strafe: 0.6 },
  rapid:    { hp: 70,  speed: 4.4, turn: 2.6, tRate: 2.7, reload: 2.5, shellSpeed: 19, dmg: 7, radius: 1.0, score: 200, color: 0x8c2f2c, range: 14, pref: 8, strafe: 0.7, burst: 5, burstGap: 0.11 },
  heavy:    { hp: 180, speed: 2.9, turn: 1.6, tRate: 1.6, reload: 2.7, shellSpeed: 15, dmg: 30, radius: 1.22, score: 300, color: 0x4a4e56, range: 19, pref: 11, strafe: 0.3, shell: 1.45 },
  boss:     { hp: 1100, speed: 2.3, turn: 1.2, tRate: 1.5, reload: 1.25, shellSpeed: 16, dmg: 20, radius: 1.85, score: 2500, color: 0x2a2a2f, range: 24, pref: 9, strafe: 0.3, shell: 1.6 },
};
const DIFFS = [
  { name: 'Recruit', lead: 0, jitter: 0.11, react: 0.9, hpMul: 0.8, fireMul: 1.35, scoreMul: 1, retreat: false, dmgMul: 0.75 },
  { name: 'Veteran', lead: 0.65, jitter: 0.05, react: 0.5, hpMul: 1, fireMul: 1, scoreMul: 1.5, retreat: true, dmgMul: 1 },
  { name: 'Elite', lead: 1, jitter: 0.02, react: 0.25, hpMul: 1.2, fireMul: 0.8, scoreMul: 2, retreat: true, dmgMul: 1.15 },
];
const WAVES = [
  { map: 0, list: { scout: 3, standard: 1 } },
  { map: 0, list: { scout: 2, standard: 3 } },
  { map: 0, list: { standard: 3, rapid: 2, scout: 1 } },
  { map: 1, list: { scout: 3, standard: 2, rapid: 2 } },
  { map: 1, list: { standard: 2, heavy: 1, rapid: 2, scout: 2 } },
  { map: 1, list: { heavy: 2, rapid: 2, scout: 3 } },
  { map: 2, list: { standard: 3, rapid: 3, heavy: 1, scout: 2 } },
  { map: 2, list: { heavy: 3, rapid: 3, scout: 3 } },
  { map: 2, list: { boss: 1, scout: 2, rapid: 1 }, boss: true },
];
const PCOL = [{ body: 0x3a6db0, flag: 0x48e0ff, shell: 0x7feaff, css: '#48e0ff', name: 'P1' }, { body: 0xc8662c, flag: 0xffa040, shell: 0xffb050, css: '#ff9a3a', name: 'P2' }];
const ENEMY_SHELL = 0xff5a36, AP_SHELL = 0xff2a7a;
const DUST = { desert: [0.8, 0.66, 0.46], snow: [0.95, 0.97, 1.0], neon: [0.32, 0.3, 0.38] };
const POW_TIME = 10;

// ---------------------------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------------------------
const G = {
  state: 'menu', mode: 'attract', diff: 1, arena: null, mapIndex: -1,
  tanks: [], shells: [], pickups: [], players: [], pending: [],
  score: 0, combo: 1, lastKillT: -99, time: 0, timeScale: 1, slowT: 0, shake: 0,
  wave: 0, queue: [], spawnT: 0, waveState: 'none', waveT: 0, lives: 0, waveDamage: 0, pickupT: 10,
  shotsFired: 0, shotsHit: 0, kills: 0, startTime: 0,
  vs: null, boss: null, trans: null, endT: -1, endInfo: null,
};
try { const d = parseInt(localStorage.getItem('tank-arena-diff'), 10); if (d >= 0 && d <= 2) G.diff = d; } catch {}
const D = () => DIFFS[G.diff];

// ---------------------------------------------------------------------------------------------
// Arena / theme
// ---------------------------------------------------------------------------------------------
function loadMap(index) {
  if (G.arena) G.arena.dispose();
  G.mapIndex = index % MAPS.length;
  G.arena = buildArena(scene, G.mapIndex, renderer);
  const th = G.arena.theme;
  scene.background = new THREE.Color(th.bg);
  scene.fog = new THREE.Fog(th.fog[0], th.fog[1], th.fog[2]);
  sun.color.set(th.sun[0]); sun.intensity = th.sun[1];
  const d = new THREE.Vector3(...th.sunDir).normalize();
  sun.position.copy(d.multiplyScalar(60)); sun.target.position.set(0, 0, 0);
  hemi.color.set(th.hemi[0]); hemi.groundColor.set(th.hemi[1]); hemi.intensity = th.hemi[2];
  scene.environmentIntensity = th.env;
  renderer.toneMappingExposure = th.exposure;
  if (bloom) { bloom.strength = th.bloom; bloom.threshold = th.bloomT; }
  clearFx();
}
function clearFx() {
  fxAdd.clear(); fxSmoke.clear(); scorches.clear(); prints.clear(); debris.clear(); rings.clear(); flashes.clear();
}

// ---------------------------------------------------------------------------------------------
// HUD helpers
// ---------------------------------------------------------------------------------------------
const barsEl = $('#bars'), popupsEl = $('#popups');
function makeBar(t) {
  const el = document.createElement('div');
  el.className = 'tbar' + (t.player ? (t.player.id ? ' p2' : ' ally') : t.team === 'a' ? ' ally' : '') + (t.kind === 'boss' || t.kind === 'heavy' ? ' big' : '');
  el.innerHTML = '<i></i>';
  if (t.player && G.players.length > 1) { const n = document.createElement('div'); n.className = 'tag-name'; n.textContent = PCOL[t.player.id].name; n.style.color = PCOL[t.player.id].css; el.appendChild(n); el.style.overflow = 'visible'; }
  barsEl.appendChild(el);
  return { el, fill: el.firstChild, last: -1 };
}
const _pv = new THREE.Vector3();
function project(x, y, z) {
  _pv.set(x, y, z).project(camera);
  return { x: (_pv.x * 0.5 + 0.5) * innerWidth, y: (-_pv.y * 0.5 + 0.5) * innerHeight, ok: _pv.z < 1 };
}
function popup(x, z, text, color = '#fff', size = 18) {
  if (G.mode === 'attract') return;
  const p = project(x, 2.2, z);
  const el = document.createElement('div');
  el.className = 'popup'; el.textContent = text; el.style.color = color; el.style.fontSize = size + 'px';
  el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
  popupsEl.appendChild(el);
  setTimeout(() => el.remove(), 1150);
}
function banner(big, small = '') {
  const b = $('#banner');
  b.classList.remove('show'); void b.offsetWidth;
  b.querySelector('.big').textContent = big; b.querySelector('.small').textContent = small;
  b.classList.add('show');
}

// ---------------------------------------------------------------------------------------------
// Tanks
// ---------------------------------------------------------------------------------------------
let uid = 0;
function spawnTank(kind, team, x, z, yaw, o = {}) {
  const st = STATS[kind];
  const color = o.color ?? st.color;
  const m = createTank(kind, color, o.label || '', { flag: o.flag });
  scene.add(m.root);
  let hp = st.hp;
  if (kind !== 'player' && G.mode !== 'attract') hp = Math.round(hp * D().hpMul * (G.mode === 'coop' ? 1.15 : 1));
  const t = {
    uid: ++uid, kind, team, st, m, x, z, yaw, turretYaw: yaw, speed: 0, vx: 0, vz: 0, yawRate: 0, dir: 1,
    hp, maxHp: hp, radius: st.radius, reloadT: 0.6, reloadMax: st.reload, burstLeft: 0, burstT: 0, muzzleIdx: 0,
    recoil: 0, flash: 0, alive: true, deadT: 0, pow: { rapid: 0, ap: 0, speed: 0 }, shield: 0, shieldCharges: o.shieldCharges ?? 0,
    invuln: o.invuln || 0, pitch: 0, pitchV: 0, roll: 0, antA: 0, antV: 0, trackAcc: 0, smokeT: 0, dustT: 0, prevSpeed: 0,
    spawnT: o.drop ? 0.65 : 0, player: o.player || null, ai: o.ai ? newAI() : null, wreck: null, spin: 0, spinV: 0,
    in: { mx: 0, mz: 0, aimYaw: null, turn: 0, fire: false }, shieldMesh: null, lastHitBy: null, special: 0,
  };
  t.bar = makeBar(t);
  place(t);
  G.tanks.push(t);
  return t;
}
function place(t) {
  const r = t.m.root;
  r.position.set(t.x, t.spawnT > 0 ? 9 * Math.pow(t.spawnT / 0.65, 2) : 0, t.z);
  r.rotation.y = t.yaw;
  t.m.turret.rotation.y = t.turretYaw - t.yaw;
}
function removeTank(t) {
  scene.remove(t.m.root);
  if (t.wreck && t.wreck.tur) scene.remove(t.wreck.tur);
  t.bar.el.remove();
  if (t.shieldMesh) t.shieldMesh.material.dispose();
  disposeTank(t.m);
  const i = G.tanks.indexOf(t); if (i >= 0) G.tanks.splice(i, 1);
}
function clearEntities() {
  for (const t of [...G.tanks]) removeTank(t);
  for (const s of G.shells) freeShell(s);
  G.shells = [];
  for (const p of G.pickups) scene.remove(p.mesh);
  G.pickups = []; G.pending = [];
  popupsEl.innerHTML = '';
}

function driveTank(t, dt) {
  const st = t.st, inp = t.in;
  const spdMul = t.pow.speed > 0 ? 1.4 : 1;
  const maxS = st.speed * spdMul;
  let target = 0;
  const mag = Math.min(1, Math.hypot(inp.mx, inp.mz));
  let turnNow = 0;
  if (mag > 0.12) {
    const want = Math.atan2(inp.mx, inp.mz);
    let d = angDiff(want, t.yaw);
    const thresh = t.dir < 0 ? Math.PI * 0.4 : Math.PI * 0.6;
    if (Math.abs(d) > thresh) { t.dir = -1; d = angDiff(want + Math.PI, t.yaw); } else t.dir = 1;
    const maxTurn = st.turn * (t.pow.speed > 0 ? 1.25 : 1) * dt;
    turnNow = clamp(d, -maxTurn, maxTurn);
    t.yaw += turnNow;
    const align = Math.max(0, Math.cos(d));
    target = t.dir * maxS * mag * align * align;
  }
  t.yawRate = dt > 0 ? turnNow / dt : 0;
  const acc = (Math.sign(target) !== Math.sign(t.speed) || Math.abs(target) < Math.abs(t.speed)) ? 16 : 11;
  t.speed += clamp(target - t.speed, -acc * dt, acc * dt);
  const ox = t.x, oz = t.z;
  t.x += Math.sin(t.yaw) * t.speed * dt;
  t.z += Math.cos(t.yaw) * t.speed * dt;
  collideTiles(t);
  if (dt > 0) { t.vx = (t.x - ox) / dt; t.vz = (t.z - oz) / dt; }
}
function collideTiles(t) {
  const A = G.arena, r = t.radius, R = r > 1.05 ? 2 : 1;
  for (let pass = 0; pass < 2; pass++) {
    const { i, j } = A.tileOf(t.x, t.z);
    for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
      if (!A.cell(i + di, j + dj)) continue;
      const c = A.toWorld(i + di, j + dj), h = T / 2;
      const px = clamp(t.x, c.x - h, c.x + h), pz = clamp(t.z, c.z - h, c.z + h);
      const dx = t.x - px, dz = t.z - pz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; t.x += dx * k; t.z += dz * k; }
        else { const ex = t.x - c.x, ez = t.z - c.z; if (Math.abs(ex) > Math.abs(ez)) t.x = c.x + Math.sign(ex || 1) * (h + r); else t.z = c.z + Math.sign(ez || 1) * (h + r); }
      }
    }
  }
}
function collideTanks() {
  const L = G.tanks;
  for (let a = 0; a < L.length; a++) {
    const A = L[a]; if (!A.alive || A.spawnT > 0) continue;
    for (let b = a + 1; b < L.length; b++) {
      const B = L[b]; if (!B.alive || B.spawnT > 0) continue;
      const dx = B.x - A.x, dz = B.z - A.z, min = A.radius + B.radius, d2 = dx * dx + dz * dz;
      if (d2 >= min * min || d2 < 1e-8) continue;
      const d = Math.sqrt(d2), ov = (min - d), ma = A.radius * A.radius, mb = B.radius * B.radius;
      const ka = ov * mb / (ma + mb), kb = ov * ma / (ma + mb);
      A.x -= dx / d * ka; A.z -= dz / d * ka; B.x += dx / d * kb; B.z += dz / d * kb;
      collideTiles(A); collideTiles(B);
    }
  }
}

const _wp = new THREE.Vector3();
function tryFire(t) {
  if (t.reloadT > 0 || !t.alive || t.spawnT > 0 || t.burstLeft > 0) return false;
  const st = t.st;
  let rl = st.reload * (t.pow.rapid > 0 ? 0.42 : 1);
  if (t.ai && G.mode !== 'attract') rl *= D().fireMul * rand(0.85, 1.2);
  if (t.ai && G.mode === 'attract') rl *= rand(1.0, 1.4);
  t.reloadT = t.reloadMax = rl;
  if (st.burst) { t.burstLeft = st.burst; t.burstT = 0; return true; }
  fireShell(t);
  return true;
}
function fireShell(t) {
  const st = t.st, M = t.m;
  M.root.updateMatrixWorld(true);
  const mi = t.muzzleIdx++ % M.muzzles.length;
  M.muzzles[mi].getWorldPosition(_wp);
  const jitter = t.ai ? t.ai.aimErr : 0;
  const yaw = t.turretYaw + jitter + (st.burst ? rand(-0.04, 0.04) : 0);
  const ap = t.pow.ap > 0;
  const speed = st.shellSpeed * (ap ? 1.2 : 1);
  const color = ap ? AP_SHELL : t.player ? PCOL[t.player.id].shell : t.team === 'a' ? PCOL[0].shell : ENEMY_SHELL;
  const size = (st.shell || 1) * (st.burst ? 0.7 : 1);
  let dmg = st.dmg * (ap ? 2 : 1);
  if (t.ai && G.mode !== 'attract') dmg *= D().dmgMul;
  const s = makeShell(t, t.x, t.z, Math.max(0.75, _wp.y), Math.sin(yaw) * speed, Math.cos(yaw) * speed, dmg, ap, color, size);
  // travel from the hull centre to the muzzle so point-blank walls are respected
  const md = Math.hypot(_wp.x - t.x, _wp.z - t.z);
  stepShell(s, md / speed, true);
  if (t.ai) t.ai.aimErr = (Math.random() - 0.5) * 2 * (G.mode === 'attract' ? 0.06 : D().jitter);
  // feedback
  const big = st.burst ? 0.55 : (st.shell || 1);
  t.recoil = 1;
  t.pitchV -= 2.2 * big;
  t.speed -= 0.5 * big * Math.cos(angDiff(t.turretYaw, t.yaw));
  muzzleFx(_wp.x, _wp.y, _wp.z, yaw, color, big);
  const a = audioPos(t.x, t.z);
  if (st.burst) Sfx.rapid(a.pan, a.vol); else Sfx.shot(a.pan, a.vol, big > 1.2 ? 1.4 : 1);
  if (t.player) { G.shotsFired++; G.shake = Math.max(G.shake, 0.15); }
}

function useSpecial(t) {
  if (!t || !t.alive || t.spawnT > 0) return;
  if (t.shield > 0 || t.shieldCharges <= 0) { Sfx.empty(); return; }
  t.shieldCharges--; t.shield = 4.5;
  if (!t.shieldMesh) {
    t.shieldMesh = new THREE.Mesh(shieldGeo, shieldMaterial(t.player ? PCOL[t.player.id].flag : 0xff6040));
    t.shieldMesh.position.y = 0.7; t.shieldMesh.renderOrder = 5;
    t.m.root.add(t.shieldMesh);
  }
  t.shieldMesh.visible = true;
  rings.add(t.x, t.z, 2.2, 0x48e0ff, 0.5);
  Sfx.shield();
}

function updateTank(t, dt) {
  const M = t.m, st = t.st;
  if (!t.alive) { updateWreck(t, dt); return; }
  if (t.spawnT > 0) {
    t.spawnT -= dt;
    if (t.spawnT <= 0) { // landing
      t.spawnT = 0;
      dustBurst(t.x, t.z, 18, 1.4);
      rings.add(t.x, t.z, 2.2 * (t.radius), 0xffffff, 0.45);
      const a = audioPos(t.x, t.z); Sfx.pop(a.pan, a.vol * 0.8);
      t.pitchV += 2;
      if (t.player) G.shake = Math.max(G.shake, 0.25);
    }
    place(t);
    return;
  }
  t.reloadT -= dt; t.invuln -= dt;
  for (const k in t.pow) if (t.pow[k] > 0) t.pow[k] -= dt;
  if (t.shield > 0) {
    t.shield -= dt;
    const sm = t.shieldMesh;
    sm.material.uniforms.time.value += dt;
    sm.material.uniforms.opacity.value = t.shield < 1 ? (Math.sin(t.shield * 30) > 0 ? 0.9 : 0.3) : 1;
    if (t.shield <= 0) sm.visible = false;
  }
  driveTank(t, dt);
  // turret
  if (t.in.aimYaw !== null) {
    const d = angDiff(t.in.aimYaw, t.turretYaw), mx = st.tRate * dt * (t.ai && G.mode !== 'attract' ? (0.8 + G.diff * 0.2) : 1);
    t.turretYaw += clamp(d, -mx, mx);
  }
  if (t.in.turn) t.turretYaw += t.in.turn * st.tRate * 0.5 * dt;
  if (t.in.fire) tryFire(t);
  if (t.burstLeft > 0) {
    t.burstT -= dt; t.spinV = 30;
    if (t.burstT <= 0) { fireShell(t); t.burstLeft--; t.burstT = st.burstGap; }
  }
  // ---- visuals
  t.recoil = Math.max(0, t.recoil - dt * 5);
  M.recoil.position.z = -Math.pow(t.recoil, 2) * 0.32;
  if (M.spinner) { t.spinV = Math.max(t.burstLeft > 0 ? 30 : 0, t.spinV - dt * 25); M.spinner.rotation.z += t.spinV * dt; }
  const accel = dt > 0 ? (t.speed - t.prevSpeed) / dt : 0; t.prevSpeed = t.speed;
  t.pitchV += (-t.pitch * 60 - t.pitchV * 7 - accel * 0.25) * dt;
  t.pitch += t.pitchV * dt;
  t.pitch = clamp(t.pitch, -0.12, 0.12);
  t.roll = lerp(t.roll, clamp(-t.yawRate * t.speed * 0.012, -0.06, 0.06), Math.min(1, dt * 6));
  M.body.rotation.set(t.pitch * 0.5, 0, t.roll);
  M.body.position.y = Math.abs(t.speed) > 0.5 ? Math.sin(G.time * 30 + t.uid) * 0.008 : 0;
  // treads
  const tx = (st.radius * 0.8);
  const dR = (t.speed + t.yawRate * tx) * dt, dL = (t.speed - t.yawRate * tx) * dt;
  M.treadMats[0].map.offset.y += dR / 0.16;
  M.treadMats[1].map.offset.y += dL / 0.16;
  // antenna sway
  t.antV += (-t.antA * 90 - t.antV * 5 + accel * 0.5) * dt;
  t.antA = clamp(t.antA + t.antV * dt, -0.5, 0.5);
  for (const a of M.antennas) a.rotation.x = t.antA + 0.05;
  // hit flash
  if (t.flash > 0) { t.flash -= dt * 6; const f = Math.max(0, t.flash); M.bodyMat.emissive.setRGB(f * 0.75, f * 0.5, f * 0.35); }
  if (t.invuln > 0 && t.player) M.root.visible = Math.sin(t.invuln * 28) > -0.3; else M.root.visible = true;
  place(t);
  // track prints & dust
  t.trackAcc += Math.abs(t.speed * dt) + Math.abs(t.yawRate * dt) * 0.6;
  if (t.trackAcc > 0.42) {
    t.trackAcc = 0;
    const s = st.radius * 0.8 * (M.P.scale || 1), c = Math.cos(t.yaw), sn = Math.sin(t.yaw);
    for (const sx of [-1, 1]) prints.add(t.x + c * sx * s, t.z - sn * sx * s, t.yaw, 0.34 * M.P.scale, 0.42, 9, 0.012);
  }
  t.dustT -= dt;
  if (Math.abs(t.speed) > 2 && t.dustT <= 0) {
    t.dustT = 0.07;
    const back = -Math.sign(t.speed) * st.radius * 1.1, c = DUST[G.arena.def.theme];
    const bx = t.x + Math.sin(t.yaw) * back, bz = t.z + Math.cos(t.yaw) * back;
    fxSmoke.spawn({ x: bx + rand(-0.6, 0.6), y: 0.2, z: bz + rand(-0.6, 0.6), vx: rand(-0.5, 0.5), vy: rand(0.4, 1), vz: rand(-0.5, 0.5), life: rand(0.7, 1.1), size: 0.6, size1: 1.8, color: c, alpha: 0.32, drag: 0.4 });
  }
  t.smokeT -= dt;
  if (t.smokeT <= 0) { // exhaust
    t.smokeT = Math.abs(accel) > 3 ? 0.06 : 0.25;
    const bx = t.x - Math.sin(t.yaw) * (st.radius * 1.15), bz = t.z - Math.cos(t.yaw) * (st.radius * 1.15);
    fxSmoke.spawn({ x: bx, y: 0.8 * M.P.scale, z: bz, vx: rand(-0.3, 0.3), vy: 1.2, vz: rand(-0.3, 0.3), life: 0.9, size: 0.25, size1: 0.9, color: [0.25, 0.25, 0.27], alpha: 0.3, drag: 0.5 });
  }
  // damaged tanks smoke
  if (t.hp < t.maxHp * 0.35 && Math.random() < dt * 12) {
    fxSmoke.spawn({ x: t.x + rand(-0.3, 0.3), y: 1.1 * M.P.scale, z: t.z + rand(-0.3, 0.3), vx: 0, vy: 1.8, vz: 0, life: 1.4, size: 0.4, size1: 1.6, color: [0.12, 0.12, 0.12], alpha: 0.45, drag: 0.6 });
    if (Math.random() < 0.3) fxAdd.spawn({ x: t.x, y: 1.0 * M.P.scale, z: t.z, vy: 1.5, life: 0.3, size: 0.5, size1: 0.1, color: [1, 0.6, 0.2], color1: [1, 0.2, 0] });
  }
}

function damageTank(t, dmg, src, hx, hz) {
  if (!t.alive || t.spawnT > 0) return;
  if (t.invuln > 0) return;
  if (G.mode === 'versus' && G.vs && G.vs.state !== 'fight') return;
  t.hp -= dmg; t.flash = 1; t.lastHitBy = src;
  if (t.player) { G.shake = Math.max(G.shake, 0.35 + dmg / 80); G.waveDamage += dmg; }
  if (src && src.player && t.team !== src.team) G.shotsHit++;
  if (t.hp <= 0) killTank(t, src);
}
function killTank(t, src) {
  t.alive = false; t.hp = 0; t.deadT = 0;
  const big = t.kind === 'boss' ? 2.6 : t.kind === 'heavy' ? 1.6 : 1.25;
  explosionFx(t.x, t.z, big, true);
  debris.spawn(t.x, 0.8, t.z, t.m.bodyMat.color.getHex(), t.kind === 'boss' ? 26 : 12, 7, 0.22);
  t.m.bodyMat.color.multiplyScalar(0.16); t.m.bodyMat.emissive.setRGB(0, 0, 0); t.m.bodyMat.roughness = 1; t.m.bodyMat.metalness = 0.1;
  for (const m of t.m.treadMats) m.color.setRGB(0.25, 0.25, 0.25);
  const tur = t.m.turret;
  scene.attach(tur);
  t.wreck = { tur, vx: rand(-3, 3), vy: rand(7, 10), vz: rand(-3, 3), wx: rand(-6, 6), wz: rand(-6, 6), bounced: false };
  t.bar.el.style.display = 'none';
  if (t.shieldMesh) t.shieldMesh.visible = false;
  t.m.root.visible = true;
  if (t.kind === 'boss') { G.slowT = 1.6; G.shake = 1.4; }
  if (src && src.player && t.team !== src.team && G.mode !== 'versus') addKill(t, src.player);
  if (t.player) onPlayerDeath(t.player);
}
function updateWreck(t, dt) {
  t.deadT += dt;
  const w = t.wreck;
  if (w && w.tur) {
    const tp = w.tur.position;
    if (!w.rest) {
      w.vy -= 22 * dt;
      tp.x += w.vx * dt; tp.y += w.vy * dt; tp.z += w.vz * dt;
      w.tur.rotation.x += w.wx * dt; w.tur.rotation.z += w.wz * dt;
      if (tp.y < 0.35 && w.vy < 0) {
        if (!w.bounced) { w.bounced = true; w.vy *= -0.3; w.vx *= 0.5; w.vz *= 0.5; w.wx *= 0.3; w.wz *= 0.3; dustBurst(tp.x, tp.z, 6, 0.8); }
        else { w.rest = true; tp.y = 0.35; }
      }
    }
  }
  if (t.deadT < 4 && Math.random() < dt * 14) {
    fxSmoke.spawn({ x: t.x + rand(-0.4, 0.4), y: 0.9, z: t.z + rand(-0.4, 0.4), vx: rand(-0.2, 0.2), vy: rand(1.5, 2.5), vz: rand(-0.2, 0.2), life: rand(1.8, 2.6), size: 0.6, size1: 2.6, color: [0.1, 0.1, 0.1], alpha: 0.5, drag: 0.7 });
    if (t.deadT < 2.5) fxAdd.spawn({ x: t.x + rand(-0.4, 0.4), y: 0.7, z: t.z + rand(-0.4, 0.4), vy: rand(1, 2.5), life: 0.45, size: rand(0.6, 1.0), size1: 0.2, color: [1, 0.75, 0.3], color1: [1, 0.2, 0.05] });
  }
  if (t.deadT > 5) {
    const k = (t.deadT - 5) / 1.5;
    t.m.root.position.y = -k * 1.4;
    if (w && w.tur) w.tur.position.y = Math.min(w.tur.position.y, 0.35 - k * 1.4);
    if (k >= 1) t.remove = true;
  }
}

// ---------------------------------------------------------------------------------------------
// Shells
// ---------------------------------------------------------------------------------------------
const shellPool = [];
const shellMats = {};
function shellMat(color) {
  return shellMats[color] || (shellMats[color] = {
    core: new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.6) }),
    glow: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }),
  });
}
function makeShell(owner, x, z, y, vx, vz, dmg, ap, color, size) {
  let g = shellPool.pop();
  if (!g) {
    g = new THREE.Group();
    g.add(new THREE.Mesh(shellCoreGeo)); g.add(new THREE.Mesh(shellGlowGeo));
    scene.add(g);
  }
  const mt = shellMat(color);
  g.children[0].material = mt.core; g.children[1].material = mt.glow;
  g.children[0].scale.set(1, 1, 2.6); g.children[1].scale.set(1, 1, 2.2);
  g.scale.setScalar(size); g.visible = true;
  const s = { owner, team: owner.team, x, z, y, vx, vz, dmg, ap, color, size, bounces: 0, life: 2.8, age: 0, mesh: g, trailT: 0, dead: false };
  G.shells.push(s);
  return s;
}
function freeShell(s) { s.mesh.visible = false; shellPool.push(s.mesh); }

function canHit(s, t) {
  if (!t.alive || t.spawnT > 0) return false;
  if (t === s.owner) return s.bounces > 0 && s.age > 0.12;
  if (G.mode === 'versus') return true;
  return t.team !== s.team;
}

function stepShell(s, dt, silent = false) {
  const A = G.arena;
  const sp = Math.hypot(s.vx, s.vz);
  const steps = Math.max(1, Math.ceil(sp * dt / 0.22));
  const h = dt / steps;
  for (let k = 0; k < steps && !s.dead; k++) {
    const nx = s.x + s.vx * h, nz = s.z + s.vz * h;
    const cell = A.cellAt(nx, nz);
    if (cell) {
      const solidWall = cell.hp === Infinity;
      if (solidWall && s.bounces < 1) {
        const a = A.tileOf(s.x, s.z), b = A.tileOf(nx, nz);
        let fx = false, fz = false;
        if (a.i !== b.i && A.solidAt(nx, s.z)) fx = true;
        if (a.j !== b.j && A.solidAt(s.x, nz)) fz = true;
        if (!fx && !fz) { fx = a.i !== b.i; fz = a.j !== b.j; if (!fx && !fz) { fx = fz = true; } }
        if (fx) s.vx = -s.vx; if (fz) s.vz = -s.vz;
        s.bounces++;
        const nX = fx ? Math.sign(s.vx) : 0, nZ = fz ? Math.sign(s.vz) : 0;
        sparks(s.x, s.y, s.z, nX, nZ, 10, s.color);
        if (!silent) { const a2 = audioPos(s.x, s.z); Sfx.ricochet(a2.pan, a2.vol); }
        continue;
      }
      // impact
      if (!solidWall) damageCell(cell, s.ap ? 99 : 1, s.owner, s);
      shellImpact(s, s.x, s.z);
      return;
    }
    s.x = nx; s.z = nz;
    // tanks
    for (const t of G.tanks) {
      if (!canHit(s, t)) continue;
      const dx = t.x - s.x, dz = t.z - s.z, d2 = dx * dx + dz * dz;
      const sr = t.shield > 0 ? 1.55 * t.m.P.scale : t.radius * 0.95;
      if (d2 > sr * sr) continue;
      if (t.shield > 0) { // deflect back
        const d = Math.sqrt(d2) || 1, nx2 = -dx / d, nz2 = -dz / d;
        const dot = s.vx * nx2 + s.vz * nz2;
        if (dot < 0) { s.vx -= 2 * dot * nx2; s.vz -= 2 * dot * nz2; }
        s.x = t.x + nx2 * (sr + 0.05); s.z = t.z + nz2 * (sr + 0.05);
        s.owner = t; s.team = t.team; s.bounces = 1; s.age = 0;
        const col = t.player ? PCOL[t.player.id].shell : ENEMY_SHELL;
        s.color = col; const mt = shellMat(col); s.mesh.children[0].material = mt.core; s.mesh.children[1].material = mt.glow;
        sparks(s.x, s.y, s.z, nx2, nz2, 12, 0x48e0ff);
        const a3 = audioPos(s.x, s.z); Sfx.clang(a3.pan, a3.vol * 0.7);
        return;
      }
      damageTank(t, s.dmg, s.owner, s.x, s.z);
      t.speed += (s.vx * Math.sin(t.yaw) + s.vz * Math.cos(t.yaw)) * 0.04;
      sparks(s.x, s.y, s.z, -dx, -dz, 14, 0xffd080);
      const a4 = audioPos(s.x, s.z); Sfx.clang(a4.pan, a4.vol);
      shellImpact(s, s.x, s.z, true);
      return;
    }
  }
}
function shellImpact(s, x, z, onTank = false) {
  s.dead = true;
  const sz = s.size;
  fxAdd.spawn({ x, y: s.y, z, life: 0.12, size: 2.2 * sz, size1: 3 * sz, color: [1, 0.85, 0.5] });
  for (let i = 0; i < 6; i++) fxAdd.spawn({ x, y: s.y, z, vx: rand(-2, 2), vy: rand(0, 2.5), vz: rand(-2, 2), life: rand(0.25, 0.45), size: rand(0.5, 0.9) * sz, size1: 0.1, color: [1, 0.7, 0.3], color1: [0.9, 0.2, 0.05], drag: 0.2 });
  for (let i = 0; i < 5; i++) fxSmoke.spawn({ x: x + rand(-0.2, 0.2), y: s.y, z: z + rand(-0.2, 0.2), vx: rand(-1, 1), vy: rand(0.5, 1.5), vz: rand(-1, 1), life: rand(0.8, 1.4), size: 0.5 * sz, size1: 1.8 * sz, color: [0.3, 0.3, 0.3], alpha: 0.45, drag: 0.4 });
  flashes.flash(x, s.y + 0.5, z, 0xffa050, 12 * sz, 0.18, 7);
  if (!onTank) { const a = audioPos(x, z); Sfx.pop(a.pan, a.vol); }
}

function updateShells(dt) {
  for (const s of G.shells) {
    if (s.dead) continue;
    s.age += dt; s.life -= dt;
    if (s.life <= 0) { shellImpact(s, s.x, s.z); continue; }
    stepShell(s, dt);
    if (s.dead) continue;
    s.mesh.position.set(s.x, s.y, s.z);
    s.mesh.rotation.y = Math.atan2(s.vx, s.vz);
    // trail
    const c = new THREE.Color(s.color);
    fxAdd.spawn({ x: s.x, y: s.y, z: s.z, life: 0.2, size: 0.42 * s.size, size1: 0.1, color: [c.r, c.g, c.b], alpha: 0.9 });
    s.trailT -= dt;
    if (s.trailT <= 0) { s.trailT = 0.03; fxSmoke.spawn({ x: s.x, y: s.y, z: s.z, vx: rand(-0.2, 0.2), vy: rand(0.1, 0.4), vz: rand(-0.2, 0.2), life: 0.7, size: 0.25 * s.size, size1: 0.9 * s.size, color: [0.82, 0.82, 0.85], alpha: 0.22, drag: 0.6 }); }
  }
  // shells cancel each other
  const L = G.shells;
  for (let a = 0; a < L.length; a++) {
    const A = L[a]; if (A.dead) continue;
    for (let b = a + 1; b < L.length; b++) {
      const B = L[b]; if (B.dead || B.owner === A.owner) continue;
      const dx = A.x - B.x, dz = A.z - B.z;
      if (dx * dx + dz * dz < 0.5 * 0.5) { shellImpact(A, A.x, A.z); shellImpact(B, B.x, B.z); break; }
    }
  }
  G.shells = L.filter(s => { if (s.dead) { freeShell(s); return false; } return true; });
}

// ---------------------------------------------------------------------------------------------
// Destructibles, explosions, pickups
// ---------------------------------------------------------------------------------------------
function damageCell(c, amount, src, shell) {
  if (c.hp === Infinity || c.hp <= 0) return;
  c.hp -= amount;
  const a = audioPos(c.x, c.z);
  if (c.hp <= 0) {
    G.arena.removeCell(c);
    const col = c.color;
    debris.spawn(c.x, 0.6, c.z, col, c.type === 'dwall' ? 16 : 12, 6, c.type === 'dwall' ? 0.32 : 0.26);
    dustBurst(c.x, c.z, 14, 1.6, c.type === 'barrel' ? [0.3, 0.3, 0.3] : null);
    if (c.type === 'barrel') G.pending.push({ t: 0.08, fn: () => barrelBlast(c, src) });
    else { c.type === 'crate' ? Sfx.wood(a.pan, a.vol) : Sfx.pop(a.pan, a.vol); }
    if (c.type === 'crate' && G.mode !== 'attract' && Math.random() < (G.mode === 'versus' ? 0.35 : 0.3)) spawnPickup(c.x, c.z);
  } else {
    G.arena.tintCell(c, 0.55 + 0.45 * c.hp / c.maxHp);
    debris.spawn(c.x, 1.0, c.z, c.color, 4, 4, 0.18);
    c.type === 'crate' ? Sfx.wood(a.pan, a.vol * 0.6) : Sfx.clang(a.pan, a.vol * 0.4);
  }
}
function barrelBlast(c, src) {
  explosionFx(c.x, c.z, 1.7, true, G.arena.def.theme === 'neon' ? [0.4, 1, 0.5] : null);
  const R = 3.6;
  for (const t of G.tanks) {
    if (!t.alive || t.spawnT > 0) continue;
    const d = Math.hypot(t.x - c.x, t.z - c.z);
    if (d < R + t.radius * 0.5) {
      if (t.shield > 0) continue;
      damageTank(t, 50 * (1 - clamp(d / (R + 1), 0, 0.8)), src, c.x, c.z);
      t.speed += 2;
    }
  }
  for (const o of G.arena.cells) {
    if (o.hp <= 0 || o.hp === Infinity || o === c) continue;
    if (Math.hypot(o.x - c.x, o.z - c.z) < 3.2) damageCell(o, 3, src);
  }
}
function explosionFx(x, z, size, scorch = true, tint = null) {
  const a = audioPos(x, z);
  Sfx.boom(a.pan, a.vol, Math.min(2, 0.7 + size * 0.35));
  G.shake = Math.max(G.shake, 0.25 + size * 0.3 * a.vol);
  fxAdd.spawn({ x, y: 1.0, z, life: 0.16, size: 7 * size, size1: 9 * size, color: tint || [1, 0.9, 0.6] });
  for (let i = 0; i < 20 * size; i++) {
    const ang = Math.random() * 6.28, sp = rand(1, 4.5) * size;
    fxAdd.spawn({ x: x + rand(-0.3, 0.3), y: rand(0.4, 1.2), z: z + rand(-0.3, 0.3), vx: Math.cos(ang) * sp, vy: rand(1, 5) * size, vz: Math.sin(ang) * sp,
      life: rand(0.45, 0.9), size: rand(1.2, 2.2) * size, size1: rand(0.2, 0.5), color: tint || [1, 0.85, 0.4], color1: tint ? [tint[0] * 0.3, tint[1] * 0.3, tint[2] * 0.3] : [0.85, 0.2, 0.04], drag: 0.15 });
  }
  for (let i = 0; i < 16 * size; i++) {
    const ang = Math.random() * 6.28, sp = rand(0.5, 2.5) * size;
    fxSmoke.spawn({ x: x + rand(-0.5, 0.5), y: rand(0.5, 1.5), z: z + rand(-0.5, 0.5), vx: Math.cos(ang) * sp, vy: rand(1, 3), vz: Math.sin(ang) * sp,
      life: rand(1.6, 3), size: rand(1, 2) * size, size1: rand(3, 5) * size, color: [0.14, 0.13, 0.12], alpha: 0.6, drag: 0.5, fadeIn: 0.08 });
  }
  for (let i = 0; i < 22 * size; i++) {
    const ang = Math.random() * 6.28, sp = rand(5, 13);
    fxAdd.spawn({ x, y: 0.8, z, vx: Math.cos(ang) * sp, vy: rand(3, 9), vz: Math.sin(ang) * sp, life: rand(0.4, 0.9), size: 0.18, size1: 0.05, color: [1, 0.85, 0.5], color1: [1, 0.4, 0.1], grav: 18, drag: 0.6 });
  }
  rings.add(x, z, 2.2 * size, 0xffb070, 0.5);
  if (scorch) scorches.add(x, z, Math.random() * 6.28, 2.6 * size, 2.6 * size, 40);
  flashes.flash(x, 1.6, z, 0xff9040, 40 * size, 0.45, 10 + 4 * size);
}
function muzzleFx(x, y, z, yaw, color, big) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  fxAdd.spawn({ x: x + fx * 0.2, y, z: z + fz * 0.2, life: 0.07, size: 1.8 * big, size1: 2.4 * big, color: [1, 0.9, 0.6] });
  for (let i = 0; i < 7; i++) {
    const sp = rand(3, 9) * big, sd = rand(-0.4, 0.4);
    fxAdd.spawn({ x, y, z, vx: Math.sin(yaw + sd) * sp, vy: rand(-0.3, 0.6), vz: Math.cos(yaw + sd) * sp, life: rand(0.08, 0.16), size: rand(0.5, 0.9) * big, size1: 0.1, color: [1, 0.8, 0.4], color1: [1, 0.3, 0.05], drag: 0.02 });
  }
  for (let i = 0; i < 6; i++) {
    const sp = rand(0.5, 2.5), sd = rand(-0.8, 0.8);
    fxSmoke.spawn({ x: x + fx * 0.3, y, z: z + fz * 0.3, vx: Math.sin(yaw + sd) * sp, vy: rand(0.3, 1), vz: Math.cos(yaw + sd) * sp, life: rand(0.8, 1.4), size: 0.4 * big, size1: 1.6 * big, color: [0.7, 0.7, 0.72], alpha: 0.35, drag: 0.3 });
  }
  flashes.flash(x + fx * 0.4, y + 0.3, z + fz * 0.4, 0xffb060, 18 * big, 0.09, 8);
}
function sparks(x, y, z, nx, nz, n, color) {
  const L = Math.hypot(nx, nz) || 1; nx /= L; nz /= L;
  const c = new THREE.Color(color);
  for (let i = 0; i < n; i++) {
    const sp = rand(3, 8);
    fxAdd.spawn({ x, y, z, vx: (nx + rand(-0.7, 0.7)) * sp, vy: rand(1, 5), vz: (nz + rand(-0.7, 0.7)) * sp, life: rand(0.2, 0.45), size: 0.16, size1: 0.04, color: [1, 0.95, 0.8], color1: [c.r, c.g, c.b], grav: 14, drag: 0.4 });
  }
}
function dustBurst(x, z, n, size = 1, color = null) {
  const c = color || DUST[G.arena.def.theme];
  for (let i = 0; i < n; i++) {
    const ang = Math.random() * 6.28, sp = rand(1, 3.5);
    fxSmoke.spawn({ x, y: 0.3, z, vx: Math.cos(ang) * sp, vy: rand(0.2, 1.2), vz: Math.sin(ang) * sp, life: rand(0.8, 1.5), size: 0.8 * size, size1: 2.4 * size, color: c, alpha: 0.4, drag: 0.3 });
  }
}

function spawnPickup(x, z, type) {
  if (!type) {
    const lowHp = G.players.some(p => p.tank && p.tank.alive && p.tank.hp < p.tank.maxHp * 0.5);
    const r = Math.random();
    type = r < (lowHp ? 0.45 : 0.3) ? 'repair' : ['rapid', 'ap', 'speed'][Math.floor(Math.random() * 3)];
  }
  const mesh = createPickup(type);
  mesh.position.set(x, 0, z);
  scene.add(mesh);
  G.pickups.push({ type, x, z, mesh, life: 16, t: Math.random() * 6 });
  rings.add(x, z, 1.4, PICKUP_COLORS[type], 0.5);
}
const POW_NAMES = { repair: 'REPAIR', rapid: 'RAPID FIRE', ap: 'AP SHELLS', speed: 'SPEED' };
function updatePickups(dt) {
  for (const p of G.pickups) {
    p.life -= dt; p.t += dt;
    const u = p.mesh.userData;
    u.icon.rotation.y += dt * 2; u.icon.position.y = 0.95 + Math.sin(p.t * 3) * 0.12;
    u.beam.scale.set(1, 0.85 + Math.sin(p.t * 4) * 0.15, 1);
    p.mesh.visible = p.life > 3 || Math.sin(p.life * 20) > 0;
    for (const t of G.tanks) {
      if (!t.alive || !t.player || t.spawnT > 0) continue;
      if (Math.hypot(t.x - p.x, t.z - p.z) < t.radius + 0.7) {
        if (p.type === 'repair') t.hp = Math.min(t.maxHp, t.hp + 40); else t.pow[p.type] = POW_TIME;
        p.life = 0;
        Sfx.pickup();
        popup(p.x, p.z, POW_NAMES[p.type], '#' + new THREE.Color(PICKUP_COLORS[p.type]).getHexString(), 16);
        rings.add(p.x, p.z, 1.8, PICKUP_COLORS[p.type], 0.4);
        const c = new THREE.Color(PICKUP_COLORS[p.type]);
        for (let i = 0; i < 16; i++) fxAdd.spawn({ x: p.x, y: 0.5, z: p.z, vx: rand(-1, 1), vy: rand(2, 5), vz: rand(-1, 1), life: 0.7, size: 0.3, size1: 0.05, color: [c.r, c.g, c.b], drag: 0.5 });
        break;
      }
    }
  }
  G.pickups = G.pickups.filter(p => { if (p.life <= 0) { scene.remove(p.mesh); return false; } return true; });
}

// ---------------------------------------------------------------------------------------------
// AI
// ---------------------------------------------------------------------------------------------
function newAI() {
  return { state: 'hunt', path: [], repath: Math.random() * 0.5, los: false, losT: 0, react: 0.6, retarget: 0, target: null, strafeT: 0, strafeDir: 1,
    retreated: false, stateT: 0, stuckCheck: 1, lastX: 0, lastZ: 0, unstick: 0, unstickYaw: 0, aimErr: 0, bossT: 6, escorts: false };
}
function nearestOpponent(t) {
  let best = null, bd = Infinity;
  for (const o of G.tanks) {
    if (!o.alive || o.spawnT > 0 || o.team === t.team) continue;
    const d = Math.hypot(o.x - t.x, o.z - t.z) * (o.invuln > 0 ? 1.5 : 1);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}
function followPath(t, ai) {
  const reach = t.radius > 1.3 ? 1.5 : 0.85;
  while (ai.path.length && Math.hypot(ai.path[0].x - t.x, ai.path[0].z - t.z) < reach) ai.path.shift();
  if (!ai.path.length) return [0, 0];
  const p = ai.path[0], dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz) || 1;
  return [dx / d, dz / d];
}
function updateAI(t, dt) {
  const ai = t.ai, st = t.st, A = G.arena;
  const attract = G.mode === 'attract';
  const Dd = attract ? DIFFS[1] : D();
  const inp = t.in; inp.mx = inp.mz = 0; inp.fire = false; inp.aimYaw = null;
  if (t.spawnT > 0) return;
  ai.retarget -= dt;
  if (ai.retarget <= 0 || !ai.target || !ai.target.alive) { ai.target = nearestOpponent(t); ai.retarget = 0.6; }
  const tg = ai.target;
  if (!tg) { inp.aimYaw = t.turretYaw + 0.3 * dt; return; }
  const big = t.radius > 1.5;
  const dx = tg.x - t.x, dz = tg.z - t.z, dist = Math.hypot(dx, dz) || 0.01;
  ai.losT -= dt;
  if (ai.losT <= 0) {
    const was = ai.los;
    ai.los = los(A, t.x, t.z, tg.x, tg.z);
    ai.losT = rand(0.1, 0.2);
    if (ai.los && !was) ai.react = Dd.react * rand(0.7, 1.3);
  }
  ai.react -= dt;
  if (Dd.retreat && !ai.retreated && t.kind !== 'boss' && t.hp < t.maxHp * 0.32) {
    ai.retreated = true;
    const cover = findCover(A, t, tg, big);
    if (cover) { ai.state = 'retreat'; ai.stateT = rand(3.5, 5.5); ai.path = findPath(A, t.x, t.z, cover.x, cover.z, big); }
  }
  let mvx = 0, mvz = 0;
  if (ai.state === 'retreat') {
    ai.stateT -= dt;
    [mvx, mvz] = followPath(t, ai);
    if (ai.stateT <= 0) { ai.state = 'hunt'; ai.path = []; }
  } else if (ai.los && dist < st.range) {
    ai.strafeT -= dt;
    if (ai.strafeT <= 0) { ai.strafeDir = [-1, 0, 1, 1, -1][Math.floor(Math.random() * 5)]; ai.strafeT = rand(0.8, 2.2); }
    const ux = dx / dist, uz = dz / dist;
    const fwd = dist > st.pref ? 0.75 : dist < st.pref * 0.55 ? -0.6 : 0;
    mvx = ux * fwd - uz * ai.strafeDir * st.strafe;
    mvz = uz * fwd + ux * ai.strafeDir * st.strafe;
    const L = Math.hypot(mvx, mvz);
    if (L > 0.1) {
      const px = t.x + mvx / L * (t.radius + 1.3), pz = t.z + mvz / L * (t.radius + 1.3);
      if (A.solidAt(px, pz)) { ai.strafeDir = -ai.strafeDir; mvx = ux * fwd; mvz = uz * fwd; ai.strafeT = rand(0.6, 1.2); }
    }
    ai.path = []; ai.repath = 0;
  } else {
    ai.repath -= dt;
    if (ai.repath <= 0 || !ai.path.length) { ai.path = findPath(A, t.x, t.z, tg.x, tg.z, big); ai.repath = rand(0.8, 1.4); }
    [mvx, mvz] = followPath(t, ai);
  }
  // keep spacing from allies
  for (const o of G.tanks) {
    if (o === t || !o.alive || o.team !== t.team) continue;
    const ex = t.x - o.x, ez = t.z - o.z, d = Math.hypot(ex, ez), R = t.radius + o.radius + 1.0;
    if (d < R && d > 0.01) { const k = (R - d) / R * 1.3; mvx += ex / d * k; mvz += ez / d * k; }
  }
  // unstick
  ai.stuckCheck -= dt;
  if (ai.stuckCheck <= 0) {
    const moved = Math.hypot(t.x - ai.lastX, t.z - ai.lastZ);
    if (moved < 0.35 && Math.hypot(mvx, mvz) > 0.3 && ai.unstick <= 0) { ai.unstick = 0.7; ai.unstickYaw = t.yaw + Math.PI + rand(-0.8, 0.8); ai.path = []; ai.repath = 0.7; }
    ai.lastX = t.x; ai.lastZ = t.z; ai.stuckCheck = 1.1;
  }
  if (ai.unstick > 0) { ai.unstick -= dt; mvx = Math.sin(ai.unstickYaw); mvz = Math.cos(ai.unstickYaw); }
  inp.mx = mvx; inp.mz = mvz;
  // aim & fire
  let ax = tg.x, az = tg.z;
  if (ai.los && Dd.lead > 0) {
    let tt = dist / st.shellSpeed;
    for (let k = 0; k < 2; k++) { ax = tg.x + tg.vx * tt * Dd.lead; az = tg.z + tg.vz * tt * Dd.lead; tt = Math.hypot(ax - t.x, az - t.z) / st.shellSpeed; }
  }
  inp.aimYaw = Math.atan2(ax - t.x, az - t.z);
  if (ai.los && ai.react <= 0 && dist < st.range && Math.abs(angDiff(inp.aimYaw, t.turretYaw)) < (st.burst ? 0.15 : 0.08)) inp.fire = true;
  // boss abilities
  if (t.kind === 'boss') {
    ai.bossT -= dt;
    if (ai.bossT < 0.8 && ai.bossT + dt >= 0.8) { banner('', 'BARRAGE INCOMING'); }
    if (ai.bossT < 0.8) { t.flash = Math.max(t.flash, 0.18 + 0.12 * Math.sin(G.time * 30)); }
    if (ai.bossT <= 0) {
      ai.bossT = rand(6, 8);
      const n = 14, off = Math.random();
      for (let k = 0; k < n; k++) {
        const yaw = (k + off) / n * Math.PI * 2;
        const s = makeShell(t, t.x + Math.sin(yaw) * 2.2, t.z + Math.cos(yaw) * 2.2, 1.2, Math.sin(yaw) * 11, Math.cos(yaw) * 11, 14 * D().dmgMul, false, 0xff7a20, 1.1);
        s.life = 3.2;
      }
      rings.add(t.x, t.z, 4, 0xff7a20, 0.6);
      const a = audioPos(t.x, t.z); Sfx.boom(a.pan, a.vol * 0.8, 0.8);
    }
    if (!ai.escorts && t.hp < t.maxHp * 0.5) {
      ai.escorts = true;
      banner('', 'REINFORCEMENTS');
      for (let k = 0; k < (G.mode === 'coop' ? 3 : 2); k++) G.queue.unshift(k % 2 ? 'rapid' : 'scout');
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Players & input
// ---------------------------------------------------------------------------------------------
const keys = new Set();
const mouse = { x: innerWidth / 2, y: innerHeight / 2, ndc: new THREE.Vector2(), down: false, active: false };
const touch = { L: { id: null, ox: 0, oy: 0, x: 0, y: 0 }, R: { id: null, ox: 0, oy: 0, x: 0, y: 0 }, used: false };
const raycaster = new THREE.Raycaster();
const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1);
const aimPoint = new THREE.Vector3();

function makePlayer(id, scheme) {
  return { id, scheme, tank: null, respawnT: 0, kills: 0, deaths: 0, out: false };
}
function spawnPlayerTank(p, spot) {
  const A = G.arena;
  const s = spot || (p.id === 0 ? A.spawns.P : (G.mode === 'versus' ? A.spawns.V : A.spawns.Q)) || A.spawns.P;
  let { x, z } = s;
  // avoid spawning inside another tank
  for (let k = 0; k < 20 && G.tanks.some(t => t.alive && Math.hypot(t.x - x, t.z - z) < 2.2); k++) { const r = randomFreeTile(A, Math.random, q => Math.hypot(q.x - s.x, q.z - s.z) < 8); if (r) { x = r.x; z = r.z; } }
  const yaw = G.mode === 'versus' && p.id === 1 ? Math.PI : 0;
  const yawFace = Math.atan2(-x, -z);
  const col = PCOL[p.id];
  const t = spawnTank('player', G.mode === 'versus' ? 'p' + p.id : 'p', x, z, G.mode === 'versus' ? yaw : yawFace, {
    color: col.body, flag: col.flag, label: p.id ? '02' : '01', player: p, drop: true, shieldCharges: G.mode === 'versus' ? 2 : 3, invuln: 0,
  });
  t.turretYaw = yawFace;
  p.tank = t;
  return t;
}
function onPlayerDeath(p) {
  p.deaths++;
  if (G.mode === 'versus') { versusRoundEnd(p); return; }
  if (G.lives > 0) { G.lives--; p.respawnT = 2.8; }
  else { p.out = true; p.respawnT = 0; }
  if (G.players.every(q => q.out)) { G.endT = 2.6; G.endInfo = { win: false }; }
}

function readInputs(dt) {
  const k = (c) => keys.has(c) ? 1 : 0;
  for (const p of G.players) {
    const t = p.tank;
    if (!t || !t.alive) continue;
    const inp = t.in;
    inp.mx = inp.mz = 0; inp.turn = 0; inp.fire = false; inp.aimYaw = null;
    if (G.state !== 'playing' || G.trans || (G.vs && G.vs.state !== 'fight')) continue;
    if (p.scheme === 'solo') {
      inp.mx = (k('KeyD') || k('ArrowRight')) - (k('KeyA') || k('ArrowLeft'));
      inp.mz = (k('KeyS') || k('ArrowDown')) - (k('KeyW') || k('ArrowUp'));
      const qe = k('KeyQ') - k('KeyE');
      if (qe) { inp.turn = qe; mouse.active = false; }
      else if (mouse.active) {
        raycaster.setFromCamera(mouse.ndc, camera);
        if (raycaster.ray.intersectPlane(aimPlane, aimPoint)) inp.aimYaw = Math.atan2(aimPoint.x - t.x, aimPoint.z - t.z);
      }
      inp.fire = mouse.down;
      if (touch.L.id !== null) {
        const dx = touch.L.x - touch.L.ox, dy = touch.L.y - touch.L.oy, m = Math.hypot(dx, dy);
        if (m > 8) { const s = Math.min(1, m / 55); inp.mx = dx / m * s; inp.mz = dy / m * s; }
      }
      if (touch.R.id !== null) {
        const dx = touch.R.x - touch.R.ox, dy = touch.R.y - touch.R.oy, m = Math.hypot(dx, dy);
        if (m > 12) { inp.aimYaw = Math.atan2(dx, dy); if (m > 30 && Math.abs(angDiff(inp.aimYaw, t.turretYaw)) < 0.25) inp.fire = true; }
      }
    } else if (p.scheme === 'kb1') {
      inp.mx = k('KeyD') - k('KeyA'); inp.mz = k('KeyS') - k('KeyW');
      inp.turn = k('KeyQ') - k('KeyE');
      inp.fire = !!k('Space');
    } else if (p.scheme === 'kb2') {
      inp.mx = k('ArrowRight') - k('ArrowLeft'); inp.mz = k('ArrowDown') - k('ArrowUp');
      inp.turn = k('Comma') - k('Period');
      inp.fire = !!(k('Enter') || k('NumpadEnter'));
    }
  }
}

const GAME_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Slash', 'Comma', 'Period', 'Tab']);
addEventListener('keydown', (e) => {
  if (G.state === 'playing' && GAME_KEYS.has(e.code)) e.preventDefault();
  if (e.repeat) { if (G.state === 'playing' && GAME_KEYS.has(e.code)) return; }
  keys.add(e.code);
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (G.state === 'playing') pauseGame(); else if (G.state === 'paused') resumeGame();
    return;
  }
  if (G.state !== 'playing' || e.repeat) return;
  const solo = G.players.length === 1 && G.players[0].scheme === 'solo';
  if (solo && e.code === 'Space') useSpecial(G.players[0].tank);
  if (!solo) {
    if (e.code === 'ShiftLeft' || e.code === 'KeyR') useSpecial(G.players[0]?.tank);
    if (e.code === 'ShiftRight' || e.code === 'Slash' || e.code === 'Numpad0') useSpecial(G.players[1]?.tank);
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouse.down = false; if (G.state === 'playing') pauseGame(); });
canvas.addEventListener('mousemove', (e) => {
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true;
  mouse.ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
});
canvas.addEventListener('mousedown', (e) => {
  Sfx.init();
  if (G.state !== 'playing') return;
  mouse.active = true;
  mouse.ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  if (e.button === 0) mouse.down = true;
  if (e.button === 2 && G.players.length === 1) useSpecial(G.players[0].tank);
});
addEventListener('mouseup', (e) => { if (e.button === 0) mouse.down = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// touch sticks
const stickL = $('#stickL'), stickR = $('#stickR');
function stickHome() {
  const b = Math.max(16, parseInt(getComputedStyle(document.body).getPropertyValue('padding-bottom')) || 0);
  stickL.style.left = '100px'; stickL.style.top = (innerHeight - 110 - b) + 'px';
  stickR.style.left = (innerWidth - 100) + 'px'; stickR.style.top = (innerHeight - 110 - b) + 'px';
  stickL.firstChild.style.transform = stickR.firstChild.style.transform = '';
  stickL.classList.remove('active'); stickR.classList.remove('active');
}
stickHome(); addEventListener('resize', stickHome);
function onTouch(e) {
  if (G.state !== 'playing') return;
  e.preventDefault();
  Sfx.init();
  if (!touch.used) { touch.used = true; document.body.classList.add('touch'); $('#touch').classList.remove('hidden'); $('#crosshair').classList.add('hidden'); }
  for (const tc of e.changedTouches) {
    const x = tc.clientX, y = tc.clientY;
    if (e.type === 'touchstart') {
      const side = x < innerWidth / 2 ? touch.L : touch.R;
      if (side.id !== null) continue;
      side.id = tc.identifier; side.ox = side.x = x; side.oy = side.y = y;
      const el = side === touch.L ? stickL : stickR;
      el.style.left = x + 'px'; el.style.top = y + 'px'; el.classList.add('active');
    } else {
      for (const side of [touch.L, touch.R]) {
        if (side.id !== tc.identifier) continue;
        const el = side === touch.L ? stickL : stickR;
        if (e.type === 'touchmove') {
          side.x = x; side.y = y;
          let dx = x - side.ox, dy = y - side.oy; const m = Math.hypot(dx, dy);
          if (m > 50) { dx *= 50 / m; dy *= 50 / m; }
          el.firstChild.style.transform = `translate(${dx}px, ${dy}px)`;
        } else {
          side.id = null; el.classList.remove('active'); el.firstChild.style.transform = '';
          if (side === touch.L) { stickL.style.left = '100px'; } else { stickR.style.left = (innerWidth - 100) + 'px'; }
          stickHome();
        }
      }
    }
  }
}
for (const ev of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) canvas.addEventListener(ev, onTouch, { passive: false });
$('#t-shield').addEventListener('touchstart', (e) => { e.preventDefault(); if (G.players[0]) useSpecial(G.players[0].tank); }, { passive: false });
$('#t-shield').addEventListener('click', () => { if (G.players[0]) useSpecial(G.players[0].tank); });
document.addEventListener('gesturestart', (e) => e.preventDefault());

// ---------------------------------------------------------------------------------------------
// Audio helpers
// ---------------------------------------------------------------------------------------------
function audioPos(x, z) {
  _pv.set(x, 0.5, z).project(camera);
  const d = Math.hypot(x - cam.fx, z - cam.fz);
  return { pan: clamp(_pv.x, -1, 1) * 0.7, vol: clamp(1.15 - d / 40, 0.2, 1) };
}
function toggleMute() {
  Sfx.setMuted(!Sfx.muted);
  for (const b of [$('#btn-mute'), $('#menu-mute')]) b.textContent = Sfx.muted ? '🔇' : '🔊';
}
for (const b of [$('#btn-mute'), $('#menu-mute')]) { b.textContent = Sfx.muted ? '🔇' : '🔊'; b.addEventListener('click', (e) => { Sfx.init(); toggleMute(); e.currentTarget.blur(); }); }

// ---------------------------------------------------------------------------------------------
// Camera
// ---------------------------------------------------------------------------------------------
const cam = { fx: 0, fz: 0, dist: 30, ang: 0 };
function updateCamera(dt, rdt) {
  if (G.debugCam) { camera.position.copy(G.debugCam.pos); camera.lookAt(G.debugCam.look); return; }
  const asp = camera.aspect;
  const aspK = asp < 1 ? Math.max(1.12, Math.pow(0.95 / asp, 0.85)) : asp < 1.4 ? 1 + (1.4 - asp) * 0.3 : 1;
  if (G.mode === 'attract' || !G.players.length) {
    cam.ang += rdt * 0.06;
    const R = 34 * aspK;
    camera.position.set(Math.sin(cam.ang) * R, 26 * aspK, Math.cos(cam.ang) * R);
    camera.lookAt(0, 0, 0);
    cam.fx = 0; cam.fz = 0;
    return;
  }
  const pts = [];
  for (const p of G.players) { const t = p.tank; if (t && (t.alive || t.deadT < 2.5)) pts.push(t); }
  let fx = cam.fx, fz = cam.fz, spread = 0;
  if (pts.length) {
    fx = 0; fz = 0;
    for (const t of pts) { fx += t.x; fz += t.z; }
    fx /= pts.length; fz /= pts.length;
    if (pts.length > 1) spread = Math.max(Math.abs(pts[0].x - pts[1].x) / Math.max(asp, 0.6), Math.abs(pts[0].z - pts[1].z) * 1.2);
    if (pts.length === 1 && G.players[0].scheme === 'solo') {
      const t = pts[0];
      if (mouse.active && !touch.used) { fx += clamp((aimPoint.x - t.x) * 0.22, -4, 4); fz += clamp((aimPoint.z - t.z) * 0.22, -3, 3); }
      else { fx += Math.sin(t.turretYaw) * 2.5; fz += Math.cos(t.turretYaw) * 2.5; }
    }
  }
  if (pts.length > 1) fz += 2.5;
  const b = G.arena.bounds;
  fx = clamp(fx, b.minX + 6, b.maxX - 6); fz = clamp(fz, b.minZ + 4, b.maxZ + (pts.length > 1 ? 1.5 : -1));
  const k = 1 - Math.exp(-rdt * 4.5);
  cam.fx = lerp(cam.fx, fx, k); cam.fz = lerp(cam.fz, fz, k);
  const want = clamp(25 + spread * 0.7, 25, 46) * aspK;
  cam.dist = lerp(cam.dist, want, 1 - Math.exp(-rdt * 2.5));
  const sh = G.shake * G.shake;
  const ox = (Math.random() - 0.5) * sh * 1.6, oz = (Math.random() - 0.5) * sh * 1.6;
  camera.position.set(cam.fx + ox, cam.dist * 0.84, cam.fz + cam.dist * 0.56 + oz);
  camera.lookAt(cam.fx + ox * 0.5, 0, cam.fz + oz * 0.5);
  G.shake = Math.max(0, G.shake - rdt * 1.8);
}

// ---------------------------------------------------------------------------------------------
// Ambient particles
// ---------------------------------------------------------------------------------------------
let ambT = 0;
function ambient(dt) {
  const th = G.arena.def.theme;
  ambT += dt;
  const cx = cam.fx, cz = cam.fz;
  if (th === 'snow') {
    for (let i = 0; i < dt * 55; i++) fxSmoke.spawn({ x: cx + rand(-30, 30), y: rand(2, 9), z: cz + rand(-22, 26), vx: rand(0.6, 1.6), vy: rand(-2.2, -1.5), vz: rand(-0.3, 0.3), life: 5, size: rand(0.1, 0.18), color: [1, 1, 1], alpha: 0.85, drag: 1, fadeIn: 0.1 });
  } else if (th === 'desert') {
    for (let i = 0; i < dt * 14; i++) fxSmoke.spawn({ x: cx + rand(-30, 30), y: rand(0.3, 4), z: cz + rand(-22, 26), vx: rand(1.5, 3), vy: rand(-0.1, 0.2), vz: rand(-0.5, 0.5), life: 5, size: rand(0.6, 1.4), size1: 2.4, color: [0.92, 0.8, 0.6], alpha: 0.12, drag: 1, fadeIn: 0.3 });
  } else {
    for (let i = 0; i < dt * 18; i++) {
      const c = Math.random() < 0.5 ? [0.2, 0.9, 1] : [1, 0.25, 0.7];
      fxAdd.spawn({ x: cx + rand(-30, 30), y: rand(0, 2), z: cz + rand(-22, 26), vx: rand(-0.3, 0.3), vy: rand(0.5, 1.4), vz: rand(-0.3, 0.3), life: 4, size: rand(0.08, 0.16), color: c, alpha: 0.9, drag: 1, fadeIn: 0.2 });
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Campaign
// ---------------------------------------------------------------------------------------------
function startWave(n) {
  G.wave = n;
  const W = WAVES[n];
  const list = [];
  const mul = G.mode === 'coop' ? 1.5 : 1;
  for (const [kind, c] of Object.entries(W.list)) {
    const cnt = kind === 'boss' ? c : Math.ceil(c * mul);
    for (let i = 0; i < cnt; i++) list.push(kind);
  }
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  if (W.boss) { list.splice(list.indexOf('boss'), 1); list.unshift('boss'); }
  G.queue = list; G.waveTotal = list.length;
  G.waveState = 'fight'; G.spawnT = 1.4; G.waveDamage = 0;
  banner(W.boss ? 'Boss Wave' : `Wave ${n + 1}`, W.boss ? 'The Behemoth approaches' : MAPS[W.map].name);
  Sfx.horn();
}
function maxAlive() { return 3 + Math.floor(G.wave / 3) + (G.mode === 'coop' ? 1 : 0); }
function spawnEnemy(kind) {
  const A = G.arena;
  let spots = A.spawns.E.slice();
  if (kind === 'boss') {
    // widest open tile in the enemy half
    let best = null, bs = -1;
    for (let j = 2; j < A.H / 2; j++) for (let i = 2; i < A.W - 2; i++) {
      let ok = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (!A.cell(i + di, j + dj)) ok++;
      const w = A.toWorld(i, j);
      const sc = ok * 10 - Math.abs(w.x) * 0.3;
      if (sc > bs) { bs = sc; best = w; }
    }
    spots = [best];
  }
  const px = G.players.map(p => p.tank).filter(t => t && t.alive);
  spots.sort((a, b) => score(b) - score(a));
  function score(s) {
    let m = 99; for (const t of px) m = Math.min(m, Math.hypot(t.x - s.x, t.z - s.z));
    const crowd = G.tanks.some(t => t.alive && Math.hypot(t.x - s.x, t.z - s.z) < 2.5) ? -100 : 0;
    return Math.min(m, 22) + crowd + Math.random() * 6;
  }
  const s = spots[0];
  if (kind !== 'boss' && G.tanks.some(t => t.alive && Math.hypot(t.x - s.x, t.z - s.z) < 2.5)) return false;
  const tgt = px[0] || { x: 0, z: 0 };
  const yaw = Math.atan2(tgt.x - s.x, tgt.z - s.z);
  const t = spawnTank(kind, 'e', s.x, s.z, yaw, { ai: true, drop: true, label: kind === 'boss' ? 'X' : '' });
  if (kind === 'boss') { G.boss = t; $('#boss-bar').classList.remove('hidden'); }
  return true;
}
function updateCampaign(dt) {
  // respawns
  for (const p of G.players) {
    if (p.respawnT > 0) { p.respawnT -= dt; if (p.respawnT <= 0) { const old = p.tank; spawnPlayerTank(p); p.tank.invuln = 2.5; p.tank.shieldCharges = Math.max(1, old ? old.shieldCharges : 1); } }
  }
  if (G.endT >= 0) {
    G.endT -= dt;
    if (G.endT < 0) endGame(G.endInfo);
    return;
  }
  if (G.trans) { updateTransition(dt); return; }
  if (G.waveState === 'fight') {
    G.spawnT -= dt;
    const alive = G.tanks.filter(t => t.team === 'e' && t.alive).length;
    if (G.queue.length && alive < maxAlive() && G.spawnT <= 0) {
      if (spawnEnemy(G.queue[0])) G.queue.shift();
      G.spawnT = rand(1.2, 2.0);
    }
    G.pickupT -= dt;
    if (G.pickupT <= 0) {
      G.pickupT = rand(12, 18);
      if (G.pickups.length < 2) { const p = randomFreeTile(G.arena, Math.random, q => G.players.some(pl => pl.tank && Math.hypot(pl.tank.x - q.x, pl.tank.z - q.z) < 16)); if (p) spawnPickup(p.x, p.z); }
    }
    if (!G.queue.length && alive === 0) waveCleared();
  } else if (G.waveState === 'clear') {
    G.waveT -= dt;
    if (G.waveT <= 0) {
      const next = G.wave + 1;
      if (next >= WAVES.length) { G.endInfo = { win: true }; G.endT = 0.01; return; }
      if (WAVES[next].map !== WAVES[G.wave].map) G.trans = { t: 0, next, swapped: false };
      else startWave(next);
    }
  }
}
function waveCleared() {
  G.waveState = 'clear'; G.waveT = 3.2;
  const bonus = Math.round((250 + 150 * G.wave) * D().scoreMul);
  const flawless = G.waveDamage === 0 ? Math.round(400 * D().scoreMul) : 0;
  G.score += bonus + flawless;
  banner(WAVES[G.wave].boss ? 'Behemoth Down' : 'Wave Clear', `+${bonus}` + (flawless ? `  ·  Flawless +${flawless}` : ''));
  Sfx.fanfare(true);
  for (const p of G.players) {
    const t = p.tank;
    if (t && t.alive) { t.hp = Math.min(t.maxHp, t.hp + 30); t.shieldCharges = Math.min(3, t.shieldCharges + 1); }
  }
  $('#boss-bar').classList.add('hidden');
}
function updateTransition(dt) {
  const tr = G.trans;
  tr.t += dt;
  if (tr.t > 0.05 && !tr.faded) { tr.faded = true; $('#fade').classList.add('on'); }
  if (tr.t > 0.6 && !tr.swapped) {
    tr.swapped = true;
    const keep = G.players.map(p => p.tank && p.tank.alive ? { hp: p.tank.hp, sc: p.tank.shieldCharges, pow: { ...p.tank.pow } } : null);
    clearEntities();
    loadMap(WAVES[tr.next].map);
    G.players.forEach((p, i) => {
      if (p.out) return;
      spawnPlayerTank(p);
      if (keep[i]) { p.tank.hp = keep[i].hp; p.tank.shieldCharges = keep[i].sc; }
      p.respawnT = 0;
    });
    cam.fx = G.players[0].tank ? G.players[0].tank.x : 0; cam.fz = G.players[0].tank ? G.players[0].tank.z : 0;
    $('#sector .n').textContent = MAPS[WAVES[tr.next].map].name;
    $('#sector .k').textContent = `SECTOR ${WAVES[tr.next].map + 1}`;
    $('#sector').classList.add('on');
  }
  if (tr.t > 2.2 && !tr.revealed) { tr.revealed = true; $('#fade').classList.remove('on'); $('#sector').classList.remove('on'); }
  if (tr.t > 2.6) { G.trans = null; startWave(tr.next); }
}
function addKill(t, p) {
  if (G.time - G.lastKillT < 4) G.combo = Math.min(8, G.combo + 1); else G.combo = 1;
  G.lastKillT = G.time;
  const pts = Math.round(t.st.score * G.combo * D().scoreMul);
  G.score += pts; p.kills++; G.kills++;
  popup(t.x, t.z, `+${pts}` + (G.combo > 1 ? ` ×${G.combo}` : ''), G.combo > 1 ? '#ffb43a' : '#fff', 16 + Math.min(G.combo, 6) * 2);
}

// ---------------------------------------------------------------------------------------------
// Versus
// ---------------------------------------------------------------------------------------------
function versusStartRound() {
  const vs = G.vs;
  const mapIdx = vs.round % MAPS.length;
  clearEntities();
  if (G.mapIndex !== mapIdx) loadMap(mapIdx); else clearFx();
  for (const p of G.players) { p.respawnT = 0; spawnPlayerTank(p); }
  vs.state = 'intro'; vs.t = 1.8;
  G.pickupT = 5;
  banner(`Round ${vs.round + 1}`, MAPS[mapIdx].name);
  Sfx.horn();
  updateVsScore();
}
function versusRoundEnd(loser) {
  const vs = G.vs;
  if (vs.state !== 'fight') return;
  const winner = G.players[1 - loser.id];
  vs.wins[winner.id]++;
  vs.state = 'over'; vs.t = 3;
  const done = vs.wins[winner.id] >= 3;
  banner(`${PCOL[winner.id].name === 'P1' ? 'Player 1' : 'Player 2'} ${done ? 'Wins!' : 'Scores'}`, `${vs.wins[0]} – ${vs.wins[1]}`);
  if (done) { vs.done = winner.id; Sfx.fanfare(true); }
  updateVsScore();
}
function updateVersus(dt) {
  const vs = G.vs;
  if (G.trans) return;
  vs.t -= dt;
  if (vs.state === 'intro' && vs.t <= 0) { vs.state = 'fight'; banner('Fight!', ''); }
  if (vs.state === 'fight') {
    G.pickupT -= dt;
    if (G.pickupT <= 0) {
      G.pickupT = rand(6, 9);
      if (G.pickups.length < 2) { const p = randomFreeTile(G.arena, Math.random, q => Math.abs(q.x) < 16 && Math.abs(q.z) < 12); if (p) spawnPickup(p.x, p.z); }
    }
  }
  if (vs.state === 'over' && vs.t <= 0) {
    if (vs.done !== undefined) { endGame({ versus: true, winner: vs.done }); return; }
    vs.round++;
    vs.state = 'fade'; vs.t = 0.6;
    $('#fade').classList.add('on');
  }
  if (vs.state === 'fade' && vs.t <= 0) {
    versusStartRound();
    setTimeout(() => $('#fade').classList.remove('on'), 60);
  }
}
function updateVsScore() {
  const el = $('#vs-score'), vs = G.vs;
  const pip = (n, c) => `<div class="pips" style="color:${c}">${[0, 1, 2].map(i => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div>`;
  el.innerHTML = `<span style="color:${PCOL[0].css}">P1</span>${pip(vs.wins[0], PCOL[0].css)}<span style="opacity:.6">vs</span>${pip(vs.wins[1], PCOL[1].css)}<span style="color:${PCOL[1].css}">P2</span>`;
}

// ---------------------------------------------------------------------------------------------
// Attract mode (menu background)
// ---------------------------------------------------------------------------------------------
function startAttract() {
  G.mode = 'attract'; G.players = []; G.vs = null; G.trans = null; G.boss = null; G.endT = -1;
  Sfx.enabled = false; Sfx.stopEngines();
  clearEntities();
  loadMap(Math.floor(Math.random() * MAPS.length));
  const A = G.arena;
  const blue = [['standard', A.spawns.P], ['scout', A.spawns.Q], ['heavy', null]];
  for (const [kind, s] of blue) { const p = s || randomFreeTile(A, Math.random, q => q.z > 8); spawnTank(kind, 'a', p.x, p.z, Math.PI, { ai: true, color: PCOL[0].body, flag: PCOL[0].flag }); }
  for (const kind of ['standard', 'rapid', 'scout']) { const p = A.spawns.E[Math.floor(Math.random() * A.spawns.E.length)]; const q = randomFreeTile(A, Math.random, r => Math.hypot(r.x - p.x, r.z - p.z) < 6) || p; spawnTank(kind, 'e', q.x, q.z, 0, { ai: true }); }
  G.attractT = 0;
}
function updateAttract(dt) {
  G.attractT += dt;
  for (const t of G.tanks) {
    if (t.remove || (!t.alive && t.deadT > 3 && !t.respawned)) {
      if (!t.respawned) {
        t.respawned = true;
        const A = G.arena;
        const p = t.team === 'a' ? (randomFreeTile(A, Math.random, q => q.z > 6) || A.spawns.P) : A.spawns.E[Math.floor(Math.random() * A.spawns.E.length)];
        const kinds = ['standard', 'scout', 'rapid', 'heavy'];
        spawnTank(kinds[Math.floor(Math.random() * 4)], t.team, p.x, p.z, 0, { ai: true, drop: true, color: t.team === 'a' ? PCOL[0].body : undefined, flag: t.team === 'a' ? PCOL[0].flag : undefined });
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Game flow
// ---------------------------------------------------------------------------------------------
function startGame(mode) {
  Sfx.init(); Sfx.enabled = true;
  G.mode = mode; G.state = 'playing';
  G.score = 0; G.combo = 1; G.lastKillT = -99; G.kills = 0; G.shotsFired = 0; G.shotsHit = 0; G.time = 0; G.startTime = performance.now();
  G.endT = -1; G.endInfo = null; G.trans = null; G.boss = null; G.slowT = 0; G.vs = null; G.pickupT = 12;
  keys.clear(); mouse.down = false;
  clearEntities();
  if (mode === 'campaign') G.players = [makePlayer(0, 'solo')];
  else G.players = [makePlayer(0, 'kb1'), makePlayer(1, 'kb2')];
  G.lives = mode === 'campaign' ? 2 : mode === 'coop' ? 3 : 0;
  $('#menu').classList.add('hidden'); $('#results').classList.add('hidden'); $('#pause').classList.add('hidden');
  $('#hud').classList.remove('hidden');
  $('#p2card').classList.toggle('hidden', G.players.length < 2);
  $('#vs-score').classList.toggle('hidden', mode !== 'versus');
  $('#wave-box').classList.toggle('hidden', mode === 'versus');
  $('#score-box').classList.toggle('hidden', mode === 'versus');
  $('#boss-bar').classList.add('hidden');
  const soloDesktop = mode === 'campaign' && !isTouch;
  $('#crosshair').classList.toggle('hidden', !soloDesktop);
  $('#touch').classList.toggle('hidden', !(mode === 'campaign' && (isTouch || touch.used)));
  document.body.classList.add('playing');
  stickHome();
  if (mode === 'versus') {
    G.vs = { round: 0, wins: [0, 0], state: 'intro', t: 2 };
    G.mapIndex = -1;
    versusStartRound();
  } else {
    loadMap(WAVES[0].map);
    for (const p of G.players) spawnPlayerTank(p);
    startWave(0);
  }
  cam.fx = G.players[0].tank.x; cam.fz = G.players[0].tank.z; cam.dist = 30;
  canvas.focus();
}
function pauseGame() {
  if (G.state !== 'playing') return;
  G.state = 'paused'; Sfx.stopEngines(); mouse.down = false;
  $('#pause').classList.remove('hidden');
  document.body.classList.remove('playing');
}
function resumeGame() {
  if (G.state !== 'paused') return;
  G.state = 'playing'; keys.clear();
  $('#pause').classList.add('hidden');
  document.body.classList.add('playing');
  canvas.focus();
}
function toMenu() {
  G.state = 'menu';
  $('#pause').classList.add('hidden'); $('#results').classList.add('hidden'); $('#hud').classList.add('hidden');
  $('#crosshair').classList.add('hidden'); $('#touch').classList.add('hidden');
  $('#fade').classList.remove('on'); $('#sector').classList.remove('on');
  $('#menu').classList.remove('hidden');
  document.body.classList.remove('playing');
  updateBestLabel();
  startAttract();
}
function endGame(info) {
  G.state = 'results';
  Sfx.stopEngines();
  document.body.classList.remove('playing');
  $('#crosshair').classList.add('hidden'); $('#touch').classList.add('hidden');
  const secs = Math.round((performance.now() - G.startTime) / 1000);
  const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const stat = (label, val) => `<div class="stat"><span class="lbl">${label}</span><b>${val}</b></div>`;
  let html = '', newBest = false;
  if (info.versus) {
    $('#res-kicker').textContent = 'Versus duel';
    $('#res-title').textContent = `Player ${info.winner + 1} wins`;
    $('#res-title').style.color = PCOL[info.winner].css;
    $('#res-sub').textContent = `Final score ${G.vs.wins[0]} – ${G.vs.wins[1]} · ${G.vs.round + 1} rounds`;
    html = stat('P1 rounds', G.vs.wins[0]) + stat('P2 rounds', G.vs.wins[1]) + stat('Time', time);
    Sfx.fanfare(true);
  } else {
    const waves = info.win ? WAVES.length : G.wave;
    if (info.win) { const lifeBonus = Math.round(G.lives * 1000 * D().scoreMul); G.score += lifeBonus; }
    $('#res-kicker').textContent = (G.mode === 'coop' ? 'Co-op campaign' : 'Campaign') + ' · ' + D().name;
    $('#res-title').textContent = info.win ? 'Victory' : 'Defeated';
    $('#res-title').style.color = info.win ? '#ffb43a' : '#ff5a48';
    $('#res-sub').textContent = info.win ? 'All three sectors secured and the Behemoth destroyed.' : `Fell in wave ${G.wave + 1} — ${MAPS[WAVES[G.wave].map].name}`;
    const acc = G.shotsFired ? Math.round(G.shotsHit / G.shotsFired * 100) : 0;
    html = stat('Score', G.score.toLocaleString()) + stat('Waves cleared', `${waves}/${WAVES.length}`) + stat('Kills', G.kills) + stat('Accuracy', acc + '%') + stat('Time', time);
    if (G.mode === 'campaign') newBest = saveBest(GAME_ID, G.score, true);
    if (!info.win) Sfx.fanfare(false);
  }
  $('#res-stats').innerHTML = html;
  $('#res-newbest').innerHTML = newBest ? '<span class="newbest">NEW BEST</span>' : '';
  $('#results').classList.remove('hidden');
}

// ---------------------------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------------------------
const hudCache = {};
function setHTML(el, key, html) { if (hudCache[key] !== html) { hudCache[key] = html; el.innerHTML = html; } }
function setText(el, key, txt) { if (hudCache[key] !== txt) { hudCache[key] = txt; el.textContent = txt; } }
const POW_COL = { rapid: '#ffd23a', ap: '#ff4a3a', speed: '#3ad8ff' };
const POW_SHORT = { rapid: 'RAPID', ap: 'AP', speed: 'SPEED' };
function updateHUD() {
  if (G.mode === 'attract') return;
  setText($('#score'), 'score', G.score.toLocaleString());
  const comboLeft = 4 - (G.time - G.lastKillT);
  setHTML($('#combo'), 'combo', G.combo > 1 && comboLeft > 0 ? `COMBO ×${G.combo}<i style="transform:scaleX(${(comboLeft / 4).toFixed(2)})"></i>` : '');
  if (G.mode !== 'versus') {
    setText($('#wave-label'), 'wave', `WAVE ${G.wave + 1}/${WAVES.length}`);
    const left = G.queue.length + G.tanks.filter(t => t.team === 'e' && t.alive).length;
    setText($('#enemies-left'), 'left', G.waveState === 'fight' ? `${left} hostile${left === 1 ? '' : 's'} remaining` : MAPS[G.mapIndex].name);
  }
  for (const p of G.players) {
    const card = p.id ? $('#p2card') : $('#p1card');
    const t = p.tank;
    const hp = t ? Math.max(0, t.hp / t.maxHp) : 0;
    const rl = t ? clamp(1 - t.reloadT / t.reloadMax, 0, 1) : 0;
    const lives = G.mode === 'versus' ? '' : (G.players.length > 1 ? `♥ ${G.lives}` : '♥'.repeat(G.lives + (t && t.alive ? 1 : 0)) || '—');
    const shields = t ? '◆'.repeat(t.shieldCharges) + '◇'.repeat(Math.max(0, 3 - t.shieldCharges)) : '';
    const pows = t ? Object.entries(t.pow).filter(([, v]) => v > 0).map(([k, v]) => `<span class="pow" style="background:${POW_COL[k]}">${POW_SHORT[k]} ${Math.ceil(v)}</span>`).join('') : '';
    const status = !t || !t.alive ? (p.out ? 'DESTROYED' : p.respawnT > 0 ? `REDEPLOY ${Math.ceil(p.respawnT)}` : '') : (t.shield > 0 ? 'SHIELD UP' : '');
    const html = `<div class="top"><span style="color:${PCOL[p.id].css}">${G.players.length > 1 ? 'PLAYER ' + (p.id + 1) : 'COMMANDER'}</span><span class="lives">${lives}</span></div>
      <div class="meter hp${hp < 0.3 ? ' low' : ''}"><i style="transform:scaleX(${hp.toFixed(3)})"></i></div>
      <div class="meter rl"><i style="transform:scaleX(${rl.toFixed(2)})"></i></div>
      <div class="sub"><span class="shield-pips" title="Shield charges">${shields}</span><span class="pows">${pows || `<span style="opacity:.7">${status}</span>`}</span></div>`;
    setHTML(card, 'card' + p.id, html);
  }
  if (G.boss) {
    const f = Math.max(0, G.boss.hp / G.boss.maxHp);
    const i = $('#boss-bar i'); const v = `scaleX(${f.toFixed(3)})`; if (i.style.transform !== v) i.style.transform = v;
    if (!G.boss.alive) G.boss = null;
  }
  // crosshair
  if (G.players[0] && G.players[0].scheme === 'solo') {
    const ch = $('#crosshair'), t = G.players[0].tank;
    ch.style.transform = `translate(${mouse.x}px, ${mouse.y}px)`;
    const p = t ? clamp(1 - t.reloadT / t.reloadMax, 0, 1) : 1;
    ch.style.setProperty('--p', p.toFixed(2));
  }
}
function updateBars() {
  for (const t of G.tanks) {
    const b = t.bar;
    if (!t.alive || G.mode === 'attract' || t.spawnT > 0) { if (b.vis !== false) { b.el.style.display = 'none'; b.vis = false; } continue; }
    const hp = t.hp / t.maxHp;
    const show = t.player || hp < 0.999 || t.kind === 'boss';
    if (!show) { if (b.vis !== false) { b.el.style.display = 'none'; b.vis = false; } continue; }
    const p = project(t.x, 2.3 * t.m.P.scale + 0.3, t.z);
    if (b.vis !== true) { b.el.style.display = 'block'; b.vis = true; }
    b.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    if (Math.abs(b.last - hp) > 0.001) { b.last = hp; b.fill.style.transform = `scaleX(${Math.max(0, hp).toFixed(3)})`; }
  }
}
function updateBestLabel() {
  const b = getBest();
  $('#best-label').textContent = b !== undefined ? `Best ${Number(b).toLocaleString()} pts` : '';
}

// ---------------------------------------------------------------------------------------------
// Menu wiring
// ---------------------------------------------------------------------------------------------
document.querySelectorAll('.mode').forEach(b => {
  if (isTouch && b.dataset.mode !== 'campaign') { b.disabled = true; $('#touch-note').classList.remove('hidden'); }
  b.addEventListener('click', () => { Sfx.init(); Sfx.enabled = true; Sfx.click(); startGame(b.dataset.mode); });
});
function setDiff(d) {
  G.diff = d;
  document.querySelectorAll('#diff button').forEach(b => b.classList.toggle('on', +b.dataset.d === d));
  try { localStorage.setItem('tank-arena-diff', d); } catch {}
}
document.querySelectorAll('#diff button').forEach(b => b.addEventListener('click', () => { Sfx.init(); setDiff(+b.dataset.d); Sfx.enabled = true; Sfx.click(); Sfx.enabled = false; }));
setDiff(G.diff);
$('#btn-pause').addEventListener('click', () => pauseGame());
$('#btn-resume').addEventListener('click', () => resumeGame());
$('#btn-restart').addEventListener('click', () => startGame(G.mode));
$('#btn-quit').addEventListener('click', () => toMenu());
$('#btn-again').addEventListener('click', () => startGame(G.mode));
$('#btn-menu').addEventListener('click', () => toMenu());
if (!isTouch) $('#controls').open = true;
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (G.state === 'playing') pauseGame(); Sfx.stopEngines(); } });

// ---------------------------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------------------------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden) { last = now; return; }
  const rdt = Math.min(0.05, (now - last) / 1000); last = now;
  const running = G.state === 'playing' || G.state === 'menu' || G.state === 'results';
  if (G.slowT > 0) { G.slowT -= rdt; G.timeScale = 0.3; } else G.timeScale = 1;
  const dt = running ? rdt * G.timeScale : 0;
  if (dt > 0) for (let k = 0; k < (G.simSpeed || 1); k++) step(dt);
  updateCamera(dt, running ? rdt : 0);
  updateBars();
  if (G.state === 'playing') updateHUD();
  if (composer) composer.render(); else renderer.render(scene, camera);
}
function step(dt) {
  G.time += dt;
  readInputs(dt);
  for (const t of G.tanks) if (t.ai && t.alive) updateAI(t, dt);
  for (const t of G.tanks) updateTank(t, dt);
  collideTanks();
  for (const t of G.tanks) if (t.alive && t.spawnT <= 0) place(t);
  updateShells(dt);
  updatePickups(dt);
  for (const p of G.pending) p.t -= dt;
  const due = G.pending.filter(p => p.t <= 0); G.pending = G.pending.filter(p => p.t > 0);
  for (const p of due) p.fn();
  if (G.mode === 'attract') updateAttract(dt);
  else if (G.state === 'playing') { if (G.mode === 'versus') updateVersus(dt); else updateCampaign(dt); }
  for (const t of [...G.tanks]) if (t.remove) removeTank(t);
  // engine audio
  if (G.state === 'playing') for (const p of G.players) {
    const t = p.tank;
    const sp = t && t.alive ? Math.abs(t.speed) / t.st.speed : 0;
    Sfx.engine(p.id, t && t.alive ? clamp(sp + Math.abs(t.yawRate) * 0.1, 0, 1) : -0.6, t ? audioPos(t.x, t.z).pan : 0);
  }
  ambient(dt);
  fxAdd.update(dt); fxSmoke.update(dt); scorches.update(dt); prints.update(dt); rings.update(dt); flashes.update(dt);
  debris.update(dt, (x, z) => G.arena.solidAt(x, z));
}

// Testing hook (harmless in production)
window.__TA = { spawnPlayerTank, startWave, G, step, renderer, composer, scene, mouse, newAI, keys, spawnTank, clearEntities, THREE, startGame, toMenu, spawnPickup, spawnEnemy, camera, cam, endGame, useSpecial, killTank, MAPS, loadMap };

updateBestLabel();
startAttract();
requestAnimationFrame(frame);
