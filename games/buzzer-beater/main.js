// Buzzer Beater — bootstrap, input, shot assist, UI and game modes.
import * as THREE from 'three';
import { Engine } from './engine.js';
import { Sfx } from './audio.js';
import * as P from './physics.js';

const GAME_ID = 'buzzer-beater';
const $ = (id) => document.getElementById(id);
const deg = (d) => d * Math.PI / 180;
const polar = (aDeg, r) => new THREE.Vector3(Math.sin(deg(aDeg)) * r, 0, Math.cos(deg(aDeg)) * r);
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

const TP_SPOTS = [polar(-82.6, 7.05), polar(-45, 7.55), polar(0, 7.55), polar(45, 7.55), polar(82.6, 7.05)];
const TP_NAMES = ['Left corner', 'Left wing', 'Top of the key', 'Right wing', 'Right corner'];
const ATW_SPOTS = [-80, -55, -28, 0, 28, 55, 80].map(a => polar(a, 4.6));
const ARC_SPOTS = [[0, 4.6], [-30, 5.4], [30, 5.4], [0, 7.55], [-45, 7.55], [45, 7.55], [-82.6, 7.05], [82.6, 7.05]].map(([a, r]) => ({ pos: polar(a, r), three: r > 7 }));
const HORSE_SPOTS = [
  { name: 'L Corner', full: 'the left corner', pos: polar(-82.6, 7.05) },
  { name: 'L Wing', full: 'the left wing', pos: polar(-45, 7.55) },
  { name: 'Top 3', full: 'the top of the key', pos: polar(0, 7.55) },
  { name: 'R Wing', full: 'the right wing', pos: polar(45, 7.55) },
  { name: 'R Corner', full: 'the right corner', pos: polar(82.6, 7.05) },
  { name: 'L Elbow', full: 'the left elbow', pos: polar(-30.2, 4.85) },
  { name: 'Free Throw', full: 'the free-throw line', pos: polar(0, 4.6) },
  { name: 'R Elbow', full: 'the right elbow', pos: polar(30.2, 4.85) },
  { name: 'L Block', full: 'the left block', pos: polar(-62, 2.9) },
  { name: 'R Baseline', full: 'the right baseline', pos: polar(75, 4.3) },
];
const ATTRACT_SPOTS = [...TP_SPOTS, ...ATW_SPOTS];
const PLAYER_COLORS = ['#f26a1b', '#3d8bff', '#2fbf71', '#d94dff'];

const VMIN = 4.5, VMAX = 12;
const DIFF = {
  easy: { k: 0.2, arc: true, band: true, cpu: { sv: 0.016, sy: 0.019 }, note: 'Arc guide + wide power window' },
  normal: { k: 0.34, arc: false, band: true, cpu: { sv: 0.011, sy: 0.013 }, note: 'Power window shown, no arc guide' },
  pro: { k: 0.55, arc: false, band: false, cpu: { sv: 0.0075, sy: 0.009 }, note: 'No guides. Pure touch.' },
};

// ---------------------------------------------------------------------------- persistence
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
function readBest() { try { return (JSON.parse(localStorage.getItem('dng-best-v1')) || {})[GAME_ID]; } catch { return undefined; } }
function readExtra() { try { return JSON.parse(localStorage.getItem('buzzer-beater-extra')) || {}; } catch { return {}; } }
function saveExtra(key, value, higher) {
  const e = readExtra(); const prev = e[key];
  if (prev === undefined || (higher ? value > prev : value < prev)) { e[key] = value; try { localStorage.setItem('buzzer-beater-extra', JSON.stringify(e)); } catch {} return true; }
  return false;
}
const settings = (() => { try { return Object.assign({ diff: 'normal', muted: false }, JSON.parse(localStorage.getItem('buzzer-beater-settings'))); } catch { return { diff: 'normal', muted: false }; } })();
function saveSettings() { try { localStorage.setItem('buzzer-beater-settings', JSON.stringify(settings)); } catch {} }

// ---------------------------------------------------------------------------- boot
const sfx = new Sfx();
sfx.muted = settings.muted;
const canvas = $('c');
const engine = new Engine(canvas, sfx);
let ok = false;
try { ok = engine.init(); } catch (e) { console.warn(e); ok = false; }
if (!ok) {
  document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
  $('nogl').classList.remove('hidden');
  await new Promise(() => {}); // stop here quietly: nothing else can run without WebGL
}
window.__bb = { engine, get G() { return G; } };

// ---------------------------------------------------------------------------- UI helpers
const ui = {
  screens: ['scr-menu', 'scr-setup', 'scr-pause', 'scr-inter', 'scr-results'],
  show(id) { for (const s of this.screens) $(s).classList.toggle('hidden', s !== id); },
  hud(on) { $('hud').classList.toggle('hidden', !on); },
  _cache: {},
  set(id, val, prop = 'textContent') { const k = id + prop; if (this._cache[k] === val) return; this._cache[k] = val; $(id)[prop] = val; },
  callout(text, cls = '') {
    const el = document.createElement('div'); el.className = 'callout ' + cls; el.textContent = text;
    const box = $('callouts'); box.appendChild(el);
    while (box.children.length > 2) box.firstChild.remove();
    setTimeout(() => el.remove(), 1400);
  },
  popup(text, world, color) {
    const p = world.clone().project(engine.camera);
    if (p.z > 1) return;
    const el = document.createElement('div'); el.className = 'popup'; el.textContent = text;
    if (color) el.style.color = color;
    el.style.left = ((p.x + 1) / 2 * innerWidth) + 'px'; el.style.top = ((1 - p.y) / 2 * innerHeight) + 'px';
    $('popups').appendChild(el); setTimeout(() => el.remove(), 1000);
  },
  hint(text) { $('hint').textContent = text || ''; $('hint').style.opacity = text ? 1 : 0; },
  meter(show, p = 0, band = null, band2 = null, needle = null, aim = '') {
    const m = $('meter');
    m.style.opacity = show ? 1 : 0;
    if (!show) return;
    m.querySelector('.fill').style.height = (Math.min(1, p) * 100).toFixed(1) + '%';
    const b = m.querySelector('.band');
    if (band) { b.style.display = ''; b.style.bottom = (band[0] * 100) + '%'; b.style.height = ((band[1] - band[0]) * 100) + '%'; } else b.style.display = 'none';
    const b2 = m.querySelector('.band2');
    if (band2) { b2.classList.remove('hidden'); b2.style.bottom = (band2[0] * 100) + '%'; b2.style.height = ((band2[1] - band2[0]) * 100) + '%'; } else b2.classList.add('hidden');
    m.querySelector('.needle').style.left = (50 + (needle || 0) * 46) + '%';
    $('aim-lbl').textContent = aim;
  },
};

