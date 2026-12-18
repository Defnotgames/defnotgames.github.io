// Neon Drift — main: renderer, game flow, input, cameras, HUD wiring.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TRACKS } from './track-data.js';
import { TrackData, wrapAngle } from './trackdata.js';
import { buildWorld, THEMES, makeEnvironment } from './world.js';
import { createCarMesh, syncCarMesh, CAR_COLORS } from './car.js';
import { Car, AIDriver, DIFFICULTY, stepCar, collideCars, respawn } from './sim.js';
import { FX } from './fx.js';
import { HUD, fmtTime, ordinal } from './hud.js';
import { Audio } from './audio.js';
import { setMaxAnisotropy } from './textures.js';

const GAME_ID = 'neon-drift';
const params = new URLSearchParams(location.search);
const AUTOPILOT = params.has('autopilot');
let TIMESCALE = Math.max(1, Math.min(8, +params.get('timescale') || 1));
const TRIAL_LAPS = +params.get('triallaps') || 5;
const RACE_LAPS = +params.get('laps') || 3;
const isTouch = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window;
const $ = (s) => document.querySelector(s);

// ------------------------------------------------------------------ storage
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
const STORE_KEY = 'neon-drift-v1';
let store = { bestLap: {}, bestRace: {}, settings: { mode: 'race', track: 0, diff: 1, c1: 0, c2: 1 } };
try { const s = JSON.parse(localStorage.getItem(STORE_KEY)); if (s) store = { ...store, ...s, settings: { ...store.settings, ...(s.settings || {}) } }; } catch {}
const persist = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch {} };
function loadGhost(trackId) { try { return JSON.parse(localStorage.getItem('neon-drift-ghost-' + trackId)); } catch { return null; } }
function saveGhost(trackId, g) {
  try {
    const r = (a) => a.map((v) => Math.round(v * 100) / 100);
    localStorage.setItem('neon-drift-ghost-' + trackId, JSON.stringify({ t: g.t, x: r(g.x), y: r(g.y), z: r(g.z), h: r(g.h), p: r(g.p) }));
  } catch {}
}

// ------------------------------------------------------------------ renderer
let renderer;
try {
  const cv = $('#c');
  const gl = cv.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('no webgl2');
  renderer = new THREE.WebGLRenderer({ canvas: cv, context: gl, antialias: false });
} catch (e) {
  $('#loading').classList.add('hidden');
  $('#nogl').classList.remove('hidden');
  throw e;
}
const PR = Math.min(window.devicePixelRatio || 1, 1.5);
renderer.setPixelRatio(PR);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.autoClear = true;
setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());
if (isTouch) document.body.classList.add('touch');

const scene = new THREE.Scene();
const hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.castShadow = true;
const SH = isTouch ? 1024 : 2048;
sun.shadow.mapSize.set(SH, SH);
sun.shadow.camera.left = -48; sun.shadow.camera.right = 48;
sun.shadow.camera.top = 48; sun.shadow.camera.bottom = -48;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 400;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
sun.shadow.radius = 2.5;
scene.add(sun, sun.target);
const sunOffset = new THREE.Vector3(60, 120, 60);
const fx = new FX(scene);
const audio = new Audio();

// headlight spot that follows each player's car during its own render
const headSpot = new THREE.SpotLight(0xdff0ff, 60, 60, 0.5, 0.6, 1.3);
scene.add(headSpot, headSpot.target);

// ------------------------------------------------------------------ views (one per human)
const MSAA = isTouch ? 0 : 4;
function makeView(i) {
  const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 6000);
  const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: MSAA });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.55, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  return { i, camera, composer, bloom, rect: { x: 0, y: 0, w: 1, h: 1 }, cam: new ChaseCam(camera), hud: null, car: null };
}

class ChaseCam {
  constructor(camera) {
    this.camera = camera;
    this.h = 0; this.y = 0; this.fov = 62; this.shake = 0; this.near = false; this.dist = 7.4;
    this.pos = new THREE.Vector3(); this.look = new THREE.Vector3();
  }
  snap(car) { this.h = car.h; this.y = car.y; this.update(car, 1, true); }
  update(car, dt, snap = false) {
    const spd = Math.hypot(car.vx, car.vz);
    let th = car.h;
    if (spd > 4) th = car.h + wrapAngle(Math.atan2(car.vx, car.vz) - car.h) * 0.45;
    const k = snap ? 1 : 1 - Math.exp(-dt * 6);
    this.h += wrapAngle(th - this.h) * k;
    this.y += (car.y - this.y) * (snap ? 1 : 1 - Math.exp(-dt * 8));
    const sr = Math.min(1, Math.max(0, car.vF) / 75);
    const portrait = this.camera.aspect < 1 ? 1 : 0;
    const targetDist = (this.near ? 5.2 : 7.0) + sr * 1.4 + (car.boosting ? 0.8 : 0) + portrait * 2.6;
    this.dist += (targetDist - this.dist) * (snap ? 1 : 1 - Math.exp(-dt * 3));
    const hgt = (this.near ? 1.75 : 2.55) + portrait * 0.9;
    const fx = Math.sin(this.h), fz = Math.cos(this.h);
    this.pos.set(car.x - fx * this.dist, this.y + hgt, car.z - fz * this.dist);
    this.look.set(car.x + fx * 6, this.y + 1.0, car.z + fz * 6);
    const cam = this.camera;
    cam.position.copy(this.pos);
    if (this.shake > 0) {
      const s = this.shake;
      cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s * 0.6; cam.position.z += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 2.2);
    }
    cam.lookAt(this.look);
    cam.rotateZ(car.bank * 0.35);
    const tf = 60 + sr * 16 + (car.boosting ? 9 : 0);
    this.fov += (tf - this.fov) * (snap ? 1 : 1 - Math.exp(-dt * 4));
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }
}

const views = [makeView(0), makeView(1)];
let activeViews = 1;

