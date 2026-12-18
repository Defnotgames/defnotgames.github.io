// Rooftop Rush — game orchestration: menus, modes, input, cameras, rendering
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { World } from './world.js';
import { Character, SKINS } from './character.js';
import { Track, makePlayer, stepPlayer, DT, MIN_SPEED, MAX_SPEED, CHUNKS } from './sim.js';
import { Particles, SpeedLines } from './fx.js';
import { Sfx } from './audio.js';
import { droneModel } from './models.js';
import { planAction } from './autopilot.js';

const GAME_ID = 'rooftop-rush';
const QS = new URLSearchParams(location.search);
const TEST = QS.has('test'); // headless test mode: lets the sim catch up on slow software GL
const TEST_START = TEST ? (+QS.get('start') || 0) : 0;
const TEST_AUTO = TEST && QS.has('auto');
const $ = (id) => document.getElementById(id);
const isTouch = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window && navigator.maxTouchPoints > 0);

// ───────────── persistence ─────────────
const SAVE_KEY = 'rooftop-rush-save-v1';
const DEFAULT_SAVE = { coins: 0, owned: ['dash'], skin: 'dash', missions: {}, best: 0, muted: false, hinted: false };
let save = loadSave();
function loadSave() {
  try { return Object.assign({}, DEFAULT_SAVE, JSON.parse(localStorage.getItem(SAVE_KEY)) || {}); } catch { return Object.assign({}, DEFAULT_SAVE); }
}
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch {} }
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
function arcadeBest() { try { return (JSON.parse(localStorage.getItem('dng-best-v1')) || {})[GAME_ID] || 0; } catch { return 0; } }

// ───────────── missions ─────────────
const MISSIONS = [
  { id: 'coins100', title: 'Coin Collector', desc: 'Collect 100 coins in one run', goal: 100, stat: p => p.stats.coins, reward: 150 },
  { id: 'slide15', title: 'Limbo Legend', desc: 'Slide under 15 obstacles', goal: 15, stat: p => p.stats.slideUnders, reward: 200, boost: { boardAll: 3, pipes: 3, slalom: 2, boardGap: 2 } },
  { id: 'run1000', title: 'City Crosser', desc: 'Run 1,000 m', goal: 1000, stat: p => p.z - 2, reward: 250, unit: 'm' },
  { id: 'jump20', title: 'Hurdle Hero', desc: 'Jump over 20 obstacles', goal: 20, stat: p => p.stats.jumpOvers, reward: 200, boost: { hurdleRows: 3, warmup: 2, zigzag: 2 } },
  { id: 'near5', title: 'Close Shave', desc: 'Pull off 5 near misses', goal: 5, stat: p => p.stats.near, reward: 250 },
  { id: 'zip3', title: 'Line Rider', desc: 'Ride 3 zip-lines', goal: 3, stat: p => p.stats.zips, reward: 300, boost: { zip: 5 }, minTier: 1 },
  { id: 'power3', title: 'Power Hungry', desc: 'Grab 3 power-ups', goal: 3, stat: p => p.stats.powers, reward: 250, boost: { powerRun: 5 } },
  { id: 'dj25', title: 'Flip Master', desc: 'Double-jump 25 times', goal: 25, stat: p => p.stats.djumps, reward: 200 },
  { id: 'clean800', title: 'Untouchable', desc: 'Run 800 m without stumbling', goal: 800, stat: p => p.stats.cleanRun, reward: 350, unit: 'm' },
  { id: 'score15k', title: 'High Roller', desc: 'Score 15,000 points', goal: 15000, stat: p => p.score, reward: 400 },
];

// ───────────── renderer ─────────────
const canvas = $('game');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: 'high-performance' });
  if (!renderer.getContext()) throw new Error('no ctx');
} catch (e) {
  $('fatal').classList.remove('hidden');
  ['menu', 'topbar'].forEach(id => $(id).classList.add('hidden'));
  throw e;
}
const quality = { shadow: isTouch ? 1024 : 2048, pr: Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2), bloom: !isTouch };
renderer.setPixelRatio(quality.pr);
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const world = new World(renderer, quality);
const scene = world.scene;
const particles = new Particles(scene);
const sfx = new Sfx();
sfx.muted = !!save.muted;

const mainCam = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1400);
scene.add(mainCam);
let composer = null, bloom = null;
if (quality.bloom) {
  composer = new EffectComposer(renderer);
  composer.setPixelRatio(quality.pr);
  composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, mainCam));
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.45, 0.88);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
}

// ───────────── views (one per player) ─────────────
const NONE = {};
function makeView(i) {
  const cam = i === 0 ? mainCam : new THREE.PerspectiveCamera(60, 1, 0.1, 1400);
  if (i > 0) scene.add(cam);
  const char = new Character(i === 0 ? save.skin : 'neon');
  scene.add(char.root);
  const drone = droneModel(); scene.add(drone);
  const shield = new THREE.Mesh(new THREE.SphereGeometry(1.15, 28, 18), new THREE.MeshPhysicalMaterial({ color: '#59b8ff', transparent: true, opacity: 0.18, emissive: '#2a7fff', emissiveIntensity: 0.6, roughness: 0.05, clearcoat: 1, depthWrite: false }));
  shield.visible = false; scene.add(shield);
  const trolley = new THREE.Group();
  const tm = new THREE.MeshStandardMaterial({ color: '#d33', metalness: 0.6, roughness: 0.35 });
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 16), new THREE.MeshStandardMaterial({ color: '#333', metalness: 0.7, roughness: 0.3 })); wheel.rotation.z = Math.PI / 2; wheel.position.y = 0.12; trolley.add(wheel);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.3), tm); body.position.y = -0.05; trolley.add(body);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 8), tm); rod.position.y = -0.4; trolley.add(rod);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.6, 8), new THREE.MeshStandardMaterial({ color: '#222' })); bar.rotation.z = Math.PI / 2; bar.position.y = -0.62; trolley.add(bar);
  trolley.visible = false; scene.add(trolley);
  const lines = new SpeedLines(cam);
  return { i, cam, char, drone, shield, trolley, lines, player: null, queue: [], flying: [], shake: 0, fov: 60, groundY: 0, camPos: new THREE.Vector3(), introT: 1, introFrom: new THREE.Vector3(), lastX: 0, coinCombo: 0, lastCoinT: 0, hud: null, toasts: $(i === 0 ? 'toasts1' : 'toasts2'), droneRel: new THREE.Vector3(0, 6, 16), deathCam: null, vp: [0, 0, 1, 1] };
}
const views = [makeView(0), makeView(1)];
views[1].char.root.visible = false; views[1].drone.visible = false;

