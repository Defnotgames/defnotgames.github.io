// Putt Planet — game flow, rendering, input, camera.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildCourse, COURSE_PAR } from './course.js';
import { Sim, BALL_R, CUP_R, DT } from './physics.js';
import * as MD from './models.js';
import { initAudio, sfxPlay, setMuted, isMuted } from './audio.js';
import { ballNormalMap, setMaxAniso } from './textures.js';

const GAME_ID = 'mini-golf';
const MAX_STROKES = 8;
const COLORS = ['#ff5a5f', '#3fa7ff', '#ffd23f', '#6fdc7c'];
const $ = id => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
document.body.classList.toggle('touch', isTouch);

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

// ------------------------------------------------------------------ renderer
let renderer;
try {
  const canvas = $('c');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  if (!renderer.getContext()) throw new Error('no ctx');
} catch (e) {
  $('nogl').classList.remove('hidden');
  $('menu').classList.add('hidden');
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isTouch ? 1.75 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
setMaxAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xf2e6cf, 90, 700);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 1500);

const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envTex;
scene.environmentIntensity = 0.6;

scene.add(new THREE.HemisphereLight(0xcfe8ff, 0xc9b38a, 1.1));
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(isTouch ? 1024 : 2048, isTouch ? 1024 : 2048);
const SC = sun.shadow.camera; SC.left = -15; SC.right = 15; SC.top = 15; SC.bottom = -15; SC.near = 1; SC.far = 80;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025;
sun.shadow.radius = 3;
scene.add(sun, sun.target);

scene.add(MD.makeSky());
const ocean = MD.makeOcean(); scene.add(ocean);
const clouds = MD.makeClouds(scene);

const M = MD.makeMaterials(envTex);
const course = buildCourse();
const views = course.map(h => { const v = MD.buildHoleView(h, M); scene.add(v.group); return v; });
const shores = MD.makeShores(course, scene);

// ball
const ballMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12, normalMap: ballNormalMap(), normalScale: new THREE.Vector2(0.55, 0.55) });
const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 40, 28), ballMat);
ball.castShadow = true;
scene.add(ball);
const ballRing = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.2, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }));
ballRing.rotation.x = -Math.PI / 2; ballRing.renderOrder = 6; scene.add(ballRing);

// aim arrow + dots
const arrowMat = new THREE.MeshBasicMaterial({ color: 0x7cff6b, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
const arrow = new THREE.Group();
const shaftG = new THREE.PlaneGeometry(0.07, 1); shaftG.rotateX(-Math.PI / 2); shaftG.translate(0, 0, -0.5);
const shaft = new THREE.Mesh(shaftG, arrowMat);
const headShape = new THREE.Shape(); headShape.moveTo(-0.13, 0); headShape.lineTo(0.13, 0); headShape.lineTo(0, -0.24); headShape.lineTo(-0.13, 0);
const headG = new THREE.ShapeGeometry(headShape); headG.rotateX(Math.PI / 2);
const head = new THREE.Mesh(headG, arrowMat); head.rotation.x = Math.PI; head.rotation.x = 0;
arrow.add(shaft, head); arrow.visible = false; scene.add(arrow);
const DOTS = 36;
const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.024, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }), DOTS);
dots.count = 0; dots.frustumCulled = false; scene.add(dots);

// particles
const PMAX = 600;
const parts = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.6 }), PMAX);
parts.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PMAX * 3), 3);
parts.frustumCulled = false; parts.count = 0; scene.add(parts);
const plist = [];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
function spawn(kind, pos, n, opts = {}) {
  for (let i = 0; i < n && plist.length < PMAX; i++) {
    const p = { x: pos.x, y: pos.y, z: pos.z, life: 1, rx: Math.random() * 6, ry: Math.random() * 6, rz: 0 };
    const a = Math.random() * Math.PI * 2;
    if (kind === 'confetti') {
      const sp = 2 + Math.random() * 4;
      p.vx = Math.cos(a) * sp * 0.6; p.vz = Math.sin(a) * sp * 0.6; p.vy = 3 + Math.random() * 5;
      p.g = 4; p.drag = 1.6; p.size = [0.045, 0.07, 0.006]; p.col = new THREE.Color().setHSL(Math.random(), 0.85, 0.6); p.decay = 0.35; p.spin = 8;
    } else if (kind === 'splash') {
      const sp = 0.5 + Math.random() * 2.2;
      p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = 2.5 + Math.random() * 3.5; p.g = 14; p.drag = 0.4;
      const s = 0.03 + Math.random() * 0.05; p.size = [s, s, s]; p.col = new THREE.Color(Math.random() < 0.5 ? 0xffffff : 0x9fe6ff); p.decay = 1.1; p.spin = 2;
    } else if (kind === 'sand') {
      const sp = 0.5 + Math.random() * 1.5;
      p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = 1 + Math.random() * 2; p.g = 9; p.drag = 1.2;
      const s = 0.02 + Math.random() * 0.03; p.size = [s, s, s]; p.col = new THREE.Color(0xe8d4a0); p.decay = 1.4; p.spin = 3;
    } else if (kind === 'spark') {
      const sp = 1.5 + Math.random() * 3;
      p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = 0.5 + Math.random() * 2; p.g = 6; p.drag = 2.5;
      const s = 0.025 + Math.random() * 0.025; p.size = [s, s, s]; p.col = new THREE.Color(opts.color ?? 0xffe14f); p.decay = 2.2; p.spin = 6;
    } else if (kind === 'dust') {
      const sp = 0.3 + Math.random() * 0.8;
      p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = 0.3 + Math.random() * 0.6; p.g = 1; p.drag = 2;
      const s = 0.02 + Math.random() * 0.02; p.size = [s, s, s]; p.col = new THREE.Color(0xd8f0c0); p.decay = 2; p.spin = 2;
    }
    plist.push(p);
  }
}
function updateParticles(dt) {
  let n = 0;
  for (let i = plist.length - 1; i >= 0; i--) {
    const p = plist[i];
    p.life -= dt * p.decay;
    if (p.life <= 0 || p.y < MD.SEA_Y - 0.2) { plist.splice(i, 1); continue; }
    p.vy -= p.g * dt; const dr = Math.exp(-p.drag * dt); p.vx *= dr; p.vz *= dr; if (p.vy < 0) p.vy *= Math.exp(-p.drag * 0.5 * dt);
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.rx += p.spin * dt; p.ry += p.spin * 0.7 * dt;
  }
  for (const p of plist) {
    const k = Math.min(1, p.life * 3);
    _e.set(p.rx, p.ry, p.rz); _q.setFromEuler(_e);
    _m.compose(_v.set(p.x, p.y, p.z), _q, _s.set(p.size[0] * k, p.size[1] * k, p.size[2] * k));
    parts.setMatrixAt(n, _m); parts.setColorAt(n, p.col); n++;
  }
  parts.count = n;
  parts.instanceMatrix.needsUpdate = true;
  if (parts.instanceColor) parts.instanceColor.needsUpdate = true;
}

