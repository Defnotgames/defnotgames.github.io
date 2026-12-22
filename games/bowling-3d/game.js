// Strike Zone — main game: rendering, input, game flow.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createLanePhysics, predictPath, LANE, pinSpot as M_pinSpot } from './physics.js';
import { scoreGame, turnState, maxPossible, isSplit } from './scoring.js';
import * as M from './models.js';
import * as A from './audio.js';
import { PlanarReflection } from './reflect.js';
import { drawMonitor, sheetHTML, SETUPS, setupSVG } from './ui.js';

const GAME_ID = 'bowling-3d';
const $ = id => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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

// ------------------------------------------------------------------ settings
const settings = { ball: 0, guide: 'first3', bumpers: 'off', count: 2, names: ['Player 1', 'Player 2', 'Player 3', 'Player 4'], balls: [0, 1, 2, 3], setup: 1 };
try { Object.assign(settings, JSON.parse(localStorage.getItem('sz-settings')) || {}); } catch {}
const saveSettings = () => { try { localStorage.setItem('sz-settings', JSON.stringify(settings)); } catch {} };

// ------------------------------------------------------------------ renderer
let renderer;
try {
  const testCanvas = document.createElement('canvas');
  if (!(testCanvas.getContext('webgl2') || testCanvas.getContext('webgl'))) throw new Error('no webgl');
  renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  $('loading').classList.remove('show');
  $('nogl').classList.add('show');
  throw e;
}
const DPR = Math.min(window.devicePixelRatio || 1, isTouch ? 1.6 : 2);
renderer.setPixelRatio(DPR);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07040f);
scene.fog = new THREE.Fog(0x07040f, 22, 46);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;

const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 80);
camera.position.set(0, 1.4, 4);

// Lights
scene.add(new THREE.HemisphereLight(0x9f8dff, 0x2a1435, 0.7));
const key = new THREE.DirectionalLight(0xfff0dd, 1.0);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
Object.assign(key.shadow.camera, { left: -2.2, right: 2.2, top: 2.2, bottom: -2.2, near: 0.5, far: 14 });
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
scene.add(key, key.target);
const deckSpot = new THREE.SpotLight(0xfff4e6, 3.4, 9, 0.62, 0.6, 1);
deckSpot.position.set(0.2, 3.2, -16.6);
deckSpot.target.position.set(0, 0, -18.8);
deckSpot.castShadow = true;
deckSpot.shadow.mapSize.set(1024, 1024);
deckSpot.shadow.bias = -0.0003; deckSpot.shadow.normalBias = 0.02;
deckSpot.shadow.camera.near = 1; deckSpot.shadow.camera.far = 6;
scene.add(deckSpot, deckSpot.target);
const neonA = new THREE.PointLight(0xff3fb4, 1.4, 5, 1.5); neonA.position.set(-1.4, 1.5, -17.4); scene.add(neonA);
const neonB = new THREE.PointLight(0x3fe6ff, 1.4, 5, 1.5); neonB.position.set(1.4, 1.5, -17.4); scene.add(neonB);


// Reflection + alley
const refl = new PlanarReflection(isTouch ? 0.33 : 0.5);
refl.uniforms.reflStrength.value = 0.6;
const alley = M.buildAlley(scene, refl.uniforms);
const pinMeshes = Array.from({ length: 10 }, () => { const m = M.makePin(); scene.add(m); return m; });
let ballMesh = M.makeBall(settings.ball);
scene.add(ballMesh);
const guide = M.makeGuide();
scene.add(guide.mesh);
// Glowing position marker at the foul line.
const marker = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.075, 32), new THREE.MeshBasicMaterial({ color: 0xffde59, transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false }));
marker.rotation.x = -Math.PI / 2; marker.position.y = 0.003; scene.add(marker);

// Post-processing
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.24, 0.35, 1.35);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  composer.setPixelRatio(DPR);
  composer.setSize(w, h);
  bloom.resolution.set(w / 2, h / 2);
  refl.setSize(w * DPR, h * DPR);
  camera.aspect = w / h;
  camera.fov = camera.aspect < 0.8 ? 66 : camera.aspect < 1.2 ? 56 : 48;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));
resize();

// Impact sparks: additive points that fly out from the ball/pin contact.
const sparks = (() => {
  const N = 120;
  const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), life = new Float32Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,220,150,0.8)'); g.addColorStop(1, 'rgba(255,120,200,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const mat = new THREE.PointsMaterial({ size: 0.035, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, color: new THREE.Color(2, 1.7, 1.5) });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
  let next = 0, active = false;
  for (let i = 0; i < N; i++) pos[i * 3 + 1] = -50;
  return {
    burst(p, n) {
      for (let k = 0; k < n; k++) {
        const i = next++ % N;
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y + 0.02; pos[i * 3 + 2] = p.z - 0.1;
        const a = Math.random() * Math.PI * 2, sp = 0.8 + Math.random() * 2.6;
        vel[i * 3] = Math.cos(a) * sp; vel[i * 3 + 1] = 0.6 + Math.random() * 2.2; vel[i * 3 + 2] = Math.sin(a) * sp * 0.6 - 0.8;
        life[i] = 0.4 + Math.random() * 0.5;
      }
      active = true;
    },
    update(dt) {
      if (!active) return;
      let any = false;
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt; any = true;
        vel[i * 3 + 1] -= 6 * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (life[i] <= 0 || pos[i * 3 + 1] < 0) { life[i] = 0; pos[i * 3 + 1] = -50; }
      }
      geo.attributes.position.needsUpdate = true;
      active = any;
    },
  };
})();