const G = { state: 'menu', mode: null, paused: false, modeKey: null, players: null, shotsTaken: 0 };

// ---------------------------------------------------------------------------- shot assist
function diff() { return DIFF[settings.diff] || DIFF.normal; }
function pToV(p) { return VMIN + p * (VMAX - VMIN); }
function vToP(v) { return (v - VMIN) / (VMAX - VMIN); }
function assisted(p, yawRaw) {
  const id = engine.ideal; if (!id) return null;
  const vRaw = pToV(p);
  let best = null, be = Infinity;
  for (const c of [id.direct, id.bank]) {
    if (!c) continue;
    const e = ((vRaw - c.v) / c.v / 0.08) ** 2 + ((yawRaw - c.yaw) / 0.02) ** 2;
    if (e < be) { be = e; best = c; }
  }
  const k = diff().k;
  return { v: best.v + (vRaw - best.v) * k, yaw: best.yaw + (yawRaw - best.yaw) * k, pitch: best.pitch, kind: best.kind };
}
function bandFor(c) {
  if (!c) return null;
  const pc = vToP(c.v), hw = 0.016 * c.v / diff().k / (VMAX - VMIN);
  return [Math.max(0, pc - hw), Math.min(1, pc + hw)];
}
function cpuShot(pref = 'any') {
  const id = engine.ideal;
  const c = (pref === 'bank' && id.bank) ? id.bank : id.direct;
  const s = diff().cpu;
  return { v: c.v * (1 + gauss() * s.sv), yaw: c.yaw + gauss() * s.sy, pitch: c.pitch };
}

// ---------------------------------------------------------------------------- input
const input = { drag: null, key: null, aim: 0, left: false, right: false };
function humanCanShoot() { return G.state === 'play' && !G.paused && G.mode && G.mode.canShoot(); }

canvas.addEventListener('pointerdown', (e) => {
  sfx.init();
  if (G.state === 'replay') { engine.skipReplay(); return; }
  if (!humanCanShoot()) return;
  if (G.mode.movingHoop) engine.solve(false);
  input.drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  e.preventDefault();
});
canvas.addEventListener('pointermove', (e) => {
  const d = input.drag; if (!d || d.id !== e.pointerId) return;
  d.x = e.clientX; d.y = e.clientY;
});
function endDrag(e, cancel) {
  const d = input.drag; if (!d || (e && d.id !== e.pointerId)) return;
  input.drag = null;
  engine.holdPull = 0; engine.setArc(null); ui.meter(false);
  if (cancel || !humanCanShoot()) return;
  const r = dragRaw(d);
  if (r.dy < 0.045) return; // tap, not a flick
  const s = assisted(r.p, r.yawRaw);
  if (s) fire(s);
}
canvas.addEventListener('pointerup', (e) => endDrag(e, false));
canvas.addEventListener('pointercancel', (e) => endDrag(e, true));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => { if (G.state === 'play' || G.state === 'replay') e.preventDefault(); }, { passive: false });

function dragRaw(d) {
  const H = Math.min(innerHeight, innerWidth * 1.4);
  const dy = (d.y0 - d.y) / H, dx = (d.x - d.x0) / H;
  const p = Math.max(0, Math.min(1.15, dy / 0.52));
  const yawOff = Math.atan2(dx, Math.max(dy, 0.04)) * 0.3;
  return { p, dy, yawRaw: engine.ideal.direct.yaw - yawOff };
}
function keyRaw(k) {
  const cyc = (k.t / 1.25) % 2, p = cyc < 1 ? cyc : 2 - cyc;
  const needle = Math.sin(k.t * Math.PI * 2 * 0.55);
  return { p, needle, yawRaw: engine.ideal.direct.yaw - input.aim - needle * 0.035 };
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  sfx.init();
  if (e.code === 'KeyM') { toggleMute(); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (G.state === 'play') { G.paused ? resume() : pause(); }
    else if (G.state === 'replay') engine.skipReplay();
    return;
  }
  if (e.repeat) return;
  if (e.code === 'Space' || e.code === 'Enter') {
    if (G.state === 'replay') { engine.skipReplay(); return; }
    if (G.state === 'inter') { $('inter-go').click(); return; }
    if (e.code === 'Space' && humanCanShoot()) { if (G.mode.movingHoop) engine.solve(false); input.key = { t: 0 }; }
  }
  if (e.code === 'ArrowLeft') input.left = true;
  if (e.code === 'ArrowRight') input.right = true;
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowLeft') input.left = false;
  if (e.code === 'ArrowRight') input.right = false;
  if (e.code === 'Space' && input.key) {
    const k = input.key; input.key = null; ui.meter(false); engine.setArc(null);
    if (!humanCanShoot()) return;
    const r = keyRaw(k);
    const s = assisted(r.p, r.yawRaw);
    if (s) fire(s);
  }
});

function updateInput(dt) {
  if (input.left) input.aim = Math.max(-0.16, input.aim - dt * 0.12);
  if (input.right) input.aim = Math.min(0.16, input.aim + dt * 0.12);
  const can = humanCanShoot();
  if (!can) { if (input.drag || input.key) { input.drag = null; input.key = null; ui.meter(false); engine.setArc(null); engine.holdPull = 0; } return; }
  if (G.mode.movingHoop) engine.solve(false);
  const id = engine.ideal; const D = diff();
  let raw = null, needle = null;
  if (input.drag) { raw = dragRaw(input.drag); engine.holdPull = Math.min(1, Math.max(0, raw.p)); }
  else if (input.key) { input.key.t += dt; raw = keyRaw(input.key); needle = raw.needle; }
  const aimTxt = Math.abs(input.aim) > 0.004 ? `AIM ${input.aim > 0 ? '▶' : '◀'} ${Math.abs(input.aim / 0.0174533).toFixed(1)}°` : '';
  if (raw) {
    const band = D.band ? bandFor(id.direct) : null;
    const band2 = D.band && settings.diff === 'easy' && id.bank ? bandFor(id.bank) : null;
    ui.meter(true, raw.p, band, band2, needle, aimTxt);
    if (D.arc && (input.drag ? raw.dy > 0.03 : true)) engine.setArc(assisted(raw.p, raw.yawRaw)); else engine.setArc(null);
  } else if (aimTxt && !('ontouchstart' in window)) {
    ui.meter(true, 0, D.band ? bandFor(id.direct) : null, null, 0, aimTxt);
  } else ui.meter(false);
}

function fire(s, cpu = false) {
  const ball = engine.shoot(s.v, s.yaw, s.pitch, {});
  G.shotsTaken++;
  if (G.shotsTaken === 1) ui.hint('');
  G.mode.onShot(ball, cpu);
  return ball;
}

