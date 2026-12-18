// Corner Pocket — game controller: rendering, camera, input, turn flow, HUD and online glue.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import * as P from './physics.js';
import * as Rules from './rules.js';
import * as AI from './ai.js';
import * as M from './models.js';
import { Sound } from './audio.js';
import { Net } from './net.js';
import { Particles } from './fx.js';
import { banner, clearBanners, toast, setActionBar, miniBall } from './ui.js';

const GAME_ID = 'pool-8ball';
const $ = (id) => document.getElementById(id);
const canvas = $('c');
const isTouch = matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
if (isTouch) document.body.classList.add('touch');
const { R, HL, HW, DT, POCKETS, POCKET_NAMES } = P;
const BED_Y = M.BED_Y;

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
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch {} return null; }

// ------------------------------------------------------------------ renderer
function webglOK() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}
if (!webglOK()) {
  $('loading').classList.add('hidden'); $('menu').classList.add('hidden'); $('nowebgl').classList.remove('hidden');
  throw new Error('WebGL unavailable');
}
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  $('loading').classList.add('hidden'); $('menu').classList.add('hidden'); $('nowebgl').classList.remove('hidden');
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0806);
scene.fog = new THREE.Fog(0x0b0806, 7, 15);
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.02, 40);

// ------------------------------------------------------------------ world models
let feltColor = store('pool8-cloth') || '#145a3a';
$('optCloth').value = feltColor;
const mats = M.makeMaterials(feltColor);
const table = M.buildTable(mats);
scene.add(table);
const lamp = M.buildLamp(mats);
scene.add(lamp.group);
const room = M.buildRoom(mats, () => M.buildCue());
scene.add(room);
const ceilingParts = room.children.filter((o) => o.userData.ceiling);
const chalk = M.buildChalk();
chalk.position.set(-(HL + 0.1), BED_Y + M.RAIL_TOP + 0.0105, -0.32); chalk.rotation.y = 0.4;
scene.add(chalk);
const chalk2 = M.buildChalk();
chalk2.position.set(HL + 0.095, BED_Y + M.RAIL_TOP + 0.0105, 0.36); chalk2.rotation.y = -0.2;
scene.add(chalk2);

// lights: the billiard lamp is the star
scene.add(new THREE.HemisphereLight(0xffe2c4, 0x1a0d06, 0.18));
const mainSpot = new THREE.SpotLight(0xfff1dc, 5.2, 0, 0.92, 0.55, 1.6);
mainSpot.position.set(0, lamp.height + 0.04, 0);
mainSpot.target.position.set(0, BED_Y, 0);
mainSpot.castShadow = true;
mainSpot.shadow.mapSize.set(2048, 2048);
mainSpot.shadow.camera.near = 0.4; mainSpot.shadow.camera.far = 3.5;
mainSpot.shadow.bias = -0.0004; mainSpot.shadow.normalBias = 0.015; mainSpot.shadow.radius = 4;
scene.add(mainSpot, mainSpot.target);
for (const x of [-0.6, 0.6]) {
  const s = new THREE.SpotLight(0xffe6c4, 3.2, 0, 0.8, 0.7, 1.6);
  s.position.set(x, lamp.height + 0.04, 0); s.target.position.set(x * 1.1, BED_Y, 0);
  scene.add(s, s.target);
}

// balls
const ballVis = M.buildBalls();
for (const b of ballVis) scene.add(b.mesh, b.shadow);

// cue stick
const cue = M.buildCue();
scene.add(cue);

// Environment map: a small stand-in "pub" (dark walls, the three glowing lamp shades,
// the neon and the warm bar glow) baked through PMREM, so the balls reflect the lamp.
{
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const basic = (c, k = 1) => { const m = new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide }); m.color.multiplyScalar(k); return m; };
  const roomBox = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 7), [basic(0x2a1a10), basic(0x2a1a10), basic(0x120b07), basic(0x3a2416), basic(0x24170e), basic(0x24170e)]);
  roomBox.position.y = 0.6; envScene.add(roomBox);
  const front = (c, k) => { const m = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }); m.color.multiplyScalar(k); return m; };
  for (const x of [-0.6, 0, 0.6]) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.17, 32), front(0xfff1d8, 6));
    disc.rotation.x = Math.PI / 2; disc.position.set(x, 0.62, 0); envScene.add(disc);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.18, 0.13, 32, 1, true), front(0x0f4d26, 0.5));
    shade.position.set(x, 0.69, 0); envScene.add(shade);
  }
  const felt = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.2), front(0x1c6b47, 0.9));
  felt.rotation.x = -Math.PI / 2; felt.position.y = -0.34; envScene.add(felt);
  const neon = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 1.8), front(0xff4d90, 3)); neon.position.set(-3.95, 1.0, -0.6); neon.rotation.y = Math.PI / 2; envScene.add(neon);
  const barGlow = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.25), front(0xffa860, 2)); barGlow.position.set(0.6, 1.0, -3.4); envScene.add(barGlow);
  const env = pmrem.fromScene(envScene, 0.015, 0.05, 20).texture;
  scene.traverse((o) => {
    if (!o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m.isMeshStandardMaterial && !m.envMap) {
        m.envMap = env;
        if (m.envMapIntensity === 1) m.envMapIntensity = 0.5;
        m.needsUpdate = true;
      }
    }
  });
  for (const b of ballVis) b.mesh.material.envMap = env;
  for (const o of cue.children) if (o.material.isMeshStandardMaterial) o.material.envMap = env;
  pmrem.dispose();
}

// post-processing: restrained bloom for the bulbs and neon (desktop only)
let composer = null, bloom = null;
if (!isTouch) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2), 0.18, 0.4, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
}

// ------------------------------------------------------------------ aim overlay & markers
const aimLine = M.makeRibbon(0xffffff, 0.0035, 0.75, true);
const objLine = M.makeRibbon(0xffe08a, 0.0045, 0.85);
const tanLine = M.makeRibbon(0x9fd3ff, 0.003, 0.6, true);
const railLine = M.makeRibbon(0xffffff, 0.003, 0.35, true);
scene.add(aimLine, objLine, tanLine, railLine);
const ghost = new THREE.Group();
const ghostBall = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false }));
const ghostRingGeo = new THREE.RingGeometry(R * 0.93, R * 1.03, 40); ghostRingGeo.rotateX(-Math.PI / 2);
const ghostRing = new THREE.Mesh(ghostRingGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }));
ghostRing.position.y = -R + 0.0015;
ghost.add(ghostBall, ghostRing); ghost.renderOrder = 3;
scene.add(ghost);
const placeRingGeo = new THREE.RingGeometry(R * 1.25, R * 1.55, 40); placeRingGeo.rotateX(-Math.PI / 2);
const placeRing = new THREE.Mesh(placeRingGeo, new THREE.MeshBasicMaterial({ color: 0x6fd38a, transparent: true, opacity: 0.9, depthWrite: false }));
scene.add(placeRing);
const kitchen = new THREE.Mesh(new THREE.PlaneGeometry(P.HEAD_X + HL, 2 * HW), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.035, depthWrite: false }));
kitchen.rotation.x = -Math.PI / 2; kitchen.position.set((-HL + P.HEAD_X) / 2, BED_Y + 0.0008, 0);
const headLine = M.makeRibbon(0xffffff, 0.003, 0.5, true);
headLine.setSeg(P.HEAD_X, -HW, P.HEAD_X, HW, 0.0009);
const kitchenGroup = new THREE.Group(); kitchenGroup.add(kitchen, headLine); scene.add(kitchenGroup);
const callMarkers = POCKETS.map((Pk) => {
  const g = new THREE.RingGeometry(0.034, 0.044, 40); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }));
  const ix = Pk.mx + (Pk.x - Pk.mx) * 0.3, iy = Pk.my + (Pk.y - Pk.my) * 0.3;
  m.position.set(ix, BED_Y + M.RAIL_TOP + 0.004, -iy);
  m.renderOrder = 4; scene.add(m);
  return m;
});