// ------------------------------------------------------------------ game state
const G = {
  mode: 'menu', paused: false, playMode: 'solo',
  players: [], hole: 0, order: [], turn: 0, strokes: 0,
  shotFrom: [0, 0], sim: null, prev: null,
  aimAngle: 0, aimPower: 0, aiming: false,
  t: 0, modeT: 0, holeEndShown: false,
  stuckShown: false, progress: [], userCam: false,
};
const cam = {
  target: new THREE.Vector3(140, 0, -15), yaw: 0, pitch: 0.5, dist: 60,
  tTarget: new THREE.Vector3(140, 0, -15), tYaw: 0, tPitch: 0.5, tDist: 60, k: 3, shake: 0,
};

const curHole = () => course[G.hole];
const curPlayer = () => G.players[G.order[G.turn]];
const toWorld = (h, x, y, z) => new THREE.Vector3(x + h.offset[0], y, z + h.offset[1]);

function yawTowardsNext(h, x, z) {
  const wp = h.waypoints;
  let bestI = 0, bestD = Infinity, bestT = 0;
  for (let i = 0; i < wp.length - 1; i++) {
    const [ax, az] = wp[i], [bx, bz] = wp[i + 1];
    const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez;
    let t = ((x - ax) * ex + (z - az) * ez) / l2; t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(x - ax - ex * t, z - az - ez * t);
    if (d < bestD - 0.3 || (Math.abs(d - bestD) <= 0.3 && i > bestI)) { bestD = d; bestI = i; bestT = t; }
  }
  let tgt = wp[bestI + 1];
  const segL = Math.hypot(wp[bestI + 1][0] - wp[bestI][0], wp[bestI + 1][1] - wp[bestI][1]);
  if ((1 - bestT) * segL < 0.8 && wp[bestI + 2]) tgt = wp[bestI + 2];
  if (Math.hypot(tgt[0] - x, tgt[1] - z) < 0.3) tgt = wp[wp.length - 1];
  return Math.atan2(tgt[0] - x, -(tgt[1] - z));
}

// ------------------------------------------------------------------ UI helpers
const show = (id, v = true) => $(id).classList.toggle('hidden', !v);
function banner(text, sub = '', cls = '') {
  const b = $('banner');
  b.innerHTML = `<div class="big">${text}</div>${sub ? `<div class="sub">${sub}</div>` : ''}`;
  b.className = 'show ' + cls;
  clearTimeout(banner._t);
  banner._t = setTimeout(() => { b.className = ''; }, 2100);
}
function scoreName(s, par) {
  if (s === 1) return 'Hole in One!';
  const d = s - par;
  return ({ '-3': 'Albatross!', '-2': 'Eagle!', '-1': 'Birdie!', 0: 'Par', 1: 'Bogey', 2: 'Double Bogey', 3: 'Triple Bogey' })[d] ?? (d > 0 ? `+${d}` : `${d}`);
}
const fmtRel = d => d === 0 ? 'E' : d > 0 ? `+${d}` : `${d}`;
function totals(p) { let s = 0, par = 0; p.scores.forEach((v, i) => { if (v != null) { s += v; par += course[i].par; } }); return { s, rel: s - par }; }

function updateHUD() {
  const h = curHole();
  $('hNum').textContent = h.number; $('hName').textContent = h.name; $('hPar').textContent = h.par;
  const p = curPlayer();
  if (p) {
    $('pName').textContent = p.name;
    $('pDot').style.background = p.color;
    $('pStrokes').textContent = G.strokes;
    const t = totals(p);
    $('pTotal').textContent = `Total ${t.s} (${fmtRel(t.rel)})`;
  }
  $('btnRestart').classList.toggle('hidden', G.playMode !== 'solo');
}