function layout() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h);
  if (activeViews === 1) {
    views[0].rect = { x: 0, y: 0, w, h, top: 0 };
  } else {
    const hh = Math.floor(h / 2);
    views[0].rect = { x: 0, y: h - hh, w, h: hh, top: 0 };
    views[1].rect = { x: 0, y: 0, w, h: h - hh, top: hh };
  }
  for (let i = 0; i < activeViews; i++) {
    const v = views[i], r = v.rect;
    v.composer.setPixelRatio(PR);
    v.composer.setSize(r.w, r.h);
    v.camera.aspect = r.w / r.h;
    v.camera.updateProjectionMatrix();
    if (v.hud) {
      v.hud.setRect(r.x, r.top, r.w, r.h, activeViews > 1 || r.w < 700);
      v.hud.el.classList.toggle('split2', activeViews > 1);
    }
  }
  $('#splitLine').classList.toggle('hidden', activeViews < 2);
}
addEventListener('resize', layout);
addEventListener('orientationchange', () => setTimeout(layout, 200));

// ------------------------------------------------------------------ track / world
let track = null, world = null, envTex = null, trackIdx = -1, theme = null;
function loadTrack(idx) {
  if (trackIdx === idx) return;
  if (world) { scene.remove(world.group); world.dispose(); }
  if (envTex) envTex.dispose();
  const def = TRACKS[idx];
  theme = THEMES[def.theme];
  track = new TrackData(def);
  world = buildWorld(track, theme, renderer);
  envTex = makeEnvironment(renderer, theme);
  scene.environment = envTex;
  scene.environmentIntensity = theme.env;
  scene.fog = new THREE.Fog(theme.fog, theme.fogNear, theme.fogFar);
  scene.background = new THREE.Color(theme.fog);
  hemi.color.set(theme.hemiSky); hemi.groundColor.set(theme.hemiGround); hemi.intensity = theme.hemi;
  sun.color.set(theme.dir); sun.intensity = theme.dirI;
  sunOffset.set(...theme.dirFrom).normalize().multiplyScalar(150);
  renderer.toneMappingExposure = theme.exposure;
  headSpot.intensity = def.theme === 'night' ? 70 : 25;
  for (const v of views) v.bloom.strength = theme.bloom;
  scene.add(world.group);
  trackIdx = idx;
  fx.clear();
}

// ------------------------------------------------------------------ input
const keys = new Set();
const touch = { left: false, right: false, gas: false, brake: false, drift: false, boost: false };
const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter', 'NumpadEnter', 'ShiftLeft', 'ShiftRight', 'Slash', 'Backspace']);
addEventListener('keydown', (e) => {
  if (GAME_KEYS.has(e.code) && state !== 'menu') e.preventDefault();
  if (e.repeat) { keys.add(e.code); return; }
  keys.add(e.code);
  audio.init();
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (state === 'race' || state === 'countdown') pauseGame();
    else if (state === 'paused') resumeGame();
  }
  if ((state === 'race') && e.code === 'KeyR' && humans[0]) manualRespawn(humans[0]);
  if ((state === 'race') && e.code === 'Backspace' && humans[1]) manualRespawn(humans[1]);
  if (e.code === 'KeyC' && views[0].cam) views[0].cam.near = !views[0].cam.near;
  if (e.code === 'KeyM') toggleMute();
  if (state === 'menu' && e.code === 'Enter') startFromMenu();
  if (state === 'results' && e.code === 'Enter') restartRace();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); for (const k in touch) touch[k] = false; });

function readInput(pi, solo) {
  const k = (c) => keys.has(c);
  let up, down, left, right, boost, drift;
  if (pi === 0) {
    up = k('KeyW') || (solo && k('ArrowUp'));
    down = k('KeyS') || (solo && k('ArrowDown'));
    left = k('KeyA') || (solo && k('ArrowLeft'));
    right = k('KeyD') || (solo && k('ArrowRight'));
    boost = k('ShiftLeft') || (solo && (k('ShiftRight') || k('Enter')));
    drift = k('Space');
    if (solo) {
      up = up || touch.gas; down = down || touch.brake; left = left || touch.left; right = right || touch.right;
      boost = boost || touch.boost; drift = drift || touch.drift;
    }
  } else {
    up = k('ArrowUp'); down = k('ArrowDown'); left = k('ArrowLeft'); right = k('ArrowRight');
    boost = k('Enter') || k('NumpadEnter');
    drift = k('ShiftRight') || k('Slash') || k('Numpad0');
  }
  return { throttle: up ? 1 : 0, brake: down ? 1 : 0, steer: (right ? 1 : 0) - (left ? 1 : 0), drift, boost };
}