// ------------------------------------------------------------------ particles
const particles = new Particles(scene);
const emit = (...a) => particles.emit(...a);
const updateParticles = (dt) => particles.update(dt);

// ------------------------------------------------------------------ sound & net
const sound = new Sound();
let net = null;

// ------------------------------------------------------------------ game session state
let S = null;          // current match
const debug = { timeScale: 1, cam: null };
let token = 0;         // invalidates async AI work when the match changes
let paused = false;

function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const newRack = () => new P.World(P.rackBalls(mulberry(S.seed + S.rackNo * 7919)));
const powerToSpeed = (p) => 0.25 + 7.75 * Math.pow(p, 1.5);
const speedToPower = (v) => Math.min(1, Math.pow(Math.max(0, v - 0.25) / 7.75, 1 / 1.5));

function startMatch(mode, opts = {}) {
  token++;
  hideAllOverlays();
  sound.unlock();
  const level = opts.level || 'medium';
  const localIndex = opts.localIndex ?? 0;
  let names;
  if (mode === 'ai') names = ['You', `CPU · ${AI.LEVELS[level].name}`];
  else if (mode === 'local') names = ['Player 1', 'Player 2'];
  else if (mode === 'online') names = localIndex === 0 ? ['You', 'Opponent'] : ['Opponent', 'You'];
  else names = ['You', ''];
  S = {
    mode, level, localIndex, names,
    seed: opts.seed ?? ((Math.random() * 2 ** 31) | 0), rackNo: 0,
    phase: 'idle', view: store('pool8-view') === 'top' ? 'top' : 'shoot',
    aimAngle: 0, power: 0, spin: { x: 0, y: 0 }, called: -1, calledManual: false,
    pitch: 0.3, dist: 0.95, placed: null, placeValid: true,
    strike: null, rollT: 0, settleT: 0, fast: false,
    drops: new Map(), pocketCount: [0, 0, 0, 0, 0, 0],
    netQueue: [], hostHashes: {}, myHashes: {}, syncPending: false, pendingSync: null,
    aiStage: null, lastAimSend: 0,
  };
  S.world = newRack();
  S.rules = Rules.newMatch(mode, names);
  if (mode === 'online' && opts.first !== undefined) S.rules.turn = S.rules.breaker = opts.first;
  resetBallVisuals();
  $('hud').classList.remove('hidden');
  $('pl1').classList.toggle('hidden', mode === 'solo');
  $('netPill').classList.toggle('hidden', mode !== 'online');
  if (mode === 'online') { $('netPill').textContent = 'Online · connected'; $('netPill').classList.remove('bad'); }
  clearBanners();
  camSnap = true;
  if (mode === 'solo') banner('Clear the table in as few shots as you can. Scratches cost a penalty shot.', 'info', 4200);
  else banner(`${names[S.rules.turn] === 'You' ? 'You break' : names[S.rules.turn] + ' breaks'} — good luck!`, 'info', 2600);
  beginTurn();
}

function controllerOf(p) {
  if (!S) return 'none';
  if (S.autoplay && S.mode !== 'online') return 'ai';
  if (S.mode === 'ai') return p === 0 ? 'human' : 'ai';
  if (S.mode === 'online') return p === S.localIndex ? 'human' : 'remote';
  return 'human';
}

function resetBallVisuals() {
  S.drops.clear(); S.pocketCount = [0, 0, 0, 0, 0, 0];
  for (const v of ballVis) { v.mesh.visible = true; v.shadow.visible = true; v.drop = null; }
  syncBallMeshes();
}

// put any already-pocketed balls (e.g. after a resync) into their pocket cups
function placePocketedVisuals() {
  S.drops.clear(); S.pocketCount = [0, 0, 0, 0, 0, 0];
  for (const b of S.world.balls) {
    const v = ballVis[b.id];
    if (b.on) { v.drop = null; continue; }
    const p = b.pocket >= 0 ? b.pocket : 0;
    const slot = S.pocketCount[p]++;
    v.drop = { p, slot, t: 1, x0: POCKETS[p].x, y0: POCKETS[p].y };
  }
}

// ------------------------------------------------------------------ turn flow
function beginTurn() {
  if (!S) return;
  S.strike = null; S.power = 0; S.charging = false; S.placed = null; S.aiStage = null;
  S.called = -1; S.calledManual = false;
  if (S.rules.over) return finishMatch();
  const p = S.rules.turn;
  const who = controllerOf(p);
  if (S.rules.ballInHand) ensureCueOnTable();
  autoAim();
  updateHUD();
  setActionBar(null);
  if (who === 'human') {
    if (S.rules.ballInHand) enterPlace(); else enterAim();
  } else if (who === 'ai') startAI();
  else enterRemote();
}

function needsCall() { return S.mode !== 'solo' && !S.rules.breakShot && Rules.onEight(S.rules, S.world); }

function ensureCueOnTable() {
  const c = S.world.balls[0];
  if (c.on) return;
  const kit = S.rules.kitchen;
  const x0 = kit ? P.HEAD_X - 0.12 : P.HEAD_X;
  for (let r = 0; r < 0.6; r += 0.01) for (let a = 0; a < 6.28; a += 0.5) {
    const x = x0 + Math.cos(a) * r, y = Math.sin(a) * r;
    if (S.world.canPlace(x, y, kit)) { S.world.placeCue(x, y); ballVis[0].drop = null; return; }
  }
  S.world.placeCue(x0, 0); ballVis[0].drop = null;
}

function autoAim() {
  const c = S.world.balls[0];
  if (!c.on) return;
  const targets = Rules.legalTargets(S.rules, S.world);
  let best = null, bd = Infinity;
  for (const id of targets) {
    const b = S.world.balls[id];
    const d = (b.x - c.x) ** 2 + (b.y - c.y) ** 2 + (S.rules.breakShot ? b.x * 10 : 0);
    if (d < bd) { bd = d; best = b; }
  }
  if (best) S.aimAngle = Math.atan2(best.y - c.y, best.x - c.x);
}

function enterPlace() {
  S.phase = 'place';
  S.viewBeforePlace = S.view;
  S.view = 'top';
  const c = S.world.balls[0];
  S.placeValid = S.world.canPlace(c.x, c.y, S.rules.kitchen);
  $('actionBtn').disabled = !S.placeValid;
  setActionBar(S.rules.kitchen ? 'Ball in hand behind the head string — drag the cue ball.' : 'Ball in hand — drag the cue ball anywhere.', 'Place ✓', confirmPlace);
  setControlsEnabled(false);
}

function confirmPlace() {
  if (!S || S.phase !== 'place') return;
  const c = S.world.balls[0];
  if (!S.world.canPlace(c.x, c.y, S.rules.kitchen)) { banner('The cue ball can’t go there.', 'foul', 1500); return; }
  S.placed = [c.x, c.y];
  S.view = S.viewBeforePlace || 'shoot';
  sound.ui();
  autoAim();
  enterAim();
}

function enterAim() {
  S.phase = 'aim';
  setControlsEnabled(true);
  if (needsCall()) setActionBar('On the 8 — tap a pocket ring to call it (C cycles).', null);
  else setActionBar(null);
  updateHUD();
}