// ───────────── game state ─────────────
let state = 'menu'; // menu | missions | shop | countdown | play | paused | over
let gameType = 'endless';
let mission = null;
let track = null;
let active = []; // views in play
let acc = 0, runTime = 0, overT = 0, overDone = false, winner = null;
let countdownT = 0;
let menuT = 0;
let shopSel = save.skin;

function newTrack(seed, opts = {}) {
  world.clearChunks();
  const t = new Track(seed, opts);
  for (const c of t.chunks) world.addChunk(c);
  t.onChunk = c => world.addChunk(c);
  t.ensure(320);
  return t;
}

function showScreen(id) {
  for (const s of ['menu', 'missions', 'shop', 'pause', 'results']) $(s).classList.toggle('hidden', s !== id);
  const inGame = state === 'play' || state === 'countdown';
  $('topbar').classList.toggle('hidden', inGame);
  $('pauseBtn').classList.toggle('hidden', !inGame);
  const hudOn = inGame || state === 'paused';
  $('hud1').classList.toggle('hidden', !hudOn);
  $('hud2').classList.toggle('hidden', !(hudOn && gameType === 'race'));
  $('divider').classList.toggle('hidden', !(hudOn && gameType === 'race'));
}

function refreshMenu() {
  const best = Math.max(save.best || 0, arcadeBest());
  $('mBest').textContent = `${best.toLocaleString()} m`;
  $('mCoins').innerHTML = `<i class="coin-i"></i> ${save.coins.toLocaleString()}`;
  $('mMis').textContent = `${Object.keys(save.missions).filter(k => save.missions[k]).length}/${MISSIONS.length}`;
  $('ctrlDesk').classList.toggle('hidden', isTouch);
  $('ctrlTouch').classList.toggle('hidden', !isTouch);
  const rb = $('bRace');
  if (isTouch) { rb.disabled = true; rb.innerHTML = '👥 2-Player Race <small>needs a keyboard</small>'; }
  $('muteBtn').textContent = sfx.muted ? '🔇' : '🔊';
}

function goMenu() {
  state = 'menu'; gameType = 'endless'; mission = null;
  sfx.musicOn = false;
  if (!track || active.length) track = newTrack(12345);
  active = [];
  views[1].char.root.visible = false; views[1].drone.visible = false; views[1].shield.visible = false; views[1].trolley.visible = false;
  const v = views[0];
  v.player = null; v.shield.visible = false; v.trolley.visible = false;
  v.char.setSkin(save.skin);
  v.char.root.position.set(0, 0, -6); v.char.root.rotation.set(0, 0, 0);
  v.drone.position.set(3, 4, -2);
  for (const el of [$('toasts1'), $('toasts2')]) el.innerHTML = '';
  refreshMenu();
  showScreen('menu');
}

// ───────────── starting runs ─────────────
function startRun(type, mis = null) {
  sfx.init();
  gameType = type; mission = mis;
  const seed = (Math.random() * 1e9) >>> 0;
  const seq = TEST && QS.get('chunks') ? QS.get('chunks').split(',').map(n => ({ def: CHUNKS.find(c => c.name === n), perm: [-1, 0, 1] })).filter(q => q.def) : null;
  track = newTrack(seed, Object.assign({ startZ: TEST_START, sequence: seq, forcePower: TEST ? QS.get('power') : null }, mis ? { boost: mis.boost, minTier: mis.minTier || 0 } : {}));
  active = type === 'race' ? [views[0], views[1]] : [views[0]];
  const p1skin = save.skin;
  views[0].char.setSkin(p1skin);
  const idx = SKINS.findIndex(s => s.id === p1skin);
  views[1].char.setSkin(SKINS[(idx + 1) % SKINS.length].id);
  views[1].char.root.visible = type === 'race'; views[1].drone.visible = type === 'race';
  active.forEach((v, k) => {
    const p = makePlayer(k + 1);
    p.z = p.prevZ = TEST_START + 2;
    if (type === 'race') { p.lane = k === 0 ? -1 : 1; p.x = p.prevX = p.lane * 2.2; p.prevLane = p.lane; }
    v.player = p; v.queue.length = 0; v.flying.length = 0; v.shake = 0; v.groundY = 0; v.coinCombo = 0;
    v.lastX = p.x; v.deathCam = null; v.fov = 60;
    v.introFrom.copy(mainCam.position); v.introT = type === 'race' ? 1 : 0;
    v.droneRel.set(p.x > 0 ? -1.8 : 1.8, 3.6, 2.6); // drone starts close, then falls back
    v.drone.visible = true;
    v.char.djT = 9; v.char.landT = 9;
    v.toasts.innerHTML = '';
  });
  views[0].drone.visible = true;
  acc = 0; runTime = 0; overT = 0; overDone = false; winner = null;
  buildHud();
  if (type === 'race') {
    state = 'countdown'; countdownT = 3.0;
    $('countdown').classList.remove('hidden');
  } else {
    state = 'play';
    toast(views[0], mis ? mis.title : 'GO!', '#ffd23d');
    if (mis) toast(views[0], mis.desc, '#fff');
    sfx.play('go');
    if (isTouch && !save.hinted) { const h = $('touchHint'); h.classList.remove('hidden'); h.style.opacity = 1; setTimeout(() => { h.style.opacity = 0; setTimeout(() => h.classList.add('hidden'), 600); }, 3500); save.hinted = true; persist(); }
  }
  sfx.musicOn = true;
  showScreen(null);
  canvas.focus();
}