function renderScorecard(el) {
  const holes = course;
  let html = '<table><thead><tr><th class="nm">Hole</th>' + holes.map(h => `<th>${h.number}</th>`).join('') + '<th>Tot</th></tr></thead><tbody>';
  html += '<tr class="par"><td class="nm">Par</td>' + holes.map(h => `<td>${h.par}</td>`).join('') + `<td>${COURSE_PAR}</td></tr>`;
  for (const p of G.players) {
    const t = totals(p);
    html += `<tr><td class="nm"><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</td>` + holes.map((h, i) => {
      const v = p.scores[i];
      if (v == null) return `<td class="${i === G.hole ? 'cur' : ''}">·</td>`;
      const d = v - h.par;
      return `<td class="${v === 1 ? 'ace' : d < 0 ? 'under' : d > 0 ? 'over' : 'even'}">${v}</td>`;
    }).join('') + `<td class="tot">${t.s}<small>${fmtRel(t.rel)}</small></td></tr>`;
  }
  html += '</tbody></table>';
  el.innerHTML = html;
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ------------------------------------------------------------------ flow
function hideScreens() { for (const id of ['menu', 'setup', 'pause', 'scorecard', 'holeEnd', 'turn', 'results', 'howto']) show(id, false); }

function toMenu() {
  hideScreens();
  G.mode = 'menu'; G.paused = false;
  show('hud', false); show('menu');
  arrow.visible = false; dots.count = 0; ball.visible = false; ballRing.visible = false;
  const b = getBest();
  $('bestLine').textContent = b !== undefined ? `Best solo round: ${b} strokes` : 'No solo round recorded yet';
  cam.k = 1.5;
}

function startRound(mode, players) {
  hideScreens();
  G.playMode = mode;
  G.players = players.map(p => ({ ...p, scores: Array(9).fill(null) }));
  G.hole = 0;
  show('hud');
  startHole(0);
}

function startHole(i) {
  G.hole = i;
  const h = curHole();
  G.sim = new Sim(h);
  G.prev = new Sim(h); G.prev.recordEvents = true;
  G.sim.time = G.t;
  // honours: order by previous hole score
  const idx = G.players.map((_, k) => k);
  if (i > 0) idx.sort((a, b) => (G.players[a].scores[i - 1] - G.players[b].scores[i - 1]) || (G.order.indexOf(a) - G.order.indexOf(b)));
  G.order = idx;
  G.turn = 0;
  startTurn(true);
}

function startTurn(intro) {
  const h = curHole(), p = curPlayer();
  G.strokes = 0;
  G.sim.place(h.tee[0], h.tee[1]);
  G.shotFrom = [h.tee[0], h.tee[1]];
  ballMat.color.set(p.color);
  ball.visible = true; ball.scale.setScalar(1);
  G.aimPower = 0; G.aimAngle = yawTowardsNext(h, h.tee[0], h.tee[1]);
  G.userCam = false;
  updateHUD();
  if (intro) beginIntro();
  else if (G.playMode === 'hot') {
    G.mode = 'turnwait';
    $('turnName').textContent = p.name; $('turnName').style.color = p.color;
    $('turnInfo').textContent = `Hole ${h.number} · ${h.name} · Par ${h.par}`;
    show('turn');
    snapCamToBall();
  } else { G.mode = 'aim'; snapCamToBall(); }
}

function snapCamToBall() {
  const h = curHole(), s = G.sim;
  cam.tTarget.copy(toWorld(h, s.pos[0], s.pos[1], s.pos[2]));
  cam.tYaw = G.aimAngle; cam.tPitch = 0.42; cam.tDist = 4.4; cam.k = 3.5;
}

function beginIntro() {
  const h = curHole();
  G.mode = 'intro'; G.modeT = 0;
  const pts = [[h.cup.x, h.cup.z], ...h.waypoints.slice(0, -1).reverse()];
  G.introPath = pts;
  let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  G.introLen = L;
  G.introDur = 2.2 + Math.min(4, L * 0.17);
  const far = cam.target.distanceTo(toWorld(h, h.cup.x, 0, h.cup.z));
  G.introTravel = far > 12 ? 1.6 : 0.4;
  show('skip');
  $('introTitle').innerHTML = `<div class="hn">Hole ${h.number}</div><div class="nm">${h.name}</div><div class="pr">Par ${h.par}${G.playMode === 'hot' ? ` · ${esc(curPlayer().name)} first` : ''}</div>`;
  show('introTitle');
  sfxPlay.whoosh();
}
function updateIntro(dt) {
  const h = curHole();
  G.modeT += dt;
  if (G.modeT < G.introTravel) {
    cam.k = 2.2;
    cam.tTarget.copy(toWorld(h, h.cup.x, h.cup.y, h.cup.z));
    cam.tDist = 11; cam.tPitch = 0.85;
    cam.tYaw = yawTowardsNext(h, h.tee[0], h.tee[1]);
    return;
  }
  const u = Math.min(1, (G.modeT - G.introTravel) / G.introDur);
  const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  const d = e * G.introLen;
  const P = G.introPath;
  let acc = 0, x = P[0][0], z = P[0][1], dx = 0, dz = -1;
  for (let i = 1; i < P.length; i++) {
    const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    dx = P[i][0] - P[i - 1][0]; dz = P[i][1] - P[i - 1][1];
    if (acc + l >= d) { const f = (d - acc) / l; x = P[i - 1][0] + dx * f; z = P[i - 1][1] + dz * f; break; }
    acc += l; x = P[i][0]; z = P[i][1];
  }
  cam.k = 2.6;
  cam.tTarget.copy(toWorld(h, x, 0, z));
  cam.tYaw = Math.atan2(-dx, dz);
  cam.tDist = 9 - e * 4.6; cam.tPitch = 0.8 - e * 0.38;
  if (u >= 1) endIntro();
}
function endIntro() {
  show('skip', false); show('introTitle', false);
  if (G.mode !== 'intro') return;
  if (G.playMode === 'hot') {
    G.mode = 'turnwait';
    const p = curPlayer(), h = curHole();
    $('turnName').textContent = p.name; $('turnName').style.color = p.color;
    $('turnInfo').textContent = `Hole ${h.number} · ${h.name} · Par ${h.par}`;
    show('turn');
  } else G.mode = 'aim';
  snapCamToBall();
}

function shoot(angle, power) {
  if (G.mode !== 'aim' || power < 0.02) return;
  G.strokes++;
  G.shotFrom = [G.sim.pos[0], G.sim.pos[2]];
  G.sim.shoot(angle, power);
  G.mode = 'roll'; G.modeT = 0; G.stuckShown = false; G.progress = [];
  G.aimPower = 0; G.userCam = false;
  arrow.visible = false; dots.count = 0;
  show('btnStuck', false);
  updateHUD();
  const h = curHole();
}

function onRest() {
  if (G.strokes >= MAX_STROKES) { finishTurn(MAX_STROKES, 'limit'); return; }
  G.mode = 'aim';
  show('btnStuck', false);
  const h = curHole();
  G.aimAngle = yawTowardsNext(h, G.sim.pos[0], G.sim.pos[2]);
  if (!G.userCam) { cam.tYaw = G.aimAngle; }
  cam.tPitch = Math.max(0.32, Math.min(0.6, cam.tPitch)); cam.tDist = Math.min(cam.tDist, 5.5);
  G.userCam = false;
}

function onWater() {
  const h = curHole();
  G.mode = 'water'; G.modeT = 0;
  sfxPlay.splash();
  spawn('splash', toWorld(h, G.sim.pos[0], MD.SEA_Y + 0.05, G.sim.pos[2]), 40);
  cam.shake = Math.max(cam.shake, 0.06);
  G.strokes++;
  banner('Splash!', '+1 penalty stroke', 'warn');
  updateHUD();
}

function freeReset() {
  if (G.mode !== 'roll') return;
  G.sim.place(G.shotFrom[0], G.shotFrom[1]);
  G.strokes = Math.max(0, G.strokes - 1);
  show('btnStuck', false);
  banner('Free reset', 'Stroke refunded');
  G.mode = 'aim';
  updateHUD();
}

function finishTurn(score, why) {
  const h = curHole(), p = curPlayer();
  p.scores[G.hole] = Math.min(score, MAX_STROKES);
  G.mode = 'turnover'; G.modeT = 0;
  arrow.visible = false; dots.count = 0; show('btnStuck', false);
  updateHUD();
  if (why === 'limit') { banner('Stroke limit', `${esc(p.name)} scores ${MAX_STROKES}`, 'warn'); sfxPlay.sad(); }
  else {
    const nm = scoreName(score, h.par);
    const ace = score === 1;
    banner(nm, G.playMode === 'hot' ? `${esc(p.name)} · ${score} stroke${score > 1 ? 's' : ''}` : `${score} stroke${score > 1 ? 's' : ''}`, ace ? 'ace' : score < h.par ? 'good' : '');
    if (ace || score < h.par) {
      const at = toWorld(h, h.cup.x, h.cup.y + 0.2, h.cup.z);
      spawn('confetti', at, ace ? 260 : 90);
      sfxPlay.fanfare(ace);
      if (ace) { setTimeout(() => spawn('confetti', at, 200), 450); cam.shake = 0.05; }
    }
  }
  setTimeout(() => {
    if (G.mode !== 'turnover') return;
    G.turn++;
    if (G.turn < G.order.length) startTurn(false);
    else holeEnd();
  }, why === 'limit' ? 1800 : 2300);
}

function holeEnd() {
  G.mode = 'holeend';
  const h = curHole();
  $('heTitle').textContent = `Hole ${h.number} · ${h.name}`;
  const rows = G.order.slice().sort((a, b) => G.players[a].scores[G.hole] - G.players[b].scores[G.hole]).map(k => {
    const p = G.players[k], s = p.scores[G.hole], t = totals(p);
    return `<div class="herow"><span class="dot" style="background:${p.color}"></span><span class="nm">${esc(p.name)}</span><span class="lbl">${scoreName(s, h.par)}</span><span class="sc">${s}</span><span class="tt">${t.s} (${fmtRel(t.rel)})</span></div>`;
  }).join('');
  $('heRows').innerHTML = rows;
  $('btnNext').textContent = G.hole === course.length - 1 ? 'See results ▸' : 'Next hole ▸';
  show('holeEnd');
}

function nextHole() {
  show('holeEnd', false);
  if (G.hole >= course.length - 1) return results();
  startHole(G.hole + 1);
}

function results() {
  G.mode = 'results';
  show('hud', false);
  const ranked = G.players.map(p => ({ p, t: totals(p) })).sort((a, b) => a.t.s - b.t.s);
  let newBest = false;
  if (G.playMode === 'solo') newBest = saveBest(GAME_ID, ranked[0].t.s, false);
  $('resTitle').textContent = G.playMode === 'solo' ? 'Round complete!' : `${ranked[0].p.name} wins!`;
  $('resRows').innerHTML = ranked.map((r, i) => `<div class="resrow ${i === 0 ? 'win' : ''}"><span class="rk">${i === 0 ? '🏆' : i + 1}</span><span class="dot" style="background:${r.p.color}"></span><span class="nm">${esc(r.p.name)}</span><span class="sc">${r.t.s}</span><span class="rel">${fmtRel(r.t.rel)}</span></div>`).join('');
  const b = getBest();
  $('resBest').textContent = G.playMode === 'solo' ? (newBest ? `New best round: ${ranked[0].t.s} strokes!` : `Best round: ${b} strokes`) : `Course par ${COURSE_PAR}`;
  $('resBest').classList.toggle('nb', newBest);
  renderScorecard($('resCard'));
  show('results');
  sfxPlay.fanfare(newBest);
  ball.visible = false; ballRing.visible = false;
}

function pause(on) {
  if (['menu', 'results', 'setup'].includes(G.mode)) return;
  G.paused = on;
  show('pause', on);
  if (!on) show('scorecard', false);
}

function restartHole() {
  if (G.playMode !== 'solo') return;
  pause(false);
  show('holeEnd', false);
  G.turn = 0;
  G.mode = 'aim';
  startTurn(false);
  banner('Hole restarted');
}

// ------------------------------------------------------------------ input
const canvas = renderer.domElement;
const pointers = new Map();
let drag = null; // {kind:'aim'|'orbit'|'pinch', ...}
const ray = new THREE.Raycaster();
const plane = new THREE.Plane();

function ballScreen() {
  const v = ball.position.clone().project(camera);
  return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
}
function updateAimFromPointer(px, py) {
  const bs = ballScreen();
  const dpx = px - bs.x, dpy = py - bs.y;
  const pixLen = Math.hypot(dpx, dpy);
  const maxLen = Math.min(innerWidth, innerHeight) * (isTouch ? 0.36 : 0.28);
  G.aimPower = Math.min(1, Math.max(0, (pixLen - 8) / maxLen));
  // direction: ground-plane raycast
  plane.set(new THREE.Vector3(0, 1, 0), -ball.position.y);
  ray.setFromCamera(new THREE.Vector2(px / innerWidth * 2 - 1, -(py / innerHeight) * 2 + 1), camera);
  const hit = new THREE.Vector3();
  let dx, dz;
  if (ray.ray.intersectPlane(plane, hit) && hit.distanceTo(ball.position) > 0.02 && hit.distanceTo(camera.position) < 80) {
    dx = ball.position.x - hit.x; dz = ball.position.z - hit.z;
  } else {
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    dx = -(right.x * dpx) + fwd.x * dpy; dz = -(right.z * dpx) + fwd.z * dpy;
  }
  if (Math.hypot(dx, dz) > 1e-4) G.aimAngle = Math.atan2(dx, -dz);
}

canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  initAudio();
  canvas.setPointerCapture?.(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (G.paused) return;
  if (G.mode === 'intro') { endIntro(); return; }
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    if (drag?.kind === 'aim') { G.aimPower = 0; }
    drag = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), dist0: cam.tDist };
    return;
  }
  const bs = ballScreen();
  const near = Math.hypot(e.clientX - bs.x, e.clientY - bs.y) < (isTouch ? 95 : 70);
  if (G.mode === 'aim' && near && e.button === 0) {
    drag = { kind: 'aim' };
    G.aiming = true;
    updateAimFromPointer(e.clientX, e.clientY);
  } else {
    drag = { kind: 'orbit', x: e.clientX, y: e.clientY };
  }
});
canvas.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) return;
  const prev = pointers.get(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!drag || G.paused) return;
  if (drag.kind === 'aim') {
    const before = Math.round(G.aimPower * 20);
    updateAimFromPointer(e.clientX, e.clientY);
    if (Math.round(G.aimPower * 20) !== before) sfxPlay.tick(G.aimPower);
  } else if (drag.kind === 'orbit') {
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    cam.tYaw -= dx * 0.0065; cam.tPitch = Math.max(0.1, Math.min(1.4, cam.tPitch + dy * 0.0045));
    if (Math.abs(dx) + Math.abs(dy) > 2) G.userCam = true;
  } else if (drag.kind === 'pinch' && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    cam.tDist = Math.max(1.6, Math.min(16, drag.dist0 * drag.d0 / Math.max(20, d)));
  }
});
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (!drag) return;
  if (drag.kind === 'aim') {
    G.aiming = false;
    if (G.aimPower >= 0.03 && G.mode === 'aim' && !G.paused) shoot(G.aimAngle, G.aimPower);
    else G.aimPower = 0;
    drag = null;
  } else if (drag.kind === 'pinch') { if (pointers.size === 0) drag = null; }
  else drag = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', e => { if (drag?.kind === 'aim') { G.aimPower = 0; G.aiming = false; drag = null; } pointers.delete(e.pointerId); });
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.tDist = Math.max(1.6, Math.min(16, cam.tDist * (1 + Math.sign(e.deltaY) * 0.1))); }, { passive: false });