// ------------------------------------------------------------------ physics
const P = createLanePhysics(CANNON);
P.setPins([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
let crashed = false;
P.listeners.ballPin = (v) => {
  if (!crashed) {
    crashed = true;
    A.pinCrash(clamp(P.ball.velocity.length() / 8.5, 0.4, 1.1));
    shake = Math.min(0.05, 0.012 + v * 0.004);
    sparks.burst(P.ball.position, 46);
  }
  if (v > 0.4) A.pinClack(v * 1.2, 'ball');
};
P.listeners.pinHit = (v, kind) => A.pinClack(v, kind);
P.listeners.gutter = () => { A.gutterThunk(); };

// ------------------------------------------------------------------ game state
const G = {
  state: 'menu', paused: false, mode: 'solo', players: [], cur: 0,
  bowlerX: 0.22, aim: 0, spin: -0.5, power: 0.62, charging: false, chargeT: 0,
  standingBefore: [], timeScale: 1, tsTarget: 1, slowT: 0, slowChecked: false,
  timers: [], setter: null, practice: { attempts: 0, cleared: 0 }, rackKind: 'full',
  pinCam: false, returnAnim: 0, lastResult: null, swipe: null, impactShown: false, gameId: 0,
};
let shake = 0;
const keys = new Set();
const after = (t, fn) => G.timers.push({ t, fn, id: G.gameId });

function curPlayer() { return G.players[G.cur]; }
function guideOn() {
  if (settings.guide === 'off') return false;
  if (settings.guide === 'always' || G.mode === 'practice') return true;
  const ts = turnState(curPlayer().rolls);
  return ts.frame < 3;
}
const speedFromPower = p => 5.8 + p * 4.0;

// ------------------------------------------------------------------ screens
const overlays = ['menu', 'hotseat', 'practice', 'pause', 'results'];
function show(id) {
  for (const o of overlays) $(o).classList.toggle('show', o === id);
  const inGame = !id || id === 'pause';
  $('hud').classList.toggle('hidden', !inGame);
  $('pauseBtn').classList.toggle('hidden', !inGame || id === 'pause');
}

function buildMenu() {
  const pick = $('ballPick');
  pick.innerHTML = '';
  M.BALL_DESIGNS.forEach((d, i) => {
    const b = document.createElement('button');
    b.className = 'ballsw' + (i === settings.ball ? ' sel' : '');
    b.title = d.name; b.setAttribute('aria-label', d.name + ' ball');
    b.style.backgroundImage = `url(${swatches[i]})`;
    b.onclick = () => { settings.ball = i; settings.balls[0] = i; saveSettings(); A.uiBlip(); buildMenu(); setBallMaterial(i); };
    pick.appendChild(b);
  });
  const nm = document.createElement('span'); nm.className = 'ballname'; nm.textContent = M.BALL_DESIGNS[settings.ball].name; pick.appendChild(nm);
  segInit('guideSeg', 'guide');
  segInit('bumperSeg', 'bumpers');
  const best = getBest();
  $('bestLine').textContent = best !== undefined ? `🏆 Best solo game: ${best}` : '';
}
function segInit(id, keyName, onChange) {
  const seg = $(id);
  for (const b of seg.querySelectorAll('button')) {
    b.classList.toggle('on', String(settings[keyName]) === b.dataset.v);
    b.onclick = () => { settings[keyName] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v; saveSettings(); A.uiBlip(); segInit(id, keyName, onChange); onChange && onChange(); };
  }
}
function buildHotseat() {
  segInit('countSeg', 'count', buildHotseat);
  const rows = $('playerRows');
  rows.innerHTML = '';
  for (let i = 0; i < settings.count; i++) {
    const r = document.createElement('div'); r.className = 'prow';
    r.innerHTML = `<span class="pn">${i + 1}</span><input maxlength="12" value="${esc(settings.names[i])}" aria-label="Player ${i + 1} name"><button class="ballsw" title="Change ball"></button>`;
    const inp = r.querySelector('input'), bb = r.querySelector('button');
    inp.oninput = () => { settings.names[i] = inp.value; saveSettings(); };
    inp.addEventListener('keydown', e => e.stopPropagation());
    const paint = () => { bb.style.backgroundImage = `url(${swatches[settings.balls[i]]})`; bb.title = M.BALL_DESIGNS[settings.balls[i]].name; };
    bb.onclick = () => { settings.balls[i] = (settings.balls[i] + 1) % M.BALL_DESIGNS.length; saveSettings(); paint(); A.uiBlip(); };
    paint();
    rows.appendChild(r);
  }
}
function buildPractice() {
  const g = $('setupGrid');
  g.innerHTML = '';
  SETUPS.forEach((s, i) => {
    const b = document.createElement('button');
    b.className = 'setup' + (i === settings.setup ? ' sel' : '');
    b.innerHTML = setupSVG(s.pins) + esc(s.name);
    b.onclick = () => { settings.setup = i; saveSettings(); A.uiBlip(); buildPractice(); };
    g.appendChild(b);
  });
}

// ------------------------------------------------------------------ flow
function startGame(mode) {
  A.unlockAudio();
  G.gameId++;
  G.timers = [];
  G.mode = mode;
  if (mode === 'hotseat') {
    G.players = Array.from({ length: settings.count }, (_, i) => ({ name: (settings.names[i] || `Player ${i + 1}`).trim() || `Player ${i + 1}`, ball: settings.balls[i], rolls: [], splits: {}, streak: 0 }));
  } else {
    G.players = [{ name: mode === 'practice' ? 'Practice' : 'You', ball: settings.ball, rolls: [], splits: {}, streak: 0 }];
  }
  for (const p of G.players) M.makeBallMaterial(p.ball);
  G.cur = 0;
  G.practice = { attempts: 0, cleared: 0 };
  G.paused = false;
  G.setter = null;
  alley.sweep.position.set(0, 1.2, -17.9); alley.table.position.y = 1.6;
  P.setBumpers(settings.bumpers === 'on');
  show(null);
  $('practiceBar').classList.toggle('hidden', mode !== 'practice');
  $('sheet').classList.toggle('hidden', mode === 'practice');
  $('touchMove').classList.toggle('hidden', !isTouch);
  // Fresh rack immediately (no machine animation at game start).
  const pins = mode === 'practice' ? SETUPS[settings.setup].pins.map(n => n - 1) : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  P.parkBall();
  P.setPins(pins);
  G.rackKind = 'full';
  G.bowlerX = 0.22; G.aim = 0; G.spin = -0.5;
  updateHUD();
  beginTurn(true);
}

function beginTurn(first = false) {
  const p = curPlayer();
  setBallMaterial(p.ball);
  if (G.mode === 'hotseat') {
    const ts = turnState(p.rolls);
    if (ts.ball === 0) banner(`${p.name}'s turn`, `Frame ${ts.frame + 1}`);
  } else if (first && G.mode === 'practice') {
    banner(SETUPS[settings.setup].name, 'Practice');
  } else if (first) {
    banner('Frame 1', 'Good luck!');
  }
  startAim();
}

function startAim() {
  G.state = 'aim';
  G.pinCam = false;
  G.charging = false; G.chargeT = 0; G.power = clamp(G.power, 0.3, 0.9);
  G.returnAnim = 0;
  crashed = false;
  G.timeScale = G.tsTarget = 1;
  P.parkBall();
  updateHUD();
  drawMonitor(alley.monitorCanvas, G.players, G.cur, G.mode);
  alley.monitorTex.needsUpdate = true;
  setHint();
}

function setHint(text) {
  if (text !== undefined) { $('hint').textContent = text; return; }
  $('hint').textContent = isTouch ? 'Drag sideways to move · swipe up to bowl' : 'Drag sideways to move · swipe up to bowl — or hold Space';
}

function throwBall(params) {
  if (G.state !== 'aim') return;
  A.unlockAudio();
  G.standingBefore = P.standingPins();
  G.throwParams = params;
  G.state = 'rolling';
  G.slowChecked = false; G.impactShown = false;
  crashed = false;
  P.throwBall(params);
  A.ballDrop();
  A.startRoll();
  guide.mesh.visible = false;
  setHint('');
}

function onSettled() {
  A.stopRoll();
  G.state = 'result';
  G.tsTarget = 1;
  const after_ = P.standingPins();
  const before = G.standingBefore;
  const knocked = before.filter(i => !after_.includes(i)).length;
  const leftover = before.filter(i => after_.includes(i));
  const gutter = P.st.inGutter;
  const fresh = before.length === 10;

  if (G.mode === 'practice') {
    G.practice.attempts++;
    const cleared = leftover.length === 0;
    if (cleared) G.practice.cleared++;
    if (cleared && fresh) { callout('STRIKE!', '', '#ff3fb4'); A.crowd('cheer'); A.fanfare(1); }
    else if (cleared) { callout('CONVERTED!', SETUPS[settings.setup].name, '#3fe6ff'); A.crowd('cheer'); A.fanfare(1); }
    else if (knocked === 0 && gutter) { callout('GUTTER', '', '#7a5cff'); A.crowd('aww'); }
    else callout(String(knocked), `${leftover.length} left standing`, '#ffde59', true);
    updateHUD();
    after(1.6, () => runSetter('setup', SETUPS[settings.setup].pins.map(n => n - 1), () => startAim()));
    return;
  }

  const p = curPlayer();
  const tsBefore = turnState(p.rolls);
  p.rolls.push(knocked);
  const split = fresh && isSplit(leftover);
  if (split) p.splits[`${tsBefore.frame}-${tsBefore.ball}`] = true;
  const tsAfter = turnState(p.rolls);

  // Call-outs.
  if (fresh && knocked === 10) {
    p.streak++;
    const names = ['', 'STRIKE!', 'DOUBLE!', 'TURKEY!', 'HAMBONE!', 'FIVE-BAGGER!', 'SIX-PACK!'];
    const txt = names[Math.min(p.streak, 6)] || `${p.streak} IN A ROW!`;
    callout(txt, p.streak >= 3 ? `${p.streak} strikes in a row` : '', p.streak >= 3 ? '#ffde59' : '#ff3fb4');
    A.crowd(p.streak >= 3 ? 'big' : 'cheer');
    A.fanfare(Math.min(3, p.streak));
    if (p.streak >= 3) confettiBurst(p.streak >= 4 ? 260 : 180);
  } else {
    if (!fresh && leftover.length === 0) { callout('SPARE!', before.length === 1 ? 'Nice pickup' : '', '#3fe6ff'); A.crowd('clap'); A.fanfare(1); }
    else if (knocked === 0 && gutter) { callout('GUTTER', '', '#7a5cff'); A.crowd('aww'); }
    else if (split) { callout('SPLIT!', leftover.map(i => i + 1).join('–'), '#ff7b3f'); A.crowd('aww'); }
    else if (knocked === 0) callout('MISS', '', '#7a5cff');
    else callout(String(knocked), knocked === 1 ? 'pin' : 'pins', '#ffde59', true);
    p.streak = 0;
  }
  updateHUD();
  drawMonitor(alley.monitorCanvas, G.players, G.cur, G.mode);
  alley.monitorTex.needsUpdate = true;

  const turnOver = tsAfter.done || tsAfter.frame !== tsBefore.frame;
  after(1.7, () => {
    if (turnOver) {
      // Next player who still has frames to bowl (hot-seat alternates frames).
      let next = -1;
      for (let k = 1; k <= G.players.length; k++) {
        const idx = (G.cur + k) % G.players.length;
        if (!turnState(G.players[idx].rolls).done) {
          // keep frame order: a player whose frame number is lowest goes next
          next = idx; break;
        }
      }
      if (next < 0) { endGame(); return; }
      G.cur = next;
      runSetter('full', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], () => beginTurn());
    } else if (tsAfter.freshRack) {
      runSetter('full', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], () => beginTurn());
    } else {
      runSetter('clear', after_, () => beginTurn());
    }
  });
}

