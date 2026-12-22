// Glow Puck — main: renderer, scene, input, modes, HUD, online glue.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { T, driveMallet } from './physics.js';
import { Match, WIN_SCORE } from './game.js';
import { AIController, AI_LEVELS } from './ai.js';
import { buildTable, buildRoom, buildScoreboard, makeMallet, makePuck, COLORS } from './models.js';
import { Trail, Sparks, Rings } from './fx.js';
import { Sound } from './audio.js';
import { Net } from './net.js';

const SLUG = 'air-hockey';
const $ = (id) => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const KMH = 3.6; // physics units are metres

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
function loadBest() {
  try { const v = (JSON.parse(localStorage.getItem('dng-best-v1')) || {})[SLUG]; return typeof v === 'number' ? v : 0; } catch { return 0; }
}
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

// ---------------------------------------------------------------------------
// Renderer & scene

const canvas = $('c');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  if (!renderer.getContext()) throw new Error('no ctx');
} catch (e) {
  $('menu').classList.add('hidden');
  $('nogl').classList.remove('hidden');
  throw new Error('WebGL unavailable');
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.75 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#07050d');
scene.fog = new THREE.FogExp2('#0a0716', 0.11);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.3;

const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 40);

// lights
scene.add(new THREE.HemisphereLight('#7a6be0', '#161228', 1.0));
// lights sit off to the sides so their mirror highlights fall outside the glossy playfield
const key = new THREE.SpotLight('#fff3e6', 20, 8, 0.75, 0.7, 1.6);
key.position.set(1.75, 1.85, 0.35);
key.target.position.set(0, 0, 0);
key.castShadow = true;
key.shadow.mapSize.set(isTouch ? 1024 : 2048, isTouch ? 1024 : 2048);
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.01; key.shadow.radius = 3;
key.shadow.camera.near = 0.8; key.shadow.camera.far = 6;
scene.add(key, key.target);
const fill = new THREE.SpotLight('#c9d4ff', 12, 8, 0.8, 0.8, 1.6);
fill.position.set(-1.8, 1.95, -0.45); fill.target.position.set(0, 0, 0);
scene.add(fill, fill.target);
const glow0 = new THREE.PointLight(COLORS.p0, 0.9, 3, 2); glow0.position.set(0, 0.16, 1.75); scene.add(glow0);
const glow1 = new THREE.PointLight(COLORS.p1, 0.9, 3, 2); glow1.position.set(0, 0.16, -1.75); scene.add(glow1);
const goalFlash = new THREE.PointLight('#ffffff', 0, 2.5, 2); goalFlash.position.set(0, 0.3, 0); scene.add(goalFlash);
const roomLights = [['#ff2e88', -3, 1.5, -4], ['#22d3ff', 3, 1.5, -4], ['#7a3cff', -3.5, 1.5, 2.5], ['#ff8a00', 3.5, 1.5, 2.5]];
for (const [c, x, y, z] of roomLights) { const l = new THREE.PointLight(c, 15, 8, 1.7); l.position.set(x, y, z); scene.add(l); }

// models
const table = buildTable();
scene.add(table.group);
// the glossy field gets its own, dimmer reflection of the room so it stays deep and dark from above
table.playfield.material.envMap = scene.environment;
table.playfield.material.envMapIntensity = 0.12;
// room and puck lights tint the field but must not leave hot spots that hide the puck
table.playfield.material.specularIntensity = 0.12; table.playfield.material.clearcoat = 0.06;
scene.add(buildRoom(table.floorY));
const board = buildScoreboard();
board.group.position.set(0, 1.17, 0);
scene.add(board.group);
const mallets = [makeMallet(COLORS.p0, '#0784b8'), makeMallet(COLORS.p1, '#c0105a')];
mallets.forEach((m) => scene.add(m));
const puck = makePuck();
scene.add(puck);
const puckLight = new THREE.PointLight(COLORS.puck, 0.08, 0.5, 2);
puckLight.position.y = 0.05; puck.add(puckLight);
const trail = new Trail(scene, COLORS.puck);
const sparks = new Sparks(scene);
const rings = new Rings(scene);

// post-processing
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.3, 0.35, 1.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------------------------------------------------------------------------
// Game state

const sound = new Sound();
const S = {
  state: 'menu',      // menu | playing | paused | results
  mode: null,         // ai | local | host | guest
  level: 1,
  view: 0,            // which side the local camera sits on
  cam: store.get('dng-air-hockey-cam', innerWidth / innerHeight < 0.8 ? 'top' : 'angled'),
  match: null,
  ai: null,
  goalT: -1, goalScorer: -1,
  shake: 0,
  matchTime: 0,
  resultsShown: false,
};
let net = null;
// guest-side mirror of the host's match
const G = { snaps: [], score: [0, 0], phase: 'ready', phaseT: 0, server: 0, winner: -1, topShot: [0, 0], hits: [0, 0], myMallet: { x: 0, y: -(T.hl - 0.22) }, lastSend: 0, time: 0 };
let hostSendT = 0, hostEvents = [], guestTarget = null, lastGuestMsg = 0;

// inputs: per-side targets in physics coords
const input = {
  target: [{ x: 0, y: T.hl - 0.22 }, { x: 0, y: -(T.hl - 0.22) }],
  src: ['ptr', 'ptr'],
  pointers: new Map(),
  keys: new Set(),
};

// ---------------------------------------------------------------------------
// Camera framing