const keys = new Set();
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') { if (e.key === 'Enter') e.target.blur(); return; }
  initAudio();
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
    if (!$('scorecard').classList.contains('hidden') && !G.paused) { show('scorecard', false); return; }
    if (G.mode !== 'menu' && G.mode !== 'results') pause(!G.paused);
    return;
  }
  if (e.key === 'Tab' || e.key === 'c' || e.key === 'C') {
    e.preventDefault();
    if (G.mode === 'menu' || G.mode === 'results') return;
    toggleScorecard();
    return;
  }
  if (G.paused) return;
  if (G.mode === 'intro' && (e.key === ' ' || e.key === 'Enter')) { endIntro(); return; }
  if (G.mode === 'turnwait' && (e.key === ' ' || e.key === 'Enter')) { readyTurn(); return; }
  if (G.mode === 'holeend' && e.key === 'Enter') { nextHole(); return; }
  if ((e.key === 'r' || e.key === 'R') && G.playMode === 'solo' && G.mode === 'aim') { restartHole(); return; }
  if (G.mode === 'aim' && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); if (G.aimPower >= 0.03) shoot(G.aimAngle, G.aimPower); return; }
  keys.add(e.key);
});
addEventListener('keyup', e => keys.delete(e.key));
addEventListener('blur', () => keys.clear());