// touch buttons
function bindTouch(id, key) {
  const el = $(id);
  const set = (v) => { touch[key] = v; el.classList.toggle('on', v); };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); audio.init(); try { el.setPointerCapture(e.pointerId); } catch {} set(true); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, () => set(false));
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}
bindTouch('#tLeft', 'left'); bindTouch('#tRight', 'right'); bindTouch('#tGas', 'gas');
bindTouch('#tBrake', 'brake'); bindTouch('#tDrift', 'drift'); bindTouch('#tBoost', 'boost');
document.addEventListener('touchmove', (e) => { if (state !== 'menu' && state !== 'results') e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());

// ------------------------------------------------------------------ race state
let state = 'loading';
let cfg = { ...store.settings };
let cars = [], meshes = [], ais = [], humans = [], ghost = null, ghostMesh = null, ghostRec = null;
let raceTime = 0, countdownT = 0, lightsShown = -1, goAt = 4.0, finishTimer = -1, simAcc = 0;
let laps = RACE_LAPS;
let attractT = 0, attractTarget = 0, attractShot = 0;
const STEP = 1 / 120;

const AI_NAMES = ['VEGA', 'NOVA', 'RAZOR', 'ECHO', 'BLITZ', 'KAI', 'LUNA', 'ORION'];

function clearCars() {
  for (const m of meshes) {
    scene.remove(m.root);
    if (!m.ghost) { m.paint.dispose(); m.tailMat.dispose(); m.neonMat.dispose(); }
  }
  if (ghostMesh) scene.remove(ghostMesh.root);
  meshes = []; cars = []; ais = []; humans = []; ghost = null; ghostMesh = null;
  for (const v of views) { if (v.hud) { v.hud.destroy(); v.hud = null; } v.car = null; }
  audio.stopEngines();
}

function gridSlot(slot, trial) {
  const s = trial ? -8 : -(10 + slot * 8);
  const f = track.N + s / track.ds;
  const u = trial ? 0 : slot % 2 ? 3.5 : -3.5;
  return [f, u];
}

function setupRace(mode, attract = false) {
  clearCars();
  loadTrack(cfg.track);
  fx.clear();
  const trial = mode === 'trial';
  const nHum = attract ? 0 : mode === 'split' ? 2 : 1;
  const count = trial ? 1 : 6;
  laps = trial ? TRIAL_LAPS : RACE_LAPS;
  const humanSlots = mode === 'split' ? [4, 5] : [4];
  const used = new Set();
  const hc = [cfg.c1, mode === 'split' ? cfg.c2 : -1];
  hc.forEach((c) => c >= 0 && used.add(c));
  const aiColors = CAR_COLORS.map((_, i) => i).filter((i) => !used.has(i));
  let aiN = 0;
  const diff = DIFFICULTY[cfg.diff];
  for (let k = 0; k < count; k++) {
    const hi = attract ? -1 : trial ? (k === 0 ? 0 : -1) : humanSlots.indexOf(k);
    const isHuman = hi >= 0;
    const colorIdx = isHuman ? hc[hi] : aiColors[aiN % aiColors.length];
    const car = new Car(k, { human: isHuman, playerIndex: hi, name: isHuman ? (nHum > 1 ? `PLAYER ${hi + 1}` : 'YOU') : AI_NAMES[(aiN + cfg.track * 3) % AI_NAMES.length] });
    if (!isHuman) aiN++;
    car.css = CAR_COLORS[colorIdx].css;
    car.colorIdx = colorIdx;
    const [f, u] = gridSlot(k, trial);
    car.placeOnTrack(track, f, u);
    car.lapsDone = Math.floor(car.progress / track.N);
    const mesh = createCarMesh(colorIdx, isHuman ? (hi + 1) : 10 + k * 7);
    scene.add(mesh.root);
    syncCarMesh(mesh, car, 0.016, 0);
    cars.push(car); meshes.push(mesh);
    if (isHuman) humans[hi] = car;
    if (!isHuman || AUTOPILOT || attract) ais.push(new AIDriver(car, track, attract ? DIFFICULTY[1 + (k % 2)] : AUTOPILOT && isHuman ? DIFFICULTY[2] : diff, k + 1 + cfg.track * 7));
    else ais.push(null);
  }
  if (trial) {
    const g = loadGhost(track.def.id);
    ghost = g && g.x && g.x.length > 10 ? g : null;
    ghostMesh = createCarMesh(1, 0, { ghost: true });
    ghostMesh.root.visible = false;
    scene.add(ghostMesh.root);
    ghostRec = newGhostRec();
  }
  activeViews = Math.max(1, nHum);
  for (let i = 0; i < activeViews; i++) {
    const v = views[i];
    v.car = attract ? cars[0] : humans[i];
    if (!attract) {
      const label = nHum > 1 ? `P${i + 1}` : (mode === 'trial' ? 'TIME TRIAL' : DIFFICULTY[cfg.diff].name.toUpperCase());
      v.hud = new HUD($('#hudLayer'), i, label, CAR_COLORS[hc[i]].css);
      v.hud.setMinimap(world.minimap);
    }
    v.cam.snap(v.car);
  }
  layout();
  raceTime = 0; countdownT = 0; lightsShown = -1; goAt = 3.6 + Math.random() * 0.6; finishTimer = -1; simAcc = 0;
  world.lightMats.forEach((m) => { m.emissiveIntensity = 0; });
  if (!attract) {
    audio.init();
    humans.forEach((h, i) => { h.engine = audio.makeEngine(nHum > 1 ? (i ? 0.35 : -0.35) : 0); });
  }
}

function newGhostRec() { return { t: 0, x: [], y: [], z: [], h: [], p: [], acc: 0 }; }

function manualRespawn(car) {
  if (car.finished) return;
  respawn(car, track);
  const v = views.find((vv) => vv.car === car);
  if (v) v.cam.snap(car);
}

// ------------------------------------------------------------------ flow
function show(id) {
  for (const s of ['#menu', '#pause', '#results']) $(s).classList.toggle('hidden', s !== id);
}

function enterMenu() {
  state = 'menu';
  show('#menu');
  $('#arcade').classList.remove('hidden');
  $('#pauseBtn').classList.add('hidden');
  $('#touch').classList.add('hidden');
  setupRace('race', true);
  attractT = 0; attractShot = 0;
  refreshMenu();
}

function startFromMenu() {
  audio.init();
  audio.select();
  store.settings = { ...cfg };
  persist();
  restartRace();
}

function restartRace() {
  show(null);
  $('#arcade').classList.add('hidden');
  $('#pauseBtn').classList.remove('hidden');
  $('#touch').classList.toggle('hidden', !isTouch || cfg.mode === 'split');
  setupRace(cfg.mode);
  $('#hudLayer').classList.remove('hidden');
  state = 'countdown';
  audio.resume();
  $('#c').focus();
}

function pauseGame() {
  if (state !== 'race' && state !== 'countdown') return;
  pausedFrom = state;
  state = 'paused';
  show('#pause');
  $('#arcade').classList.remove('hidden');
  const modeName = { race: 'Grand Prix', trial: 'Time Trial', split: 'Split-Screen' }[cfg.mode];
  $('#pauseInfo').textContent = `${modeName} · ${TRACKS[cfg.track].name}`;
  audio.suspend();
  keys.clear();
}
let pausedFrom = 'race';
function resumeGame() {
  if (state !== 'paused') return;
  state = pausedFrom;
  show(null);
  $('#arcade').classList.add('hidden');
  audio.resume();
}

$('#resumeBtn').onclick = () => { resumeGame(); };
$('#restartBtn').onclick = () => { audio.resume(); restartRace(); };
$('#quitBtn').onclick = () => { audio.resume(); enterMenu(); };
$('#againBtn').onclick = () => { audio.click(); restartRace(); };
$('#menuBtn').onclick = () => { audio.click(); enterMenu(); };
$('#pauseBtn').onclick = () => { audio.init(); state === 'paused' ? resumeGame() : pauseGame(); };
$('#startBtn').onclick = startFromMenu;
function toggleMute() { audio.init(); audio.setMuted(!audio.muted); $('#mute').textContent = audio.muted ? '🔇' : '🔊'; }
$('#mute').onclick = toggleMute;
$('#mute').textContent = audio.muted ? '🔇' : '🔊';

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (state === 'race' || state === 'countdown') pauseGame(); audio.suspend(); }
  else if (state !== 'paused') audio.resume();
});