// ---------------------------------------------------------------------------- shared feedback
function newStats() { return { pts: 0, makes: 0, att: 0, streak: 0, best: 0, swish: 0, bank: 0, money: 0, moneyAtt: 0 }; }
function rimPoint() { return new THREE.Vector3(engine.hoop.x, P.RIM_Y + 0.35, engine.hoop.z); }
function feedback(ball, st, { pts = 0, money = false, quietMiss = false } = {}) {
  if (ball.made) {
    st.makes++; st.streak++; st.best = Math.max(st.best, st.streak);
    if (ball.swish) st.swish++;
    if (ball.bank) st.bank++;
    if (money) st.money++;
    if (money) { ui.callout('Money ball!', 'gold'); sfx.money(); }
    else if (ball.bank) ui.callout('Bank!', 'blue');
    else if (ball.swish) ui.callout('Swish!');
    else if (ball.body.rimHits >= 3) ui.callout('Rattled in', 'small');
    if (ball.swish) engine.swishRing();
    engine.burst(new THREE.Vector3(engine.hoop.x, P.RIM_Y - 0.3, engine.hoop.z), { n: 12, speed: 1.6, size: 0.06, c0: [1, 0.9, 0.6], c1: [1, 0.45, 0.1], life: 0.45, g: 3 });
    if (pts) ui.popup('+' + pts, rimPoint());
    if (st.streak === 3) setTimeout(() => ui.callout('Heating up', 'small gold'), 350);
    if (st.streak === 5) { setTimeout(() => ui.callout('On fire!', 'fire'), 350); sfx.fireOn(); }
    const lvl = Math.min(1, 0.3 + st.streak * 0.12 + (ball.swish ? 0.1 : 0));
    sfx.cheer(lvl);
    engine.crowdExcite = Math.min(1, engine.crowdExcite + 0.45 + st.streak * 0.05);
  } else {
    if (st.streak >= 3) sfx.groan();
    st.streak = 0;
    if (ball.airball && !quietMiss) { ui.callout('Airball', 'red small'); sfx.groan(); }
  }
  engine.crowdTarget = Math.min(0.85, 0.15 + st.streak * 0.09);
  sfx.setExcite(engine.crowdTarget);
}
function fmtClock(t) { return t >= 10 ? Math.ceil(t).toString() : t.toFixed(1); }
function scheduleFn(mode, t, fn) { mode.pending.push({ t, fn }); }
function runPending(mode, dt) {
  for (let i = mode.pending.length - 1; i >= 0; i--) {
    const p = mode.pending[i]; p.t -= dt;
    if (p.t <= 0) { mode.pending.splice(i, 1); p.fn(); }
  }
}
function reboundFrom() {
  const s = engine.spot; return s.pos.clone().addScaledVector(s.dir, 2.2).setY(0.25);
}
function cpuThink(mode, dt, pref) {
  if (!engine.holdReady()) { mode.cpuT = 0.55 + Math.random() * 0.5; return; }
  mode.cpuT -= dt;
  if (mode.cpuT <= 0) { mode.cpuT = 99; fire(cpuShot(pref), true); }
}
function buzzerSequence(mode) {
  sfx.buzzer(); engine.buzzerLights(true); engine.dropHold(); engine.shake(0.05);
  ui.callout('Time!', 'red');
}
function finishWithReplay(mode, after) {
  if (mode.bbBall) {
    const ball = mode.bbBall; mode.bbBall = null;
    setTimeout(() => {
      if (G.mode !== mode) return;
      G.state = 'replay'; $('letterbox').classList.remove('hidden'); ui.hud(false);
      engine.startReplay(ball, () => {
        $('letterbox').classList.add('hidden');
        if (G.mode !== mode) return;
        G.state = 'play'; ui.hud(true);
        after();
      });
    }, 900);
  } else after();
}
function markBuzzerBeater(mode, ball) {
  mode.bbBall = ball;
  setTimeout(() => { ui.callout('Buzzer beater!', 'fire'); sfx.cheer(1); engine.confettiBurst(220); engine.shake(0.12); }, 120);
  engine.crowdExcite = 1;
}