const fitCam = new THREE.PerspectiveCamera();
const tmpV = new THREE.Vector3();
const camState = { pos: new THREE.Vector3(0, 3, 3), look: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), init: false };
const FIT_PTS = [];
for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
  FIT_PTS.push(new THREE.Vector3(sx * 0.73, 0.06, sz * 1.24));
}
let camCacheKey = '', camCache = null;
function desiredCamera(out) {
  const aspect = innerWidth / innerHeight;
  const ck = `${innerWidth}x${innerHeight}|${S.view}|${S.cam}`;
  if (ck === camCacheKey) return Object.assign(out, camCache);
  camCacheKey = ck;
  const sgn = S.view === 0 ? 1 : -1;
  const top = S.cam === 'top';
  const fov = top ? 42 : (aspect < 1 ? 52 : 44);
  const dir = new THREE.Vector3();
  const look = new THREE.Vector3(0, 0, 0);
  const up = new THREE.Vector3(0, 1, 0);
  if (top) {
    dir.set(0, 1, 0.0001 * sgn);
    up.set(0, 0, -sgn);
    look.set(0, 0, 0.02 * sgn);
  } else {
    const el = THREE.MathUtils.degToRad(aspect < 1 ? 60 : 45);
    dir.set(0, Math.sin(el), Math.cos(el) * sgn);
    look.set(0, -0.04, -0.06 * sgn);
  }
  fitCam.fov = fov; fitCam.aspect = aspect; fitCam.near = 0.05; fitCam.far = 50; fitCam.updateProjectionMatrix();
  fitCam.up.copy(up);
  const hud = innerWidth < 600 ? 0.72 : 0.8; // leave room for the HUD at the top
  let lo = 0.8, hi = 14;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    fitCam.position.copy(look).addScaledVector(dir, mid);
    fitCam.lookAt(look); fitCam.updateMatrixWorld();
    let ok = true;
    for (const p of FIT_PTS) {
      tmpV.copy(p).project(fitCam);
      if (Math.abs(tmpV.x) > 0.94 || tmpV.y > hud || tmpV.y < -0.94 || tmpV.z > 1) { ok = false; break; }
    }
    if (ok) hi = mid; else lo = mid;
  }
  out.fov = fov;
  out.pos = look.clone().addScaledVector(dir, hi);
  out.look = look; out.up = up;
  camCache = { fov: out.fov, pos: out.pos, look: out.look, up: out.up };
  return out;
}
const camTarget = {};
function updateCamera(dt, snap = false) {
  desiredCamera(camTarget);
  const k = snap || !camState.init ? 1 : 1 - Math.exp(-dt * 5);
  camState.init = true;
  // gentle follow of the puck on the angled camera
  const look = camTarget.look.clone();
  if (S.cam !== 'top' && S.state !== 'menu') look.x += puck.position.x * 0.06;
  camState.pos.lerp(camTarget.pos, k);
  camState.look.lerp(look, k);
  camState.up.lerp(camTarget.up, k).normalize();
  camera.fov += (camTarget.fov - camera.fov) * k;
  camera.position.copy(camState.pos);
  if (S.shake > 0) {
    const s = S.shake * S.shake * 0.03;
    camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; camera.position.z += (Math.random() - 0.5) * s;
  }
  camera.up.copy(camState.up);
  camera.lookAt(camState.look);
  const ov = window.__glowpuck && window.__glowpuck.camOverride;
  if (ov) { camera.position.set(...ov.pos); camera.up.set(0, 1, 0); camera.lookAt(...ov.look); camera.fov = ov.fov || 40; }
  camera.updateProjectionMatrix();
  board.group.visible = S.cam !== 'top';
  board.group.rotation.x = S.view === 0 ? -0.28 : 0.28;
}

// menu backdrop: slow orbit around the table
let menuOrbit = 0;
function menuCamera(dt) {
  menuOrbit += dt * 0.12;
  const r = 2.9;
  camera.fov = 45;
  camera.position.set(Math.sin(menuOrbit) * r, 1.45, Math.cos(menuOrbit) * r);
  camera.up.set(0, 1, 0);
  camera.lookAt(0, -0.1, 0);
  camera.updateProjectionMatrix();
  board.group.visible = true;
  board.group.rotation.x = 0;
  camState.init = false;
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  updateControlsText();
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 200));
resize();

// ---------------------------------------------------------------------------
// Input

const ray = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.02);
const ndc = new THREE.Vector2();
function screenToTable(cx, cy) {
  ndc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.ray.intersectPlane(plane, tmpV);
  if (!hit) return null;
  return { x: hit.x, y: hit.z };
}
function localSides() {
  if (S.mode === 'local') return [0, 1];
  if (S.mode === 'guest') return [1];
  return [0];
}
function sideForPointer(e, pt) {
  if (S.mode !== 'local') return S.mode === 'guest' ? 1 : 0;
  if (e.pointerType === 'mouse') return 0;
  return pt && pt.y < 0 ? 1 : 0;
}
function applyPointer(p) {
  const pt = screenToTable(p.cx, p.cy);
  if (!pt) return;
  if (p.touch) pt.y += p.side === 0 ? -0.075 : 0.075; // keep the mallet visible above the finger
  input.target[p.side] = pt;
  input.src[p.side] = 'ptr';
}
canvas.addEventListener('pointerdown', (e) => {
  sound.unlock();
  if (S.state !== 'playing') return;
  canvas.focus();
  const pt = screenToTable(e.clientX, e.clientY);
  const side = sideForPointer(e, pt);
  const p = { cx: e.clientX, cy: e.clientY, side, touch: e.pointerType !== 'mouse' };
  input.pointers.set(e.pointerId, p);
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  applyPointer(p);
  e.preventDefault();
});
canvas.addEventListener('pointermove', (e) => {
  if (S.state !== 'playing') return;
  let p = input.pointers.get(e.pointerId);
  if (!p && e.pointerType === 'mouse') {
    p = { cx: e.clientX, cy: e.clientY, side: sideForPointer(e, null), touch: false };
    input.pointers.set(e.pointerId, p);
  }
  if (!p) return;
  p.cx = e.clientX; p.cy = e.clientY;
  applyPointer(p);
});
const endPtr = (e) => { const p = input.pointers.get(e.pointerId); if (p && p.touch) input.pointers.delete(e.pointerId); };
canvas.addEventListener('pointerup', endPtr);
canvas.addEventListener('pointercancel', endPtr);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => { if (S.state === 'playing') e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());