function enterRemote() {
  S.phase = 'remote';
  setControlsEnabled(false);
  updateHUD();
  drainNetQueue();
}

function setControlsEnabled(on) {
  $('powerBox').classList.toggle('disabled', !on);
  $('spinBox').classList.toggle('disabled', !on);
}

function localShoot() {
  if (!S || S.phase !== 'aim' || paused) return;
  if (S.power < 0.02) { S.power = 0; return; }
  let call = -1;
  if (needsCall()) call = S.called >= 0 ? S.called : 0;
  const shot = {
    n: S.rules.shotNo, place: S.placed,
    dir: [Math.cos(S.aimAngle), Math.sin(S.aimAngle)],
    speed: powerToSpeed(S.power), side: S.spin.x, vert: S.spin.y, call,
  };
  const wire = JSON.parse(JSON.stringify(shot));   // exactly what the peer will see
  if (S.mode === 'online' && net) net.send({ t: 'shot', ...wire });
  executeShot(wire, false);
}

function executeShot(shot, animatePull) {
  if (shot.place) { S.world.placeCue(shot.place[0], shot.place[1]); ballVis[0].drop = null; }
  S.placed = null;
  S.pre = { onEight: Rules.onEight(S.rules, S.world), called: shot.call ?? -1 };
  S.shot = shot;
  S.aimAngle = Math.atan2(shot.dir[1], shot.dir[0]);
  S.spin = { x: shot.side || 0, y: shot.vert || 0 };
  const pw = speedToPower(shot.speed);
  S.strike = { t: 0, from: animatePull ? pw : S.power, target: pw, hold: animatePull ? 0.35 : 0, done: false };
  S.power = animatePull ? S.power : pw;
  S.phase = 'strike';
  setControlsEnabled(false);
  setActionBar(null);
}

function doStrike() {
  const s = S.shot;
  S.world.events.length = 0;
  S.world.strike(s.dir[0], s.dir[1], s.speed, s.side || 0, s.vert || 0);
  const pw = speedToPower(s.speed);
  sound.cue(pw);
  const c = S.world.balls[0];
  emit(c.x - s.dir[0] * R, BED_Y + R, -(c.y - s.dir[1] * R), 14, 0x5f9cff, 0.25, 0.5);
  if (S.rules.breakShot && pw > 0.6) shake(0.006);
  S.phase = 'roll'; S.rollT = 0; S.stillT = 0;
  S.strikePos = [c.x, c.y];
  S.rules.called = s.call;
  updateHUD();
}

function finishShot() {
  const out = Rules.applyShot(S.rules, S.world, S.pre);
  if (out.respot8) { S.world.respot(8); ballVis[8].drop = null; }
  if (out.rerack) { S.rackNo++; S.world = newRack(); resetBallVisuals(); }
  const nameNext = S.rules.names[S.rules.turn];
  if (out.foul) {
    const who = S.mode === 'solo' ? '' : ` ${possessive(nameNext)} ball in hand.`;
    banner(`<b>Foul:</b> ${out.foulText}${out.rerack ? '' : who}`, 'foul', 4200);
    sound.foul();
  }
  if (out.loseReason) { banner(out.loseReason, 'foul', 4000); S.lastLoseReason = out.loseReason; }
  for (const l of out.lines) banner(l, 'good', 2400);
  if (!out.foul && out.continueTurn && out.objs.length) sound.good();
  if (!out.foul && !out.continueTurn && S.mode !== 'solo' && !S.rules.over) banner(`${nameNext === 'You' ? 'Your' : possessive(nameNext)} turn.`, 'info', 1600);

  // online: compare simulation hashes, host is authoritative
  if (S.mode === 'online') {
    const n = S.rules.shotNo, h = S.world.hash();
    if (S.localIndex === 0) {
      net && net.send({ t: 'hash', n, h });
      if (S.syncPending) { S.syncPending = false; sendSync(); }
    } else {
      S.myHashes[n] = h;
      if (S.hostHashes[n] !== undefined && S.hostHashes[n] !== h) requestSync();
      if (S.pendingSync) { const m = S.pendingSync; S.pendingSync = null; applySync(m); return; }
    }
  }
  updateHUD();
  S.phase = 'settle';
  S.settleT = S.rules.over ? 1.6 : out.foul ? 1.4 : 0.6;
}

function possessive(name) { return name === 'You' ? 'Your' : name.endsWith('s') ? `${name}’` : `${name}’s`; }

function finishMatch() {
  S.phase = 'over';
  setControlsEnabled(false);
  setActionBar(null);
  const r = S.rules;
  let title, text = '', stats = '';
  if (S.mode === 'solo') {
    const shots = r.soloShots;
    const prev = getBest();
    const isBest = saveBest(GAME_ID, shots, false);
    title = 'Table cleared!';
    text = `${shots} shot${shots === 1 ? '' : 's'}${isBest ? ' — a new personal best!' : prev !== undefined ? ` · best ${prev}` : ''}`;
    stats = `<div>Shots <b>${shots}</b></div><div>Best <b>${Math.min(shots, prev ?? shots)}</b></div>`;
    isBest ? sound.win() : sound.good();
  } else {
    const w = r.winner;
    const local = controllerOf(w) === 'human';
    if (S.mode === 'local') { title = `${r.names[w]} wins!`; sound.win(); }
    else { title = local ? 'You win!' : `${r.names[w]} wins`; local ? sound.win() : sound.lose(); }
    text = S.lastLoseReason || (local || S.mode === 'local' ? 'The 8-ball dropped in the called pocket.' : 'Better luck next rack.');
    stats = r.names.map((n, i) => `<div>${n} shots <b>${r.shots[i]}</b></div><div>fouls <b>${r.fouls[i]}</b></div>`).join('');
  }
  $('resTitle').textContent = title;
  $('resText').textContent = text;
  $('resStats').innerHTML = stats;
  $('btnAgain').textContent = S.mode === 'online' && S.localIndex === 1 ? 'Ask for a rematch' : 'Play again';
  $('results').classList.remove('hidden');
  updateSoloBest();
}

// ------------------------------------------------------------------ AI
async function startAI() {
  S.phase = 'ai'; S.aiStage = 'think';
  setControlsEnabled(false);
  updateHUD();
  const my = token;
  await new Promise((r) => setTimeout(r, 450));
  if (my !== token || !S) return;
  while (paused) { await new Promise((r) => setTimeout(r, 200)); if (my !== token) return; }
  if (S.rules.ballInHand) {
    const pos = await AI.choosePlacement(S.world, S.rules, S.level);
    if (my !== token) return;
    S.world.placeCue(pos[0], pos[1]); ballVis[0].drop = null;
    emit(pos[0], BED_Y + 0.01, -pos[1], 10, 0xffffff, 0.15, 0.4);
    sound.ui();
    await new Promise((r) => setTimeout(r, 350));
    if (my !== token) return;
  }
  const shot = await AI.chooseShot(S.world, S.rules, S.level);
  if (my !== token) return;
  S.aiShot = shot;
  S.aiFrom = S.aimAngle;
  let target = Math.atan2(shot.dir[1], shot.dir[0]);
  while (target - S.aiFrom > Math.PI) target -= Math.PI * 2;
  while (target - S.aiFrom < -Math.PI) target += Math.PI * 2;
  S.aiTo = target; S.aiT = 0; S.aiStage = 'aim';
  S.spin = { x: shot.side, y: shot.vert };
  if (shot.pocket >= 0 && needsCall()) { S.called = shot.pocket; banner(`${S.rules.names[S.rules.turn]} calls the 8 in the ${POCKET_NAMES[shot.pocket]}.`, 'info', 2200); }
}