// ---------------------------------------------------------------------------- modes
class ThreePointMode {
  constructor(players) {
    this.players = players; this.solo = players.length === 1 && !players[0].cpu;
    this.title = players.length > 1 ? 'Shootout Party' : 'Three-Point Contest';
  }
  start() {
    this.pi = 0;
    engine.setupRacks(TP_SPOTS);
    for (const p of this.players) { p.stats = newStats(); p.done = false; }
    this.beginRound();
  }
  beginRound() {
    const pl = this.cur = this.players[this.pi];
    pl.stats = newStats(); pl.grid = Array.from({ length: 5 }, () => Array(5).fill(null));
    this.rack = 0; this.slot = 0; this.clock = 60; this.phase = 'count'; this.countT = 3.0; this.lastBeep = 4;
    this.pending = []; this.moving = false; this.outOfBalls = false; this.bbBall = null; this.endT = 0; this.cpuT = 1;
    engine.clearBalls(); engine.resetRacks(); engine.hoop.x = engine.hoop.z = 0;
    engine.setSpot(TP_SPOTS[0], { instant: true, solveBank: false }); engine.camMode = 'play';
    engine.setFire(false); engine.crowdTarget = 0.2; engine.buzzerLights(false);
    G.state = 'play'; ui.show(null); ui.hud(true);
    this.giveBall();
    this.drawHud(true);
  }
  giveBall() {
    const kind = this.slot === 4 ? 'money' : 'std';
    engine.spawnHold(kind, engine.takeFromRack(this.rack, this.slot));
  }
  canShoot() { return this.phase === 'shoot' && this.clock > 0 && engine.holdReady() && !this.cur.cpu && !this.moving; }
  onShot(ball) {
    const st = this.cur.stats;
    ball.meta = { value: ball.kind === 'money' ? 2 : 1, rack: this.rack, slot: this.slot, clockAtShot: this.clock, pl: this.cur };
    st.att++; if (ball.kind === 'money') st.moneyAtt++;
    this.slot++;
    this.cpuT = 0.5 + Math.random() * 0.4;
    if (this.slot < 5) scheduleFn(this, 0.2, () => this.giveBall());
    else if (this.rack < 4) {
      this.rack++; this.slot = 0; this.moving = true;
      scheduleFn(this, 0.3, () => {
        engine.setSpot(TP_SPOTS[this.rack], { solveBank: false });
        scheduleFn(this, 0.5, () => { this.moving = false; if (this.clock > 0) this.giveBall(); });
      });
    } else this.outOfBalls = true;
    this.drawHud(true);
  }
  onResult(ball) {
    const m = ball.meta; if (!m || m.pl !== this.cur) return;
    const st = this.cur.stats;
    this.cur.grid[m.rack][m.slot] = !!ball.made;
    const pts = ball.made ? m.value : 0;
    st.pts += pts;
    feedback(ball, st, { pts, money: ball.made && ball.kind === 'money' });
    engine.setFire(st.streak >= 5);
    if (ball.made && m.clockAtShot > 0 && this.clock <= 0) markBuzzerBeater(this, ball);
    this.drawHud(true);
  }
  update(dt) {
    runPending(this, dt);
    if (this.phase === 'count') {
      this.countT -= dt;
      const n = Math.ceil(this.countT);
      if (n < this.lastBeep && n > 0) { this.lastBeep = n; sfx.beep(false); ui.callout(String(n), 'small'); }
      if (this.countT <= 0) { this.phase = 'shoot'; sfx.beep(true); ui.callout('Go!', 'gold'); }
    } else if (this.phase === 'shoot') {
      this.clock -= dt;
      if (this.clock <= 5 && Math.ceil(this.clock) !== this.lastTick) { this.lastTick = Math.ceil(this.clock); if (this.lastTick > 0) sfx.beep(false); }
      if (this.cur.cpu && !this.moving) cpuThink(this, dt, 'any');
      if (this.clock <= 0) { this.clock = 0; this.phase = 'over'; this.pending = []; buzzerSequence(this); }
      else if (this.outOfBalls && engine.liveCount() === 0) { this.phase = 'over'; this.endT = 0.8; }
    } else if (this.phase === 'over') {
      if (engine.liveCount() === 0) {
        this.endT -= dt;
        if (this.endT <= -1.1 && !this.ending) { this.ending = true; finishWithReplay(this, () => { this.ending = false; this.finishRound(); }); }
      }
    }
    engine.setClock(String(Math.ceil(this.clock)).padStart(2, '0'), this.phase === 'count' ? 'GET READY' : 'GAME CLOCK');
    this.drawHud(false);
  }
  drawHud(full) {
    const st = this.cur.stats;
    ui.set('hud-player', this.players.length > 1 ? this.cur.name : 'Score');
    ui.set('hud-score', String(st.pts));
    ui.set('hud-sub', `${st.makes}/${st.att} · ${this.phase === 'count' ? TP_NAMES[0] : TP_NAMES[Math.min(this.rack, 4)]}`);
    ui.set('hud-mode', this.title);
    ui.set('hud-clock', this.phase === 'count' ? '60' : fmtClock(Math.max(0, this.clock)));
    $('hud-clock').classList.toggle('calm', this.clock > 10);
    ui.set('hud-streak', st.streak >= 3 ? `${st.streak} IN A ROW` : '');
    $('hud-streak').classList.toggle('fire', st.streak >= 5);
    $('hud-left').style.borderColor = this.players.length > 1 ? this.cur.color : '';
    if (!full) return;
    let html = '';
    for (let r = 0; r < 5; r++) {
      html += `<div class="rack${r === this.rack && this.phase !== 'over' ? ' cur' : ''}">`;
      for (let s = 0; s < 5; s++) {
        const v = this.cur.grid[r][s];
        html += `<div class="dot${s === 4 ? ' money' : ''}${v === true ? ' hit' : v === false ? ' miss' : ''}"></div>`;
      }
      html += '</div>';
    }
    $('hud-bottom').innerHTML = html;
  }
  finishRound() {
    this.cur.done = true;
    if (this.pi < this.players.length - 1) {
      const next = this.players[this.pi + 1];
      showInter(next.name, this.pi === 0 ? `${this.cur.name} scored ${this.cur.stats.pts} — beat that.` : `Standings: ${standings(this.players)}`, () => { this.pi++; this.beginRound(); });
    } else this.results();
  }
  results() {
    const solo = this.solo;
    let badge = '';
    if (solo) {
      const s = this.cur.stats.pts;
      if (saveBest(GAME_ID, s, true)) badge = '<span class="newbest">NEW BEST</span>';
      showResults({
        mode: 'Three-Point Contest', title: s >= 25 ? 'Legendary!' : s >= 18 ? 'Splash brother!' : s >= 10 ? 'Nice shooting' : 'Keep shooting',
        big: `${s} <span style="font-size:24px">/ 30 pts</span>`, badge, rows: statRows([this.cur]),
      });
    } else {
      const sorted = [...this.players].sort((a, b) => b.stats.pts - a.stats.pts || b.stats.makes - a.stats.makes);
      const tie = sorted.length > 1 && sorted[0].stats.pts === sorted[1].stats.pts;
      showResults({ mode: 'Shootout Party', title: tie ? 'It\'s a tie!' : `${sorted[0].name} wins!`, big: `${sorted[0].stats.pts} pts`, badge: '', rows: statRows(sorted, sorted[0]) });
    }
  }
}