const KEYMAP = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0],
};
addEventListener('keydown', (e) => {
  sound.unlock();
  if (e.target && e.target.tagName === 'INPUT') return;
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (S.state === 'playing') pause(); else if (S.state === 'paused') resume();
    e.preventDefault(); return;
  }
  if (e.code === 'KeyM') { toggleMute(); return; }
  if (e.code === 'KeyC' && (S.state === 'playing' || S.state === 'paused')) { toggleCam(); return; }
  if (KEYMAP[e.code]) {
    e.preventDefault();
    if (!input.keys.has(e.code)) {
      const side = S.mode === 'local' ? 1 : (S.mode === 'guest' ? 1 : 0);
      if (input.src[side] !== 'kb' && S.match) {
        const m = currentMallet(side);
        input.target[side] = { x: m.x, y: m.y };
      }
      input.src[side] = 'kb';
    }
    input.keys.add(e.code);
  }
});
addEventListener('keyup', (e) => input.keys.delete(e.code));
addEventListener('blur', () => input.keys.clear());

function currentMallet(side) {
  if (S.mode === 'guest') return side === 1 ? G.myMallet : { x: mallets[0].position.x, y: mallets[0].position.z };
  return S.match ? S.match.world.mallets[side] : { x: 0, y: 0 };
}

function keyboardStep(dt) {
  const side = S.mode === 'local' ? 1 : (S.mode === 'guest' ? 1 : 0);
  if (input.src[side] !== 'kb') return;
  let dx = 0, dy = 0;
  for (const k of input.keys) { const v = KEYMAP[k]; if (v) { dx += v[0]; dy += v[1]; } }
  // screen-relative: on the far side of the table, "up" points the other way
  const flip = S.view === 1 ? -1 : 1;
  dx *= flip; dy *= flip;
  const m = currentMallet(side);
  if (dx || dy) {
    const l = Math.hypot(dx, dy);
    const sp = 2.6;
    // drive from the mallet's real position so there's no hidden wind-up, but allow a short lead
    const t = input.target[side];
    t.x = Math.max(m.x - 0.25, Math.min(m.x + 0.25, t.x + (dx / l) * sp * dt * 2.2));
    t.y = Math.max(m.y - 0.25, Math.min(m.y + 0.25, t.y + (dy / l) * sp * dt * 2.2));
  }
}

// ---------------------------------------------------------------------------
// HUD / screens

const screens = ['menu', 'pause', 'results', 'nogl'];
function show(id) { for (const s of screens) $(s).classList.toggle('hidden', s !== id); }
const ICON_ON = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
const ICON_OFF = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
function refreshMute() {
  for (const b of [$('hMute'), ...document.querySelectorAll('.mutebtn')]) b.innerHTML = sound.muted ? ICON_OFF : ICON_ON;
  $('bPMute').textContent = 'Sound: ' + (sound.muted ? 'Off' : 'On');
}
function toggleMute() { sound.unlock(); sound.setMuted(!sound.muted); refreshMute(); }
function refreshCam() {
  for (const b of document.querySelectorAll('#camSeg button')) b.classList.toggle('on', b.dataset.cam === S.cam);
  $('bPCam').textContent = 'Camera: ' + (S.cam === 'top' ? 'Top-down' : 'Angled');
}
function toggleCam() { S.cam = S.cam === 'top' ? 'angled' : 'top'; store.set('dng-air-hockey-cam', S.cam); refreshCam(); sound.ui(); }
refreshMute(); refreshCam();

function panel(id) {
  for (const p of ['pMain', 'pAI', 'pOnline']) $(p).classList.toggle('hidden', p !== id);
  if (id === 'pAI') buildLevels();
  if (id === 'pOnline') resetOnlinePanel();
}
document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => { sound.unlock(); sound.ui(); panel(b.dataset.go); }));
document.querySelectorAll('#camSeg button').forEach((b) => b.addEventListener('click', () => { S.cam = b.dataset.cam; store.set('dng-air-hockey-cam', S.cam); refreshCam(); sound.ui(); }));
document.querySelectorAll('.mutebtn').forEach((b) => b.addEventListener('click', toggleMute));
$('hMute').addEventListener('click', toggleMute);
$('hCam').addEventListener('click', toggleCam);
$('hPause').addEventListener('click', () => pause());
$('bResume').addEventListener('click', resume);
$('bRestart').addEventListener('click', () => { if (S.mode === 'host') { hostRematch(); resume(); } else if (S.mode === 'guest') { net.send({ t: 'rematch' }); resume(); } else startMatch(S.mode, S.level); });
$('bPCam').addEventListener('click', toggleCam);
$('bPMute').addEventListener('click', toggleMute);
$('bQuit').addEventListener('click', () => toMenu());
$('bMenu').addEventListener('click', () => toMenu());
$('bRematch').addEventListener('click', () => {
  sound.ui();
  if (S.mode === 'host') hostRematch();
  else if (S.mode === 'guest') { net.send({ t: 'rematch' }); $('rNote').textContent = 'Rematch requested — waiting for the host…'; }
  else startMatch(S.mode, S.level);
});
$('bNext').addEventListener('click', () => { sound.ui(); startMatch('ai', Math.min(4, S.level + 1)); });
$('bLocal').addEventListener('click', () => { sound.unlock(); sound.ui(); startMatch('local'); });