function restart() { startRun(gameType, mission); }

// ───────────── HUD ─────────────
function buildHud() {
  for (const v of views) v.hud = null;
  const make = (v, el) => {
    const race = gameType === 'race';
    el.innerHTML = `${race ? `<div class="ptag" style="background:${v.i === 0 ? '#ff7a2f' : '#22b8ff'}">P${v.i + 1} · ${v.i === 0 ? 'WASD' : 'ARROWS'}</div>` : ''}
      <div class="big"><span data-k="dist">0</span><small>m</small></div>
      <div class="pill" data-k="scoreP">★ <span data-k="score">0</span></div>
      <div class="pill"><i class="coin-i"></i> <span data-k="coins">0</span></div>
      <div class="pows" data-k="pows"></div>
      <div class="chase hidden" data-k="chase">⚠ DRONE ON YOUR TAIL</div>
      ${mission && !race ? `<div class="mission-hud"><div>${mission.desc}</div><div style="opacity:.8" data-k="mprog"></div><div class="bar"><i data-k="mbar" style="width:0%"></i></div></div>` : ''}`;
    const q = k => el.querySelector(`[data-k="${k}"]`);
    v.hud = { el, dist: q('dist'), score: q('score'), coins: q('coins'), pows: q('pows'), chase: q('chase'), mprog: q('mprog'), mbar: q('mbar'), last: {} };
  };
  make(views[0], $('hud1'));
  if (gameType === 'race') make(views[1], $('hud2'));
  layoutHud();
}
function layoutHud() {
  const race = gameType === 'race';
  $('hud1').style.right = race ? '50%' : '0';
  $('toasts1').style.left = race ? '25%' : '50%';
  $('toasts2').style.left = '75%';
}
const POW_ICON = { magnet: '🧲', double: '✖2', jet: '🚀', shield: '🛡️' };
function updateHud(v) {
  const p = v.player, h = v.hud; if (!p || !h) return;
  const set = (k, val) => { if (h.last[k] !== val) { h.last[k] = val; h[k].textContent = val; } };
  set('dist', Math.max(0, Math.floor(p.z - 2)).toLocaleString());
  set('score', Math.floor(p.score).toLocaleString());
  set('coins', p.coins.toLocaleString());
  const pw = [];
  if (p.shield > 0) pw.push(['shield', 1]);
  if (p.magnet > 0) pw.push(['magnet', p.magnet / 10]);
  if (p.dbl > 0) pw.push(['double', p.dbl / 12]);
  if (p.jet > 0) pw.push(['jet', p.jet / 5.5]);
  const sig = pw.map(x => x[0] + Math.ceil(x[1] * 20)).join(',');
  if (h.last.pw !== sig) { h.last.pw = sig; h.pows.innerHTML = pw.map(([k, f]) => `<div class="pow">${POW_ICON[k]}<div class="bar"><i style="width:${Math.round(f * 100)}%"></i></div></div>`).join(''); }
  const ch = p.chase > 0 && !p.dead;
  if (h.last.ch !== ch) { h.last.ch = ch; h.chase.classList.toggle('hidden', !ch); }
  if (mission && h.mprog) {
    const val = Math.min(mission.goal, Math.floor(mission.stat(p)));
    const txt = `${val.toLocaleString()} / ${mission.goal.toLocaleString()}${mission.unit ? ' ' + mission.unit : ''}`;
    if (h.last.mp !== txt) { h.last.mp = txt; h.mprog.textContent = txt; h.mbar.style.width = `${(val / mission.goal) * 100}%`; }
  }
}
function toast(v, text, color = '#fff') {
  const d = document.createElement('div');
  d.className = 'toast'; d.textContent = text; d.style.color = color;
  v.toasts.appendChild(d);
  while (v.toasts.children.length > 3) v.toasts.firstChild.remove();
  setTimeout(() => d.remove(), 1150);
}

// ───────────── input ─────────────
const KEYMAP1 = { KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyW: 'jump', ArrowUp: 'jump', Space: 'jump', KeyS: 'slide', ArrowDown: 'slide' };
const KEYMAP2 = { KeyA: [0, 'left'], KeyD: [0, 'right'], KeyW: [0, 'jump'], KeyS: [0, 'slide'], Space: [0, 'jump'], ArrowLeft: [1, 'left'], ArrowRight: [1, 'right'], ArrowUp: [1, 'jump'], ArrowDown: [1, 'slide'] };
function push(v, act) { if (v && v.player && !v.player.dead && v.queue.length < 4) v.queue.push({ [act]: true }); }
window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) e.preventDefault();
  if (code === 'KeyM') { toggleMute(); return; }
  if (code === 'Escape' || code === 'KeyP') {
    if (state === 'play' || state === 'countdown') pauseGame();
    else if (state === 'paused') resumeGame();
    else if (state === 'missions' || state === 'shop') goMenu();
    return;
  }
  if (e.repeat) return;
  if (state === 'play') {
    if (gameType === 'race') { const m = KEYMAP2[code]; if (m) push(views[m[0]], m[1]); }
    else { const a = KEYMAP1[code]; if (a) push(views[0], a); }
  } else if (state === 'over' && overDone && (code === 'Enter' || code === 'Space')) restart();
  else if (state === 'menu' && code === 'Enter') startRun('endless');
});
// swipe
let tStart = null;
canvas.addEventListener('touchstart', (e) => { e.preventDefault(); sfx.init(); const t = e.changedTouches[0]; tStart = { x: t.clientX, y: t.clientY, fired: false }; }, { passive: false });
canvas.addEventListener('touchmove', (e) => {
  e.preventDefault();
  if (!tStart || state !== 'play') return;
  const t = e.changedTouches[0];
  const dx = t.clientX - tStart.x, dy = t.clientY - tStart.y;
  const th = Math.max(22, Math.min(innerWidth, innerHeight) * 0.045);
  if (Math.abs(dx) < th && Math.abs(dy) < th) return;
  const act = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'slide' : 'jump');
  push(views[0], act);
  tStart = { x: t.clientX, y: t.clientY, fired: true };
}, { passive: false });
canvas.addEventListener('touchend', (e) => { e.preventDefault(); tStart = null; }, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());
// pointer swipe for mouse users too (drag)
let mStart = null;
canvas.addEventListener('mousedown', e => { mStart = { x: e.clientX, y: e.clientY }; });
window.addEventListener('mouseup', () => { mStart = null; });
canvas.addEventListener('mousemove', e => {
  if (!mStart || state !== 'play') return;
  const dx = e.clientX - mStart.x, dy = e.clientY - mStart.y;
  if (Math.abs(dx) < 40 && Math.abs(dy) < 40) return;
  push(views[0], Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'slide' : 'jump'));
  mStart = { x: e.clientX, y: e.clientY };
});