function handleKeys(dt) {
  if (G.mode !== 'aim' || G.paused) return;
  let turned = false;
  if (keys.has('ArrowLeft')) { G.aimAngle -= dt * 1.1; turned = true; }
  if (keys.has('ArrowRight')) { G.aimAngle += dt * 1.1; turned = true; }
  if (keys.has('ArrowUp')) { G.aimPower = Math.min(1, G.aimPower + dt * 0.55); sfxPlay.tick(G.aimPower); }
  if (keys.has('ArrowDown')) { G.aimPower = Math.max(0, G.aimPower - dt * 0.55); }
  if (turned) cam.tYaw = G.aimAngle;
  if (keys.has('a') || keys.has('A') || keys.has('q') || keys.has('Q')) cam.tYaw -= dt * 1.4;
  if (keys.has('d') || keys.has('D') || keys.has('e') || keys.has('E')) cam.tYaw += dt * 1.4;
  if (keys.has('w') || keys.has('W')) cam.tDist = Math.max(1.6, cam.tDist - dt * 4);
  if (keys.has('s') || keys.has('S')) cam.tDist = Math.min(16, cam.tDist + dt * 4);
}

function toggleScorecard() {
  const el = $('scorecard');
  const on = el.classList.contains('hidden');
  if (on) renderScorecard($('scTable'));
  show('scorecard', on);
}
function readyTurn() { show('turn', false); G.mode = 'aim'; snapCamToBall(); }