// ------------------------------------------------------------------ menu UI
function drawTrackPreview(canvas, def) {
  const t = new TrackData(def);
  const c = canvas.getContext('2d');
  const W = (canvas.width = 300), H = (canvas.height = 140);
  let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
  for (let i = 0; i < t.N; i++) { minx = Math.min(minx, t.px[i]); maxx = Math.max(maxx, t.px[i]); minz = Math.min(minz, t.pz[i]); maxz = Math.max(maxz, t.pz[i]); }
  // rotate 90° so the long axis is horizontal
  const sc = Math.min((W - 30) / (maxz - minz), (H - 24) / (maxx - minx));
  const ox = W / 2, oy = H / 2, mx = (minx + maxx) / 2, mz = (minz + maxz) / 2;
  const P = (i) => [ox + (t.pz[i] - mz) * sc, oy + (t.px[i] - mx) * sc];
  const path = () => { c.beginPath(); for (let i = 0; i < t.N; i += 2) { const [a, b] = P(i); i ? c.lineTo(a, b) : c.moveTo(a, b); } c.closePath(); };
  const col = def.theme === 'night' ? ['#19e6ff', '#ff2bd6'] : ['#ff3d9a', '#ffb02b'];
  c.lineJoin = 'round';
  path(); c.strokeStyle = col[1]; c.lineWidth = 9; c.globalAlpha = 0.35; c.stroke(); c.globalAlpha = 1;
  path(); c.strokeStyle = col[0]; c.lineWidth = 3.5; c.shadowColor = col[0]; c.shadowBlur = 10; c.stroke(); c.shadowBlur = 0;
  const [sx, sy] = P(0);
  c.fillStyle = '#fff'; c.beginPath(); c.arc(sx, sy, 4.5, 0, 7); c.fill();
}

function buildMenu() {
  const tc = $('#trackCards');
  TRACKS.forEach((def, i) => {
    const b = document.createElement('button');
    b.className = 'card'; b.dataset.track = i;
    b.innerHTML = `<canvas></canvas><b>${def.name}</b><small>${def.blurb}</small><small class="best" data-best="${def.id}"></small>`;
    drawTrackPreview(b.querySelector('canvas'), def);
    b.onclick = () => { cfg.track = i; audio.init(); audio.click(); refreshMenu(); if (state === 'menu') { setupRace('race', true); } };
    tc.appendChild(b);
  });
  $('#modeCards').querySelectorAll('.card').forEach((b) => {
    if (b.dataset.mode === 'split' && isTouch) { b.classList.add('disabled'); b.querySelector('small').textContent = 'Needs a keyboard'; }
    b.onclick = () => { cfg.mode = b.dataset.mode; audio.init(); audio.click(); refreshMenu(); };
  });
  const dp = $('#diffPills');
  DIFFICULTY.forEach((d, i) => {
    const b = document.createElement('button');
    b.className = 'pill'; b.textContent = d.name;
    b.onclick = () => { cfg.diff = i; audio.init(); audio.click(); refreshMenu(); };
    dp.appendChild(b);
  });
  for (const [id, key] of [['#sw1', 'c1'], ['#sw2', 'c2']]) {
    CAR_COLORS.forEach((c, i) => {
      const b = document.createElement('button');
      b.className = 'sw'; b.title = c.name;
      b.style.background = `radial-gradient(circle at 35% 30%, #fff8, ${c.css} 45%, #000a)`;
      b.style.color = c.css;
      b.onclick = () => { cfg[key] = i; audio.init(); audio.click(); refreshMenu(); };
      $(id).appendChild(b);
    });
  }
  if (isTouch && cfg.mode === 'split') cfg.mode = 'race';
}