function updateAI(dt) {
  if (S.aiStage === 'aim') {
    S.aiT += dt / 0.9;
    const k = Math.min(1, S.aiT), e = k * k * (3 - 2 * k);
    S.aimAngle = S.aiFrom + (S.aiTo - S.aiFrom) * e;
    if (k >= 1) { S.aiStage = 'pull'; S.aiT = 0; }
  } else if (S.aiStage === 'pull') {
    S.aiT += dt / 0.7;
    const tp = speedToPower(S.aiShot.speed);
    S.power = tp * Math.min(1, S.aiT);
    if (S.aiT >= 1.25) {
      S.aiStage = null;
      const s = S.aiShot;
      executeShot({ n: S.rules.shotNo, place: null, dir: s.dir, speed: s.speed, side: s.side, vert: s.vert, call: needsCall() ? s.pocket : -1 }, false);
    }
  }
}

// ------------------------------------------------------------------ online
function netHandlers() {
  return {
    status(text, kind) {
      const el = $('netStatus');
      el.className = 'netstatus ' + (kind || '');
      if (kind === 'code') el.innerHTML = `Room code <b>${net.code}</b><br><small>Share it with a friend — waiting for them to join…</small>`;
      else el.textContent = text;
    },
    connected(isHost) {
      sound.ui();
      if (isHost) hostStartGame();
      else $('netStatus').textContent = 'Connected — waiting for the host to rack…';
    },
    message: onNetMessage,
    closed(reason) {
      net = null;
      if (S && S.mode === 'online') quitToMenu(reason);
      else { $('netStatus').className = 'netstatus error'; $('netStatus').textContent = reason; }
    },
  };
}

function hostStartGame() {
  const seed = (Math.random() * 2 ** 31) | 0;
  net.send({ t: 'start', seed, first: 0 });
  startMatch('online', { seed, localIndex: 0, first: 0 });
}

function onNetMessage(m) {
  if (m.t === 'start') {
    if (net && !net.isHost) startMatch('online', { seed: m.seed | 0, localIndex: 1, first: m.first | 0 });
    return;
  }
  if (!S || S.mode !== 'online') return;
  switch (m.t) {
    case 'shot':
      if (!Array.isArray(m.dir) || typeof m.speed !== 'number') return;
      S.netQueue.push(m); drainNetQueue(); break;
    case 'aim':
      if (S.phase === 'remote' && typeof m.a === 'number') { S.aimAngle = m.a; S.power = Math.min(1, Math.max(0, +m.p || 0)); S.spin = { x: +m.sx || 0, y: +m.sy || 0 }; }
      break;
    case 'place':
      if (S.phase === 'remote' && S.rules.ballInHand && typeof m.x === 'number' && S.world.canPlace(m.x, m.y, S.rules.kitchen)) { S.world.placeCue(m.x, m.y); ballVis[0].drop = null; }
      break;
    case 'call':
      if (S.phase === 'remote') S.called = m.p | 0;
      break;
    case 'hash':
      if (S.localIndex === 1) {
        S.hostHashes[m.n] = m.h;
        if (S.myHashes[m.n] !== undefined && S.myHashes[m.n] !== m.h) requestSync();
      }
      break;
    case 'needsync':
      if (S.localIndex === 0) { if (S.phase === 'roll' || S.phase === 'strike') S.syncPending = true; else sendSync(); }
      break;
    case 'sync':
      if (S.localIndex === 1) { if (S.phase === 'roll' || S.phase === 'strike') S.pendingSync = m; else applySync(m); }
      break;
    case 'rematch':
      if (S.localIndex === 0) { toast('Your opponent wants a rematch — racking up.'); setTimeout(() => net && hostStartGame(), 900); }
      break;
  }
}

function drainNetQueue() {
  if (!S || S.phase !== 'remote') return;
  while (S.netQueue.length) {
    const m = S.netQueue[0];
    if (m.n < S.rules.shotNo) { S.netQueue.shift(); continue; }
    if (m.n > S.rules.shotNo) return;
    S.netQueue.shift();
    S.called = m.call ?? -1;
    executeShot({ n: m.n, place: Array.isArray(m.place) ? [+m.place[0], +m.place[1]] : null, dir: [+m.dir[0], +m.dir[1]], speed: +m.speed, side: +m.side || 0, vert: +m.vert || 0, call: m.call ?? -1 }, true);
    return;
  }
}

function requestSync() { if (net) net.send({ t: 'needsync' }); $('netPill').textContent = 'Online · resyncing…'; }
function sendSync() {
  if (!net) return;
  const rules = { ...S.rules, names: undefined };
  net.send({ t: 'sync', world: S.world.serialize(), rules, rackNo: S.rackNo });
}
function applySync(m) {
  try {
    S.world.load(m.world);
    const names = S.rules.names;
    S.rules = { ...m.rules, names };
    S.rackNo = m.rackNo | 0;
    placePocketedVisuals();
    $('netPill').textContent = 'Online · resynced with host';
    S.phase = 'settle'; S.settleT = 0.3;
  } catch { requestSync(); }
}

function sendAim() {
  if (!S || S.mode !== 'online' || !net) return;
  const now = performance.now();
  if (now - S.lastAimSend < 90) return;
  S.lastAimSend = now;
  if (S.phase === 'aim') net.send({ t: 'aim', a: S.aimAngle, p: S.power, sx: S.spin.x, sy: S.spin.y });
  else if (S.phase === 'place') { const c = S.world.balls[0]; net.send({ t: 'place', x: c.x, y: c.y }); }
}

// ------------------------------------------------------------------ HUD
function updateHUD() {
  if (!S) return;
  const r = S.rules, w = S.world;
  if (S.mode === 'solo') {
    const left = w.balls.filter((b) => b.on && b.id).length;
    const best = getBest();
    $('pl0').querySelector('.pl-name').textContent = `Shots: ${r.soloShots}`;
    $('pl0').querySelector('.pl-group').textContent = `${left} ball${left === 1 ? '' : 's'} left${best !== undefined ? ` · best ${best}` : ''}`;
    $('pl0').querySelector('.pl-balls').innerHTML = Array.from({ length: 15 }, (_, i) => miniBall(i + 1, !w.balls[i + 1].on)).join('');
    $('pl0').classList.add('active');
  } else {
    for (const p of [0, 1]) {
      const el = $('pl' + p);
      const g = r.groups[p];
      el.querySelector('.pl-name').textContent = r.names[p];
      el.querySelector('.pl-group').textContent = g ? (Rules.onEight(r, w, p) ? `${cap(g)} cleared · on the 8` : cap(g)) : r.breakShot && r.turn === p ? 'Breaking' : 'Open table';
      el.querySelector('.pl-balls').innerHTML = g ? Rules.groupBalls(g).map((id) => miniBall(id, !w.balls[id].on)).join('') + (Rules.onEight(r, w, p) ? miniBall(8, false) : '') : '';
      el.classList.toggle('active', r.turn === p && !r.over);
    }
  }
  const p = r.turn, who = controllerOf(p);
  let label, sub = '';
  if (S.mode === 'solo') label = 'Clear the table';
  else if (who === 'human') label = S.mode === 'local' ? `${r.names[p]} to shoot` : 'Your shot';
  else if (who === 'ai') label = S.phase === 'ai' && S.aiStage === 'think' ? `${r.names[p]} is thinking…` : `${r.names[p]} to shoot`;
  else label = 'Opponent’s shot';
  if (r.breakShot) sub = 'Break — hit the rack hard';
  else if (r.ballInHand && (S.phase === 'place' || S.phase === 'ai' || S.phase === 'remote')) sub = 'Ball in hand';
  else if (needsCall()) sub = S.called >= 0 ? `On the 8 · called: ${POCKET_NAMES[S.called]}` : 'On the 8 — call your pocket';
  else if (S.mode !== 'solo' && !r.groups[p]) sub = 'Open table — any ball but the 8';
  else if (S.mode !== 'solo') sub = `Shooting ${r.groups[p]}`;
  $('turnLabel').textContent = label;
  $('subLabel').textContent = sub;
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);