// buttons
const click = (id, fn) => $(id).addEventListener('click', e => { initAudio(); sfxPlay.click(); fn(e); });
click('btnSolo', () => {
  const nm = (loadNames()[0] || 'You');
  startRound('solo', [{ name: nm, color: '#f7f5ee' }]);
});
click('btnHot', () => { hideScreens(); G.mode = 'setup'; buildSetup(); show('setup'); });
click('btnHow', () => { show('menu', false); show('howto'); });
click('btnHowBack', () => { show('howto', false); show('menu'); });
click('btnSetupBack', () => { show('setup', false); toMenu(); });
click('btnSetupGo', () => {
  const n = G.setupCount;
  const players = [];
  const names = [];
  for (let i = 0; i < n; i++) {
    const v = ($('pn' + i).value || '').trim().slice(0, 14) || `Player ${i + 1}`;
    names.push(v); players.push({ name: v, color: COLORS[i] });
  }
  saveNames(names);
  startRound('hot', players);
});
click('btnPause', () => pause(true));
click('btnResume', () => pause(false));
click('btnRestart', () => restartHole());
click('btnPauseCard', () => { renderScorecard($('scTable')); show('scorecard'); });
click('btnQuit', () => { pause(false); toMenu(); });
click('btnCard', () => toggleScorecard());
click('btnCardClose', () => show('scorecard', false));
click('btnNext', () => nextHole());
click('btnHeCard', () => { renderScorecard($('scTable')); show('scorecard'); });
click('btnReady', () => readyTurn());
click('btnStuck', () => freeReset());
click('btnAgain', () => {
  show('results', false);
  startRound(G.playMode, G.players.map(p => ({ name: p.name, color: p.color })));
});
click('btnMenu', () => toMenu());
function syncMute() { for (const id of ['btnMute', 'btnMuteMenu']) $(id).textContent = isMuted() ? '🔇' : '🔊'; }
click('btnMute', () => { setMuted(!isMuted()); syncMute(); });
click('btnMuteMenu', () => { setMuted(!isMuted()); syncMute(); });
syncMute();
$('skip').addEventListener('click', () => endIntro());

function loadNames() { try { return JSON.parse(localStorage.getItem('pp-names')) || []; } catch { return []; } }
function saveNames(n) { try { localStorage.setItem('pp-names', JSON.stringify(n)); } catch {} }
G.setupCount = 2;
function buildSetup() {
  const names = loadNames();
  const cnt = $('countBtns');
  cnt.innerHTML = [2, 3, 4].map(n => `<button data-n="${n}" class="${n === G.setupCount ? 'on' : ''}">${n} players</button>`).join('');
  cnt.querySelectorAll('button').forEach(b => b.onclick = () => { sfxPlay.click(); keepNames(); G.setupCount = +b.dataset.n; buildSetup(); });
  const list = $('nameList');
  const prevVals = G.setupNames || names;
  list.innerHTML = Array.from({ length: G.setupCount }, (_, i) =>
    `<label class="pl"><span class="dot big" style="background:${COLORS[i]}"></span><input id="pn${i}" maxlength="14" placeholder="Player ${i + 1}" value="${esc(prevVals[i] || '')}"></label>`).join('');
}
function keepNames() { G.setupNames = Array.from({ length: G.setupCount }, (_, i) => $('pn' + i)?.value || ''); }

// ------------------------------------------------------------------ camera
function angDiff(a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }
function updateCamera(dt) {
  if (G.mode === 'menu' || G.mode === 'setup' || G.mode === 'results') {
    const t = G.t * 0.05;
    const hi = ((Math.floor(G.t / 14) % course.length) + course.length) % course.length, hh = course[hi];
    const cx = hh.offset[0] + (hh.waypoints[0][0] + hh.cup.x) / 2, cz = hh.offset[1] + (hh.waypoints[0][1] + hh.cup.z) / 2;
    cam.tTarget.set(cx, 0, cz);
    cam.tYaw += dt * 0.12; cam.tPitch = 0.5; cam.tDist = G.mode === 'results' ? 18 : 21;
    cam.k = 0.9;
  }
  const f = 1 - Math.exp(-cam.k * dt);
  cam.target.lerp(cam.tTarget, f);
  cam.yaw += angDiff(cam.yaw, cam.tYaw) * f;
  cam.pitch += (cam.tPitch - cam.pitch) * f;
  cam.dist += (cam.tDist - cam.dist) * f;
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const fx = Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
  camera.position.set(cam.target.x - fx * cam.dist * cp, cam.target.y + cam.dist * sp + 0.25, cam.target.z - fz * cam.dist * cp);
  const minY = cam.target.y + 0.35;
  if (camera.position.y < minY) camera.position.y = minY;
  if (cam.shake > 0.0005) {
    camera.position.x += (Math.random() - 0.5) * cam.shake; camera.position.y += (Math.random() - 0.5) * cam.shake; camera.position.z += (Math.random() - 0.5) * cam.shake;
    cam.shake *= Math.exp(-dt * 7);
  }
  camera.lookAt(cam.target.x, cam.target.y + 0.15, cam.target.z);
  // keep the shadow frustum around the action
  const sx = Math.round(cam.target.x), sz = Math.round(cam.target.z);
  sun.target.position.set(sx, 0, sz);
  sun.position.set(sx + MD.SUN_DIR.x * 40, MD.SUN_DIR.y * 40, sz + MD.SUN_DIR.z * 40);
}