class ArcadeMode {
  constructor() { this.title = 'Arcade'; this.movingHoop = true; }
  start() {
    this.st = newStats(); this.clock = 45; this.stage = 0; this.stageMakes = 0;
    this.phase = 'count'; this.countT = 3; this.lastBeep = 4; this.pending = []; this.bbBall = null; this.endT = 0;
    this.ax = 0; this.az = 0; this.ph = 0;
    engine.clearRacks(); engine.clearBalls(); engine.hoop.x = engine.hoop.z = 0;
    engine.setSpot(ARC_SPOTS[0].pos, { instant: true, solveBank: false }); engine.camMode = 'play';
    engine.setFire(false); engine.crowdTarget = 0.2; engine.buzzerLights(false);
    G.state = 'play'; ui.show(null); ui.hud(true); $('hud-bottom').innerHTML = '';
    engine.spawnHold('std', reboundFrom());
  }
  canShoot() { return this.phase === 'shoot' && this.clock > 0 && engine.holdReady() && !this.moving; }
  onShot(ball) {
    ball.meta = { three: ARC_SPOTS[this.stage % ARC_SPOTS.length].three, clockAtShot: this.clock };
    this.st.att++;
    if (!this.moving) scheduleFn(this, 0.28, () => { if (this.clock > 0 && !this.moving && !engine.hold) engine.spawnHold('std', reboundFrom()); });
  }
  onResult(ball) {
    const st = this.st, m = ball.meta || {};
    if (ball.made) {
      const streakAfter = st.streak + 1;
      const mult = streakAfter >= 6 ? 3 : streakAfter >= 3 ? 2 : 1;
      const pts = ((m.three ? 3 : 2) + (ball.swish ? 1 : 0)) * mult;
      st.pts += pts;
      feedback(ball, st, { pts });
      if (mult > 1) setTimeout(() => ui.popup('×' + mult, rimPoint().setY(P.RIM_Y + 0.7), '#ff7a1a'), 150);
      if (this.clock > 0) {
        const bonus = Math.max(0.5, 1.6 - st.makes * 0.04) + (ball.swish ? 0.4 : 0);
        this.clock = Math.min(60, this.clock + bonus);
        setTimeout(() => ui.popup(`+${bonus.toFixed(1)}s`, rimPoint().setY(P.RIM_Y - 0.6), '#5dffa8'), 250);
      }
      this.stageMakes++;
      if (this.stageMakes >= 4 && this.clock > 0) {
        this.stageMakes = 0; this.stage++; this.moving = true;
        const next = ARC_SPOTS[this.stage % ARC_SPOTS.length];
        scheduleFn(this, 0.5, () => {
          engine.dropHold();
          engine.setSpot(next.pos, { solveBank: false });
          ui.callout(next.three ? 'Downtown — 3 pts' : 'New spot', 'small blue');
          scheduleFn(this, 0.6, () => { this.moving = false; if (this.clock > 0) engine.spawnHold('std', reboundFrom()); });
        });
      }
      if (m.clockAtShot > 0 && this.clock <= 0) markBuzzerBeater(this, ball);
    } else feedback(ball, st, {});
    engine.setFire(st.streak >= 5);
  }
  update(dt) {
    runPending(this, dt);
    const st = this.st;
    // hoop motion grows with the streak
    const lvl = st.streak;
    const tx = lvl >= 2 ? Math.min(1.15, 0.3 + (lvl - 2) * 0.13) : 0;
    const tz = lvl >= 5 ? Math.min(0.75, 0.22 + (lvl - 5) * 0.1) : 0;
    this.ax += (tx - this.ax) * Math.min(1, dt * 1.2); this.az += (tz - this.az) * Math.min(1, dt * 1.2);
    if (this.phase !== 'count') this.ph += dt * (0.55 + Math.min(lvl, 12) * 0.05) * Math.PI;
    const h = engine.hoop, nx = this.ax * Math.sin(this.ph), nz = this.az * Math.sin(this.ph * 0.63 + 1.3) - this.az * 0.3;
    h.vx = dt > 0 ? (nx - h.x) / dt : 0; h.vz = dt > 0 ? (nz - h.z) / dt : 0; h.x = nx; h.z = nz;
    if (this.phase === 'count') {
      this.countT -= dt; const n = Math.ceil(this.countT);
      if (n < this.lastBeep && n > 0) { this.lastBeep = n; sfx.beep(false); ui.callout(String(n), 'small'); }
      if (this.countT <= 0) { this.phase = 'shoot'; sfx.beep(true); ui.callout('Go!', 'gold'); }
    } else if (this.phase === 'shoot') {
      this.clock -= dt;
      if (this.clock <= 5 && Math.ceil(this.clock) !== this.lastTick) { this.lastTick = Math.ceil(this.clock); if (this.lastTick > 0) sfx.beep(false); }
      if (this.clock <= 0) { this.clock = 0; this.phase = 'over'; this.pending = []; buzzerSequence(this); }
    } else if (this.phase === 'over' && engine.liveCount() === 0) {
      this.endT -= dt;
      if (this.endT <= -1.1 && !this.ending) { this.ending = true; finishWithReplay(this, () => this.results()); }
    }
    engine.setClock(String(Math.ceil(this.clock)).padStart(2, '0'), 'ARCADE');
    const mult = st.streak >= 6 ? 3 : st.streak >= 3 ? 2 : 1;
    ui.set('hud-player', 'Score'); ui.set('hud-score', String(st.pts));
    ui.set('hud-sub', `${st.makes}/${st.att} · ${ARC_SPOTS[this.stage % ARC_SPOTS.length].three ? '3-pt spot' : '2-pt spot'}`);
    ui.set('hud-mode', 'Arcade'); ui.set('hud-clock', this.phase === 'count' ? '45' : fmtClock(Math.max(0, this.clock)));
    $('hud-clock').classList.toggle('calm', this.clock > 10);
    ui.set('hud-streak', mult > 1 ? `×${mult} ${mult === 3 ? 'FIRE BALL' : 'HEATING UP'} · ${st.streak}` : st.streak ? `Streak ${st.streak}` : '');
    $('hud-streak').classList.toggle('fire', mult === 3);
  }
  results() {
    const st = this.st;
    const nb = saveExtra('arcade', st.pts, true);
    showResults({ mode: 'Arcade', title: st.pts >= 120 ? 'Unstoppable!' : st.pts >= 60 ? 'Hot hand!' : 'Game over', big: `${st.pts} pts`,
      badge: nb && st.pts > 0 ? '<span class="newbest">NEW ARCADE BEST</span>' : '', rows: statRows([{ name: 'You', color: PLAYER_COLORS[0], stats: st }], null, null, false, { money: false }) });
  }
}

class WorldMode {
  constructor() { this.title = 'Around the World'; }
  start() {
    this.st = newStats(); this.idx = 0; this.time = 0; this.phase = 'shoot'; this.pending = []; this.busy = false;
    engine.clearRacks(); engine.clearBalls(); engine.hoop.x = engine.hoop.z = 0;
    engine.setSpot(ATW_SPOTS[0], { instant: true }); engine.camMode = 'play';
    engine.setFire(false); engine.crowdTarget = 0.2; engine.buzzerLights(false);
    G.state = 'play'; ui.show(null); ui.hud(true);
    engine.spawnHold('std', reboundFrom());
    this.drawBottom();
  }
  canShoot() { return this.phase === 'shoot' && engine.holdReady() && engine.liveCount() === 0 && !this.busy; }
  onShot(ball) { this.st.att++; this.busy = true; }
  onResult(ball) {
    feedback(ball, this.st, { pts: 0, quietMiss: false });
    engine.setFire(this.st.streak >= 5);
    if (ball.made) {
      this.idx++;
      this.drawBottom();
      if (this.idx >= ATW_SPOTS.length) {
        this.phase = 'done';
        setTimeout(() => { ui.callout('Around the world!', 'fire'); engine.confettiBurst(200); sfx.cheer(1); }, 400);
        scheduleFn(this, 3.0, () => this.results());
        return;
      }
      scheduleFn(this, 0.9, () => engine.setSpot(ATW_SPOTS[this.idx]));
      scheduleFn(this, 1.5, () => { engine.spawnHold('std', reboundFrom()); this.busy = false; });
    } else scheduleFn(this, 0.9, () => { engine.spawnHold('std', reboundFrom()); this.busy = false; });
  }
  update(dt) {
    runPending(this, dt);
    if (this.phase === 'shoot') this.time += dt;
    const m = Math.floor(this.time / 60), s = this.time % 60;
    const t = `${m}:${s.toFixed(1).padStart(4, '0')}`;
    engine.setClock(String(Math.min(99, Math.floor(this.time))).padStart(2, '0'), 'ELAPSED', '#ffb22e');
    ui.set('hud-player', 'Spot'); ui.set('hud-score', `${Math.min(this.idx + 1, 7)}/7`);
    ui.set('hud-sub', `${this.st.att} shots`); ui.set('hud-mode', 'Around the World'); ui.set('hud-clock', t);
    $('hud-clock').classList.add('calm');
    ui.set('hud-streak', this.st.streak >= 3 ? `${this.st.streak} IN A ROW` : '');
    $('hud-streak').classList.toggle('fire', this.st.streak >= 5);
  }
  drawBottom() {
    let html = '<div class="rack">';
    for (let i = 0; i < ATW_SPOTS.length; i++) html += `<div class="dot${i < this.idx ? ' hit' : ''}" style="${i === this.idx ? 'border-color:#ffb22e' : ''}"></div>`;
    $('hud-bottom').innerHTML = html + '</div>';
  }
  results() {
    const st = this.st;
    const nb = saveExtra('world', st.att, false);
    const stars = st.att <= 7 ? 'Perfect trip!' : st.att <= 10 ? 'Globetrotter' : st.att <= 15 ? 'Solid' : 'Long way round';
    showResults({ mode: 'Around the World', title: stars, big: `${st.att} shots`, badge: nb ? '<span class="newbest">NEW BEST</span>' : '',
      rows: statRows([{ name: 'You', color: PLAYER_COLORS[0], stats: st }], null, `Time ${Math.floor(this.time / 60)}:${(this.time % 60).toFixed(1).padStart(4, '0')}`, false, { pts: false, money: false }) });
  }
}