function endGame() {
  G.state = 'over';
  const rows = G.players.map((p, i) => ({ p, i, total: scoreGame(p.rolls).total }));
  let newBest = false;
  if (G.mode === 'solo') newBest = saveBest(GAME_ID, rows[0].total, true);
  const sorted = rows.slice().sort((a, b) => b.total - a.total);
  if (G.mode === 'solo') {
    const t = rows[0].total;
    $('resTitle').textContent = t === 300 ? 'PERFECT GAME!' : `Final score: ${t}`;
    $('resSub').innerHTML = newBest ? '<span class="newbest">★ New personal best! ★</span>' : `Best: ${getBest() ?? t}`;
  } else {
    const top = sorted[0].total;
    const winners = sorted.filter(r => r.total === top);
    $('resTitle').textContent = winners.length > 1 ? `It's a tie at ${top}!` : `🏆 ${winners[0].p.name} wins!`;
    $('resSub').textContent = sorted.map((r, k) => `${k + 1}. ${r.p.name} ${r.total}`).join('   ·   ');
  }
  $('resSheet').innerHTML = sorted.map(r => sheetHTML(r.p, false, -1)).join('');
  if (newBest || sorted[0].total >= 200) { confettiBurst(220); A.crowd('big'); A.fanfare(3); }
  else A.crowd('clap');
  after(0.6, () => show('results'));
}