function refreshMenu() {
  if (cfg.c1 === cfg.c2) cfg.c2 = (cfg.c1 + 1) % CAR_COLORS.length;
  $('#modeCards').querySelectorAll('.card').forEach((b) => b.classList.toggle('sel', b.dataset.mode === cfg.mode));
  $('#trackCards').querySelectorAll('.card').forEach((b) => b.classList.toggle('sel', +b.dataset.track === cfg.track));
  $('#diffPills').querySelectorAll('.pill').forEach((b, i) => b.classList.toggle('sel', i === cfg.diff));
  $('#diffSect').classList.toggle('hidden', cfg.mode === 'trial');
  $('#sw2').classList.toggle('hidden', cfg.mode !== 'split');
  $('#sw1').querySelectorAll('.sw').forEach((b, i) => { b.classList.toggle('sel', i === cfg.c1); b.classList.toggle('taken', cfg.mode === 'split' && i === cfg.c2); });
  $('#sw2').querySelectorAll('.sw').forEach((b, i) => { b.classList.toggle('sel', i === cfg.c2); b.classList.toggle('taken', i === cfg.c1); });
  $('#startBtn').textContent = cfg.mode === 'trial' ? 'START TIME TRIAL' : cfg.mode === 'split' ? 'START 2P RACE' : 'START RACE';
  document.querySelectorAll('[data-best]').forEach((el) => {
    const id = el.dataset.best;
    const bl = store.bestLap[id];
    el.textContent = bl ? `Best lap ${fmtTime(bl)}` : 'No lap time yet';
  });
  const kb = (a) => a.map((x) => `<kbd>${x}</kbd>`).join('');
  let rows;
  if (isTouch) {
    rows = [['Steer', '◀ ▶ pads (left thumb)'], ['Gas / Brake', 'GAS · BRAKE (right thumb)'], ['Drift', 'hold DRIFT while steering'], ['Boost', 'BOOST (uses the orange meter)'], ['Pause', '❚❚ button']];
  } else if (cfg.mode === 'split') {
    rows = [['P1 drive', kb(['W', 'A', 'S', 'D'])], ['P1 boost / drift', kb(['L-Shift']) + ' / ' + kb(['Space'])], ['P1 reset', kb(['R'])],
      ['P2 drive', kb(['↑', '←', '↓', '→'])], ['P2 boost / drift', kb(['Enter']) + ' / ' + kb(['R-Shift']) + ' or ' + kb(['/'])], ['P2 reset', kb(['Backspace'])],
      ['Pause', kb(['Esc'])]];
  } else {
    rows = [['Drive', kb(['W', 'A', 'S', 'D']) + ' or ' + kb(['↑', '←', '↓', '→'])], ['Drift', kb(['Space']) + ' (hold while steering)'], ['Boost', kb(['Shift'])],
      ['Camera', kb(['C'])], ['Reset car', kb(['R'])], ['Pause / mute', kb(['Esc']) + ' ' + kb(['M'])]];
  }
  $('#ctlTable').innerHTML = rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
}