class HorseMode {
  constructor(players) { this.players = players; this.title = 'H-O-R-S-E'; }
  start() {
    for (const p of this.players) { p.stats = newStats(); p.letters = 0; p.out = false; }
    this.leader = 0; this.pending = []; this.queue = []; this.phase = 'pick'; this.shooter = null; this.set = null;
    engine.clearRacks(); engine.clearBalls(); engine.hoop.x = engine.hoop.z = 0;
    engine.setSpot(HORSE_SPOTS[2].pos, { instant: true }); engine.setFire(false); engine.crowdTarget = 0.2; engine.buzzerLights(false);
    G.state = 'play'; ui.show(null); ui.hud(true);
    engine.setClock('--', 'H-O-R-S-E', '#ffb22e');
    this.enterPick();
  }
  active() { return this.players.filter(p => !p.out); }
  nextActive(i) { for (let k = 1; k <= this.players.length; k++) { const j = (i + k) % this.players.length; if (!this.players[j].out) return j; } return i; }
  enterPick() {
    engine.clearBalls();
    this.phase = 'pick'; this.shooter = this.players[this.leader]; this.set = null;
    const L = this.shooter;
    $('shot-req').classList.add('hidden');
    ui.callout(`${L.name} has control`, 'small');
    this.drawBottom();
    if (L.cpu) {
      const idx = (Math.random() * HORSE_SPOTS.length) | 0;
      engine.camMode = 'preview'; engine.setSpot(HORSE_SPOTS[idx].pos);
      const types = ['any', 'any', 'any', 'swish']; if (engine.ideal.bank) types.push('bank', 'bank');
      const type = types[(Math.random() * types.length) | 0];
      scheduleFn(this, 1.6, () => this.confirm(idx, type));
    } else showPick(this, (idx, type) => this.confirm(idx, type));
  }
  confirm(idx, type) {
    $('pick').classList.add('hidden');
    this.set = { idx, type };
    engine.setSpot(HORSE_SPOTS[idx].pos); engine.camMode = 'play';
    this.phase = 'leader'; this.shooter = this.players[this.leader];
    this.showReq();
    scheduleFn(this, 0.5, () => engine.spawnHold('std', reboundFrom()));
    this.cpuT = 1;
  }
  reqText() {
    const s = HORSE_SPOTS[this.set.idx];
    const t = { any: 'Any make', swish: 'Swish only', bank: 'Bank only' }[this.set.type];
    return `${t} from ${s.full}`;
  }
  showReq() {
    const el = $('shot-req'); el.classList.remove('hidden');
    let tip = '';
    const id = engine.ideal;
    if (this.set.type === 'bank' && !this.shooter.cpu && id && id.bank && settings.diff !== 'pro') {
      const right = (id.direct.yaw - id.bank.yaw) > 0;
      tip = engine.isMobile ? ` — flick slightly ${right ? 'right ▶' : '◀ left'}` : ` — aim slightly ${right ? 'right ▶' : '◀ left'}`;
    }
    el.textContent = `${this.shooter.name} ${this.phase === 'leader' ? 'sets' : 'must match'}: ${this.reqText()}${tip}`;
    el.style.background = this.shooter.color;
  }
  canShoot() { return (this.phase === 'leader' || this.phase === 'match') && engine.holdReady() && engine.liveCount() === 0 && !this.shooter.cpu && !this.waiting; }
  onShot(ball) { ball.meta = { pl: this.shooter }; this.shooter.stats.att++; this.waiting = true; }
  onResult(ball) {
    this.waiting = false;
    const p = this.shooter, t = this.set.type;
    const okType = t === 'any' || (t === 'swish' && ball.swish) || (t === 'bank' && ball.bank);
    const ok = ball.made && okType;
    feedback(ball, p.stats, { pts: 0 });
    if (ball.made && !okType) setTimeout(() => ui.callout(t === 'bank' ? 'No glass — doesn\'t count' : 'Touched iron — doesn\'t count', 'small red'), 450);
    if (this.phase === 'leader') {
      if (ok) {
        this.queue = [];
        for (let k = 1; k < this.players.length; k++) { const j = (this.leader + k) % this.players.length; if (!this.players[j].out) this.queue.push(j); }
        this.phase = 'match';
        scheduleFn(this, 1.6, () => this.nextMatcher());
      } else {
        this.leader = this.nextActive(this.leader);
        scheduleFn(this, 1.8, () => this.enterPick());
      }
    } else if (this.phase === 'match') {
      if (!ok) {
        p.letters++;
        sfx.letter();
        const word = 'HORSE'.slice(0, p.letters).split('').join('-');
        setTimeout(() => ui.callout(`${p.name}: ${word}`, 'red'), 500);
        if (p.letters >= 5) { p.out = true; setTimeout(() => ui.callout(`${p.name} is out`, 'small red'), 1300); }
      } else setTimeout(() => ui.callout('Matched!', 'small blue'), 450);
      if (this.active().length <= 1) { this.phase = 'over'; scheduleFn(this, 2.6, () => this.results()); }
      else scheduleFn(this, 1.8, () => this.nextMatcher());
    }
    this.drawBottom();
  }
  nextMatcher() {
    engine.clearBalls();
    while (this.queue.length && this.players[this.queue[0]].out) this.queue.shift();
    if (!this.queue.length) { this.enterPick(); return; }
    this.shooter = this.players[this.queue.shift()];
    this.showReq();
    ui.callout(`${this.shooter.name}: match it!`, 'small');
    this.drawBottom();
    engine.spawnHold('std', reboundFrom());
    this.cpuT = 1;
  }
  update(dt) {
    runPending(this, dt);
    if ((this.phase === 'leader' || this.phase === 'match') && this.shooter.cpu && !this.waiting && engine.liveCount() === 0) {
      if (engine.holdReady()) {
        this.cpuT -= dt;
        if (this.cpuT <= 0) { this.cpuT = 99; fire(cpuShot(this.set.type), true); }
      }
    }
    ui.set('hud-player', 'Shooter'); ui.set('hud-score', this.shooter ? this.shooter.name : '');
    ui.set('hud-sub', this.phase === 'pick' ? 'Picking the shot…' : this.phase === 'leader' ? 'Setting the shot' : this.phase === 'match' ? 'Matching' : '');
    ui.set('hud-mode', 'H-O-R-S-E'); ui.set('hud-clock', this.phase === 'pick' ? 'SET' : this.phase === 'match' ? 'MATCH' : this.phase === 'leader' ? 'SHOOT' : 'FINAL');
    $('hud-clock').classList.add('calm');
    $('hud-left').style.borderColor = this.shooter ? this.shooter.color : '';
    ui.set('hud-streak', '');
    if (!this._drawn) { this._drawn = true; this.drawBottom(); }
  }
  drawBottom() {
    let html = '';
    for (const p of this.players) {
      html += `<div class="chip horse-row${p === this.shooter ? ' turn' : ''}${p.out ? ' out' : ''}"><span class="swatch" style="background:${p.color}"></span><span class="nm">${p.name}</span><span class="lt">`;
      for (let i = 0; i < 5; i++) html += `<span class="${i < p.letters ? 'on' : ''}">${'HORSE'[i]}</span>`;
      html += '</span></div>';
    }
    $('hud-bottom').innerHTML = html;
  }
  results() {
    const w = this.active()[0];
    showResults({ mode: 'H-O-R-S-E', title: `${w.name} wins!`, big: w.letters ? 'HORSE'.slice(0, w.letters) : 'Clean sheet', badge: '',
      rows: statRows([w, ...this.players.filter(p => p !== w)], w, null, true) });
  }
}