function updatePowerUI() {
  const track = $('powerTrack');
  const h = track.clientHeight;
  const p = S ? S.power : 0;
  const top = 2 + p * (h - 44);
  $('powerHandle').style.top = top + 'px';
  $('powerFill').style.height = top + 'px';
  $('powerPct').textContent = Math.round(p * 100) + '%';
}
function updateSpinUI() {
  const sp = S ? S.spin : { x: 0, y: 0 };
  $('spinDot').style.left = 50 + sp.x * 38 + '%';
  $('spinDot').style.top = 50 - sp.y * 38 + '%';
}

// ------------------------------------------------------------------ input
const raycaster = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(BED_Y + R));
const ndc = new THREE.Vector2(), hit = new THREE.Vector3();
function pointerTable(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  if (!raycaster.ray.intersectPlane(plane, hit)) return null;
  return [hit.x, -hit.z];
}

const pointers = new Map();
let drag = null, pinch = null;
const keys = new Set();

canvas.addEventListener('pointerdown', (e) => {
  sound.unlock();
  if (!S || paused) return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: S.dist };
    drag = null; return;
  }
  const tp = pointerTable(e);
  if (S.phase === 'place') {
    drag = { kind: 'place' };
    if (tp) movePlacement(tp);
    return;
  }
  if (S.phase !== 'aim') { drag = { kind: 'look', x: e.clientX, y: e.clientY, pitch0: S.pitch }; return; }
  if (needsCall() && tp) {
    for (let i = 0; i < POCKETS.length; i++) {
      const m = callMarkers[i].position;
      if (Math.hypot(tp[0] - m.x, tp[1] + m.z) < 0.075) { setCall(i, true); return; }
    }
  }
  if (S.view === 'top' && tp) {
    drag = { kind: 'point' };
    aimAt(tp);
  } else {
    drag = { kind: 'rotate', x: e.clientX, y: e.clientY, a0: S.aimAngle, pitch0: S.pitch };
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (!S) return;
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    S.dist = THREE.MathUtils.clamp(pinch.dist * pinch.d / Math.max(d, 1), 0.45, 2.4);
    return;
  }
  if (!drag || paused) return;
  if (drag.kind === 'place') { const tp = pointerTable(e); if (tp) movePlacement(tp); }
  else if (drag.kind === 'point') { const tp = pointerTable(e); if (tp) aimAt(tp); }
  else if (drag.kind === 'rotate') {
    const fine = e.shiftKey ? 0.12 : 1;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    S.aimAngle = drag.a0 - dx * 0.0032 * fine * (isTouch ? 0.8 : 1);
    S.pitch = THREE.MathUtils.clamp(drag.pitch0 + dy * 0.0025, 0.08, 1.2);
  } else if (drag.kind === 'look') {
    S.pitch = THREE.MathUtils.clamp(drag.pitch0 + (e.clientY - drag.y) * 0.0025, 0.08, 1.2);
  }
});
const endPointer = (e) => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (pointers.size === 0) drag = null;
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => {
  if (!S) return;
  e.preventDefault();
  S.dist = THREE.MathUtils.clamp(S.dist * Math.exp(e.deltaY * 0.001), 0.45, 2.4);
}, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('dblclick', () => { if (S && S.phase === 'place') confirmPlace(); });

function aimAt(tp) {
  const c = S.world.balls[0];
  const dx = tp[0] - c.x, dy = tp[1] - c.y;
  if (dx * dx + dy * dy < 0.0004) return;
  S.aimAngle = Math.atan2(dy, dx);
}

function movePlacement(tp) {
  const kit = S.rules.kitchen;
  const x = THREE.MathUtils.clamp(tp[0], -HL + R, kit ? P.HEAD_X : HL - R);
  const y = THREE.MathUtils.clamp(tp[1], -HW + R, HW - R);
  S.world.placeCue(x, y);
  ballVis[0].drop = null;
  S.placeValid = S.world.canPlace(x, y, kit);
  $('actionBtn').disabled = !S.placeValid;
}

function setCall(i, manual) {
  if (S.called !== i) sound.ui();
  S.called = i; S.calledManual = manual;
  if (S.mode === 'online' && net) net.send({ t: 'call', p: i });
  updateHUD();
}

// power slider
{
  const track = $('powerTrack');
  let active = false;
  const setFrom = (e) => {
    const r = track.getBoundingClientRect();
    S.power = THREE.MathUtils.clamp((e.clientY - r.top - 22) / (r.height - 44), 0, 1);
  };
  track.addEventListener('pointerdown', (e) => {
    sound.unlock();
    if (!S || S.phase !== 'aim' || paused) return;
    active = true; track.setPointerCapture(e.pointerId); setFrom(e);
  });
  track.addEventListener('pointermove', (e) => { if (active && S && S.phase === 'aim') setFrom(e); });
  const up = () => { if (!active) return; active = false; if (S && S.phase === 'aim') { if (S.power >= 0.03) localShoot(); else S.power = 0; } };
  track.addEventListener('pointerup', up);
  track.addEventListener('pointercancel', () => { active = false; if (S && S.phase === 'aim') S.power = 0; });
}
// spin widget
{
  const ball = $('spinBall');
  let active = false;
  const setFrom = (e) => {
    const r = ball.getBoundingClientRect();
    let x = ((e.clientX - r.left) / r.width - 0.5) / 0.38, y = -((e.clientY - r.top) / r.height - 0.5) / 0.38;
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    S.spin = { x, y };
  };
  ball.addEventListener('pointerdown', (e) => { if (!S || S.phase !== 'aim') return; active = true; ball.setPointerCapture(e.pointerId); setFrom(e); });
  ball.addEventListener('pointermove', (e) => { if (active && S && S.phase === 'aim') setFrom(e); });
  ball.addEventListener('pointerup', () => { active = false; });
  ball.addEventListener('dblclick', () => { if (S && S.phase === 'aim') S.spin = { x: 0, y: 0 }; });
}

window.addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'INPUT') return;
  sound.unlock();
  const k = e.key;
  if (k === 'Escape') { if (S && S.phase !== 'over') togglePause(); return; }
  if (!S || paused) return;
  if ([' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) e.preventDefault();
  keys.add(k.length === 1 ? k.toLowerCase() : k);
  if (e.repeat) return;
  const lk = k.toLowerCase();
  if (lk === 't') toggleView();
  else if (lk === 'm') toggleMute();
  else if (lk === 'f') S.fast = true;
  else if (k === ' ' && S.phase === 'aim') { S.charging = true; S.chargeT = 0; }
  else if (k === 'Enter') { if (S.phase === 'place') confirmPlace(); else if (S.phase === 'aim' && S.power > 0.02) localShoot(); }
  else if (lk === 'c' && S.phase === 'aim' && needsCall()) setCall(((S.called < 0 ? -1 : S.called) + 1) % 6, true);
  else if (S.phase === 'aim' && 'wasd'.includes(lk) && lk) {
    const d = { w: [0, 0.25], s: [0, -0.25], a: [-0.25, 0], d: [0.25, 0] }[lk];
    let x = S.spin.x + d[0], y = S.spin.y + d[1];
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    S.spin = { x, y };
  }
});
window.addEventListener('keyup', (e) => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  keys.delete(k);
  if (!S) return;
  if (k === 'f') S.fast = false;
  if (k === ' ' && S.charging) { S.charging = false; if (S.phase === 'aim') localShoot(); }
});
window.addEventListener('blur', () => { keys.clear(); if (S) { S.charging = false; S.fast = false; } });