// ------------------------------------------------------------------ pinsetter animation
const SET_TIMES = { drop: 0.4, lower: 0.55, lift: 0.45, sweep: 0.75, back: 0.45, place: 0.55, rise: 0.45 };
function runSetter(kind, pinsToSet, done) {
  G.state = 'setter';
  const kept = kind === 'clear' ? pinsToSet.slice() : [];
  const keptPos = {};
  for (const i of kept) keptPos[i] = { x: P.pins[i].position.x, z: P.pins[i].position.z };
  // Freeze physics state into meshes.
  const dead = [];
  for (let i = 0; i < 10; i++) {
    const b = P.pins[i];
    if (b.inPlay && !kept.includes(i)) dead.push({ i, m: pinMeshes[i], falling: 0 });
  }
  const newSet = kind === 'clear' ? kept : pinsToSet.slice();
  G.setter = { t: 0, kind, kept, keptPos, dead, newSet, done, ballDead: P.ball.position.z > LANE.deckEndZ && P.ball.position.y > -0.2 };
  // Take pins out of the simulation while the machine works.
  for (const b of P.pins) { b.type = CANNON.Body.KINEMATIC; b.velocity.setZero(); b.angularVelocity.setZero(); }
  A.machine(3.4);
}
function updateSetter(dt) {
  const S = G.setter;
  if (!S) return;
  S.t += dt * 1.15;
  const T = SET_TIMES;
  let t = S.t;
  const ph = [T.drop, T.lower, T.lift, T.sweep, T.back, T.place, T.rise];
  const starts = []; let acc = 0; for (const d of ph) { starts.push(acc); acc += d; }
  const prog = k => clamp((t - starts[k]) / ph[k], 0, 1);
  const sweep = alley.sweep, table = alley.table;
  const GUARD_Z = -17.9, BACK_Z = -19.55, UP = 1.2, DOWN = 0.085;
  const TABLE_UP = 1.6, TABLE_GRIP = 0.36, TABLE_HOLD = 0.95;
  // sweep bar
  let sy = lerp(UP, DOWN, ease(prog(0)));
  if (t > starts[6]) sy = lerp(DOWN, UP, ease(prog(6)));
  let sz = GUARD_Z;
  if (t > starts[3]) sz = lerp(GUARD_Z, BACK_Z, ease(prog(3)));
  if (t > starts[4]) sz = lerp(BACK_Z, GUARD_Z, ease(prog(4)));
  sweep.position.set(0, sy, sz);
  // table
  let ty = TABLE_UP;
  const hasKept = S.kept.length > 0;
  if (hasKept) {
    if (t > starts[1]) ty = lerp(TABLE_UP, TABLE_GRIP, ease(prog(1)));
    if (t > starts[2]) ty = lerp(TABLE_GRIP, TABLE_HOLD, ease(prog(2)));
    if (t > starts[5]) ty = lerp(TABLE_HOLD, TABLE_GRIP, ease(prog(5)));
  } else if (t > starts[5]) ty = lerp(TABLE_UP, TABLE_GRIP, ease(prog(5)));
  if (t > starts[6]) ty = lerp(TABLE_GRIP, TABLE_UP, ease(prog(6)));
  table.position.y = ty - 0.02;
  const lifted = ty - TABLE_GRIP;
  // pins held by the table
  const carrying = hasKept ? (t > starts[1] + ph[1] * 0.95) : (t > starts[4] + ph[4]);
  const released = t > starts[6];
  for (let i = 0; i < 10; i++) {
    const m = pinMeshes[i];
    const inNew = S.newSet.includes(i);
    if (S.dead.some(d => d.i === i)) continue;
    if (!inNew) { m.visible = false; continue; }
    const sp = S.keptPos[i] || M_pinSpot(i);
    if (carrying && !released) {
      m.visible = true;
      m.position.set(sp.x, LANE.pinCOM + lifted, sp.z);
      m.quaternion.identity();
    } else if (released) {
      m.visible = true;
      m.position.set(sp.x, LANE.pinCOM, sp.z); m.quaternion.identity();
    } else if (!hasKept) {
      m.visible = false; // new rack waits inside the machine
    }
  }
  // deadwood pushed by the sweep into the pit
  for (const d of S.dead) {
    const m = d.m;
    if (!m.visible) continue;
    if (t > starts[3] && t < starts[4] && m.position.z > sz - 0.1 && Math.abs(m.position.x) < 0.8) {
      m.position.z = sz - 0.1;
    }
    if (m.position.z < LANE.deckEndZ - 0.02 || m.position.y < -0.05) {
      d.falling += dt;
      m.position.y -= d.falling * 4 * dt + 0.002;
      m.rotation.x += dt * 2;
      if (m.position.y < -0.7) m.visible = false;
    }
  }
  if (S.ballDead) {
    if (t > starts[3] && ballMesh.position.z > sz - 0.12) ballMesh.position.z = sz - 0.12;
    if (ballMesh.position.z < LANE.deckEndZ) ballMesh.visible = false;
  }
  if (t >= acc) {
    for (const d of S.dead) d.m.visible = false;
    const positions = {};
    for (const i of S.kept) positions[i] = S.keptPos[i];
    P.setPins(S.newSet, positions);
    syncPins();
    sweep.position.set(0, UP, GUARD_Z);
    table.position.y = TABLE_UP;
    G.setter = null;
    const fn = S.done;
    fn && fn();
  }
}