function updateControlsText() {
  const el = $('controlsText');
  if (!el) return;
  $('localSub').textContent = isTouch ? 'One device — each player drags on their half' : 'Same computer — mouse vs keyboard';
  el.innerHTML = isTouch
    ? '<b>Touch:</b> drag anywhere to move your mallet — it follows your finger at a real mallet\'s top speed. Hit the puck while moving to shoot harder.<br><b>2 players:</b> hold the phone flat between you; each player drags on their own half.'
    : '<b>Mouse:</b> move to steer your mallet; swing through the puck for power. <b>Keys:</b> <kbd>WASD</kbd>/<kbd>←↑↓→</kbd> also move it.<br><b>2 players:</b> Player 1 uses the mouse, Player 2 uses <kbd>WASD</kbd> or arrows.<br><kbd>Esc</kbd> pause · <kbd>C</kbd> camera · <kbd>M</kbd> sound';
}

function buildLevels() {
  const best = loadBest();
  const wrap = $('levels');
  wrap.innerHTML = '';
  const blurbs = ['', 'Slow and forgiving. Learn the angles.', 'Reads straight shots, blocks well.', 'Predicts banks, counter-attacks fast.', 'Reads double banks. Barely blinks.'];
  for (let l = 1; l <= 4; l++) {
    const b = document.createElement('button');
    b.className = 'btn lv' + (best >= l ? ' beaten' : '') + (l === Math.min(4, best + 1) ? ' primary' : '');
    b.innerHTML = `<span>${AI_LEVELS[l].name}<small>${blurbs[l]}</small></span><span class="dots">${[1, 2, 3, 4].map((i) => `<i class="${i <= l ? 'on' : ''}"></i>`).join('')}</span>`;
    b.addEventListener('click', () => { sound.unlock(); sound.ui(); startMatch('ai', l); });
    wrap.appendChild(b);
  }
}

let bannerTimer = 0;
function banner(big, small = '', color = '#ffffff', ms = 1200) {
  const el = $('banner');
  el.innerHTML = (big ? `<div class="big" style="color:${color}">${big}</div>` : '') + (small ? `<div class="small">${small}</div>` : '');
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  el.style.opacity = '1';
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { el.style.transition = 'opacity .35s'; el.style.opacity = '0'; setTimeout(() => { el.style.transition = ''; }, 400); }, ms);
}
function clearBanner() { clearTimeout(bannerTimer); $('banner').innerHTML = ''; }
let hintTimer = 0;
function hint(text, ms = 4000) {
  const el = $('hint');
  el.textContent = text; el.classList.remove('hidden'); el.style.opacity = '1';
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => { el.style.opacity = '0'; }, ms);
}

function sideName(side) {
  if (S.mode === 'ai') return side === 0 ? 'YOU' : AI_LEVELS[S.level].name.toUpperCase();
  if (S.mode === 'local') return side === 0 ? 'PLAYER 1' : 'PLAYER 2';
  return side === S.view ? 'YOU' : 'RIVAL';
}
function scoreArr() { return S.mode === 'guest' ? G.score : S.match ? S.match.score : [0, 0]; }
function updateHUD() {
  const sc = scoreArr();
  const L = S.mode === 'local' ? 0 : S.view, R = 1 - L;
  $('nL').textContent = sideName(L); $('nR').textContent = sideName(R);
  $('sL').textContent = sc[L]; $('sR').textContent = sc[R];
  $('nL').style.color = $('sL').style.color = '#' + (L === 0 ? COLORS.p0 : COLORS.p1).getHexString();
  $('nR').style.color = $('sR').style.color = '#' + (R === 0 ? COLORS.p0 : COLORS.p1).getHexString();
  $('sL').classList.toggle('mp', sc[L] === WIN_SCORE - 1);
  $('sR').classList.toggle('mp', sc[R] === WIN_SCORE - 1);
  board.draw([sideName(0).slice(0, 10), sideName(1).slice(0, 10)], sc, ['#22d3ff', '#ff2e88'],
    sc[0] === WIN_SCORE - 1 || sc[1] === WIN_SCORE - 1 ? 'MATCH POINT' : 'FIRST TO 7');
}

// ---------------------------------------------------------------------------
// Flow

function startMatch(mode, level = S.level) {
  sound.unlock();
  S.mode = mode;
  S.level = level;
  S.view = mode === 'guest' ? 1 : 0;
  if (mode === 'local' && isTouch) S.cam = 'top';
  if (mode !== 'guest') {
    S.match = new Match({ firstServer: 0 });
    S.match.speeds = [T.malletMax, mode === 'ai' ? AI_LEVELS[level].speed : T.malletMax];
    S.ai = mode === 'ai' ? new AIController(level, 1) : null;
  } else {
    S.match = null;
    Object.assign(G, { snaps: [], score: [0, 0], phase: 'ready', phaseT: 0, winner: -1, myMallet: { x: 0, y: -(T.hl - 0.22) } });
  }
  input.target = [{ x: 0, y: T.hl - 0.22 }, { x: 0, y: -(T.hl - 0.22) }];
  input.src = ['ptr', 'ptr'];
  input.pointers.clear();
  S.goalT = -1; S.shake = 0; S.matchTime = 0; S.resultsShown = false;
  trail.reset();
  puck.visible = true;
  S.state = 'playing';
  show(null);
  $('hud').classList.remove('hidden');
  $('netstat').classList.toggle('hidden', !(mode === 'host' || mode === 'guest'));
  canvas.classList.add('playing');
  refreshCam();
  updateCamera(0, true);
  updateHUD();
  sound.setHum(true);
  const opp = mode === 'ai' ? AI_LEVELS[level].name : mode === 'local' ? 'Player 2' : 'your rival';
  banner('READY', mode === 'local' ? 'Player 1 serves · first to 7' : `vs ${opp} · first to 7`, '#d8ff3c', 1100);
  sound.beep();
  if (mode === 'local') hint(isTouch ? 'Each player drags on their own half' : 'P1: mouse  ·  P2: WASD / arrows', 5000);
  else if (mode === 'ai') hint(isTouch ? 'Drag to move your mallet' : 'Move the mouse to steer your mallet  ·  Esc to pause', 4000);
  canvas.focus();
}