// ------------------------------------------------------------------ simulation
function positions() {
  return [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
}

function humanEvent(car, text, sub, cls) {
  const v = views.find((vv) => vv.car === car);
  if (!v || !v.hud) return;
  if (text) v.hud.message(text, 1.6, cls || '');
  if (sub) v.hud.subMessage(sub, 1.3, cls || '');
}

function onLap(car) {
  const lapMs = Math.round((raceTime - car.lapStart) * 1000);
  car.lapStart = raceTime;
  if (car.lapsDone < 1) { // crossed the line for the first time (start of lap 1)
    if (cfg.mode === 'trial' && car.human) ghostRec = newGhostRec();
    return;
  }
  car.lapTimes.push(lapMs);
  const wasBest = lapMs < car.bestLap;
  car.bestLap = Math.min(car.bestLap, lapMs);
  if (car.human) {
    const id = track.def.id;
    let record = false;
    if (cfg.mode === 'trial') {
      const prev = store.bestLap[id];
      if (!prev || lapMs < prev) {
        record = true;
        store.bestLap[id] = lapMs;
        persist();
        if (ghostRec && ghostRec.x.length > 10) {
          const g = { t: lapMs, x: ghostRec.x, y: ghostRec.y, z: ghostRec.z, h: ghostRec.h, p: ghostRec.p };
          saveGhost(id, g);
          ghost = g;
        }
      }
      if (cfg.track === 0) saveBest(GAME_ID, lapMs, false);
      ghostRec = newGhostRec();
    }
    const v = views.find((vv) => vv.car === car);
    const done = car.lapsDone >= laps;
    if (!done) {
      const next = car.lapsDone + 1;
      humanEvent(car, next === laps ? 'FINAL LAP' : `LAP ${next}`, record ? 'NEW RECORD ' + fmtTime(lapMs) : wasBest && car.lapTimes.length > 1 ? 'BEST LAP ' + fmtTime(lapMs) : fmtTime(lapMs), record ? 'gold' : '');
      audio.lap(record || wasBest);
    }
    if (v && v.hud && cfg.mode === 'trial') v.hud.setDelta(null);
  }
  if (car.lapsDone >= laps && !car.finished) {
    car.finished = true;
    car.finishTime = raceTime;
    car.finishPos = cars.filter((c) => c.finished).length;
    if (car.human) {
      humanEvent(car, cfg.mode === 'trial' ? 'SESSION OVER' : `${ordinal(car.finishPos).toUpperCase()} PLACE`, 'FINISH', car.finishPos === 1 ? 'gold' : '');
      audio.finish();
      // the car keeps rolling under AI control
      const idx = cars.indexOf(car);
      if (!ais[idx]) ais[idx] = new AIDriver(car, track, DIFFICULTY[0], 99);
    }
  }
}

function simStep(dt, mode) {
  const attract = state === 'menu';
  const racing = state === 'race' || attract;
  if (state === 'race') raceTime += dt;
  const leader = humans.length ? Math.max(...humans.map((h) => h.progress)) : null;
  for (let k = 0; k < cars.length; k++) {
    const car = cars[k];
    let inp;
    if (!racing) inp = { throttle: 0, brake: 1, steer: 0, drift: false, boost: false };
    else if (ais[k] && (!car.human || car.finished || AUTOPILOT || attract)) {
      inp = ais[k].update(dt, cars, attract ? null : leader);
      if (car.finished && car.human) { inp.throttle *= 0.5; inp.boost = false; }
    } else inp = readInput(car.playerIndex, humans.length === 1);
    if (!racing) {
      // revving on the grid
      const want = car.human ? readInput(car.playerIndex, humans.length === 1) : { throttle: 0 };
      car.throttle = want.throttle;
      car.vx = car.vz = car.vF = 0;
      continue;
    }
    stepCar(car, inp, dt, track, { topMul: car.human ? 1 : 1 });
    if (car.human && car.wrongWayT > 6) { manualRespawn(car); }
    const ld = Math.floor(car.progress / track.N);
    if (ld > car.lapsDone) { car.lapsDone = ld; if (!attract) onLap(car); }
    else if (ld < car.lapsDone) car.lapsDone = ld; // reversed back over the line
  }
  if (racing) collideCars(cars);
  // ghost recording / playback
  if (cfg.mode === 'trial' && state === 'race' && humans[0] && ghostRec) {
    const c = humans[0];
    ghostRec.acc += dt;
    if (ghostRec.acc >= 1 / 30) {
      ghostRec.acc -= 1 / 30;
      ghostRec.x.push(c.x); ghostRec.y.push(c.y); ghostRec.z.push(c.z); ghostRec.h.push(c.h);
      ghostRec.p.push(c.progress - Math.max(0, c.lapsDone) * track.N);
    }
  }
}

function updateRace(dt) {
  if (state === 'countdown') {
    countdownT += dt;
    const n = Math.min(5, Math.floor(countdownT / 0.65));
    if (n !== lightsShown && countdownT < goAt) {
      lightsShown = n;
      if (n > 0) audio.countBeep(false);
      world.lightMats.forEach((m, i) => { m.emissive.setHex(0xff1020); m.emissiveIntensity = i < n ? 6 : 0; });
      views.slice(0, activeViews).forEach((v) => v.hud && v.hud.setLights(n, false));
    }
    if (countdownT >= goAt) {
      state = 'race';
      raceTime = 0;
      for (const c of cars) c.lapStart = 0;
      audio.countBeep(true);
      world.lightMats.forEach((m) => { m.emissive.setHex(0x20ff60); m.emissiveIntensity = 6; });
      views.slice(0, activeViews).forEach((v) => { if (v.hud) { v.hud.setLights(0, true); v.hud.message('GO!', 1.0, 'go'); } });
      setTimeout(() => views.forEach((v) => v.hud && v.hud.hideLights()), 1100);
      setTimeout(() => world && world.lightMats.forEach((m) => { m.emissiveIntensity = 0; }), 2500);
    }
  }
  // results timing
  if (state === 'race') {
    const allHumansDone = humans.length && humans.every((h) => h.finished);
    const anyDone = humans.some((h) => h.finished);
    if (finishTimer < 0 && (allHumansDone || (anyDone && cfg.mode === 'split'))) finishTimer = allHumansDone ? 3.0 : 25;
    if (finishTimer >= 0) {
      if (allHumansDone && finishTimer > 3) finishTimer = 3;
      finishTimer -= dt;
      if (finishTimer <= 0) showResults();
    }
  }
}

// ------------------------------------------------------------------ results
function showResults() {
  state = 'results';
  show('#results');
  $('#hudLayer').classList.add('hidden');
  $('#splitLine').classList.add('hidden');
  $('#arcade').classList.remove('hidden');
  $('#pauseBtn').classList.add('hidden');
  $('#touch').classList.add('hidden');
  const id = track.def.id;
  const body = $('#resBody');
  if (cfg.mode === 'trial') {
    const c = humans[0];
    const best = c.bestLap;
    const rec = store.bestLap[id];
    const isRec = isFinite(best) && Math.round(best) <= rec;
    $('#resTitle').textContent = 'TIME TRIAL';
    $('#resSub').innerHTML = `${track.def.name} · best lap <b>${fmtTime(best)}</b>${isRec ? '<br><span class="badge">NEW TRACK RECORD</span>' : `<br>Record: ${fmtTime(rec)}`}`;
    body.innerHTML = `<table class="res"><tr><th>LAP</th><th>TIME</th><th>Δ BEST</th></tr>${c.lapTimes.map((t, i) => `<tr class="${t === best ? 'me' : ''}"><td>${i + 1}</td><td class="num">${fmtTime(t)}</td><td class="num">${t === best ? '—' : '+' + ((t - best) / 1000).toFixed(3)}</td></tr>`).join('')}</table>`;
  } else {
    const order = positions();
    const winner = order[0];
    const h0 = humans[0];
    if (cfg.mode === 'split') {
      const p1 = order.indexOf(humans[0]), p2 = order.indexOf(humans[1]);
      $('#resTitle').textContent = p1 < p2 ? 'PLAYER 1 WINS' : 'PLAYER 2 WINS';
      $('#resSub').textContent = `${track.def.name} · P1 ${ordinal(p1 + 1)} · P2 ${ordinal(p2 + 1)}`;
    } else {
      const p = order.indexOf(h0) + 1;
      $('#resTitle').textContent = p === 1 ? 'VICTORY!' : `${ordinal(p).toUpperCase()} PLACE`;
      $('#resSub').textContent = `${track.def.name} · ${DIFFICULTY[cfg.diff].name} rivals`;
      if (h0.finished) {
        const key = id + '-' + cfg.diff;
        const prev = store.bestRace[key];
        if (!prev || h0.finishTime * 1000 < prev) { store.bestRace[key] = Math.round(h0.finishTime * 1000); persist(); }
      }
    }
    body.innerHTML = `<table class="res"><tr><th>POS</th><th>DRIVER</th><th>BEST LAP</th><th>TIME</th></tr>${order.map((c, i) => {
      const tm = c.finished ? (c === winner ? fmtTime(c.finishTime * 1000) : '+' + (c.finishTime - winner.finishTime).toFixed(3)) : `${Math.max(0, c.lapsDone)}/${laps} laps`;
      return `<tr class="${c.human ? 'me' : ''}"><td>${i + 1}</td><td><span class="dot" style="background:${c.css}"></span>${c.name}</td><td class="num">${fmtTime(c.bestLap)}</td><td class="num">${tm}</td></tr>`;
    }).join('')}</table>`;
  }
}

// ------------------------------------------------------------------ per-frame visuals
const tmpV = new THREE.Vector3();
function carFx(car, mesh, dt) {
  const fxv = Math.sin(car.h), fzv = Math.cos(car.h), rx = -fzv, rz = fxv;
  // rear wheel contact points
  const rearX = car.x - fxv * 1.35, rearZ = car.z - fzv * 1.35;
  const slip = Math.abs(car.slip);
  const sliding = (car.drifting && car.vF > 8) || (slip > 4 && car.vF > 8) || (car.braking > 0 && car.vF > 25);
  car._skidAcc = (car._skidAcc || 0) + Math.hypot(car.vx, car.vz) * dt;
  if (sliding && !car.offroad) {
    if (car._skidAcc > 0.45) {
      const len = car._skidAcc;
      car._skidAcc = 0;
      const vh = Math.atan2(car.vx, car.vz);
      for (const s of [-1, 1]) fx.skid(rearX + rx * 0.83 * s - car.vx * dt * 0.5, car.y, rearZ + rz * 0.83 * s, vh, len + 0.1);
    }
    if (Math.random() < dt * 30) {
      const s = Math.random() < 0.5 ? -1 : 1;
      fx.puff(rearX + rx * 0.83 * s, car.y + 0.3, rearZ + rz * 0.83 * s, car.vx * 0.15, car.vz * 0.15, 0.8, 0.2, 1.0);
    }
    if (car.drifting && car.driftTime > 0.9 && Math.random() < dt * 40) {
      const t = car.driftTime;
      const col = t > 3.4 ? [1, 0.2, 0.85] : t > 2.0 ? [1, 0.6, 0.15] : [0.2, 0.85, 1];
      const s = Math.random() < 0.5 ? -1 : 1;
      fx.burstSparks(rearX + rx * 0.9 * s, car.y + 0.15, rearZ + rz * 0.9 * s, 1, 4, col);
    }
  } else car._skidAcc = Math.min(car._skidAcc, 0.45);
  if (car.offroad && car.vF > 6 && Math.random() < dt * 25) {
    const s = Math.random() < 0.5 ? -1 : 1;
    const sh = theme === THEMES.sunset ? [0.75, 0.55, 0.45] : [0.4, 0.38, 0.45];
    fx.smoke.emit(rearX + rx * 0.8 * s, car.y + 0.3, rearZ + rz * 0.8 * s, car.vx * 0.2, 1, car.vz * 0.2, sh[0], sh[1], sh[2], 0.45, 1.6, 1.0, 2.5, -0.2);
  }
  if (car.boosting && Math.random() < dt * 40) {
    for (const s of [-1, 1]) fx.sparks.emit(car.x - fxv * 2.6 + rx * 0.42 * s, car.y + 0.3, car.z - fzv * 2.6 + rz * 0.42 * s, -fxv * 6 + (Math.random() - 0.5) * 2, Math.random(), -fzv * 6 + (Math.random() - 0.5) * 2, 0.4, 0.8, 3, 1, 0.22, 0.25);
  }
  if (car.wallHit > 2) {
    const s = Math.sign(car.u);
    const wx = car.x + rx * s * 1.0, wz = car.z + rz * s * 1.0;
    fx.burstSparks(wx, car.y + 0.5, wz, Math.min(40, 6 + car.wallHit * 2), 6 + car.wallHit * 0.4);
    if (car.human) {
      audio.impact(Math.min(1, car.wallHit / 25));
      const v = views.find((vv) => vv.car === car);
      if (v) v.cam.shake = Math.min(1.2, 0.2 + car.wallHit * 0.04);
    }
  } else if (car.human && Math.abs(Math.abs(car.u) - (track.wall - 1.05)) < 0.05 && car.vF > 10 && Math.random() < dt * 10) {
    audio.scrape();
  }
  if (car.bump > 1.5) {
    fx.burstSparks(car.x, car.y + 0.6, car.z, 8, 5, [1, 1, 1]);
    if (car.human) {
      audio.impact(Math.min(1, car.bump / 15) * 0.7);
      const v = views.find((vv) => vv.car === car);
      if (v) v.cam.shake = Math.min(0.8, 0.15 + car.bump * 0.04);
    }
  }
  car.bump = 0;
  // events
  for (const e of car.events) {
    if (!car.human) continue;
    if (e.startsWith('miniTurbo')) {
      const tier = +e.slice(-1);
      humanEvent(car, null, ['', 'BOOST!', 'SUPER BOOST!', 'ULTRA BOOST!'][tier], 't' + tier);
      audio.boost(tier);
      const v = views.find((vv) => vv.car === car);
      if (v) v.cam.shake = 0.25;
    }
    if (e === 'respawn') humanEvent(car, null, 'RESET', '');
  }
  car.events.length = 0;
}

function updateGhost() {
  if (!ghostMesh) return;
  const c = humans[0];
  if (!ghost || state !== 'race' || !c || c.finished) { ghostMesh.root.visible = false; return; }
  const t = raceTime - c.lapStart;
  const n = ghost.x.length;
  const fi = t * 30;
  if (fi >= n - 1) { ghostMesh.root.visible = false; return; }
  const i = Math.floor(fi), a = fi - i;
  const L = (arr) => arr[i] * (1 - a) + arr[i + 1] * a;
  const g = { x: L(ghost.x), y: L(ghost.y), z: L(ghost.z), h: ghost.h[i] + wrapAngle(ghost.h[i + 1] - ghost.h[i]) * a };
  ghostMesh.root.visible = c.lapsDone >= 0;
  ghostMesh.root.position.set(g.x, g.y, g.z);
  ghostMesh.root.rotation.set(0, g.h, 0);
  const prev = ghostMesh.prevSpin || 0;
  for (const w of ghostMesh.wheels) w.spin.rotation.z = (prev + t * 60) * w.sign;
  // live delta: time the ghost needed to reach our in-lap progress
  const myP = c.progress - Math.max(0, c.lapsDone) * track.N;
  const p = ghost.p;
  if (myP > 5 && p && p.length) {
    let lo = 0, hi = p.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (p[m] < myP) lo = m + 1; else hi = m; }
    const gt = (lo / 30) * 1000;
    const v = views[0];
    if (v.hud && (!v._dT || performance.now() - v._dT > 400)) { v._dT = performance.now(); v.hud.setDelta(t * 1000 - gt); }
  }
}