function handleHeldKeys(dt) {
  if (!S || S.phase !== 'aim') return;
  const fine = keys.has('Shift') ? 0.08 : 1;
  if (keys.has('ArrowLeft')) S.aimAngle += 0.55 * fine * dt;
  if (keys.has('ArrowRight')) S.aimAngle -= 0.55 * fine * dt;
  if (keys.has('ArrowUp')) S.power = Math.min(1, S.power + 0.5 * dt);
  if (keys.has('ArrowDown')) S.power = Math.max(0, S.power - 0.5 * dt);
  if (S.charging) {
    S.chargeT += dt / 1.5;
    const ph = S.chargeT % 2;
    S.power = ph < 1 ? ph : 2 - ph;
  }
}

// buttons
$('btnView').addEventListener('click', () => { sound.unlock(); toggleView(); });
$('btnMute').addEventListener('click', () => { sound.unlock(); toggleMute(); });
$('btnPause').addEventListener('click', () => togglePause());
$('btnFast').addEventListener('pointerdown', () => { if (S) S.fast = true; });
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) $('btnFast').addEventListener(ev, () => { if (S) S.fast = false; });
$('btnResume').addEventListener('click', () => togglePause(false));
$('btnRestart').addEventListener('click', () => { const m = S.mode, l = S.level; togglePause(false); startMatch(m, { level: l }); });
$('btnQuit').addEventListener('click', () => { togglePause(false); quitToMenu(); });
$('btnAgain').addEventListener('click', () => {
  sound.ui();
  if (S.mode === 'online') {
    if (!net) return quitToMenu('The connection has closed.');
    if (S.localIndex === 0) hostStartGame();
    else { net.send({ t: 'rematch' }); $('btnAgain').textContent = 'Waiting for the host…'; }
    return;
  }
  startMatch(S.mode, { level: S.level });
});
$('btnMenu').addEventListener('click', () => quitToMenu());

function toggleView() {
  if (!S || S.phase === 'place') return;
  S.view = S.view === 'top' ? 'shoot' : 'top';
  store('pool8-view', S.view);
  $('btnView').classList.toggle('on', S.view === 'top');
}
function toggleMute() { sound.setMuted(!sound.muted); $('btnMute').textContent = sound.muted ? '🔇' : '🔊'; }
$('btnMute').textContent = sound.muted ? '🔇' : '🔊';

function togglePause(force) {
  if (!S || (S.phase === 'over' && force !== false)) return;
  paused = force === undefined ? !paused : force;
  $('pause').classList.toggle('hidden', !paused);
  $('btnRestart').classList.toggle('hidden', S.mode === 'online');
  $('pauseNote').textContent = S.mode === 'online' ? 'Online games keep running for your opponent while you’re paused.' : '';
  if (paused) { keys.clear(); S.charging = false; }
}

function hideAllOverlays() {
  for (const id of ['menu', 'pause', 'results', 'loading']) $(id).classList.add('hidden');
  paused = false;
}

function quitToMenu(reason) {
  token++;
  if (net && (!S || S.mode === 'online')) { const n = net; net = null; n.destroy(); }
  S = null; paused = false;
  for (const id of ['pause', 'results', 'hud']) $(id).classList.add('hidden');
  showScreen('scrMain');
  $('menu').classList.remove('hidden');
  if (reason) toast(reason, 3500);
  idleTableShow();
}

// ------------------------------------------------------------------ menu
function showScreen(id) {
  for (const s of ['scrMain', 'scrAI', 'scrOnline']) $(s).classList.toggle('hidden', s !== id);
}
function updateSoloBest() {
  const b = getBest();
  $('soloBest').textContent = b !== undefined ? `Personal best: ${b} shots` : 'Fewest shots wins';
}
updateSoloBest();
document.querySelectorAll('[data-mode]').forEach((btn) => btn.addEventListener('click', () => {
  sound.unlock(); sound.ui();
  const m = btn.dataset.mode;
  if (m === 'ai') showScreen('scrAI');
  else if (m === 'online') { showScreen('scrOnline'); $('netStatus').className = 'netstatus'; $('netStatus').textContent = Net.available() ? 'Host to get a room code, or type a friend’s code to join. The host breaks.' : 'Online play needs the PeerJS library, which didn’t load.'; }
  else startMatch(m);
}));
document.querySelectorAll('[data-level]').forEach((btn) => btn.addEventListener('click', () => { sound.ui(); startMatch('ai', { level: btn.dataset.level }); }));
document.querySelectorAll('.back').forEach((b) => b.addEventListener('click', () => {
  if (net) { const n = net; net = null; n.destroy(); }
  showScreen('scrMain');
}));
$('btnHost').addEventListener('click', () => {
  sound.unlock();
  if (net) { net.destroy(); net = null; }
  net = new Net(netHandlers()); net.host();
});
$('btnJoin').addEventListener('click', () => {
  sound.unlock();
  if (net) { net.destroy(); net = null; }
  net = new Net(netHandlers()); net.join($('joinCode').value);
});
$('joinCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnJoin').click(); });
$('optCloth').addEventListener('change', () => {
  feltColor = $('optCloth').value; store('pool8-cloth', feltColor);
  const t = M.feltTextures(feltColor);
  for (const m of [mats.felt, mats.cushion]) { m.map.dispose(); m.map = t.map; m.needsUpdate = true; }
});

// ------------------------------------------------------------------ camera
const camPos = new THREE.Vector3(2.2, BED_Y + 1.3, 2.4), camLook = new THREE.Vector3(0, BED_Y, 0), camUp = new THREE.Vector3(0, 1, 0);
let camSnap = false, shakeAmt = 0;
function shake(a) { shakeAmt = Math.max(shakeAmt, a); }
const tmpV = new THREE.Vector3(), tmpL = new THREE.Vector3(), tmpU = new THREE.Vector3();
let menuT = 0;

function topViewHeight(portrait) {
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const a = camera.aspect;
  const longH = 1.3, shortH = 0.9;
  return portrait ? Math.max(shortH / (t * a), longH / t) : Math.max(longH / (t * a), shortH / t);
}