// ------------------------------------------------------------------ HUD
function updateHUD() {
  if (G.mode === 'practice') {
    $('pSetup').textContent = SETUPS[settings.setup].name;
    $('pStats').textContent = `${G.practice.cleared}/${G.practice.attempts} cleared`;
    $('infoName').textContent = 'Practice';
    $('infoFrame').textContent = `Ball ${G.practice.attempts + 1}`;
    $('infoExtra').textContent = G.practice.attempts ? `${Math.round(100 * G.practice.cleared / G.practice.attempts)}%` : '';
    return;
  }
  const p = curPlayer();
  if (!p) return;
  const ts = turnState(p.rolls);
  $('sheet').innerHTML = G.players.map((pl, i) => sheetHTML(pl, i === G.cur, i === G.cur ? ts.frame : -1)).join('');
  $('infoName').textContent = p.name;
  $('infoFrame').textContent = ts.done ? 'Done' : `Frame ${ts.frame + 1} · Ball ${ts.ball + 1}`;
  $('infoExtra').textContent = `Max ${maxPossible(p.rolls)}`;
}
function setBallMaterial(idx) { ballMesh.material = M.makeBallMaterial(idx); }

function callout(text, sub = '', color = '#ff3fb4', small = false) {
  const el = $('callout');
  el.querySelector('span').textContent = text;
  el.querySelector('small').textContent = sub;
  el.style.setProperty('--c', color);
  el.querySelector('span').style.fontSize = small ? 'clamp(40px, 10vw, 84px)' : '';
  el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
}
function banner(text, sub = '') {
  const el = $('banner');
  el.querySelector('span').textContent = text;
  el.querySelector('small').textContent = sub;
  el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
}

// ------------------------------------------------------------------ confetti (2D overlay)
const cc = $('confetti'), cx = cc.getContext('2d');
let confetti = [];
function confettiBurst(n) {
  const W = innerWidth, H = innerHeight;
  const cols = ['#ff3fb4', '#3fe6ff', '#ffde59', '#7a5cff', '#ffffff', '#ff7b3f'];
  for (let i = 0; i < n; i++) {
    const fromLeft = i % 2 === 0;
    confetti.push({
      x: fromLeft ? -10 : W + 10, y: H * (0.55 + Math.random() * 0.3),
      vx: (fromLeft ? 1 : -1) * (250 + Math.random() * 550), vy: -(450 + Math.random() * 650),
      r: Math.random() * 6, vr: (Math.random() - 0.5) * 14, w: 6 + Math.random() * 6, h: 4 + Math.random() * 6,
      c: cols[i % cols.length], life: 3.5 + Math.random() * 1.5,
    });
  }
}
function updateConfetti(dt) {
  if (!confetti.length) { if (cc._dirty) { cx.clearRect(0, 0, cc.width, cc.height); cc._dirty = false; } return; }
  if (cc.width !== innerWidth || cc.height !== innerHeight) { cc.width = innerWidth; cc.height = innerHeight; }
  cx.clearRect(0, 0, cc.width, cc.height); cc._dirty = true;
  confetti = confetti.filter(p => (p.life -= dt) > 0 && p.y < innerHeight + 40);
  for (const p of confetti) {
    p.vy += 900 * dt; p.vx *= 1 - 1.2 * dt; p.vy *= 1 - 0.8 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
    cx.save(); cx.translate(p.x, p.y); cx.rotate(p.r); cx.scale(1, Math.abs(Math.cos(p.r * 1.7)) + 0.15);
    cx.fillStyle = p.c; cx.globalAlpha = Math.min(1, p.life); cx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); cx.restore();
  }
}