function attractCamera(dt) {
  attractT += dt;
  if (attractT > 7) { attractT = 0; attractShot = (attractShot + 1) % 3; attractTarget = (attractTarget + 1 + Math.floor(Math.random() * 3)) % cars.length; }
  const car = cars[attractTarget];
  const v = views[0];
  const cam = v.camera;
  const fxv = Math.sin(car.h), fzv = Math.cos(car.h);
  if (attractShot === 0) {
    const a = attractT * 0.25 + 1.2;
    cam.position.set(car.x + Math.sin(car.h + a) * 8, car.y + 1.6, car.z + Math.cos(car.h + a) * 8);
    cam.lookAt(car.x, car.y + 0.7, car.z);
  } else if (attractShot === 1) {
    v.cam.near = false;
    v.cam.update(car, dt, attractT < dt * 1.5);
    return;
  } else {
    const rx = -fzv, rz = fxv;
    cam.position.set(car.x + rx * 4.5 - fxv * 3, car.y + 0.6, car.z + rz * 4.5 - fzv * 3);
    cam.lookAt(car.x + fxv * 2, car.y + 0.5, car.z + fzv * 2);
  }
  if (Math.abs(cam.fov - 55) > 0.01) { cam.fov = 55; cam.updateProjectionMatrix(); }
}