// ---------------------------------------------------------------------------- screens
function standings(players) {
  return players.filter(p => p.done).map(p => `${p.name}: ${p.stats.pts}`).join(' · ');
}
function statRows(players, winner = null, extra = null, horse = false, { pts = true, money = true } = {}) {
  if (horse) { pts = false; money = false; }
  let h = `<tr><th>Player</th>${horse ? '<th>Letters</th>' : ''}${pts ? '<th>Pts</th>' : ''}<th>FG</th><th>%</th><th>Best streak</th><th>Swish</th><th>Bank</th>${money ? '<th>Money</th>' : ''}</tr>`;
  for (const p of players) {
    const s = p.stats, pct = s.att ? Math.round(s.makes / s.att * 100) : 0;
    h += `<tr class="${p === winner ? 'win' : ''}"><td><span class="swatch" style="display:inline-block;vertical-align:-2px;background:${p.color}"></span> ${p.name}</td>`;
    if (horse) h += `<td>${'HORSE'.slice(0, p.letters) || '—'}</td>`;
    if (pts) h += `<td>${s.pts}</td>`;
    h += `<td>${s.makes}/${s.att}</td><td>${pct}%</td><td>${s.best}</td><td>${s.swish}</td><td>${s.bank}</td>${money ? `<td>${s.money}/${s.moneyAtt}</td>` : ''}</tr>`;
  }
  if (extra) h += `<tr><td colspan="8" style="text-align:center;color:#9fb0d8">${extra}</td></tr>`;
  return h;
}
function showResults({ mode, title, big, badge, rows }) {
  G.state = 'results'; engine.camMode = 'results'; engine.setFire(false);
  $('callouts').innerHTML = '';
  ui.hud(false); $('shot-req').classList.add('hidden');
  $('res-mode').textContent = mode; $('res-title').textContent = title; $('res-big').innerHTML = big;
  $('res-badge').innerHTML = badge; $('res-table').innerHTML = rows;
  ui.show('scr-results'); engine.crowdTarget = 0.6; sfx.cheer(0.6);
  if (badge) engine.confettiBurst(160);
  refreshBests();
}
function showInter(name, body, go) {
  G.state = 'inter'; ui.hud(false);
  $('inter-title').textContent = name; $('inter-body').textContent = body;
  ui.show('scr-inter');
  $('inter-go').onclick = () => { sfx.init(); sfx.click(); ui.show(null); go(); };
}
function showPick(mode, cb) {
  const el = $('pick'); el.classList.remove('hidden');
  $('pick-title').textContent = `${mode.shooter.name} — set the shot`;
  $('pick-title').style.color = mode.shooter.color;
  let sel = 2, type = 'any';
  const grid = $('pick-spots'); grid.innerHTML = '';
  const types = $('pick-types');
  const preview = () => {
    engine.camMode = 'preview'; engine.setSpot(HORSE_SPOTS[sel].pos);
    [...grid.children].forEach((b, i) => b.classList.toggle('on', i === sel));
    const bankOk = !!engine.ideal.bank;
    if (!bankOk && type === 'bank') type = 'any';
    types.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.t === type); b.disabled = b.dataset.t === 'bank' && !bankOk; });
  };
  HORSE_SPOTS.forEach((s, i) => {
    const b = document.createElement('button'); b.textContent = s.name;
    b.onclick = () => { sfx.click(); sel = i; preview(); };
    grid.appendChild(b);
  });
  types.querySelectorAll('button').forEach(b => b.onclick = () => { sfx.click(); type = b.dataset.t; preview(); });
  $('pick-go').onclick = () => { sfx.init(); sfx.click(); cb(sel, type); };
  preview();
}

function refreshBests() {
  const b = readBest(), e = readExtra();
  $('best-three').textContent = b !== undefined ? `BEST ${b} / 30` : 'BEST —';
  $('best-arcade').textContent = e.arcade !== undefined ? `BEST ${e.arcade} PTS` : 'BEST —';
  $('best-world').textContent = e.world !== undefined ? `BEST ${e.world} SHOTS` : 'BEST —';
}