// ------------------------------------------------------------------ per-frame game update
const ballQuat = new THREE.Quaternion();
let lastBallPos = new THREE.Vector3();
function updateGame(dt) {
  const h = curHole(), s = G.sim;
  if (!s) return;
  // physics (keeps obstacles moving even when ball is at rest)
  if (G.mode !== 'water' && G.mode !== 'cup' && G.mode !== 'turnover' && G.mode !== 'holeend') s.advance(dt);
  else s.time += dt;
  G.simT = s.time;

  // events
  for (const ev of s.events) {
    const fn = sfxPlay[ev.type];
    if (fn) fn.call(sfxPlay, ev.v);
    const wp = toWorld(h, s.pos[0], s.pos[1], s.pos[2]);
    if (ev.type === 'bumper') {
      spawn('spark', wp, 14, { color: 0xff5fa0 });
      cam.shake = Math.max(cam.shake, 0.03);
      const b = views[G.hole].dyn.bumpers.find(b => b.c === ev.ref); b?.hit();
    } else if ((ev.type === 'wall' || ev.type === 'post') && ev.v > 5) { cam.shake = Math.max(cam.shake, ev.v * 0.003); }
    else if (ev.type === 'hammer' || ev.type === 'blade' || ev.type === 'block' || ev.type === 'spinner') { cam.shake = Math.max(cam.shake, 0.035); spawn('spark', wp, 6); }
    else if (ev.type === 'sand' || ev.type === 'sandland') spawn('sand', wp, 16);
    else if (ev.type === 'land' && ev.v > 2) { spawn('dust', wp, 5); cam.shake = Math.max(cam.shake, 0.02); }
    else if (ev.type === 'pipe') banner('Wheee!', '', 'small');
    else if (ev.type === 'loop' && ev.v > 6.5) banner('Loop-de-loop!', '', 'small');
  }
  s.events.length = 0;

  // state transitions
  if (G.mode === 'aim' && s.state === 'roll') { G.mode = 'roll'; G.modeT = 0; G.progress = []; arrow.visible = false; dots.count = 0; G.aimPower = 0; drag = drag?.kind === 'aim' ? null : drag; }
  if (G.mode === 'roll') {
    G.modeT += dt;
    if (s.state === 'rest') onRest();
    else if (s.state === 'cup') { G.mode = 'cup'; G.modeT = 0; G.cupFrom = s.pos.slice(); }
    else if (s.state === 'water') onWater();
    else {
      // stuck detection
      G.progress.push([G.modeT, s.pos[0], s.pos[2]]);
      while (G.progress.length && G.progress[0][0] < G.modeT - 3) G.progress.shift();
      const p0 = G.progress[0];
      const noProgress = G.modeT > 4 && p0 && Math.hypot(p0[1] - s.pos[0], p0[2] - s.pos[2]) < 0.25;
      if (!G.stuckShown && (G.modeT > 11 || noProgress)) { G.stuckShown = true; show('btnStuck'); }
      if (G.modeT > 30) freeReset();
    }
  } else if (G.mode === 'water') {
    G.modeT += dt;
    if (G.modeT > 1.3) {
      if (G.strokes >= MAX_STROKES) finishTurn(MAX_STROKES, 'limit');
      else { s.place(G.shotFrom[0], G.shotFrom[1]); G.mode = 'aim'; ball.visible = true; ball.scale.setScalar(1); onRest(); }
    }
  } else if (G.mode === 'cup') {
    G.modeT += dt;
    const c = h.cup, t = G.modeT;
    const a = Math.min(1, t / 0.12);
    const x = G.cupFrom[0] + (c.x - G.cupFrom[0]) * a, z = G.cupFrom[2] + (c.z - G.cupFrom[2]) * a;
    let y = c.y + BALL_R;
    if (t > 0.08) { const k = Math.min(1, (t - 0.08) / 0.3); y = c.y + BALL_R - k * k * 0.22 + Math.sin(k * 18) * 0.01 * (1 - k); }
    s.pos = [x + (t < 0.35 ? Math.sin(t * 60) * 0.012 : 0), y, z];
    if (t > 0.55 && !G.cupDone) { G.cupDone = true; finishTurn(G.strokes); }
  }
  if (G.mode !== 'cup') G.cupDone = false;

  // ball transform
  const bp = toWorld(h, s.pos[0], s.pos[1], s.pos[2]);
  if (G.mode === 'water') {
    const k = Math.min(1, G.modeT * 2); bp.y = Math.max(MD.SEA_Y - 0.15, s.pos[1] - k * 0.3); ball.scale.setScalar(1 - k * 0.6);
  }
  const mv = bp.clone().sub(lastBallPos); mv.y = 0;
  const dist = mv.length();
  if (dist > 1e-5 && dist < 2) {
    const axis = new THREE.Vector3(mv.z, 0, -mv.x).normalize();
    ballQuat.setFromAxisAngle(axis, dist / BALL_R);
    ball.quaternion.premultiply(ballQuat);
  }
  lastBallPos.copy(bp);
  ball.position.copy(bp);

  // pin lifts as the ball approaches
  const cupView = views[G.hole].dyn.cup;
  const dc = Math.hypot(s.pos[0] - h.cup.x, s.pos[2] - h.cup.z);
  const lift = (G.mode === 'roll' && dc < 2.5) || G.mode === 'cup' || G.mode === 'turnover' ? 0.9 : 0;
  cupView.pin.position.y += (lift - cupView.pin.position.y) * (1 - Math.exp(-dt * 6));

  // camera behaviour
  if (G.mode === 'intro') updateIntro(dt);
  else if (G.mode === 'roll') {
    cam.k = 3.2;
    cam.tTarget.copy(bp);
    const v = s.vel, hs = Math.hypot(v[0], v[2]);
    if (hs > 1.5 && !G.userCam && s.state === 'roll') cam.tYaw += angDiff(cam.tYaw, Math.atan2(v[0], -v[2])) * Math.min(1, dt * 0.9);
    if (s.state === 'path') { cam.tDist = Math.max(cam.tDist, 5); }
  } else if (G.mode === 'aim' || G.mode === 'turnwait') {
    cam.k = 6; cam.tTarget.copy(bp);
    const ahead = Math.min(1.4, cam.dist * 0.22);
    cam.tTarget.x += Math.sin(cam.yaw) * ahead; cam.tTarget.z -= Math.cos(cam.yaw) * ahead;
  } else if (G.mode === 'cup' || G.mode === 'turnover') {
    cam.k = 2; cam.tTarget.copy(toWorld(h, h.cup.x, h.cup.y, h.cup.z));
    cam.tDist += (3.2 - cam.tDist) * dt; cam.tPitch += (0.55 - cam.tPitch) * dt;
  }

  // aim visuals
  const showAim = G.mode === 'aim' && !G.paused;
  ballRing.visible = showAim;
  if (showAim) {
    ballRing.position.set(bp.x, bp.y - BALL_R + 0.015, bp.z);
    const pulse = 1 + Math.sin(G.t * 4) * 0.12;
    ballRing.scale.setScalar(G.aimPower > 0 ? 1 : pulse);
    ballRing.material.opacity = G.aimPower > 0 ? 0.35 : 0.75;
  }
  if (showAim && G.aimPower > 0.01) {
    arrow.visible = true;
    arrow.position.set(bp.x, bp.y - BALL_R + 0.012, bp.z);
    arrow.rotation.set(0, -G.aimAngle, 0);
    const L = 0.35 + G.aimPower * 1.5;
    shaft.scale.set(1, 1, L); shaft.position.z = -0.14; head.position.z = -0.14 - L;
    arrowMat.color.setHSL((1 - G.aimPower) * 0.33, 0.9, 0.55);
    updatePreview();
    const pct = Math.round(G.aimPower * 100);
    $('powerFill').style.width = pct + '%';
    $('powerFill').style.background = `hsl(${(1 - G.aimPower) * 120},85%,55%)`;
    $('powerTxt').textContent = pct + '%';
    show('power');
  } else { arrow.visible = false; dots.count = 0; show('power', false); }
  $('hint').classList.toggle('hidden', !(G.mode === 'aim' && G.aimPower <= 0.01 && G.strokes === 0));
}