function renderViews() {
  const w = innerWidth, h = innerHeight;
  renderer.setScissorTest(activeViews > 1);
  for (let i = 0; i < activeViews; i++) {
    const v = views[i], r = v.rect, car = v.car;
    if (car) {
      sun.position.set(car.x + sunOffset.x, car.y + sunOffset.y, car.z + sunOffset.z);
      sun.target.position.set(car.x, car.y, car.z);
      sun.target.updateMatrixWorld();
      const fxv = Math.sin(car.h), fzv = Math.cos(car.h);
      headSpot.position.set(car.x + fxv * 1.8, car.y + 0.9, car.z + fzv * 1.8);
      headSpot.target.position.set(car.x + fxv * 20, car.y - 1, car.z + fzv * 20);
      headSpot.target.updateMatrixWorld();
    }
    world.sky.position.copy(v.camera.position);
    fx.setScale(r.h * PR, v.camera.fov);
    renderer.setViewport(r.x, r.y, r.w, r.h);
    renderer.setScissor(r.x, r.y, r.w, r.h);
    v.composer.render();
  }
  renderer.setViewport(0, 0, w, h);
  renderer.setScissorTest(false);
}

// ------------------------------------------------------------------ main loop
let last = performance.now(), time = 0, hudAcc = 0, camOverride = null;
function loop(now) {
  requestAnimationFrame(loop);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (document.hidden || state === 'loading') return;
  const simulating = state === 'race' || state === 'countdown' || state === 'menu';
  if (state !== 'paused') time += dt;
  if (simulating) {
    simAcc += dt * TIMESCALE;
    let steps = 0;
    while (simAcc >= STEP && steps < 40) { simStep(STEP); simAcc -= STEP; steps++; }
    if (steps >= 40) simAcc = 0;
    updateRace(dt * TIMESCALE);
  }
  // visuals
  if (state !== 'paused') {
    for (let k = 0; k < cars.length; k++) {
      syncCarMesh(meshes[k], cars[k], dt, time);
      if (simulating) carFx(cars[k], meshes[k], dt);
    }
    updateGhost();
    fx.update(dt);
    world.update(time);
    if (state === 'menu') attractCamera(dt);
    else for (let i = 0; i < activeViews; i++) if (views[i].car) views[i].cam.update(views[i].car, dt);
    if (camOverride) { const c = views[0].car, o = camOverride, cam = views[0].camera; const fx = Math.sin(c.h), fz = Math.cos(c.h); const P = (a) => [c.x + fx * a[2] - fz * a[0] * -1, c.y + a[1], c.z + fz * a[2] + fx * a[0] * -1]; cam.position.set(...P(o.slice(0, 3))); cam.lookAt(...P(o.slice(3, 6))); cam.fov = o[6] || 40; cam.updateProjectionMatrix(); }
  }
  // audio
  if (state === 'race' || state === 'countdown' || state === 'results') for (const h of humans) audio.updateEngine(h.engine, h, state !== 'results');
  // HUD
  hudAcc += dt;
  if ((state === 'race' || state === 'countdown') && hudAcc > 1 / 30) {
    const order = positions();
    for (let i = 0; i < activeViews; i++) {
      const v = views[i], c = v.car;
      if (!v.hud || !c) continue;
      v.hud.update(hudAcc, c, {
        pos: cfg.mode === 'trial' ? 0 : order.indexOf(c) + 1,
        total: cfg.mode === 'trial' ? 0 : cars.length,
        lap: Math.max(1, c.lapsDone + 1), laps,
        lapTime: state === 'race' && !c.finished ? (raceTime - c.lapStart) * 1000 : 0,
        last: c.lapTimes.length ? c.lapTimes[c.lapTimes.length - 1] : 0,
        best: cfg.mode === 'trial' ? Math.min(c.bestLap, store.bestLap[track.def.id] || Infinity) : c.bestLap,
        wrongWay: c.wrongWayT > 1.0 && !c.finished,
      });
      v.hud.drawSpeedo(c);
      v.hud.drawMinimap(ghost && ghostMesh && ghostMesh.root.visible ? [...cars, { ghost: true, x: ghostMesh.root.position.x, z: ghostMesh.root.position.z }] : cars, c);
    }
    hudAcc = 0;
  }
  renderViews();
}

// ------------------------------------------------------------------ boot
function boot() {
  buildMenu();
  enterMenu();
  $('#loading').classList.add('hidden');
  requestAnimationFrame(loop);
  // debug / test hooks
  window.__nd = {
    get state() { return state; },
    get cars() { return cars; },
    get humans() { return humans; },
    start(mode, trackI = 0, diff = 1) { cfg.mode = mode; cfg.track = trackI; cfg.diff = diff; startFromMenu(); },
    finishNow() { for (const h of humans) { h.progress = laps * track.N - 3; } },
    raceTime: () => raceTime,
    cam(...a) { camOverride = a.length ? a : null; },
    pause() { pauseGame(); },
    timescale(v) { TIMESCALE = v; },
  };
}
// let the loading screen paint first
requestAnimationFrame(() => setTimeout(() => {
  try { boot(); } catch (e) { console.error(e); $('#loading').innerHTML = '<div>Something went wrong loading the game.</div>'; }
}, 30));