function updateCamera(dt) {
  let k = 1 - Math.exp(-dt * 5);
  if (!S) {
    // slow orbit around the table behind the menu
    menuT += dt * 0.08;
    tmpV.set(Math.cos(menuT) * 2.6, BED_Y + 1.05, Math.sin(menuT) * 1.9);
    tmpL.set(0, BED_Y, 0); tmpU.set(0, 1, 0);
    k = 1 - Math.exp(-dt * 2);
  } else {
    const c = S.world.balls[0];
    const cx = c.on ? c.x : 0, cy = c.on ? c.y : 0;
    const dx = Math.cos(S.aimAngle), dy = Math.sin(S.aimAngle);
    const portrait = camera.aspect < 0.9;
    const top = S.view === 'top' || S.phase === 'place';
    if (top) {
      const h = topViewHeight(portrait);
      // nudge the table away from the top HUD bar
      const ox = portrait ? 0.07 : 0, oz = portrait ? 0 : -0.06;
      tmpV.set(ox, BED_Y + h, oz + 0.0001); tmpL.set(ox, BED_Y, oz);
      if (portrait) tmpU.set(1, 0, 0); else tmpU.set(0, 0, -1);
    } else if (S.phase === 'roll' || S.phase === 'settle' || S.phase === 'over') {
      // pull out and up to watch the balls run
      const pitch = portrait ? 0.85 : 0.6, dist = portrait ? 2.9 : 2.05;
      const fx = cx * 0.35, fy = cy * 0.35;
      tmpL.set(fx, BED_Y, -fy);
      tmpV.set(fx - dx * dist * Math.cos(pitch), BED_Y + dist * Math.sin(pitch), -(fy - dy * dist * Math.cos(pitch)));
      tmpU.set(0, 1, 0);
      k = 1 - Math.exp(-dt * 1.8);
    } else {
      const dist = S.dist * (portrait ? 1.35 : 1);
      tmpL.set(cx + dx * 0.32, BED_Y + R, -(cy + dy * 0.32));
      tmpV.set(cx - dx * dist * Math.cos(S.pitch), BED_Y + R + 0.04 + dist * Math.sin(S.pitch), -(cy - dy * dist * Math.cos(S.pitch)));
      tmpU.set(0, 1, 0);
      k = 1 - Math.exp(-dt * 7);
    }
  }
  if (debug.cam) { tmpV.fromArray(debug.cam[0]); tmpL.fromArray(debug.cam[1]); tmpU.set(0, 1, 0); k = 1; }
  if (camSnap) { k = 1; camSnap = false; }
  camPos.lerp(tmpV, k); camLook.lerp(tmpL, k); camUp.lerp(tmpU, k).normalize();
  camera.position.copy(camPos);
  if (shakeAmt > 0.0001) {
    camera.position.x += (Math.random() - 0.5) * shakeAmt; camera.position.y += (Math.random() - 0.5) * shakeAmt; camera.position.z += (Math.random() - 0.5) * shakeAmt;
    shakeAmt *= Math.exp(-dt * 9);
  }
  camera.up.copy(camUp);
  camera.lookAt(camLook);
  // the lamp hangs between a top-down camera and the cloth
  lamp.group.visible = camera.position.y < lamp.height + 0.02;
  for (const o of ceilingParts) o.visible = camera.position.y < 2.75;
}

// ------------------------------------------------------------------ visuals per frame
const q = new THREE.Quaternion(), axis = new THREE.Vector3();
function integrateSpin() {
  for (const b of S.world.balls) {
    if (!b.on || !b.moving) continue;
    axis.set(b.wx, b.wz, -b.wy);
    const w = axis.length();
    if (w < 1e-6) continue;
    axis.multiplyScalar(1 / w);
    q.setFromAxisAngle(axis, w * DT);
    ballVis[b.id].mesh.quaternion.premultiply(q);
  }
}

function slotPos(p, slot) {
  const Pk = POCKETS[p];
  const ring = slot === 0 ? 0 : Math.ceil(slot / 3);
  const a = slot * 2.1;
  const rr = slot === 0 ? 0 : 0.03;
  return [Pk.x + Math.cos(a) * rr, Pk.y + Math.sin(a) * rr, -0.132 + R + 0.004 + ring * 0.022];
}

function syncBallMeshes(dt = 0) {
  if (!S) return;
  for (const b of S.world.balls) {
    const v = ballVis[b.id];
    if (b.on) {
      v.mesh.visible = true; v.shadow.visible = true;
      v.mesh.position.set(b.x, BED_Y + R, -b.y);
      v.shadow.position.set(b.x + 0.004, BED_Y + 0.0009, -b.y - 0.003);
    } else {
      v.shadow.visible = false;
      if (!v.drop) { v.mesh.visible = false; continue; }
      const d = v.drop;
      d.t = Math.min(1, d.t + dt / 0.55);
      const [sx, sy, sz] = slotPos(d.p, d.slot);
      const e = d.t;
      const x = d.x0 + (sx - d.x0) * Math.min(1, e * 1.6), y = d.y0 + (sy - d.y0) * Math.min(1, e * 1.6);
      const h = R + (sz - R) * (e * e);
      v.mesh.position.set(x, BED_Y + h, -y);
      v.mesh.visible = d.slot < 10;
    }
  }
}

function handleWorldEvents() {
  const ev = S.world.events;
  for (const e of ev) {
    if (e.type === 'ball') {
      sound.ballClick(e.speed);
      if (e.speed > 2.5) { emit(e.x, BED_Y + R, -e.y, 5, 0xffffff, 0.2, 0.35); shake(Math.min(0.004, e.speed * 0.0006)); }
    } else if (e.type === 'cushion') {
      sound.cushion(e.speed);
    } else if (e.type === 'pocket') {
      sound.pocket(e.speed);
      const Pk = POCKETS[e.pocket];
      const slot = S.pocketCount[e.pocket]++;
      const v = ballVis[e.a];
      const b = S.world.balls[e.a];
      v.drop = { p: e.pocket, slot, t: 0, x0: b.x, y0: b.y };
      emit(Pk.x, BED_Y + 0.01, -Pk.y, 8, e.a === 0 ? 0xff7766 : 0xffe6b0, 0.18, 0.45);
    }
  }
  ev.length = 0;
}

const cueTip = new THREE.Vector3(), cueAxis = new THREE.Vector3(), lookTmp = new THREE.Vector3();
let cueAlpha = 0;
function updateCueStick(dt) {
  const show = S && (S.world.balls[0].on || S.phase === 'roll') && ['aim', 'ai', 'remote', 'strike', 'roll'].includes(S.phase) && !(S.phase === 'ai' && S.aiStage === 'think');
  let target = show ? 1 : 0;
  if (S && S.phase === 'roll' && S.rollT > 0.35) target = 0;
  cueAlpha += (target - cueAlpha) * Math.min(1, dt * 10);
  cue.visible = cueAlpha > 0.02;
  if (!cue.visible || !S) return;
  const c0 = S.world.balls[0];
  // once struck, the cue stays where the shot was played instead of chasing the ball
  const c = S.phase === 'roll' && S.strikePos ? { x: S.strikePos[0], y: S.strikePos[1] } : c0;
  const dx = Math.cos(S.aimAngle), dy = Math.sin(S.aimAngle);
  let pull;
  if (S.phase === 'strike') {
    const st = S.strike;
    if (st.hold > 0 && st.t < st.hold) pull = 0.012 + st.target * 0.26;
    else {
      const f = Math.min(1, (st.t - st.hold) / 0.085);
      pull = (0.012 + st.from * 0.26) * (1 - f * f) - 0.004 * f;
    }
  } else if (S.phase === 'roll') pull = -0.01 + S.rollT * 0.6;
  else pull = 0.012 + S.power * 0.26 + (S.phase === 'aim' && S.power === 0 ? Math.sin(performance.now() * 0.004) * 0.004 : 0);
  // contact point from the spin offset; raise the butt when a rail is behind the ball
  const back = P.castCue(S.world, c.x, c.y, -dx, -dy, 2);
  let el = 0.09;
  if (back.kind === 'rail') el = Math.max(el, Math.min(0.42, Math.atan2(0.06, Math.max(0.01, back.t + 0.04))));
  const sideX = dy, sideY = -dx;   // right of the cue direction
  const px = c.x - dx * (R + pull) + sideX * S.spin.x * R * 0.5;
  const py = c.y - dy * (R + pull) + sideY * S.spin.x * R * 0.5;
  const ph = R + S.spin.y * R * 0.5 + Math.sin(el) * pull;
  cueTip.set(px, BED_Y + ph, -py);
  cueAxis.set(-dx * Math.cos(el), Math.sin(el), dy * Math.cos(el));
  cue.position.copy(cueTip);
  lookTmp.copy(cueTip).add(cueAxis);
  cue.up.set(0, 1, 0);
  cue.lookAt(lookTmp);
}