function toggleMute() { sfx.init(); sfx.setMuted(!sfx.muted); save.muted = sfx.muted; persist(); $('muteBtn').textContent = sfx.muted ? '🔇' : '🔊'; }
function pauseGame() { if (state !== 'play' && state !== 'countdown') return; state = 'paused'; showScreen('pause'); $('countdown').classList.add('hidden'); }
function resumeGame() { if (state !== 'paused') return; state = countdownT > 0 ? 'countdown' : 'play'; if (state === 'countdown') $('countdown').classList.remove('hidden'); showScreen(null); canvas.focus(); }

// buttons
const click = (id, fn) => $(id).addEventListener('click', () => { sfx.init(); sfx.play('click'); fn(); });
click('bEndless', () => startRun('endless'));
click('bRace', () => startRun('race'));
click('bMissions', () => { state = 'missions'; renderMissions(); showScreen('missions'); });
click('bMisBack', goMenu);
click('bShop', () => { state = 'shop'; shopSel = save.skin; renderShop(); showScreen('shop'); });
click('bShopBack', () => { views[0].char.setSkin(save.skin); goMenu(); });
click('bSkinAct', shopAction);
click('bResume', resumeGame);
click('bRestart', restart);
click('bQuit', goMenu);
click('bAgain', restart);
click('bMenu', goMenu);
click('muteBtn', toggleMute);
$('pauseBtn').addEventListener('click', pauseGame);
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); else last = performance.now(); });

function renderMissions() {
  $('mlist').innerHTML = MISSIONS.map((m, i) => `<button class="mission ${save.missions[m.id] ? 'done' : ''}" data-i="${i}"><span class="n">${save.missions[m.id] ? '✓' : i + 1}</span><span class="t"><b>${m.title}</b><span>${m.desc}</span></span><span class="r">${save.missions[m.id] ? 'Done' : '+' + m.reward}</span></button>`).join('');
  $('mlist').querySelectorAll('.mission').forEach(b => b.addEventListener('click', () => { sfx.init(); sfx.play('click'); startRun('mission', MISSIONS[+b.dataset.i]); }));
}
function renderShop() {
  $('shopCoins').textContent = save.coins.toLocaleString();
  $('skinList').innerHTML = SKINS.map(s => {
    const own = save.owned.includes(s.id);
    return `<button class="skin ${s.id === shopSel ? 'sel' : ''}" data-id="${s.id}"><div class="sw"><i style="background:${s.hoodie}"></i><i style="background:${s.pants}"></i><i style="background:${s.scarf}"></i><i style="background:${s.shoes}"></i></div><b>${s.name}</b><span>${s.desc}</span><div class="price ${own ? 'own' : ''}">${s.id === save.skin ? '✔ Equipped' : own ? 'Owned' : `<i class="coin-i"></i> ${s.price.toLocaleString()}`}</div></button>`;
  }).join('');
  $('skinList').querySelectorAll('.skin').forEach(b => b.addEventListener('click', () => { sfx.init(); sfx.play('click'); shopSel = b.dataset.id; views[0].char.setSkin(shopSel); renderShop(); }));
  const s = SKINS.find(k => k.id === shopSel), own = save.owned.includes(s.id), btn = $('bSkinAct');
  if (s.id === save.skin) { btn.textContent = 'Equipped'; btn.disabled = true; }
  else if (own) { btn.textContent = `Equip ${s.name}`; btn.disabled = false; }
  else { btn.innerHTML = `Buy ${s.name} · <i class="coin-i"></i> ${s.price.toLocaleString()}`; btn.disabled = save.coins < s.price; }
}
function shopAction() {
  const s = SKINS.find(k => k.id === shopSel);
  if (!save.owned.includes(s.id)) {
    if (save.coins < s.price) return;
    save.coins -= s.price; save.owned.push(s.id); sfx.play('power');
  }
  save.skin = s.id; persist(); renderShop();
}