// ------------------------------------------------------------------ input
const canvasEl = $('gl');
const maxX = LANE.halfWidth - LANE.ballRadius - 0.02;
canvasEl.addEventListener('pointerdown', e => {
  A.unlockAudio();
  if (G.state !== 'aim' || G.paused) return;
  canvasEl.setPointerCapture?.(e.pointerId);
  G.swipe = { id: e.pointerId, mode: 'pending', pts: [{ x: e.clientX, y: e.clientY, t: performance.now() }], sx: e.clientX, sy: e.clientY, lastX: e.clientX, startIdx: 0 };
});
canvasEl.addEventListener('pointermove', e => {
  const S = G.swipe;
  if (!S || S.id !== e.pointerId || G.state !== 'aim') return;
  const pt = { x: e.clientX, y: e.clientY, t: performance.now() };
  S.pts.push(pt);
  if (S.pts.length > 400) S.pts.shift();
  const dx = pt.x - S.sx, dy = pt.y - S.sy;
  if (S.mode === 'pending') {
    if (dy < -16) { S.mode = 'swipe'; S.startIdx = 0; }
    else if (Math.abs(dx) > 8) S.mode = 'move';
  }
  if (S.mode === 'move') {
    const scale = 1.25 / Math.min(innerWidth, 900);
    G.bowlerX = clamp(G.bowlerX + (pt.x - S.lastX) * scale, -maxX, maxX);
    // Moving upward after sideways repositioning turns into a throw from here.
    let lowest = S.pts.length - 1;
    for (let i = S.pts.length - 1; i >= 0 && i > S.pts.length - 40; i--) if (S.pts[i].y > S.pts[lowest].y) lowest = i;
    if (S.pts[lowest].y - pt.y > 28) { S.mode = 'swipe'; S.startIdx = lowest; }
  }
  S.lastX = pt.x;
  if (S.mode === 'swipe') {
    const prm = analyzeSwipe(S);
    if (prm) G.preview = prm;
  }
});
function endSwipe(e) {
  const S = G.swipe;
  if (!S || S.id !== e.pointerId) return;
  G.swipe = null;
  G.preview = null;
  if (S.mode !== 'swipe' || G.state !== 'aim') return;
  const prm = analyzeSwipe(S, true);
  if (prm) throwBall(prm);
}
canvasEl.addEventListener('pointerup', endSwipe);
canvasEl.addEventListener('pointercancel', e => { if (G.swipe && G.swipe.id === e.pointerId) { G.swipe = null; G.preview = null; } });

function analyzeSwipe(S, final = false) {
  const pts = S.pts.slice(S.startIdx);
  if (pts.length < 3) return null;
  const a = pts[0], z = pts[pts.length - 1];
  const D = a.y - z.y;
  if (D < (final ? 50 : 20)) return null;
  // Speed: upward velocity over the last ~120 ms, blended with the whole stroke.
  let k = pts.length - 1;
  while (k > 0 && z.t - pts[k].t < 120) k--;
  const recent = (pts[k].y - z.y) / Math.max(16, z.t - pts[k].t);
  const overall = D / Math.max(16, z.t - a.t);
  const pxPerMs = Math.max(recent, overall * 0.9) * 0.7 + overall * 0.3;
  const screensPerSec = pxPerMs * 1000 / innerHeight;
  const power = clamp((screensPerSec - 0.6) / 2.6, 0, 1);
  // Direction & curve.
  const at = frac => { const targetY = a.y - D * frac; let best = pts[0]; for (const p of pts) if (Math.abs(p.y - targetY) < Math.abs(best.y - targetY)) best = p; return best; };
  const p1 = at(0.33), p2 = at(0.66);
  const ang1 = Math.atan2(p1.x - a.x, a.y - p1.y + 1e-3);
  const ang3 = Math.atan2(z.x - p2.x, p2.y - z.y + 1e-3);
  let curve = ang3 - ang1;
  if (Math.abs(curve) < 0.05) curve = 0;
  const spin = clamp(curve * 1.5, -1, 1);
  const overallAng = Math.atan2(z.x - a.x, D);
  const angle = clamp(overallAng * 0.06 - spin * 0.004, -0.045, 0.045);
  return { x: G.bowlerX, angle, speed: speedFromPower(power), spin, power };
}

// Touch step buttons
function holdButton(el, dir) {
  let held = false;
  const on = e => { e.preventDefault(); held = true; A.unlockAudio(); keys.add(dir); };
  const off = () => { if (held) { held = false; keys.delete(dir); } };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off); el.addEventListener('pointerleave', off); el.addEventListener('pointercancel', off);
}
holdButton($('tLeft'), 'ArrowLeft');
holdButton($('tRight'), 'ArrowRight');

window.addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') return;
  A.unlockAudio();
  if (e.code === 'Escape' || e.code === 'KeyP') { togglePause(); e.preventDefault(); return; }
  if (e.code === 'KeyM') { toggleMute(); return; }
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
  if (G.paused) return;
  keys.add(e.code);
  if (e.code === 'Space' && G.state === 'aim' && !G.charging && !e.repeat) { G.charging = true; G.chargeT = 0; }
});
window.addEventListener('keyup', e => {
  keys.delete(e.code);
  if (e.code === 'Space' && G.charging) {
    G.charging = false;
    if (G.state === 'aim' && !G.paused) throwBall({ x: G.bowlerX, angle: G.aim, speed: speedFromPower(G.power), spin: G.spin, power: G.power });
  }
});
window.addEventListener('blur', () => { keys.clear(); if (G.charging) G.charging = false; });