function pause() {
  if (S.state !== 'playing') return;
  S.state = 'paused';
  show('pause');
  canvas.classList.remove('playing');
  $('pauseNote').textContent = S.mode === 'host' || S.mode === 'guest' ? 'Online matches keep running while this menu is open.' : '';
  $('bRestart').textContent = S.mode === 'host' || S.mode === 'guest' ? 'Restart match (both players)' : 'Restart match';
  sound.setHum(false);
  input.keys.clear();
}
function resume() {
  if (S.state !== 'paused') return;
  S.state = 'playing';
  show(null);
  canvas.classList.add('playing');
  sound.setHum(true);
  canvas.focus();
}
function toMenu(message) {
  if (net) { const n = net; net = null; n.close(); }
  S.state = 'menu'; S.mode = null; S.match = null;
  show('menu');
  panel(message ? 'pOnline' : 'pMain');
  if (message) { $('onStatus').textContent = message; $('onStatus').classList.add('err'); }
  $('hud').classList.add('hidden');
  canvas.classList.remove('playing');
  clearBanner();
  sound.setHum(false);
  puck.visible = true;
  resetTablePose();
}
function resetTablePose() {
  puck.position.set(0, 0, 0); puck.visible = true;
  mallets[0].position.set(0, 0, T.hl - 0.22); mallets[1].position.set(0, 0, -(T.hl - 0.22));
  trail.reset();
}

function showResults(winner, score, topShot, hits, time) {
  S.state = 'results';
  S.resultsShown = true;
  canvas.classList.remove('playing');
  sound.setHum(false);
  const me = S.view;
  const iWon = S.mode === 'local' ? null : winner === me;
  let title, color;
  if (S.mode === 'local') { title = winner === 0 ? 'PLAYER 1 WINS' : 'PLAYER 2 WINS'; color = winner === 0 ? '#22d3ff' : '#ff2e88'; }
  else { title = iWon ? 'YOU WIN' : (S.mode === 'ai' ? `${AI_LEVELS[S.level].name.toUpperCase()} WINS` : 'YOU LOSE'); color = iWon ? '#d8ff3c' : '#ff2e88'; }
  $('rTitle').textContent = title; $('rTitle').style.color = color; $('rTitle').style.textShadow = `0 0 24px ${color}`;
  const L = S.mode === 'local' ? 0 : me, R = 1 - L;
  $('rScore').textContent = `${score[L]} – ${score[R]}`;
  const label = (sd) => (S.mode !== 'local' && sd === me ? 'Your' : sideName(sd));
  $('rL0').textContent = `${label(L)} top shot`; $('rV0').textContent = Math.round(topShot[L] * KMH) + ' km/h';
  $('rL1').textContent = `${label(R)} top shot`; $('rV1').textContent = Math.round(topShot[R] * KMH) + ' km/h';
  $('rL2').textContent = S.mode === 'local' ? 'Hits P1 · P2' : 'Your hits';
  $('rV2').textContent = S.mode === 'local' ? `${hits[0]} · ${hits[1]}` : String(hits[me]);
  const secs = Math.round(time);
  $('rV3').textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  $('rBest').classList.add('hidden');
  $('bNext').style.display = 'none';
  $('rNote').textContent = '';
  if (S.mode === 'ai' && iWon) {
    const nb = saveBest(SLUG, S.level, true);
    if (nb) { $('rBest').textContent = `★ New best: AI level ${S.level} beaten ★`; $('rBest').classList.remove('hidden'); }
    if (S.level < 4) { $('bNext').style.display = ''; $('bNext').textContent = `Next opponent: ${AI_LEVELS[S.level + 1].name}`; }
    else $('rNote').textContent = 'You beat the Glow Master. The table is yours.';
  }
  if (S.mode === 'guest') $('rNote').textContent = 'Either player can ask for a rematch.';
  if (iWon) sound.win(); else if (iWon === false) sound.lose(); else sound.win();
  show('results');
}

// ---------------------------------------------------------------------------
// Events → feedback