// ───────────── simulation step & events ─────────────
const tmpV = new THREE.Vector3();
function handleEvents(v) {
  const p = v.player;
  for (const e of p.events) {
    switch (e.type) {
      case 'jump': sfx.play('jump'); particles.burst(p.x, p.y + 0.05, -p.z, 6, { color: [0.85, 0.8, 0.72], speed: 1.5, life: 0.45, size: 0.35, up: 0.4, vz: 3 }); break;
      case 'djump': sfx.play('djump'); v.char.onDoubleJump(); particles.burst(p.x, p.y + 0.4, -p.z, 18, { color: [0.6, 0.85, 1], speed: 4, life: 0.4, size: 0.18, up: 0.2, drag: 5 }); break;
      case 'land': {
        v.char.onLand(); sfx.play('land', e.v);
        const n = Math.min(22, 4 + Math.floor(e.v * 0.8));
        particles.burst(e.x, e.y + 0.08, -e.z, n, { color: [0.82, 0.78, 0.7], speed: 2.2 + e.v * 0.08, life: 0.6, size: 0.45, sizeEnd: 1.1, up: 0.25, alpha: 0.55, drag: 3.5, vz: 2 });
        if (e.v > 17) v.shake = Math.max(v.shake, 0.12);
        break;
      }
      case 'slide': sfx.play('slide'); break;
      case 'lane': sfx.play('lane'); break;
      case 'bump': sfx.play('bump'); v.shake = Math.max(v.shake, 0.05); break;
      case 'fastfall': sfx.play('fastfall'); break;
      case 'coin': {
        const now = runTime;
        v.coinCombo = now - v.lastCoinT < 0.45 ? v.coinCombo + 1 : 0; v.lastCoinT = now;
        sfx.play('coin', v.coinCombo);
        if (e.pulled) v.flying.push({ x: e.x, y: e.y, z: e.z, t: 0 });
        else particles.burst(e.x, e.y, -e.z, 5, { color: [1, 0.85, 0.35], speed: 2.5, life: 0.35, size: 0.22, sizeEnd: 0.05, drag: 4 });
        break;
      }
      case 'near': sfx.play('near'); toast(v, `NEAR MISS +${p.dbl > 0 ? 100 : 50}`, '#7dffea'); break;
      case 'power': {
        sfx.play(e.kind === 'jet' ? 'jet' : 'power');
        const names = { magnet: 'COIN MAGNET!', shield: 'SHIELD UP!', jet: 'JETPACK!', double: '2× SCORE!' };
        const cols = { magnet: [1, 0.35, 0.35], shield: [0.4, 0.75, 1], jet: [1, 0.7, 0.2], double: [0.75, 0.4, 1] };
        toast(v, names[e.kind], '#ffd23d');
        particles.burst(e.x, e.y + 0.3, -e.z, 30, { color: cols[e.kind], speed: 5, life: 0.6, size: 0.25, drag: 3 });
        break;
      }
      case 'shieldBreak': sfx.play('shield'); toast(v, 'SHIELD SAVED YOU!', '#59b8ff'); v.shake = 0.3; particles.burst(e.x, e.y, -e.z, 40, { color: [0.45, 0.75, 1], speed: 7, life: 0.7, size: 0.22, drag: 2.5 }); break;
      case 'stumble': sfx.play('stumble'); sfx.play('drone'); v.shake = Math.max(v.shake, 0.28); toast(v, 'STUMBLE! DRONE INCOMING', '#ff6b5b'); particles.burst(p.x, p.y + 0.2, -p.z, 12, { color: [0.8, 0.75, 0.68], speed: 3, life: 0.5, size: 0.4, alpha: 0.6 }); break;
      case 'zipStart': sfx.play('zip'); toast(v, 'ZIP-LINE!', '#fff'); break;
      case 'jetEnd': toast(v, 'Brace for landing', '#ffd9a0'); break;
      case 'death': {
        sfx.play(e.cause === 'fall' ? 'fall' : 'crash');
        v.shake = e.cause === 'fall' ? 0.15 : 0.55;
        if (e.cause !== 'fall') particles.burst(e.x, e.y + 1, -e.z + 0.3, 30, { color: [0.9, 0.85, 0.75], speed: 5, life: 0.8, size: 0.35, gravity: 6, alpha: 0.7 });
        v.deathCam = { pos: v.cam.position.clone(), look: new THREE.Vector3(p.x, p.y + 1, -p.z) };
        break;
      }
    }
  }
  p.events.length = 0;
}

function stepSim() {
  for (const v of active) {
    if (TEST_AUTO && v.i === 0 && !v.player.dead) {
      v.autoK = (v.autoK || 0) + 1;
      if (v.autoK % 6 === 1 && !v.queue.length) { const a = planAction(v.player, track); if (a) v.queue.push(a); }
    }
    const inp = v.queue.length ? v.queue.shift() : NONE;
    stepPlayer(v.player, track, inp, DT);
    handleEvents(v);
  }
}

function checkEnd(dt) {
  if (overDone || state !== 'play') return;
  if (gameType === 'race') {
    const dead = active.filter(v => v.player.dead);
    if (dead.length && !winner) {
      const alive = active.filter(v => !v.player.dead);
      winner = alive.length === 1 ? alive[0] : (Math.abs(active[0].player.z - active[1].player.z) < 0.5 ? 'draw' : active[0].player.z > active[1].player.z ? active[0] : active[1]);
      if (winner !== 'draw') toast(winner, 'WINNER!', '#ffd23d');
      for (const v of dead) toast(v, 'OUT!', '#ff6b5b');
      overT = 0;
    }
    if (winner) { overT += dt; if (overT > 1.6) finishRun(); }
    return;
  }
  const v = views[0], p = v.player;
  if (mission && !p.dead && mission.stat(p) >= mission.goal) { finishRun(true); return; }
  if (p.dead) { overT += dt; if (overT > (p.deathType === 'fall' ? 1.5 : 1.3)) finishRun(); }
}