// ------------------------------------------------------------------ pause / mute / buttons
function inPlay() { return ['aim', 'rolling', 'result', 'setter'].includes(G.state); }
function togglePause(force) {
  if (!inPlay()) return;
  const p = force !== undefined ? force : !G.paused;
  if (p === G.paused) return;
  G.paused = p;
  show(p ? 'pause' : null);
  if (p) { A.stopRoll(); keys.clear(); G.charging = false; G.swipe = null; }
  else if (G.state === 'rolling') A.startRoll();
}
function toggleMute() { A.setMuted(!A.isMuted()); $('muteBtn').textContent = A.isMuted() ? '🔇' : '🔊'; }
$('muteBtn').textContent = A.isMuted() ? '🔇' : '🔊';
$('muteBtn').onclick = () => { A.unlockAudio(); toggleMute(); };
$('pauseBtn').onclick = () => togglePause(true);
$('resumeBtn').onclick = () => togglePause(false);
$('restartBtn').onclick = () => { G.paused = false; startGame(G.mode); };
$('menuBtn').onclick = () => toMenu();
$('resMenu').onclick = () => toMenu();
$('resAgain').onclick = () => startGame(G.mode);
$('pChange').onclick = () => { togglePause(true); show('practice'); buildPractice(); };
for (const b of document.querySelectorAll('.mode')) b.onclick = () => {
  A.unlockAudio(); A.uiBlip(true);
  const m = b.dataset.mode;
  if (m === 'solo') startGame('solo');
  else if (m === 'hotseat') { show('hotseat'); buildHotseat(); }
  else { show('practice'); buildPractice(); }
};
for (const b of document.querySelectorAll('[data-back]')) b.onclick = () => { A.uiBlip(); if (G.paused && G.mode === 'practice') { show('pause'); } else toMenu(); };
$('hotseatGo').onclick = () => { A.uiBlip(true); startGame('hotseat'); };
$('practiceGo').onclick = () => { A.uiBlip(true); startGame('practice'); };

function toMenu() {
  G.gameId++;
  G.timers = [];
  G.paused = false;
  G.state = 'menu';
  G.setter = null;
  A.stopRoll();
  alley.sweep.position.set(0, 1.2, -17.9); alley.table.position.y = 1.6;
  P.parkBall();
  P.setPins([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  syncPins();
  buildMenu();
  show('menu');
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (inPlay()) togglePause(true); A.suspendAudio(true); }
  else A.suspendAudio(false);
});

// ------------------------------------------------------------------ per-frame update
const camPos = new THREE.Vector3(0, 1.6, 5), camLook = new THREE.Vector3(0, 0.3, -18);
const tPos = new THREE.Vector3(), tLook = new THREE.Vector3();
let clockT = 0;
function syncPins() {
  for (let i = 0; i < 10; i++) {
    const b = P.pins[i], m = pinMeshes[i];
    m.visible = b.inPlay && b.position.y > -0.6;
    if (!m.visible) continue;
    m.position.copy(b.position); m.quaternion.copy(b.quaternion);
  }
}