function handleEvents(evs) {
  for (const e of evs) {
    const P = (x, y) => ({ x, z: y });
    switch (e.type) {
      case 'hit': {
        const col = e.who === 0 ? COLORS.p0 : COLORS.p1;
        const cx = e.x - e.nx * T.pr, cy = e.y - e.ny * T.pr;
        const k = Math.min(1, e.speed / 9);
        sparks.burst(cx, 0.03, cy, col, 4 + Math.round(k * 26), 0.8 + k * 2.2, 0.8, e.nx, e.ny, 0.45);
        rings.pulse(cx, 0.004, cy, col, 0.03, 0.06 + k * 0.06, 0.28);
        if (e.speed > 4.5) rings.pulse(e.x, 0.004, e.y, COLORS.puck, 0.05, 0.09 + k * 0.07, 0.35);
        sound.hit(e.speed);
        if (e.speed > 5.5) S.shake = Math.max(S.shake, 0.35 + k * 0.5);
        mallets[e.who].userData.flash = 1;
        puckFlash = Math.max(puckFlash, k);
        if (navigator.vibrate && isTouch && localSides().includes(e.who) && e.speed > 3) try { navigator.vibrate(12); } catch {}
        break;
      }
      case 'wall': {
        const cx = e.x - e.nx * T.pr, cy = e.y - e.ny * T.pr;
        const k = Math.min(1, e.speed / 9);
        if (e.speed > 1.5) sparks.burst(cx, 0.02, cy, COLORS.puck, 2 + Math.round(k * 10), 0.5 + k * 1.2, 0.6, e.nx, e.ny, 0.35);
        if (e.speed > 3.5) rings.pulse(cx, 0.004, cy, COLORS.puck, 0.02, 0.05 + k * 0.06, 0.25);
        sound.wall(e.speed);
        break;
      }
      case 'goal': {
        const col = e.scorer === 0 ? COLORS.p0 : COLORS.p1;
        S.goalT = 0; S.goalScorer = e.scorer;
        const gz = e.scorer === 0 ? -T.hl : T.hl;
        goalFlash.color.copy(col); goalFlash.position.set(0, 0.25, gz); goalFlash.intensity = 9;
        for (let i = 0; i < 3; i++) sparks.burst((Math.random() - 0.5) * 0.3, 0.06, gz, i === 1 ? COLORS.puck : col, 40, 2.2, 1.6, 0, e.scorer === 0 ? 0.6 : -0.6, 1.1);
        rings.pulse(0, 0.004, gz, col, 0.1, 0.55, 0.7);
        S.shake = 1;
        const mine = S.mode === 'local' ? true : e.scorer === S.view;
        sound.goal(mine);
        const sc = scoreArr();
        const who = S.mode === 'local' ? (e.scorer === 0 ? 'PLAYER 1 SCORES' : 'PLAYER 2 SCORES') : (mine ? 'YOU SCORE' : `${sideName(e.scorer)} SCORES`);
        banner('GOAL!', `${who} · ${sc[S.mode === 'local' ? 0 : S.view]}–${sc[S.mode === 'local' ? 1 : 1 - S.view]}`, '#' + col.getHexString(), 1700);
        updateHUD();
        if (navigator.vibrate && isTouch) try { navigator.vibrate(mine ? [30, 40, 60] : 80); } catch {}
        break;
      }
      case 'serve': {
        puck.visible = true; trail.reset(); S.goalT = -1;
        const sc = scoreArr();
        const mpA = sc[0] === WIN_SCORE - 1, mpB = sc[1] === WIN_SCORE - 1;
        if (!(mpA || mpB)) {
          const who = S.mode === 'local' ? (e.server === 0 ? 'Player 1 serves' : 'Player 2 serves') : (e.server === S.view ? 'Your serve' : `${sideName(e.server)} serves`);
          banner('', who, '#fff', 900);
        }
        sound.beep();
        updateHUD();
        break;
      }
      case 'matchpoint': {
        const sc = scoreArr();
        const both = sc[0] === WIN_SCORE - 1 && sc[1] === WIN_SCORE - 1;
        const label = both ? 'Next goal wins' : (S.mode === 'local' ? `${e.who === 0 ? 'Player 1' : 'Player 2'} to win` : (e.who === S.view ? 'One more to win' : `${sideName(e.who)} is one away`));
        banner(both ? 'SUDDEN DEATH' : 'MATCH POINT', label, '#d8ff3c', 1500);
        sound.matchPoint();
        break;
      }
      case 'go': sound.beep(true); break;
      case 'stall': hint('Puck stalled — nudged back into play', 2000); sound.stall(); break;
      case 'over': break;
    }
  }
}
let puckFlash = 0;

// ---------------------------------------------------------------------------
// Online glue