function startMode(key, players) {
  G.modeKey = key; G.players = players; G.paused = false; G.shotsTaken = 0;
  $('pick').classList.add('hidden'); $('shot-req').classList.add('hidden'); $('hud-left').style.borderColor = '';
  $('hud-bottom').innerHTML = ''; ui._cache = {};
  const solo = [{ name: 'You', color: PLAYER_COLORS[0], cpu: false }];
  G.mode = key === 'three' ? new ThreePointMode(solo)
    : key === 'party3' ? new ThreePointMode(players)
    : key === 'arcade' ? new ArcadeMode()
    : key === 'world' ? new WorldMode()
    : new HorseMode(players);
  G.mode.start();
  ui.hint(engine.isMobile ? 'Flick up to shoot' : 'Flick up with the mouse — or hold Space and release');
}
function toMenu() {
  G.state = 'menu'; G.mode = null; G.paused = false;
  engine.clearBalls(); engine.clearRacks(); engine.hoop.x = engine.hoop.z = engine.hoop.vx = engine.hoop.vz = 0;
  engine.camMode = 'attract'; engine.setFire(false); engine.crowdTarget = 0.15; engine.buzzerLights(false);
  engine.setClock('24', 'SHOT CLOCK');
  $('pick').classList.add('hidden'); $('shot-req').classList.add('hidden'); $('letterbox').classList.add('hidden');
  ui.hud(false); ui.meter(false); ui.show('scr-menu'); refreshBests();
}
function pause() {
  if (G.state !== 'play' || G.paused) return;
  G.paused = true; input.drag = null; input.key = null; ui.meter(false); engine.setArc(null);
  ui.show('scr-pause');
}
function resume() { G.paused = false; ui.show(null); }
function toggleMute() {
  settings.muted = !settings.muted; saveSettings(); sfx.setMuted(settings.muted);
  $('mute-path').setAttribute('d', settings.muted
    ? 'M3 9v6h4l5 5V4L7 9H3zm13.6 3 2.7-2.7-1.4-1.4-2.7 2.7-2.7-2.7-1.4 1.4 2.7 2.7-2.7 2.7 1.4 1.4 2.7-2.7 2.7 2.7 1.4-1.4z'
    : 'M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z');
}

// ---------------------------------------------------------------------------- menu wiring
let setupFor = null, pCount = 2, pCpu = [false, true, true, true];
function drawSetup() {
  $('pcount').querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.n === pCount));
  let h = '';
  for (let i = 0; i < pCount; i++) {
    h += `<div class="prow"><span class="pname"><span class="swatch" style="background:${PLAYER_COLORS[i]}"></span>Player ${i + 1}</span>
      <div class="seg" data-i="${i}"><button data-c="0" class="${!pCpu[i] ? 'on' : ''}">Human</button><button data-c="1" class="${pCpu[i] ? 'on' : ''}">CPU</button></div></div>`;
  }
  $('plist').innerHTML = h;
  $('plist').querySelectorAll('.seg').forEach(seg => seg.querySelectorAll('button').forEach(b => b.onclick = () => {
    sfx.click(); const i = +seg.dataset.i; pCpu[i] = b.dataset.c === '1';
    if (i === 0) pCpu[0] = pCpu[0] && pCpu.slice(1, pCount).some(c => !c) ? true : pCpu[0];
    drawSetup();
  }));
}
document.querySelectorAll('.mode').forEach(b => b.addEventListener('click', () => {
  sfx.init(); sfx.click();
  const m = b.dataset.mode;
  if (m === 'party3' || m === 'horse') {
    setupFor = m; pCpu[0] = false;
    $('setup-title').textContent = m === 'horse' ? 'H-O-R-S-E' : 'Shootout Party';
    $('setup-note').textContent = m === 'horse' ? 'Leader sets the shot, everyone else must match it. Five letters and you\'re out.' : 'Each player shoots a full 60-second Three-Point Contest. Pass the device between turns.';
    drawSetup(); ui.show('scr-setup');
  } else startMode(m, null);
}));
$('pcount').querySelectorAll('button').forEach(b => b.onclick = () => { sfx.click(); pCount = +b.dataset.n; drawSetup(); });
$('setup-back').onclick = () => { sfx.click(); ui.show('scr-menu'); };
$('setup-go').onclick = () => {
  sfx.init(); sfx.click();
  if (pCpu.slice(0, pCount).every(c => c)) pCpu[0] = false;
  const players = [];
  let humans = 0, cpus = 0;
  for (let i = 0; i < pCount; i++) {
    const cpu = pCpu[i];
    players.push({ name: cpu ? `CPU ${++cpus}` : `P${++humans}`, color: PLAYER_COLORS[i], cpu });
  }
  startMode(setupFor, players);
};
function drawDiff() {
  $('diff').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.d === settings.diff));
  $('diff-note').textContent = diff().note;
}
$('diff').querySelectorAll('button').forEach(b => b.onclick = () => { sfx.init(); sfx.click(); settings.diff = b.dataset.d; saveSettings(); drawDiff(); });
drawDiff();
$('btn-pause').onclick = () => { sfx.init(); G.paused ? resume() : pause(); };
$('btn-mute').onclick = () => { sfx.init(); toggleMute(); };
if (settings.muted) { settings.muted = false; toggleMute(); }
$('p-resume').onclick = () => { sfx.click(); resume(); };
$('p-restart').onclick = () => { sfx.click(); ui.show(null); startMode(G.modeKey, G.players); };
$('p-menu').onclick = () => { sfx.click(); toMenu(); };
$('res-again').onclick = () => { sfx.click(); ui.show(null); startMode(G.modeKey, G.players); };
$('res-menu').onclick = () => { sfx.click(); toMenu(); };
document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'play') pause(); });
window.addEventListener('blur', () => { if (G.state === 'play') { input.key = null; input.drag = null; } });

engine.onResult = (ball) => { if (G.mode && (G.state === 'play' || G.state === 'replay')) G.mode.onResult(ball); };

toMenu();

// ---------------------------------------------------------------------------- loop
let last = performance.now();
function tick(dt) {
  if (G.state === 'play' && !G.paused && G.mode) { G.mode.update(dt); updateInput(dt); }
  if (G.state === 'menu' || G.state === 'setup') engine.attract(dt, ATTRACT_SPOTS);
  engine.update(dt, G.paused);
}
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
  tick(dt);
  if (!window.__bb.noRender) engine.render();
  requestAnimationFrame(frame);
}
// debug/test hook: fast-forward the simulation without rendering
window.__bb.advance = (sec, dt = 1 / 60) => { for (let t = 0; t < sec; t += dt) tick(dt); };
requestAnimationFrame(frame);