function update(dt) {
  clockT += dt;
  // timers (game time)
  if (G.timers.length) {
    const due = [];
    G.timers = G.timers.filter(t => { if (t.id !== G.gameId) return false; t.t -= dt; if (t.t <= 0) { due.push(t); return false; } return true; });
    for (const t of due) t.fn();
  }
  G.timeScale += (G.tsTarget - G.timeScale) * Math.min(1, dt * 8);
  const gdt = dt * G.timeScale;
  const s = G.state;

  if (s === 'aim') {
    // keyboard aiming
    if (keys.has('ArrowLeft')) G.bowlerX = clamp(G.bowlerX - dt * 0.55, -maxX, maxX);
    if (keys.has('ArrowRight')) G.bowlerX = clamp(G.bowlerX + dt * 0.55, -maxX, maxX);
    if (keys.has('ArrowUp')) G.aim = clamp(G.aim + dt * 0.025, -0.045, 0.045);
    if (keys.has('ArrowDown')) G.aim = clamp(G.aim - dt * 0.025, -0.045, 0.045);
    if (keys.has('KeyA')) G.spin = clamp(G.spin - dt * 1.2, -1, 1);
    if (keys.has('KeyD')) G.spin = clamp(G.spin + dt * 1.2, -1, 1);
    if (G.charging) { G.chargeT += dt; G.power = 0.5 - 0.5 * Math.cos(G.chargeT * Math.PI * 2 / 1.5); }
    // ball rolls out of the ball return to the bowler's hand
    G.returnAnim = Math.min(1, G.returnAnim + dt * 1.4);
    const r = ease(G.returnAnim);
    const from = new THREE.Vector3(M.LANE_PITCH / 2, 0.18 + LANE.ballRadius, M.RETURN_Z + 0.35);
    ballMesh.visible = true;
    ballMesh.position.set(lerp(from.x, G.bowlerX, r), lerp(from.y, LANE.ballRadius + 0.002, r) + Math.sin(r * Math.PI) * 0.12, lerp(from.z, 0.35, r));
    ballMesh.rotation.x -= dt * (1 - r) * 8;
    ballMesh.rotation.y += dt * 0.4;
    marker.visible = true; marker.position.x = G.bowlerX; marker.position.z = 0.02;
    marker.material.opacity = 0.6 + 0.3 * Math.sin(clockT * 4);
    // guide
    const prm = G.preview || { x: G.bowlerX, angle: G.aim, speed: speedFromPower(G.power), spin: G.spin };
    guide.mesh.visible = guideOn() || !!G.preview;
    if (guide.mesh.visible) guide.set(predictPath({ ...prm, x: G.bowlerX }), G.preview ? 0xffde59 : 0x5ff7ff);
    syncPins();
    tPos.set(G.bowlerX * 0.7, 1.32, 3.25);
    tLook.set(G.bowlerX * 0.25, 0.05, -12);
  } else {
    marker.visible = false;
    if (s !== 'menu') guide.mesh.visible = false;
  }

  if (s === 'rolling' || s === 'result') {
    P.step(gdt);
    syncPins();
    const b = P.ball;
    ballMesh.visible = b.position.y > -0.12 && b.position.z > -20.4;
    ballMesh.position.copy(b.position); ballMesh.quaternion.copy(b.quaternion);
    if (s === 'rolling') {
      const sp = b.velocity.length();
      A.updateRoll(sp, b.position.z < LANE.headPinZ + 0.2 || b.position.y < -0.2 ? 'none' : P.st.inGutter ? 'gutter' : 'lane');
      if (!G.pinCam && (b.position.z < -15.3 || P.st.touchedPin)) { G.pinCam = true; cutCamera(); }
      // slow-mo when the rack explodes
      if (P.st.touchedPin && !G.slowChecked && P.st.t - P.st.impactT > 0.3) {
        G.slowChecked = true;
        if (G.standingBefore.length === 10 && P.anyPinMoving(0.2) >= 9) { G.tsTarget = 0.28; G.slowT = 1.1; }
      }
      if (G.slowT > 0) { G.slowT -= dt; if (G.slowT <= 0) G.tsTarget = 1; }
      if (P.isSettled(gdt)) { G.tsTarget = 1; onSettled(); }
      if (!G.pinCam) {
        tPos.set(b.position.x * 0.6, 0.58, b.position.z + 2.2);
        tLook.set(b.position.x * 0.35, 0.1, b.position.z - 5.5);
      } else {
        tPos.set(0.38, 0.86, -15.75); tLook.set(-0.02, 0.12, -18.8);
      }
    }
  }
  if (s === 'setter') {
    updateSetter(dt);
    tPos.set(0, 0.95, -13.6); tLook.set(0, 0.3, -18.7);
  }
  if (s === 'menu' || s === 'over') {
    const a = clockT * 0.08;
    tPos.set(Math.sin(a) * 1.3, 1.5 + Math.sin(a * 1.7) * 0.2, 3.6);
    tLook.set(Math.sin(a) * 0.3, 0.3, -18);
    ballMesh.visible = false;
    syncPins();
  }

  // Camera smoothing.
  const k = 1 - Math.exp(-dt * (G.state === 'rolling' && !G.pinCam ? 7 : 3.2));
  camPos.lerp(tPos, k); camLook.lerp(tLook, k);
  camera.position.copy(camPos);
  if (shake > 0.0005) {
    camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake;
    shake *= Math.exp(-dt * 8);
  }
  camera.lookAt(camLook);

  // Shadow light follows the action.
  const f = G.state === 'aim' ? ballMesh.position : G.state === 'rolling' && !G.pinCam ? P.ball.position : null;
  if (f) { key.target.position.set(f.x, 0, f.z - 0.6); key.position.set(f.x + 1.4, 5, f.z + 1.2); }
  else { key.target.position.set(0, 0, -18.7); key.position.set(1.4, 5, -17.4); }

  // HUD gauges
  $('powerFill').style.width = `${Math.round(G.power * 100)}%`;
  const spinEl = $('spinFill');
  spinEl.style.left = G.spin < 0 ? `${50 + G.spin * 50}%` : '50%'; spinEl.style.width = `${Math.abs(G.spin) * 50}%`;
  const aimEl = $('aimFill'), an = G.aim / 0.045;
  aimEl.style.left = an < 0 ? `${50 + an * 50}%` : '50%'; aimEl.style.width = `${Math.abs(an) * 50}%`;
  $('gauges').style.opacity = G.state === 'aim' ? 1 : 0.35;
  sparks.update(dt * G.timeScale);
  updateConfetti(dt);
}

function cutCamera() {
  tPos.set(0.38, 0.86, -15.75); tLook.set(-0.02, 0.12, -18.8);
  camPos.copy(tPos); camLook.copy(tLook);
}

const reflHide = [...alley.reflective, guide.mesh, marker];
function render() {
  composer.render();
  // Reflection for the next frame (rendered after the main pass so shadow maps already exist).
  refl.update(renderer, scene, camera, reflHide);
}

let last = performance.now();
const debug = { warp: 1 };
function loop(now) {
  requestAnimationFrame(loop);
  if (document.hidden) { last = now; return; }
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!G.paused) update(dt * debug.warp);
  else updateConfetti(dt);
  render();
}

// ------------------------------------------------------------------ boot
const swatches = M.BALL_DESIGNS.map((_, i) => M.ballSwatch(i));
setBallMaterial(settings.ball);
buildMenu();
syncPins();
show('menu');
requestAnimationFrame(t => { last = t; loop(t); });
setTimeout(() => $('loading').classList.remove('show'), 50);

// Test / automation hooks.
window.__sz = {
  G, P, debug, settings,
  throw: (p) => throwBall({ x: G.bowlerX, angle: 0, speed: 7.5, spin: 0, ...p }),
  startGame, toMenu,
};