function resetOnlinePanel() {
  $('onChoose').classList.remove('hidden');
  $('onWait').classList.add('hidden');
  $('onStatus').textContent = ''; $('onStatus').classList.remove('err');
  if (net) { const n = net; net = null; n.close(); }
}
function netHandlers() {
  return {
    onStatus(text, code) {
      if (text === 'WAITING') {
        $('onChoose').classList.add('hidden'); $('onWait').classList.remove('hidden');
        $('codeOut').textContent = code;
        $('onStatus').textContent = 'Waiting for your friend to join…';
      } else $('onStatus').textContent = text;
      $('onStatus').classList.remove('err');
    },
    onError(text) {
      net = null;
      if (S.state === 'menu') { $('onChoose').classList.remove('hidden'); $('onWait').classList.add('hidden'); $('onStatus').textContent = text; $('onStatus').classList.add('err'); }
      else toMenu(text);
    },
    onOpen() {
      if (net.role === 'host') {
        startMatch('host');
        net.send({ t: 'hello', v: 1 });
      } else {
        startMatch('guest');
      }
      lastGuestMsg = performance.now();
    },
    onClose(reason) { net = null; if (S.state !== 'menu') toMenu(reason); else { $('onStatus').textContent = reason; $('onStatus').classList.add('err'); } },
    onData(d) {
      if (S.mode === 'host') {
        if (d.t === 'in' && Number.isFinite(d.x) && Number.isFinite(d.y)) { guestTarget = { x: d.x, y: d.y }; lastGuestMsg = performance.now(); }
        else if (d.t === 'rematch') hostRematch();
      } else if (S.mode === 'guest') {
        if (d.t === 's') guestSnapshot(d);
      }
    },
  };
}
$('bHost').addEventListener('click', () => {
  sound.unlock(); sound.ui();
  if (net) net.close();
  net = new Net(netHandlers());
  net.host();
});
$('bJoin').addEventListener('click', () => {
  sound.unlock(); sound.ui();
  if (net) net.close();
  net = new Net(netHandlers());
  net.join($('codeIn').value);
});
$('codeIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('bJoin').click(); });
$('bOnBack').addEventListener('click', () => { sound.ui(); resetOnlinePanel(); panel('pMain'); });

function hostRematch() {
  if (S.mode !== 'host' || !S.match) return;
  S.match.reset(0);
  S.goalT = -1; S.matchTime = 0; S.resultsShown = false;
  puck.visible = true; trail.reset();
  S.state = 'playing'; show(null); canvas.classList.add('playing');
  sound.setHum(true);
  hostEvents.push({ type: 'rematch' });
  banner('REMATCH', 'first to 7', '#d8ff3c', 1100);
  updateHUD();
}

function hostNetStep(dt, events) {
  if (S.mode !== 'host' || !net) return;
  for (const e of events) hostEvents.push(compactEvent(e));
  hostSendT += dt;
  if (hostSendT >= 1 / 30) {
    hostSendT = 0;
    const snap = S.match.snapshot();
    snap.t = 's';
    snap.ev = hostEvents.splice(0);
    snap.h = S.match.hits; snap.mt = Math.round(S.matchTime);
    net.send(snap);
  }
  if (performance.now() - lastGuestMsg > 8000) toMenu('Your opponent stopped responding.');
}
function compactEvent(e) {
  const o = { type: e.type };
  for (const k of ['who', 'scorer', 'winner', 'server']) if (e[k] !== undefined) o[k] = e[k];
  for (const k of ['speed', 'x', 'y', 'nx', 'ny']) if (e[k] !== undefined) o[k] = Math.round(e[k] * 1000) / 1000;
  return o;
}
function guestSnapshot(d) {
  const now = performance.now();
  if (!Array.isArray(d.p) || !Array.isArray(d.m)) return;
  G.snaps.push({ t: now, p: d.p, m: d.m });
  if (G.snaps.length > 30) G.snaps.shift();
  const prevPhase = G.phase;
  G.score = d.s || G.score; G.phase = d.ph; G.phaseT = d.pt; G.server = d.sv; G.winner = d.wn;
  G.topShot = d.ts || G.topShot; G.hits = d.h || G.hits; G.time = d.mt || 0;
  const evs = Array.isArray(d.ev) ? d.ev : [];
  for (const e of evs) if (e.type === 'rematch') {
    S.goalT = -1; S.resultsShown = false; trail.reset(); puck.visible = true;
    if (S.state === 'results') { S.state = 'playing'; show(null); canvas.classList.add('playing'); sound.setHum(true); }
    banner('REMATCH', 'first to 7', '#d8ff3c', 1100);
  }
  handleEvents(evs.filter((e) => e.type !== 'rematch'));
  updateHUD();
  if (G.phase === 'over' && prevPhase !== 'over' && !S.resultsShown) showResults(G.winner, G.score, G.topShot, G.hits, G.time);
}
function guestStep(dt) {
  if (S.mode !== 'guest' || !net) return;
  // own mallet: predicted locally with the same speed cap the host applies
  const t = input.target[1];
  const n = driveMallet(G.myMallet, 1, t.x, t.y, dt, T.malletMax);
  G.myMallet.x = n.x; G.myMallet.y = n.y;
  G.lastSend += dt;
  if (G.lastSend >= 1 / 30) {
    G.lastSend = 0;
    net.send({ t: 'in', x: Math.round(t.x * 1e4) / 1e4, y: Math.round(t.y * 1e4) / 1e4 });
  }
  if (G.snaps.length && performance.now() - G.snaps[G.snaps.length - 1].t > 8000) toMenu('Lost connection to the host.');
}
function guestInterp() {
  const sn = G.snaps;
  if (!sn.length) return null;
  const rt = performance.now() - 100;
  let a = sn[0], b = sn[sn.length - 1];
  for (let i = 0; i < sn.length - 1; i++) if (sn[i].t <= rt && sn[i + 1].t >= rt) { a = sn[i]; b = sn[i + 1]; break; }
  if (rt >= b.t) {
    // extrapolate a little past the newest snapshot
    const e = Math.min(0.1, (rt - b.t) / 1000);
    return { px: b.p[0] + b.p[2] * e, py: b.p[1] + b.p[3] * e, vx: b.p[2], vy: b.p[3], m0x: b.m[0], m0y: b.m[1] };
  }
  const k = b.t > a.t ? (rt - a.t) / (b.t - a.t) : 1;
  const L = (u, v) => u + (v - u) * k;
  return { px: L(a.p[0], b.p[0]), py: L(a.p[1], b.p[1]), vx: b.p[2], vy: b.p[3], m0x: L(a.m[0], b.m[0]), m0y: L(a.m[1], b.m[1]) };
}

// ---------------------------------------------------------------------------
// Main loop

let last = performance.now();
let running = true;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    running = false;
    if (S.state === 'playing' && (S.mode === 'ai' || S.mode === 'local')) pause();
  } else { running = true; last = performance.now(); requestAnimationFrame(frame); }
});

const tmpCol = new THREE.Color();
function frame(now) {
  if (!running) return;
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  const ff = window.__glowpuck && window.__glowpuck.ffSteps; // test hook: extra simulated steps per frame
  if (ff && S.state === 'playing' && S.match && S.mode !== 'guest') for (let i = 0; i < ff; i++) simStep(1 / 60);
  simStep(dt);
  render(now, dt);
}