function updateAimOverlay() {
  const showAim = S && (S.phase === 'aim' || S.phase === 'remote' || (S.phase === 'ai' && S.aiStage) || (S.phase === 'strike' && S.strike.t < (S.strike.hold || 0) + 0.04)) && S.world.balls[0].on;
  aimLine.visible = objLine.visible = tanLine.visible = railLine.visible = ghost.visible = false;
  placeRing.visible = S && S.phase === 'place';
  kitchenGroup.visible = !!(S && S.rules.kitchen && (S.phase === 'place' || (S.phase !== 'roll' && S.rules.breakShot && S.view === 'top')));
  const calling = S && needsCall() && (S.phase === 'aim' || S.phase === 'remote' || S.phase === 'ai');
  const t = performance.now() * 0.006;
  callMarkers.forEach((m, i) => {
    m.visible = !!calling;
    if (!calling) return;
    const sel = S.called === i;
    m.material.color.set(sel ? 0xffd36a : 0xffffff);
    m.material.opacity = sel ? 0.75 + Math.sin(t) * 0.25 : 0.35;
    m.scale.setScalar(sel ? 1.15 + Math.sin(t) * 0.06 : 1);
  });
  if (S && S.phase === 'place') {
    const c = S.world.balls[0];
    placeRing.position.set(c.x, BED_Y + 0.0015, -c.y);
    placeRing.material.color.set(S.placeValid ? 0x6fd38a : 0xff5a4e);
    placeRing.scale.setScalar(1 + Math.sin(t) * 0.06);
  }
  if (!showAim) return;
  const c = S.world.balls[0];
  const dx = Math.cos(S.aimAngle), dy = Math.sin(S.aimAngle);
  const cast = P.castCue(S.world, c.x, c.y, dx, dy, 4);
  const gx = c.x + dx * cast.t, gy = c.y + dy * cast.t;
  aimLine.setSeg(c.x + dx * R, c.y + dy * R, gx, gy, 0.0012);
  ghost.visible = cast.kind !== 'none';
  ghost.position.set(gx, BED_Y + R, -gy);
  const objLen = S.mode === 'ai' ? { easy: 0.6, medium: 0.32, hard: 0.13 }[S.level] : 0.32;
  if (cast.kind === 'ball') {
    const o = S.world.balls[cast.id];
    let nx = o.x - gx, ny = o.y - gy; const nl = Math.hypot(nx, ny); nx /= nl; ny /= nl;
    const cos = Math.max(0, nx * dx + ny * dy);
    const legal = Rules.legalTargets(S.rules, S.world).includes(cast.id);
    ghostRing.material.color.set(legal ? 0xffffff : 0xff5a4e);
    ghostBall.material.color.set(legal ? 0xffffff : 0xff5a4e);
    objLine.material.color.set(legal ? 0xffe08a : 0xff8a7e);
    objLine.setSeg(o.x + nx * R, o.y + ny * R, o.x + nx * (R + objLen * (0.35 + 0.65 * cos)), o.y + ny * (R + objLen * (0.35 + 0.65 * cos)), 0.0014);
    objLine.visible = true;
    let tx = dx - nx * cos, ty = dy - ny * cos; const tl = Math.hypot(tx, ty);
    if (tl > 0.02) { tx /= tl; ty /= tl; tanLine.setSeg(gx, gy, gx + tx * 0.16 * tl, gy + ty * 0.16 * tl, 0.0013); tanLine.visible = true; }
    // auto-call the pocket the 8 is heading for
    if (cast.id === 8 && needsCall() && S.phase === 'aim' && !S.calledManual) {
      const p = AI.nearestPocketAlong(o, [nx, ny]);
      if (p !== S.called) { S.called = p; updateHUD(); if (S.mode === 'online' && net) net.send({ t: 'call', p }); }
    }
  } else {
    ghostRing.material.color.set(0xffffff); ghostBall.material.color.set(0xffffff);
    if (cast.kind === 'rail') {
      const dn = dx * cast.nx + dy * cast.ny;
      const rx = dx - 2 * dn * cast.nx, ry = dy - 2 * dn * cast.ny;
      railLine.setSeg(gx, gy, gx + rx * 0.25, gy + ry * 0.25, 0.0012); railLine.visible = true;
    }
  }
  aimLine.visible = true;
}

// ------------------------------------------------------------------ main loop
let last = performance.now(), acc = 0, raf = 0, firstFrame = true;
function frame(now) {
  raf = requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000) * debug.timeScale;
  last = now;
  const online = S && S.mode === 'online';
  const live = S && (!paused || online);
  if (live) {
    handleHeldKeys(dt);
    if (S.phase === 'ai') updateAI(dt);
    if (S.phase === 'strike') {
      S.strike.t += dt;
      if (S.strike.t >= (S.strike.hold || 0) + 0.085 && !S.strike.done) { S.strike.done = true; doStrike(); }
    }
    if (S.phase === 'roll') {
      S.rollT += dt;
      acc += dt * (S.fast ? 4 : 1);
      let n = 0;
      while (acc >= DT && n < 160 * debug.timeScale) { S.world.step(); integrateSpin(); acc -= DT; n++; }
      if (n >= 160 * debug.timeScale) acc = 0;
      handleWorldEvents();
      if (!S.world.isMoving()) {
        S.stillT += dt;
        if (S.stillT > 0.3) { acc = 0; finishShot(); }
      }
    }
    if (S && S.phase === 'settle') {
      S.settleT -= dt;
      if (S.settleT <= 0) beginTurn();
    }
    if (S && (S.phase === 'aim' || S.phase === 'place')) sendAim();
    $('btnFast').style.visibility = S && S.phase === 'roll' ? 'visible' : 'hidden';
  }
  if (S) syncBallMeshes(dt);
  updateCueStick(dt);
  updateAimOverlay();
  updateParticles(dt);
  updateCamera(dt);
  if (S) { updatePowerUI(); updateSpinUI(); }
  if (composer) composer.render(); else renderer.render(scene, camera);
  if (firstFrame) { firstFrame = false; $('loading').classList.add('hidden'); }
}

// show a pleasant idle rack behind the menu
function idleTableShow() {
  const w = new P.World(P.rackBalls(mulberry(12345)));
  for (const b of w.balls) {
    const v = ballVis[b.id];
    v.mesh.visible = v.shadow.visible = true;
    v.mesh.position.set(b.x, BED_Y + R, -b.y);
    v.shadow.position.set(b.x + 0.004, BED_Y + 0.0009, -b.y - 0.003);
  }
  cue.visible = false;
}
idleTableShow();

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
  else if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
});
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  if (composer) { composer.setSize(w, h); bloom.resolution.set(w / 2, h / 2); }
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 200));
raf = requestAnimationFrame(frame);

// test / debug hook (harmless in production)
window.__pool = {
  get S() { return S; }, startMatch, debug, P,
  autoplay(on = true) { if (S) { S.autoplay = on; if (on && (S.phase === 'aim' || S.phase === 'place')) beginTurn(); } },
  shoot(angle, power, sx = 0, sy = 0) { if (S && S.phase === 'aim') { S.aimAngle = angle; S.power = power; S.spin = { x: sx, y: sy }; localShoot(); } },
};