function updatePreview() {
  const h = curHole(), s = G.sim, P = G.prev;
  P.pos = s.pos.slice(); P.vel = [0, 0, 0]; P.time = s.time; P.state = 'rest'; P.grounded = true; P.surf = s.surf; P.pathSt = null;
  P.events = [];
  P.shoot(G.aimAngle, G.aimPower);
  P.events = [];
  const maxLen = 1.6 + G.aimPower * 3.2;
  let len = 0, since = 0, bounced = false, afterBounce = 0;
  let lx = P.pos[0], ly = P.pos[1], lz = P.pos[2];
  let n = 0;
  for (let i = 0; i < 1400 && n < DOTS; i++) {
    P.step(DT);
    if (P.state !== 'roll') break;
    const d = Math.hypot(P.pos[0] - lx, P.pos[1] - ly, P.pos[2] - lz);
    lx = P.pos[0]; ly = P.pos[1]; lz = P.pos[2];
    len += d; since += d; if (bounced) afterBounce += d;
    if (P.events.length) { if (P.events.some(e => e.type !== 'putt')) bounced = true; P.events.length = 0; }
    if (since >= 0.2) {
      since = 0;
      const k = 1 - len / (maxLen + 1);
      _m.compose(_v.set(P.pos[0] + h.offset[0], P.pos[1] - BALL_R * 0.5, P.pos[2] + h.offset[1]), _q.identity(), _s.setScalar(Math.max(0.35, k)));
      dots.setMatrixAt(n++, _m);
    }
    if (len > maxLen || afterBounce > 1.0) break;
  }
  dots.count = n;
  dots.instanceMatrix.needsUpdate = true;
}

// ------------------------------------------------------------------ main loop
const timer = new THREE.Timer();
let running = true;
function frame(ts) {
  if (!running) return;
  requestAnimationFrame(frame);
  timer.update(ts);
  let dt = timer.getDelta();
  if (!(dt > 0)) dt = 0; else if (dt > 0.05) dt = 0.05;
  G.t += dt;
  if (!G.paused) {
    handleKeys(dt);
    if (G.mode !== 'menu' && G.mode !== 'setup' && G.mode !== 'results') updateGame(dt * (G.timeScale || 1));
    updateParticles(dt);
  }
  const simT = G.paused ? G.simT ?? G.t : (G.sim && G.mode !== 'menu' && G.mode !== 'results' ? G.sim.time : G.t);
  views.forEach((v, i) => {
    const near = Math.abs(course[i].offset[0] - cam.target.x) < 70;
    if (near) MD.updateHoleView(v, simT, G.paused ? 0 : dt, i === G.hole && G.mode !== 'menu');
  });
  ocean.material.uniforms.time.value = G.t;
  shores.foamTex.offset.x = G.t * 0.015;
  M.wind.value = G.t;
  for (let i = 0; i < clouds.length; i++) { const c = clouds[i]; c.position.x += dt * 0.6; if (c.position.x > 420) c.position.x = -140; }
  updateCamera(dt);
  renderer.render(scene, camera);
}

function onResize() {
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 0.8 ? 62 : 50;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', onResize);
addEventListener('orientationchange', () => setTimeout(onResize, 200));
onResize();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    running = false;
    if (!['menu', 'results', 'setup', 'holeend'].includes(G.mode) && !G.paused) pause(true);
  } else if (!running) { running = true; timer.reset?.(); requestAnimationFrame(frame); }
});

// test / debug hook
window.__ppBallScreen = () => ballScreen();
window.__pp = {
  get mode() { return G.mode; }, get hole() { return G.hole; }, get strokes() { return G.strokes; },
  get sim() { return G.sim; }, get players() { return G.players; }, get paused() { return G.paused; },
  shoot(a, p, t) { if (t !== undefined) G.sim.time = t; shoot(a, p); },
  skip() { if (G.mode === 'intro') endIntro(); if (G.mode === 'turnwait') readyTurn(); },
  next() { nextHole(); },
  aim(a, p) { G.aimAngle = a; G.aimPower = p; },
  set timeScale(v) { G.timeScale = v; },
  get cam() { return cam; },
  get aimPower() { return G.aimPower; }, get drag() { return drag && drag.kind; },
};

toMenu();
cam.tTarget.set(course[0].offset[0], 0, course[0].offset[1] - 6);
cam.target.copy(cam.tTarget);
cam.yaw = 0.6; cam.dist = 21; cam.pitch = 0.5; cam.tYaw = 0.6;
requestAnimationFrame(frame);