function simStep(dt) {

  let events = [];
  const live = S.state === 'playing' || S.state === 'results' || (S.state === 'paused' && (S.mode === 'host' || S.mode === 'guest'));
  if (live && S.mode && S.mode !== 'guest' && S.match) {
    if (S.state === 'playing') keyboardStep(dt);
    const m = S.match;
    m.targets[0] = input.target[0];
    const ap = window.__glowpuck && window.__glowpuck.autopilot;
    if (ap) { if (!S.autoAI || S.autoAI.level !== ap) S.autoAI = new AIController(ap, 0); m.targets[0] = S.autoAI.update(m.world, dt); }
    if (S.mode === 'ai') m.targets[1] = S.ai.update(m.world, dt);
    else if (S.mode === 'local') m.targets[1] = input.target[1];
    else if (S.mode === 'host') m.targets[1] = guestTarget || m.targets[1];
    events = m.update(dt);
    if (m.phase !== 'over') S.matchTime += dt;
    hostNetStep(dt, events);
    handleEvents(events);
    if (m.phase === 'over' && !S.resultsShown && S.state !== 'menu') {
      if (S.state === 'paused') show(null);
      showResults(m.winner, m.score, m.topShot, m.hits, S.matchTime);
      if (S.mode === 'host') { /* guest learns about it from the snapshot */ }
    }
  } else if (live && S.mode === 'guest') {
    if (S.state === 'playing') keyboardStep(dt);
    guestStep(dt);
  }

}

function render(now, dt) {
  if (S.state === 'menu') {
    menuCamera(dt);
    // idle demo: puck drifts lazily around
    const t = now / 1000;
    puck.position.set(Math.sin(t * 0.7) * 0.35, 0, Math.sin(t * 0.43) * 0.7);
    mallets[0].position.set(Math.sin(t * 0.7 + 0.4) * 0.3, 0, 0.85);
    mallets[1].position.set(Math.sin(t * 0.7 - 0.3) * 0.3, 0, -0.85);
    trail.update(puck.position.x, 0.006, puck.position.z, 0);
  } else if (S.mode) {
    let px, py, pvx = 0, pvy = 0, m0, m1;
    if (S.mode === 'guest') {
      const g = guestInterp();
      if (g) { px = g.px; py = g.py; pvx = g.vx; pvy = g.vy; m0 = { x: g.m0x, y: g.m0y }; }
      else { px = 0; py = 0; m0 = { x: 0, y: T.hl - 0.22 }; }
      m1 = G.myMallet;
    } else {
      const w = S.match.world;
      px = w.puck.x; py = w.puck.y; pvx = w.puck.vx; pvy = w.puck.vy; m0 = w.mallets[0]; m1 = w.mallets[1];
    }
    mallets[0].position.set(m0.x, 0, m0.y);
    mallets[1].position.set(m1.x, 0, m1.y);
    // goal: puck drops into the pocket
    let pyH = 0;
    if (S.goalT >= 0) {
      S.goalT += dt;
      pyH = -Math.min(0.12, S.goalT * S.goalT * 1.6);
      if (S.goalT > 0.45) puck.visible = false;
    } else puck.visible = true;
    puck.position.set(px, pyH, py);
    const sp = Math.hypot(pvx, pvy);
    trail.update(px, 0.006, py, S.goalT >= 0 ? 0 : sp);
    updateCamera(dt);
  }
  // emissive pulses
  puckFlash = Math.max(0, puckFlash - dt * 3);
  puck.userData.rim.emissiveIntensity = 1.35 + puckFlash * 2.5;
  puckLight.intensity = 0.35 + puckFlash * 1.2;
  for (const m of mallets) {
    m.userData.flash = Math.max(0, (m.userData.flash || 0) - dt * 4);
    m.userData.glow.emissiveIntensity = 1.3 + m.userData.flash * 3;
  }
  // goal celebration lights
  goalFlash.intensity = Math.max(0, goalFlash.intensity - dt * 6);
  const celebrating = S.goalT >= 0 && S.goalT < 2.0;
  for (let i = 0; i < 2; i++) {
    const base = i === 0 ? COLORS.p0 : COLORS.p1;
    if (celebrating) {
      const sc = S.goalScorer === 0 ? COLORS.p0 : COLORS.p1;
      const blink = Math.sin(S.goalT * 22) > 0 ? 1 : 0.25;
      table.led[i].emissive.copy(sc); table.led[i].emissiveIntensity = 1 + blink * 3;
      table.goalLights[i].emissive.copy(sc); table.goalLights[i].emissiveIntensity = blink * 4;
    } else {
      table.led[i].emissive.copy(base); table.led[i].emissiveIntensity = 2.2;
      table.goalLights[i].emissive.copy(base); table.goalLights[i].emissiveIntensity = 0.7;
    }
  }
  if (S.state === 'menu') board.draw(['GLOW', 'PUCK'], [7, 7], ['#22d3ff', '#ff2e88'], 'INSERT COIN');
  S.shake = Math.max(0, S.shake - dt * 2.5);
  sparks.update(dt);
  rings.update(dt);
  composer.render(dt);
}

updateControlsText();
buildLevels();
requestAnimationFrame(frame);

// debug/test hooks (harmless in production)
window.__glowpuck = {
  get state() { return S.state; }, get mode() { return S.mode; },
  get match() { return S.match; }, get guest() { return G; },
  startMatch, toMenu,
  dbg: { scene, bloom, key, fill, glow0, glow1, table, renderer, mallets, puck, trail },
  forceScore(a, b) { if (S.match) { S.match.score = [a, b]; updateHUD(); } },
};