function finishRun(success = false) {
  overDone = true; state = 'over';
  sfx.musicOn = false;
  const stats = [];
  const cell = (b, s) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`;
  let title = '', sub = '', badge = '';
  let bankCoins = 0;
  if (gameType === 'race') {
    if (winner === 'draw' || !winner) { title = "It's a draw!"; sub = 'Both runners went down together.'; }
    else {
      const w = winner;
      title = `Player ${w.i + 1} wins!`;
      sub = `P${2 - w.i} ${(active[1 - w.i].player.deathType === 'fall') ? 'fell off the edge' : active[1 - w.i].player.deathType === 'caught' ? 'got caught by the drone' : 'wiped out'} first.`;
    }
    for (const v of active) { stats.push(cell(`${Math.floor(v.player.z - 2)} m`, `P${v.i + 1} distance`)); bankCoins += v.player.coins; }
    stats.push(cell(`<i class="coin-i"></i> ${bankCoins}`, 'Coins banked'));
    $('bAgain').textContent = '↻ Rematch';
  } else {
    const p = views[0].player;
    const dist = Math.max(0, Math.floor(p.z - 2));
    bankCoins = p.coins;
    if (mission) {
      if (success) {
        const first = !save.missions[mission.id];
        save.missions[mission.id] = true;
        if (first) bankCoins += mission.reward;
        title = 'Mission complete!'; sub = `${mission.title} — ${mission.desc}`;
        badge = first ? `<div class="newbest">+${mission.reward} coin reward</div>` : '';
        sfx.play('mission');
      } else {
        title = 'Mission failed'; sub = `${mission.desc} — ${Math.floor(mission.stat(p)).toLocaleString()} / ${mission.goal.toLocaleString()}`;
      }
    } else {
      const causes = { crash: ['Wipeout!', 'You ran face-first into the rooftop clutter.'], fall: ['Long way down…', 'Mind the gaps between buildings.'], caught: ['Busted!', 'The security drone caught you after two stumbles.'] };
      [title, sub] = causes[p.deathType] || ['Run over', ''];
      const isNew = dist > (save.best || 0);
      if (isNew) { save.best = dist; badge = '<div class="newbest">★ NEW BEST ★</div>'; }
      saveBest(GAME_ID, dist, true);
    }
    stats.push(cell(`${dist.toLocaleString()} m`, 'Distance'), cell(Math.floor(p.score).toLocaleString(), 'Score'), cell(`<i class="coin-i"></i> ${p.coins}`, 'Coins'));
    $('bAgain').textContent = mission ? '↻ Try again' : '↻ Run again';
    if (!mission) sub += `  Best: ${Math.max(save.best, arcadeBest()).toLocaleString()} m`;
  }
  save.coins += bankCoins; persist();
  $('resTitle').textContent = title; $('resSub').textContent = sub; $('resBadge').innerHTML = badge;
  $('resStats').innerHTML = stats.join('');
  showScreen('results');
}

// ───────────── per-frame visuals ─────────────
function charState(v, dt) {
  const p = v.player;
  const vx = (p.x - v.lastX) / Math.max(dt, 1e-4); v.lastX = p.x;
  let mode = 'run';
  if (p.dead) mode = 'dead';
  else if (p.zip) mode = 'zip';
  else if (p.jet > 0) mode = 'jet';
  else if (p.slide > 0 && p.grounded) mode = 'slide';
  else if (!p.grounded) mode = p.fastFall ? 'fastfall' : (v.char.djT < 0.5 ? 'djump' : 'air');
  else if (p.stumbleT > 0) mode = 'stumble';
  return { mode, speed: p.speed, vx, vy: p.vy, deathType: p.deathType, stumble: p.stumbleT, landV: p.lastLandV };
}

const lookTmp = new THREE.Vector3(), desTmp = new THREE.Vector3();
function updateView(v, dt, t) {
  const p = v.player;
  const cs = charState(v, dt);
  v.char.update(dt, cs);
  v.char.root.position.set(p.x, p.y, -p.z);
  if (cs.mode === 'jet') v.char.root.position.y += Math.sin(t * 3) * 0.1;
  const sn = Math.min(1, Math.max(0, (p.speed - MIN_SPEED) / (MAX_SPEED - MIN_SPEED)));
  // drone
  const chasing = p.chase > 0 || p.dead && p.deathType === 'caught';
  let rel;
  if (p.dead && p.deathType === 'caught') rel = desTmp.set(0, 2.4, 0.4);
  else if (chasing) rel = desTmp.set(p.x > 0.5 ? -1.6 : 1.6, 2.9 + Math.sin(t * 3) * 0.2, 2.2 - Math.min(1, p.chase / 6.5) * 0.6);
  else rel = desTmp.set(p.x > 0 ? -3 : 3, 7, 18);
  v.droneRel.lerp(rel, 1 - Math.exp(-dt * (chasing ? 2.5 : 0.8)));
  v.drone.position.set(p.x + v.droneRel.x, p.y * 0.6 + v.droneRel.y, -p.z + v.droneRel.z);
  v.drone.rotation.set(-0.15 - sn * 0.1, Math.sin(t * 0.7) * 0.15, Math.sin(t * 1.3) * 0.08);
  for (const r of v.drone.userData.rotors) r.rotation.y += dt * 45;
  v.drone.userData.light.intensity = chasing ? 8 + Math.sin(t * 16) * 4 : 0;
  v.drone.userData.beam.visible = chasing;
  // shield & trolley
  v.shield.visible = (p.shield > 0 || (p.ghost > 0 && Math.sin(t * 30) > 0)) && !p.dead;
  if (v.shield.visible) { v.shield.position.set(p.x, p.y + 0.95 - (p.slide > 0 ? 0.4 : 0), -p.z); v.shield.scale.setScalar(1 + Math.sin(t * 6) * 0.03); }
  v.trolley.visible = !!p.zip;
  if (p.zip) v.trolley.position.set(p.x, p.zip.y + 0.2 - 0.5 * Math.sin(Math.PI * Math.min(1, (p.z - p.zip.z0) / (p.zip.z1 - p.zip.z0))), -p.z);
  // particles: slide dust, jet flames, magnet sparkle, run dust
  if (!p.dead) {
    if (p.slide > 0 && p.grounded && Math.random() < 0.7) particles.emit(p.x + (Math.random() - 0.5) * 0.4, p.y + 0.05, -p.z + 0.4, { color: [0.85, 0.8, 0.72], speed: 1.2, life: 0.5, size: 0.35, sizeEnd: 0.9, alpha: 0.45, up: 0.5, vz: 4 });
    if (p.jet > 0) for (const s of [-1, 1]) particles.emit(p.x + s * 0.09, p.y + 0.55, -p.z + 0.45, { color: [1, 0.6 + Math.random() * 0.3, 0.2], speed: 1, vy: -7, vz: 6, life: 0.35, size: 0.35, sizeEnd: 0.05, drag: 1 });
    if (p.magnet > 0 && Math.random() < 0.4) particles.emit(p.x + (Math.random() - 0.5) * 2, p.y + 0.9 + (Math.random() - 0.5) * 1.6, -p.z, { color: Math.random() < 0.5 ? [1, 0.3, 0.3] : [0.4, 0.6, 1], speed: 0.6, life: 0.4, size: 0.12, drag: 2 });
    if (p.dbl > 0 && Math.random() < 0.25) particles.emit(p.x, p.y + 1.9, -p.z, { color: [0.75, 0.45, 1], speed: 1, life: 0.5, size: 0.15 });
  }
  // flying magnet coins
  for (let i = v.flying.length - 1; i >= 0; i--) {
    const f = v.flying[i];
    f.t += dt;
    const k = Math.min(1, dt * 14);
    f.x += (p.x - f.x) * k; f.y += (p.y + 1 - f.y) * k; f.z += (p.z + 0.2 - f.z) * k;
    if (f.t > 0.4) { v.flying.splice(i, 1); particles.burst(p.x, p.y + 1, -p.z, 2, { color: [1, 0.85, 0.35], speed: 1.5, life: 0.25, size: 0.18 }); }
  }
  // camera
  if (p.grounded || p.zip) v.groundY += ((p.zip ? p.y - 0.5 : p.y) - v.groundY) * Math.min(1, dt * 6);
  if (p.jet > 0 || p.jetLand) v.groundY += (p.y - 1.5 - v.groundY) * Math.min(1, dt * 2.5);
  if (!p.grounded && p.y < v.groundY - 0.3 && !p.dead) v.groundY += (p.y - v.groundY) * Math.min(1, dt * 3);
  const cam = v.cam;
  const air = Math.max(0, p.y - v.groundY);
  desTmp.set(p.x * 0.72, v.groundY + 3.05 + air * 0.32 + sn * 0.2, -p.z + 6.3 + sn * 0.6);
  lookTmp.set(p.x * 0.82, v.groundY + 1.25 + air * 0.35, -p.z - 9);
  if (p.zip) { desTmp.x = p.x + 2.2; desTmp.y += 1.2; lookTmp.x = p.x - 0.4; }
  if (p.dead && v.deathCam) {
    if (p.deathType === 'fall') { desTmp.set(p.x * 0.6 + 0.8, Math.max(2.2, v.deathCam.pos.y - 0.4), v.deathCam.look.z + 1.6); lookTmp.set(p.x, p.y + 0.5, -p.z); }
    else { const k = Math.min(1, p.deathT * 1.2); desTmp.set(p.x + 1.8 * k, p.y + 2.6 - 0.6 * k, -p.z + 5.5 - 1.5 * k); lookTmp.set(p.x, p.y + 0.4, -p.z); }
  }
  const kpos = 1 - Math.exp(-dt * (p.dead ? 3 : 9));
  v.camPos.x += (desTmp.x - v.camPos.x) * kpos;
  v.camPos.y += (desTmp.y - v.camPos.y) * kpos;
  v.camPos.z = p.dead ? v.camPos.z + (desTmp.z - v.camPos.z) * kpos : desTmp.z;
  cam.position.copy(v.camPos);
  if (v.introT < 1) {
    v.introT = Math.min(1, v.introT + dt / 1.1);
    const e = 1 - Math.pow(1 - v.introT, 3);
    cam.position.lerpVectors(v.introFrom, v.camPos, e);
  }
  // sway & shake
  cam.position.x += Math.sin(t * 1.7) * 0.05 * sn;
  cam.position.y += Math.sin(t * 2.3) * 0.03 * sn;
  if (v.shake > 0.001) { cam.position.x += (Math.random() - 0.5) * v.shake; cam.position.y += (Math.random() - 0.5) * v.shake; v.shake *= Math.exp(-dt * 7); }
  cam.lookAt(lookTmp);
  cam.rotateZ(Math.sin(t * 1.1) * 0.008 * sn - THREE.MathUtils.clamp(cs.vx * 0.0035, -0.04, 0.04));
  const tf = 60 + Math.max(0, 1 - cam.aspect) * 30 + 15 * sn + (p.jet > 0 ? 8 : 0) + (p.zip ? 6 : 0);
  v.fov += (tf - v.fov) * Math.min(1, dt * 2.5);
  if (Math.abs(cam.fov - v.fov) > 0.01) { cam.fov = v.fov; cam.updateProjectionMatrix(); }
  v.lines.update(dt, p.speed, p.dead ? 0 : Math.max(0, (sn - 0.35) / 0.65) + (p.jet > 0 ? 0.6 : 0) + (p.zip ? 0.4 : 0));
}

function menuCamera(dt, t) {
  const v = views[0];
  const shop = state === 'shop';
  v.char.update(dt, { mode: 'idle', speed: 0 });
  v.char.root.position.set(0, 0, -6);
  v.char.root.rotation.y = shop ? Math.PI + t * 0.6 : Math.PI + 0.45 + Math.sin(t * 0.3) * 0.15;
  const wide = innerWidth / innerHeight > 1.1;
  const a = shop ? 0 : Math.sin(t * 0.15) * 0.25;
  const dist = shop ? 3.6 : wide ? 5.2 : 6.5;
  const target = lookTmp.set(wide ? (shop ? -0.9 : -1.4) : 0, wide ? (shop ? 1.0 : 1.35) : -0.2, -6);
  mainCam.position.set(target.x + Math.sin(a) * dist, wide ? (shop ? 1.35 : 2.0) : 1.9, -6 + Math.cos(a) * dist);
  mainCam.lookAt(target);
  const fov = wide ? 50 : 58;
  if (mainCam.fov !== fov) { mainCam.fov = fov; mainCam.updateProjectionMatrix(); }
  v.drone.position.set(1.8 + Math.sin(t * 0.8) * 0.6, 3.4 + Math.sin(t * 1.3) * 0.25, -13 + Math.cos(t * 0.6) * 0.5);
  v.drone.rotation.set(0.1, Math.sin(t * 0.5) * 0.6 + 0.4, 0);
  for (const r of v.drone.userData.rotors) r.rotation.y += dt * 45;
  v.drone.userData.light.intensity = 0; v.drone.userData.beam.visible = false;
  v.lines.update(dt, 0, 0);
  v.camPos.copy(mainCam.position);
}

function renderViews() {
  const W = innerWidth, H = innerHeight;
  if (gameType === 'race' && active.length === 2 && state !== 'menu') {
    renderer.setScissorTest(true);
    for (const v of active) {
      const x = v.i === 0 ? 0 : Math.floor(W / 2), w = Math.floor(W / 2);
      v.cam.aspect = w / H; v.cam.updateProjectionMatrix();
      prepareView(v);
      renderer.setViewport(x, 0, w, H); renderer.setScissor(x, 0, w, H);
      particles.setScale(H * quality.pr / (2 * Math.tan(THREE.MathUtils.degToRad(v.cam.fov) / 2)));
      renderer.render(scene, v.cam);
    }
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, W, H);
  } else {
    const v = views[0];
    if (Math.abs(mainCam.aspect - W / H) > 1e-3) { mainCam.aspect = W / H; mainCam.updateProjectionMatrix(); }
    prepareView(v);
    particles.setScale(H * quality.pr / (2 * Math.tan(THREE.MathUtils.degToRad(mainCam.fov) / 2)));
    if (composer) composer.render(); else renderer.render(scene, mainCam);
  }
}

const sunTarget = new THREE.Vector3();
function prepareView(v) {
  const p = v.player;
  const d = p ? p.z : 520;
  world.setTimeOfDay(d, v.cam.position);
  const pz = p ? p.z : 6, px = p ? p.x : 0, py = p ? p.y : 0;
  sunTarget.set(px * 0.5, py, -pz - 8);
  world.placeSun(sunTarget);
  if (p) { world.fillCoins(track, p, v.flying, pz - 6, pz + 190, world.time); world.fillPowers(track, p, pz - 5, pz + 190, world.time); }
  else { world.fillCoins(track, { id: 1, collected: new Set() }, [], 0, 190, world.time); world.fillPowers(track, { collected: new Set() }, 0, 150, world.time); }
  // in split-screen hide the other drone's warning light/beam from this view? keep both visible (they're physical)
}

// ───────────── main loop ─────────────
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden) { last = now; return; }
  let dt = Math.min(TEST ? 0.25 : 0.05, (now - last) / 1000); last = now;
  if (dt <= 0) dt = 1 / 60;
  const t = now / 1000;
  if (state === 'countdown') {
    const before = Math.ceil(countdownT);
    countdownT -= dt;
    const after = Math.ceil(countdownT);
    const cd = $('countdown');
    if (countdownT <= 0) {
      state = 'play'; cd.textContent = 'GO!'; cd.classList.add('go'); sfx.play('go');
      setTimeout(() => { cd.classList.add('hidden'); cd.classList.remove('go'); }, 650);
    } else { cd.textContent = after; if (after !== before) sfx.play('tick'); }
    if (cd.textContent === '' ) cd.textContent = '3';
  }
  if (state === 'play' || state === 'over') {
    acc += dt;
    let n = 0;
    const maxN = TEST ? 40 : 10;
    while (acc >= DT && n < maxN) { stepSim(); acc -= DT; n++; runTime += DT; }
    if (n >= maxN) acc = 0;
    checkEnd(dt);
  }
  const inRun = active.length && (state === 'play' || state === 'over' || state === 'paused' || state === 'countdown');
  if (inRun) {
    let zMax = 0, zMin = Infinity;
    for (const v of active) { zMax = Math.max(zMax, v.player.z); zMin = Math.min(zMin, v.player.z); }
    track.ensure(zMax + 280);
    for (const c of track.prune(zMin - 45)) world.removeChunk(c);
    if (state !== 'paused') for (const v of active) updateView(v, state === 'countdown' ? dt : dt, t);
    for (const v of active) updateHud(v);
    const p = views[0].player;
    if (state === 'play') sfx.tickMusic(Math.min(1, (p.speed - MIN_SPEED) / (MAX_SPEED - MIN_SPEED)));
  } else {
    menuT += dt;
    menuCamera(dt, menuT);
  }
  if (state !== 'paused') { world.update(dt, (active[0] || views[0]).cam.position); particles.update(dt); }
  renderViews();
}

function onResize() {
  renderer.setSize(innerWidth, innerHeight, false);
  if (composer) { composer.setSize(innerWidth, innerHeight); }
  mainCam.aspect = innerWidth / innerHeight; mainCam.updateProjectionMatrix();
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 150));

// boot
track = newTrack(12345);
goMenu();
requestAnimationFrame(frame);
// test hook (harmless): expose a tiny read-only debug view
window.__rr = { get state() { return state; }, get player() { return views[0].player; }, get p2() { return views[1].player; }, views, world, get track() { return track; } };
