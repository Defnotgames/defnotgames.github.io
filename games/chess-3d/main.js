// Grandmaster 3D — game flow, input, HUD, AI, live feedback and game review.
import * as THREE from 'three';
import {
  Position, START_FEN, WHITE, BLACK, PAWN, KING, F_CAPTURE, F_EP, F_CASTLE,
  mFrom, mTo, mPromo, mFlags, uci, sqName,
} from './engine.js';
import { MATE_BOUND, mateIn } from './search.js';
import { bookEntry } from './book.js';
import { CLASSES, CLASS_ORDER, classifyPly, reviewGame, summarise, winPct } from './review.js';
import { Net } from './net.js';
import { Sfx } from './sfx.js';

const GAME_ID = 'chess-3d';
const LEVEL_NAMES = ['', 'Beginner', 'Casual', 'Club', 'Master'];
const ANALYSIS_DEPTH = 7;
const GLYPH = { 1: '♟', 2: '♞', 3: '♝', 4: '♜', 5: '♛', 6: '♚' };
const WGLYPH = { 1: '♙', 2: '♘', 3: '♗', 4: '♖', 5: '♕', 6: '♔' };
const VAL = { 1: 1, 2: 3, 3: 3, 4: 5, 5: 9, 6: 0 };

const $ = (id) => document.getElementById(id);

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

// ---------- settings ----------
const settings = { feedback: true, sound: true, autoFlip: true };
try { Object.assign(settings, JSON.parse(localStorage.getItem('chess3d-settings')) || {}); } catch {}
const saveSettings = () => { try { localStorage.setItem('chess3d-settings', JSON.stringify(settings)); } catch {} };

// ---------- WebGL check & scene ----------
function webglOK() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch { return false; }
}
if (!webglOK()) {
  $('nogl').classList.remove('hidden');
  $('menu').classList.add('hidden');
  throw new Error('WebGL unavailable');
}
const { ChessScene } = await import('./scene.js');
const canvas = $('c');
let S;
try { S = new ChessScene(canvas); } catch (e) {
  $('nogl').classList.remove('hidden'); $('menu').classList.add('hidden');
  throw e;
}
const sfx = new Sfx();
sfx.muted = !settings.sound;

// ---------- workers ----------
function makeWorker() { return new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); }
let aiWorker = makeWorker();
let anWorker = makeWorker();
aiWorker.onmessage = (e) => onAiMessage(e.data);
anWorker.onmessage = (e) => onAnalysisMessage(e.data);
aiWorker.onerror = (e) => console.warn('AI worker error', e.message);
anWorker.onerror = (e) => console.warn('Analysis worker error', e.message);

// ---------- game state ----------
const G = {
  mode: null, pos: new Position(), startFen: START_FEN, history: [],
  human: WHITE, level: 2, clockMin: 0, clocks: { w: 0, b: 0 }, over: null, started: false,
  paused: false, animating: false, thinking: false, aiReq: 0, gameSerial: 0,
  selected: -1, legalFromSel: [], hints: 0, reviewing: false, reviewIdx: 0, review: null,
  viewWhite: true, topView: false, myColor: WHITE, net: null, hostColorPref: 'w',
  rematchMine: false, rematchTheirs: false, pendingPromo: null, lastTickSec: -1,
};
const anCache = new Map();     // prefix key -> analysis
const anPending = new Set();
const clsCache = new Map();    // prefix key (after the move) -> classification

const keyAt = (n) => G.startFen + '|' + G.history.slice(0, n).map(h => h.uci).join(' ');
const movesAt = (n) => G.history.slice(0, n).map(h => h.uci);

// ---------- screens ----------
const OVERLAYS = ['menu', 'setupAi', 'setupLocal', 'setupOnline', 'pause', 'results', 'promo', 'msg'];
function show(id) {
  for (const o of OVERLAYS) $(o).classList.toggle('hidden', o !== id);
  const inGame = !!G.mode && id !== 'menu' && !id?.startsWith?.('setup');
  $('hud').classList.toggle('hidden', !inGame);
  $('arcadeLink').classList.toggle('hidden', !(id === 'menu' || id === 'pause' || id?.startsWith?.('setup') || (!id && !G.mode)));
  S.controls.autoRotate = !G.mode;
  S.controls.autoRotateSpeed = 0.35;
}
function hideOverlays() { show(null); $('hud').classList.toggle('hidden', !G.mode); }
function message(title, text) {
  $('msgTitle').textContent = title; $('msgText').textContent = text;
  show('msg');
}
$('msgOk').onclick = () => { sfx.unlock(); show(G.mode && !G.over ? null : 'menu'); if (G.mode && !G.over) hideOverlays(); };

document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { sfx.unlock(); sfx.select(); show(b.dataset.go); }));
function segValue(id) { return $(id).querySelector('button.on').dataset.v; }
document.querySelectorAll('.seg').forEach(seg => seg.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  sfx.unlock(); sfx.select();
}));
$('optFeedback').checked = settings.feedback;
$('optSound').checked = settings.sound;
$('optAutoFlip').checked = settings.autoFlip;
$('optFeedback').onchange = () => { settings.feedback = $('optFeedback').checked; saveSettings(); updateHudButtons(); };
$('optSound').onchange = () => { settings.sound = $('optSound').checked; sfx.setMuted(!settings.sound); saveSettings(); updateHudButtons(); };
$('optAutoFlip').onchange = () => { settings.autoFlip = $('optAutoFlip').checked; saveSettings(); };
function updateBestLine() {
  const b = readBest();
  $('bestLine').textContent = b ? `🏆 Best: beaten the ${LEVEL_NAMES[b]} engine (level ${b})` : '';
}
updateBestLine();

// ---------- starting games ----------
$('startAi').onclick = () => {
  sfx.unlock();
  const c = segValue('segColor');
  const human = c === 'w' ? WHITE : c === 'b' ? BLACK : (Math.random() < 0.5 ? WHITE : BLACK);
  startGame({ mode: 'ai', human, level: +segValue('segLevel'), clockMin: +segValue('segClockAi') });
};
$('startLocal').onclick = () => { sfx.unlock(); startGame({ mode: 'local', clockMin: +segValue('segClockLocal') }); };

function resetAnalysis() {
  anCache.clear(); anPending.clear(); clsCache.clear();
  // restart the analysis worker so stale work from an old game doesn't delay the new one
  try { anWorker.terminate(); } catch {}
  anWorker = makeWorker();
  anWorker.onmessage = (e) => onAnalysisMessage(e.data);
}

function startGame(cfg) {
  G.gameSerial++;
  G.mode = cfg.mode;
  G.human = cfg.human ?? WHITE;
  G.myColor = cfg.mode === 'online' ? cfg.myColor : G.human;
  G.level = cfg.level ?? G.level;
  G.clockMin = cfg.clockMin ?? 0;
  G.startFen = START_FEN;
  G.pos = new Position(START_FEN);
  G.history = [];
  G.over = null; G.started = true; G.paused = false; G.thinking = false; G.animating = false;
  G.aiReq++; G.hints = 0; G.selected = -1; G.legalFromSel = [];
  G.reviewing = false; G.review = null; G.rematchMine = false; G.rematchTheirs = false;
  G.clocks = { w: G.clockMin * 60000, b: G.clockMin * 60000 };
  G.lastCfg = cfg;
  G.lastBadgeKey = null; G.lastEval = null; G.openingName = null;
  resetAnalysis();
  $('review').classList.add('hidden');
  $('side').classList.remove('hidden');
  S.setBoard(G.pos.board, { byWhite: [], byBlack: [] });
  S.setLastMove(); S.setCheck(); S.setSelected(); S.setMarkers([]); S.clearBadges(); S.clearArrows();
  const bottomWhite = G.mode === 'local' ? true : G.myColor === WHITE;
  G.viewWhite = bottomWhite; G.topView = false;
  S.animateCamera(S.viewFor(G.viewWhite), 1.2);
  hideOverlays();
  updateHud();
  resize();
  requestLive();
  maybeAiMove();
}

// ---------- HUD ----------
function feedbackVisible() { return settings.feedback && G.mode !== 'online'; }
function updateHudButtons() {
  $('bFeedback').classList.toggle('on', settings.feedback);
  $('bFeedback').classList.toggle('hidden', G.mode === 'online');
  $('bSound').textContent = settings.sound ? '🔊' : '🔇';
  $('evalbar').classList.toggle('hidden', !(feedbackVisible() || G.reviewing));
  $('bUndo').classList.toggle('hidden', G.mode === 'online');
  $('bHint').classList.toggle('hidden', G.mode !== 'ai');
  $('bHint').textContent = G.hints ? `💡 Hint (${G.hints})` : '💡 Hint';
  $('bResign').textContent = G.over ? '📈 Review' : '⚑ Resign';
}

function fmtClock(ms) {
  ms = Math.max(0, ms);
  const s = Math.ceil(ms / 1000);
  if (ms < 10000) return `0:${(ms / 1000).toFixed(1).padStart(4, '0')}`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function capturedLists(n = G.history.length) {
  const byWhite = [], byBlack = [];
  for (let i = 0; i < n; i++) {
    const h = G.history[i];
    if (h.captured) (h.captured < 0 ? byWhite : byBlack).push(h.captured);
  }
  return { byWhite, byBlack };
}

function playerName(color) {
  if (G.mode === 'ai') return color === G.human ? 'You' : `Engine · ${LEVEL_NAMES[G.level]}`;
  if (G.mode === 'online') return color === G.myColor ? 'You' : 'Opponent';
  return color === WHITE ? 'White' : 'Black';
}

function updateHud() {
  const bottom = G.viewWhite ? WHITE : BLACK;
  const caps = capturedLists(G.reviewing ? G.reviewIdx : G.history.length);
  const matW = caps.byWhite.reduce((a, p) => a + VAL[-p], 0), matB = caps.byBlack.reduce((a, p) => a + VAL[p], 0);
  const pos = G.reviewing ? positionAt(G.reviewIdx) : G.pos;
  for (const [id, color] of [['pBot', bottom], ['pTop', -bottom]]) {
    const el = $(id);
    el.querySelector('.dot').className = 'dot ' + (color === WHITE ? 'w' : 'b');
    const thinking = G.thinking && G.pos.side === color;
    el.querySelector('.name').innerHTML = escapeHtml(playerName(color)) + (thinking ? ' <span class="think">thinking…</span>' : '');
    const list = (color === WHITE ? caps.byWhite : caps.byBlack).map(p => Math.abs(p)).sort((a, b) => a - b);
    const glyphs = list.map(t => color === WHITE ? GLYPH[t] : WGLYPH[t]).join('');
    const diff = color === WHITE ? matW - matB : matB - matW;
    el.querySelector('.caps').innerHTML = glyphs + (diff > 0 ? `<i>+${diff}</i>` : '');
    el.classList.toggle('turn', !G.over && pos.side === color && !G.reviewing);
    const ck = el.querySelector('.clock');
    ck.classList.toggle('hidden', !G.clockMin);
    if (G.clockMin) {
      const ms = color === WHITE ? G.clocks.w : G.clocks.b;
      ck.textContent = fmtClock(ms);
      ck.classList.toggle('low', ms < 30000);
      ck.classList.toggle('run', !G.over && pos.side === color && !G.reviewing);
    }
  }
  renderMoveList();
  updateOpening();
  updateHudButtons();
}
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function badgeHtml(cls) {
  if (!cls) return '';
  const c = CLASSES[cls];
  const sym = { best: '★', excellent: '✓', good: '✓', book: '▤', miss: '✗' }[cls] || c.sym;
  return `<span class="bdg" style="background:${c.color}" title="${c.label}">${sym}</span>`;
}

function clsForPly(i) {
  if (G.reviewing && G.review) return G.review.results[i]?.cls;
  if (!feedbackVisible()) return null;
  return clsCache.get(keyAt(i + 1))?.cls;
}

function renderMoveList() {
  const el = $('moves');
  const H = G.history;
  if (!H.length) { el.innerHTML = '<div class="empty">Moves will appear here</div>'; return; }
  let html = '';
  const cur = G.reviewing ? G.reviewIdx - 1 : H.length - 1;
  for (let i = 0; i < H.length; i += 2) {
    html += `<div class="mr"><span class="n">${i / 2 + 1}.</span>`;
    for (const j of [i, i + 1]) {
      if (j >= H.length) { html += '<span></span>'; continue; }
      html += `<span class="mv${j === cur ? ' cur' : ''}" data-ply="${j}">${badgeHtml(clsForPly(j))}${escapeHtml(H[j].san)}</span>`;
    }
    html += '</div>';
  }
  el.innerHTML = html;
  const c = el.querySelector('.mv.cur');
  if (c) c.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
$('moves').addEventListener('click', (e) => {
  const mv = e.target.closest('.mv'); if (!mv) return;
  if (G.reviewing) reviewGo(+mv.dataset.ply + 1);
});

function updateOpening() {
  let name = null;
  const n = G.reviewing ? G.reviewIdx : G.history.length;
  if (n > 0 && n <= 30) {
    const p = new Position(G.startFen);
    for (let i = 0; i < n; i++) { p.make(p.moveFromUci(G.history[i].uci)); const e = bookEntry(p); if (e && e.name) name = e.name; }
  } else if (n > 30) name = G.openingName;
  if (n <= 30) G.openingName = name;
  const el = $('opening');
  el.classList.toggle('hidden', !name);
  if (name) el.textContent = '📖 ' + name;
}

let toastTimer = 0;
function toast(html, ms = 3200) {
  const t = $('toast');
  t.innerHTML = html;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

function setEvalBar(whiteCp) {
  const bar = $('evalbar');
  const pct = winPct(whiteCp);
  bar.querySelector('.fill').style.height = `${pct}%`;
  const v = bar.querySelector('.val');
  let txt;
  if (Math.abs(whiteCp) > MATE_BOUND) txt = mateIn(whiteCp) === 0 ? (whiteCp > 0 ? '1-0' : '0-1') : 'M' + Math.abs(mateIn(whiteCp));
  else txt = (Math.abs(whiteCp) / 100).toFixed(1);
  v.textContent = txt;
  v.classList.toggle('top', whiteCp < 0);
  bar.classList.toggle('flip', !G.viewWhite);
  if (!G.viewWhite) v.classList.toggle('top', whiteCp >= 0);
}

// ---------- buttons ----------
$('bFlip').onclick = () => { flipView(); };
$('bTop').onclick = () => { G.topView = !G.topView; S.animateCamera(S.viewFor(G.viewWhite, G.topView), 0.8); $('bTop').classList.toggle('on', G.topView); };
$('bFeedback').onclick = () => {
  settings.feedback = !settings.feedback; $('optFeedback').checked = settings.feedback; saveSettings();
  if (!settings.feedback) S.clearBadges();
  updateHud();
  toast(settings.feedback ? 'Live move feedback on' : 'Live move feedback off', 1500);
};
$('bSound').onclick = () => { sfx.unlock(); settings.sound = !settings.sound; $('optSound').checked = settings.sound; sfx.setMuted(!settings.sound); saveSettings(); updateHudButtons(); };
$('bPause').onclick = () => pauseGame();
$('bResume').onclick = () => resumeGame();
$('bRestart').onclick = () => { if (G.mode === 'online') return; startGame(G.lastCfg); };
$('bToMenu').onclick = () => toMenu();
$('bPauseResign').onclick = () => { resumeGame(); resign(); };
$('bUndo').onclick = () => undo();
$('bHint').onclick = () => hint();
$('bResign').onclick = () => { if (G.over) openReview(); else resign(); };

function flipView() {
  G.viewWhite = !G.viewWhite;
  S.animateCamera(S.viewFor(G.viewWhite, G.topView), 0.9);
  updateHud();
  if (G.lastEval != null) setEvalBar(G.lastEval);
}

function pauseGame() {
  if (!G.mode || G.over) { if (G.over && !G.reviewing) show('results'); return; }
  if (G.mode !== 'online') G.paused = true;
  $('pauseSub').textContent = G.mode === 'online' ? 'Online games keep running — your clock is still ticking.' : 'Take a breath. The clocks are stopped.';
  $('bRestart').classList.toggle('hidden', G.mode === 'online');
  show('pause');
}
function resumeGame() { G.paused = false; hideOverlays(); }

function toMenu() {
  G.gameSerial++;
  G.aiReq++;
  if (G.net) { G.net.destroy(); G.net = null; }
  G.mode = null; G.over = null; G.reviewing = false; G.thinking = false;
  $('review').classList.add('hidden');
  S.clearArrows(); S.clearBadges(); S.setMarkers([]); S.setSelected(); S.setLastMove(); S.setCheck();
  G.pos = new Position(); G.history = [];
  S.setBoard(G.pos.board, { byWhite: [], byBlack: [] });
  S.animateCamera(new THREE.Vector3(0, 9, 13).multiplyScalar(S.viewScale || 1), 1.2);
  updateBestLine();
  show('menu');
  resize();
}

// ---------- input ----------
let downAt = null;
canvas.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; sfx.unlock(); });
canvas.addEventListener('pointerup', (e) => {
  if (!downAt) return;
  const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
  downAt = null;
  if (moved > 8) return;
  const r = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  onSquare(choosePick(S.pickAll(ndc)));
});
// Prefer a legal destination among everything under the pointer (a tall piece in front shouldn't block a capture)
function choosePick(cands) {
  if (!cands.length) return -1;
  if (G.selected >= 0) {
    const t = cands.find(s => G.legalFromSel.some(m => mTo(m) === s));
    if (t != null) return t;
  }
  return cands[0];
}
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || !canHumanMove()) { S.setHover(); return; }
  const r = canvas.getBoundingClientRect();
  const sq = choosePick(S.pickAll(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)));
  const p = sq >= 0 ? G.pos.board[sq] : 0;
  const hov = sq >= 0 && ((p && Math.sign(p) === G.pos.side) || G.legalFromSel.some(m => mTo(m) === sq));
  S.setHover(hov ? sq : -1);
  canvas.style.cursor = hov ? 'pointer' : 'grab';
});

function humanColorToMove() {
  if (G.mode === 'local') return true;
  if (G.mode === 'ai') return G.pos.side === G.human;
  if (G.mode === 'online') return G.pos.side === G.myColor;
  return false;
}
function canHumanMove() {
  return G.mode && G.started && !G.over && !G.paused && !G.animating && !G.thinking && !G.reviewing && !G.pendingPromo && humanColorToMove();
}

function onSquare(sq) {
  if (!canHumanMove() || sq < 0) return;
  const p = G.pos.board[sq];
  if (G.selected >= 0) {
    const cands = G.legalFromSel.filter(m => mTo(m) === sq);
    if (cands.length) {
      if (cands.length > 1 && mPromo(cands[0])) { askPromotion(cands); return; }
      select(-1);
      playMove(cands[0]);
      return;
    }
  }
  if (p && Math.sign(p) === G.pos.side) {
    if (G.selected === sq) { select(-1); return; }
    select(sq);
    sfx.select();
    return;
  }
  if (G.selected >= 0 && p === 0) sfx.illegal();
  select(-1);
}

function select(sq) {
  G.selected = sq;
  if (sq < 0) { G.legalFromSel = []; S.setSelected(); S.setMarkers([]); return; }
  G.legalFromSel = G.pos.legalMoves().filter(m => mFrom(m) === sq);
  S.setSelected(sq);
  const seen = new Set();
  S.setMarkers(G.legalFromSel.filter(m => !seen.has(mTo(m)) && seen.add(mTo(m))).map(m => ({ sq: mTo(m), capture: !!(mFlags(m) & F_CAPTURE) })));
}

function askPromotion(cands) {
  G.pendingPromo = cands;
  const white = G.pos.side === WHITE;
  const box = $('promoChoices');
  box.innerHTML = '';
  for (const [t, name] of [[5, 'Queen'], [4, 'Rook'], [3, 'Bishop'], [2, 'Knight']]) {
    const b = document.createElement('button');
    b.innerHTML = `${white ? WGLYPH[t] : GLYPH[t]}<span>${name}</span>`;
    b.onclick = () => {
      const m = cands.find(x => mPromo(x) === t);
      G.pendingPromo = null; hideOverlays(); select(-1);
      if (m) playMove(m);
    };
    box.appendChild(b);
  }
  show('promo');
}

window.addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'INPUT') return;
  if (e.key === 'Escape') {
    if (G.pendingPromo) { G.pendingPromo = null; hideOverlays(); select(-1); return; }
    if (!$('pause').classList.contains('hidden')) resumeGame(); else if (G.reviewing) closeReview(); else pauseGame();
  } else if (!G.mode) return;
  else if (e.key === 'f' || e.key === 'F') flipView();
  else if (e.key === 't' || e.key === 'T') $('bTop').click();
  else if (G.reviewing && e.key === 'ArrowLeft') reviewGo(G.reviewIdx - 1);
  else if (G.reviewing && e.key === 'ArrowRight') reviewGo(G.reviewIdx + 1);
  else if (G.reviewing && e.key === 'Home') reviewGo(0);
  else if (G.reviewing && e.key === 'End') reviewGo(G.history.length);
});

// ---------- making moves ----------
function moveInfo(pos, m) {
  const from = mFrom(m), to = mTo(m), f = mFlags(m);
  const info = { from, to };
  if (f & F_EP) info.captureSq = to - 8 * pos.side;
  else if (f & F_CAPTURE) info.captureSq = to;
  if (f & F_CASTLE) {
    if (to > from) { info.rookFrom = from + 3; info.rookTo = from + 1; } else { info.rookFrom = from - 4; info.rookTo = from - 1; }
  }
  if (mPromo(m)) info.promo = mPromo(m) * pos.side;
  return info;
}

function playMove(m, { fromNet = false } = {}) {
  const pos = G.pos;
  const info = moveInfo(pos, m);
  const san = pos.san(m);
  const fenBefore = pos.fen();
  const captured = info.captureSq != null ? pos.board[info.captureSq] : 0;
  const mover = pos.side;
  pos.make(m);
  const rec = { uci: uci(m), san, from: info.from, to: info.to, captured, fenBefore, flags: mFlags(m), mover };
  G.history.push(rec);
  G.animating = true;
  S.clearArrows();
  S.clearBadges();
  const serial = G.gameSerial;
  S.animateMove(info, () => {
    if (serial !== G.gameSerial) return;
    G.animating = false;
    showLiveBadge();
    maybeAiMove();
  });
  // sounds
  if (pos.inCheck()) sfx.check(); else if (mFlags(m) & F_CASTLE) sfx.castle(); else if (captured) sfx.capture(); else sfx.move();
  if (info.promo) sfx.promote();
  if (captured) S.shake = Math.max(S.shake, 0.35);
  S.setLastMove(info.from, info.to);
  const ks = pos.kings[pos.side === WHITE ? 0 : 1];
  S.setCheck(pos.inCheck() ? ks : -1);
  // online: send our move
  if (G.mode === 'online' && !fromNet && G.net) G.net.send({ t: 'move', uci: rec.uci, ply: G.history.length, clock: G.clocks });
  const st = pos.status();
  if (st.over) endGame(st.result, st.reason, true);
  else if (G.mode === 'local' && settings.autoFlip) {
    const wantWhite = pos.side === WHITE;
    if (wantWhite !== G.viewWhite) setTimeout(() => { if (serial === G.gameSerial && !G.over) flipView(); }, 450);
  }
  updateHud();
  requestLive();
}

// ---------- AI ----------
function maybeAiMove() {
  if (G.mode !== 'ai' || G.over || G.animating || G.thinking || G.pos.side === G.human) return;
  G.thinking = true;
  const id = ++G.aiReq;
  G.aiStart = performance.now();
  aiWorker.postMessage({ type: 'move', id, startFen: G.startFen, moves: movesAt(G.history.length), level: G.level });
  updateHud();
}
function onAiMessage(d) {
  if (d.type === 'move') {
    if (d.id !== G.aiReq || !G.thinking) return;
    const wait = Math.max(0, 450 - (performance.now() - G.aiStart));
    setTimeout(() => {
      if (d.id !== G.aiReq || !G.thinking) return;
      G.thinking = false;
      const m = G.pos.moveFromUci(d.uci);
      if (!m) { console.warn('AI returned an illegal move', d.uci); return; }
      playMove(m);
    }, wait);
  } else if (d.type === 'hint') {
    if (d.id < 0) { const cb = debugCbs.get(d.id); debugCbs.delete(d.id); cb && cb(d.uci); return; }
    if (d.id !== G.hintReq || G.over) return;
    const m = G.pos.moveFromUci(d.uci);
    if (!m) return;
    S.clearArrows();
    S.addArrow(mFrom(m), mTo(m), 0x81b64c, 0.85);
    select(mFrom(m));
    toast(`💡 Hint: <b>${escapeHtml(G.pos.san(m))}</b>`, 3500);
  } else if (d.type === 'error') console.warn('AI worker:', d.message);
}

function hint() {
  if (G.mode !== 'ai' || !canHumanMove()) return;
  G.hints++;
  G.hintReq = (G.hintReq || 0) + 1;
  aiWorker.postMessage({ type: 'hint', id: G.hintReq, startFen: G.startFen, moves: movesAt(G.history.length), time: 900 });
  toast('💡 Thinking of a good move…', 1200);
  updateHudButtons();
}

function rebuildFromHistory(n) {
  G.history.length = n;
  G.pos = new Position(G.startFen);
  for (const h of G.history) G.pos.make(G.pos.moveFromUci(h.uci));
  S.setBoard(G.pos.board, capturedLists());
  const last = G.history[G.history.length - 1];
  S.setLastMove(last ? last.from : -1, last ? last.to : -1);
  S.setCheck(G.pos.inCheck() ? G.pos.kings[G.pos.side === WHITE ? 0 : 1] : -1);
  S.clearBadges(); S.clearArrows(); select(-1);
}

function undo() {
  if (G.mode === 'online' || !G.mode || G.animating || G.reviewing) return;
  if (!G.history.length) return;
  if (G.mode === 'ai' && !G.history.some(h => h.mover === G.human)) return;
  G.aiReq++; G.thinking = false;
  let n = G.history.length;
  if (G.mode === 'ai') {
    // undo back to the human's previous turn
    n--;
    while (n > 0 && (n % 2 === 0 ? WHITE : BLACK) !== G.human) n--;
    if ((n % 2 === 0 ? WHITE : BLACK) !== G.human) { n = 0; }
  } else n--;
  G.over = null;
  rebuildFromHistory(n);
  hideOverlays();
  updateHud();
  requestLive();
  maybeAiMove();
}

// ---------- game end ----------
function resign() {
  if (!G.mode || G.over) return;
  if (G.mode === 'online') { G.net && G.net.send({ t: 'resign' }); endGame(G.myColor === WHITE ? '0-1' : '1-0', 'resignation'); return; }
  const loser = G.mode === 'ai' ? G.human : G.pos.side;
  endGame(loser === WHITE ? '0-1' : '1-0', 'resignation');
}

function endGame(result, reason, byRule = false) {
  if (G.over) return;
  G.over = { result, reason, byRule };
  G.thinking = false; G.aiReq++;
  select(-1);
  const winner = result === '1-0' ? WHITE : result === '0-1' ? BLACK : 0;
  let title, sub = reason[0].toUpperCase() + reason.slice(1);
  const me = G.mode === 'ai' ? G.human : G.mode === 'online' ? G.myColor : null;
  let win = null;
  if (!winner) title = 'Draw';
  else if (me) { win = winner === me; title = win ? 'You win!' : 'You lost'; }
  else title = (winner === WHITE ? 'White' : 'Black') + ' wins';
  if (reason === 'resignation' && winner) sub = `${winner === WHITE ? 'Black' : 'White'} resigned`;
  if (reason === 'time') sub = `${winner === WHITE ? 'Black' : 'White'} ran out of time`;
  if (reason === 'checkmate') sub = 'Checkmate';
  $('resTitle').textContent = title;
  $('resReason').textContent = `${sub} · ${result.replace('1/2-1/2', '½–½')}`;
  $('resBest').classList.add('hidden');
  if (G.mode === 'ai' && win) {
    const nb = saveBest(GAME_ID, G.level, true);
    $('resBest').textContent = nb ? `🏆 New best: you beat the ${LEVEL_NAMES[G.level]} engine!` : `You beat the ${LEVEL_NAMES[G.level]} engine${G.hints ? ` (with ${G.hints} hint${G.hints > 1 ? 's' : ''})` : ''}.`;
    $('resBest').classList.remove('hidden');
  }
  $('bAgain').textContent = G.mode === 'online' ? 'Rematch' : 'Play again';
  $('rematchStatus').classList.add('hidden');
  sfx.end(win === null ? (winner ? true : null) : win);
  updateHud();
  const serial = G.gameSerial;
  setTimeout(() => { if (serial === G.gameSerial && G.over && !G.reviewing) show('results'); }, reason === 'checkmate' ? 1400 : 700);
}

$('bReview').onclick = () => openReview();
$('bViewBoard').onclick = () => hideOverlays();
$('bResMenu').onclick = () => toMenu();
$('bAgain').onclick = () => {
  if (G.mode === 'online') {
    if (!G.net) return;
    G.rematchMine = true;
    G.net.send({ t: 'rematch' });
    $('rematchStatus').textContent = G.rematchTheirs ? 'Starting…' : 'Rematch requested — waiting for your opponent…';
    $('rematchStatus').classList.remove('hidden');
    tryRematch();
    return;
  }
  startGame(G.lastCfg.mode === 'ai' ? { ...G.lastCfg, human: segValue('segColor') === 'r' ? -G.human : G.human } : G.lastCfg);
};

// ---------- clocks ----------
function tickClocks(dt) {
  if (!G.clockMin || !G.mode || G.over || G.paused || G.reviewing || !G.started) return;
  if (G.history.length === 0 && G.mode !== 'ai') return; // clocks start with White's first move
  const k = G.pos.side === WHITE ? 'w' : 'b';
  G.clocks[k] -= dt * 1000;
  const sec = Math.ceil(G.clocks[k] / 1000);
  if (G.clocks[k] < 10000 && sec !== G.lastTickSec) { G.lastTickSec = sec; if (humanColorToMove()) sfx.tick(); }
  if (G.clocks[k] <= 0) {
    G.clocks[k] = 0;
    if (G.mode === 'online' && G.pos.side !== G.myColor) return; // wait for the opponent's own flag message
    const loser = G.pos.side;
    // flagging against a lone king is a draw
    const winnerHasMaterial = G.pos.board.some(p => p && Math.sign(p) === -loser && Math.abs(p) !== KING);
    if (G.mode === 'online') G.net && G.net.send({ t: 'timeout' });
    endGame(winnerHasMaterial ? (loser === WHITE ? '0-1' : '1-0') : '1/2-1/2', 'time');
  }
}

// ---------- live analysis & move feedback ----------
function requestAnalysis(indices, batchId) {
  const items = [];
  for (const n of indices) {
    const key = keyAt(n);
    if (anCache.has(key) || anPending.has(key)) continue;
    anPending.add(key);
    items.push({ key, startFen: G.startFen, moves: movesAt(n) });
  }
  if (items.length || batchId) anWorker.postMessage({ type: 'analyse', id: batchId || 0, items, depth: ANALYSIS_DEPTH, nodeLimit: 300000 });
  return items.length;
}

function requestLive() {
  if (!G.mode) return;
  const n = G.history.length;
  const want = [];
  for (let i = Math.max(0, n - 1); i <= n; i++) want.push(i);
  requestAnalysis(want);
  processLive();
}

function onAnalysisMessage(d) {
  if (d.type === 'analysis') {
    anPending.delete(d.key);
    anCache.set(d.key, d.a);
    processLive();
    if (G.reviewLoading) reviewProgress();
  } else if (d.type === 'analysis-done') {
    if (G.reviewLoading && d.id === G.reviewBatch) finishReview();
  } else if (d.type === 'error') console.warn('Analysis worker:', d.message);
}

function pliesFor(n) {
  const plies = [];
  for (let i = 0; i < n; i++) {
    const h = G.history[i];
    plies.push({ fen: h.fenBefore, uci: h.uci, capture: !!h.captured });
  }
  if (G.over && G.over.byRule && plies.length === G.history.length && plies.length) plies[plies.length - 1].terminalAfter = { result: G.over.result, reason: G.over.reason };
  return plies;
}

function processLive() {
  if (!G.mode || G.reviewing) return;
  const n = G.history.length;
  // eval bar for the current position
  const cur = anCache.get(keyAt(n));
  if (cur) {
    let whiteCp = (G.pos.side === WHITE ? 1 : -1) * cur.score;
    if (G.over && G.over.byRule && G.over.reason !== 'checkmate') whiteCp = 0;
    G.lastEval = whiteCp;
    if (feedbackVisible()) setEvalBar(whiteCp);
  }
  // classify every ply whose before/after analyses are ready, in order
  const plies = pliesFor(n);
  const A = [];
  let changed = false;
  for (let i = 0; i < n; i++) {
    const kAfter = keyAt(i + 1);
    if (clsCache.has(kAfter)) continue;
    const a = anCache.get(keyAt(i)), b = anCache.get(kAfter);
    if (!a || !b) break;
    A[i] = a; A[i + 1] = b;
    const prev = i > 0 ? clsCache.get(keyAt(i)) : null;
    if (i > 0 && !prev) break;
    let streak = true;
    for (let j = 0; j < i; j++) { const c = clsCache.get(keyAt(j + 1)); if (!c || c.cls !== 'book') { streak = false; break; } }
    try {
      const r = classifyPly(i, plies, A, prev, streak);
      clsCache.set(kAfter, r);
      changed = true;
    } catch (err) { console.warn('classify failed', err); break; }
  }
  if (changed) { renderMoveList(); showLiveBadge(); }
}

function showLiveBadge() {
  if (!feedbackVisible() || G.animating || G.reviewing) return;
  const n = G.history.length;
  if (!n) return;
  const r = clsCache.get(keyAt(n));
  if (!r || G.lastBadgeKey === keyAt(n)) return;
  G.lastBadgeKey = keyAt(n);
  S.showBadge(G.history[n - 1].to, r.cls);
  const c = CLASSES[r.cls];
  const who = G.mode === 'ai' ? (r.mover === G.human ? '' : 'Engine: ') : '';
  const showText = ['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder', 'book'].includes(r.cls);
  const PHRASE = { best: 'is the best move', excellent: 'is excellent', good: 'is good', book: 'is a book move', brilliant: 'is brilliant!!',
    great: 'is a great move!', inaccuracy: 'is an inaccuracy', mistake: 'is a mistake', miss: 'is a miss', blunder: 'is a blunder' };
  toast(`${badgeHtml(r.cls)}<div><b>${who}${escapeHtml(r.san)} ${PHRASE[r.cls]}</b>${showText ? '<br>' + escapeHtml(r.text) : ''}</div>`, showText ? 4200 : 2200);
  if (r.cls === 'brilliant' || r.cls === 'great' || r.cls === 'blunder' || r.cls === 'miss') sfx.badge(r.cls);
}

// ---------- game review ----------
function positionAt(n) {
  const p = new Position(G.startFen);
  for (let i = 0; i < n; i++) p.make(p.moveFromUci(G.history[i].uci));
  return p;
}

function openReview() {
  if (!G.history.length) { toast('No moves to review yet.', 1800); return; }
  G.reviewing = true;
  hideOverlays();
  $('side').classList.add('hidden');
  $('review').classList.remove('hidden');
  $('rvLoading').classList.remove('hidden');
  $('rvSummary').classList.add('hidden');
  G.reviewIdx = G.history.length;
  const total = G.history.length + 1;
  const missing = [];
  for (let n = 0; n <= G.history.length; n++) if (!anCache.has(keyAt(n))) missing.push(n);
  G.reviewLoading = true;
  G.reviewTotal = total;
  G.reviewBatch = (G.reviewBatch || 100) + 1;
  // anything already pending arrives before this batch's "done" marker (the worker is sequential)
  requestAnalysis(missing, G.reviewBatch);
  reviewProgress();
  updateHud();
  resize();
  reviewGo(G.reviewIdx);
}

function reviewProgress() {
  let have = 0;
  for (let n = 0; n <= G.history.length; n++) if (anCache.has(keyAt(n))) have++;
  const pct = Math.round((have / G.reviewTotal) * 100);
  $('rvProgress').firstElementChild.style.width = pct + '%';
  $('rvStatus').textContent = `Analysing ${have} / ${G.reviewTotal} positions…`;
  if (have === G.reviewTotal && G.reviewLoading) finishReview();
}

function finishReview() {
  if (!G.reviewLoading) return;
  const n = G.history.length;
  const A = [];
  for (let i = 0; i <= n; i++) { A[i] = anCache.get(keyAt(i)); if (!A[i]) return; }
  G.reviewLoading = false;
  const plies = pliesFor(n);
  const results = reviewGame(plies, A);
  const sum = summarise(results);
  // eval curve, White POV, position after each ply (index 0 = start)
  const evals = [A[0].score];
  for (let i = 0; i < n; i++) evals.push(results[i].evalAfterWhite);
  G.review = { results, sum, evals, A };
  $('rvLoading').classList.add('hidden');
  $('rvSummary').classList.remove('hidden');
  $('accW').textContent = sum.w.accuracy == null ? '–' : sum.w.accuracy.toFixed(1);
  $('accB').textContent = sum.b.accuracy == null ? '–' : sum.b.accuracy.toFixed(1);
  let rows = '';
  for (const k of CLASS_ORDER) {
    rows += `<tr><td>${sum.w.counts[k]}</td><td class="l">${badgeHtml(k)}<span style="color:${CLASSES[k].color}">${CLASSES[k].label}</span></td><td>${sum.b.counts[k]}</td></tr>`;
  }
  $('rvCounts').innerHTML = rows;
  drawGraph();
  renderReviewList();
  reviewGo(G.reviewIdx);
}

function renderReviewList() {
  const el = $('rvList');
  if (!G.review) { el.innerHTML = ''; return; }
  const R = G.review.results;
  let html = '<div style="font-size:12px;color:var(--muted);margin-bottom:6px">Key moments</div>';
  let any = false;
  R.forEach((r, i) => {
    if (!['brilliant', 'great', 'mistake', 'miss', 'blunder'].includes(r.cls)) return;
    any = true;
    html += `<div class="mv" data-ply="${i}" style="display:flex;gap:8px;align-items:center;padding:5px 4px;cursor:pointer;border-radius:6px;font-size:13px">${badgeHtml(r.cls)}<b>${Math.floor(i / 2) + 1}${i % 2 ? '…' : '.'} ${escapeHtml(r.san)}</b><span style="color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(r.text)}</span></div>`;
  });
  if (!any) html += '<div style="color:var(--muted);font-size:13px">A clean game — no big mistakes!</div>';
  el.innerHTML = html;
}
$('rvList').addEventListener('click', (e) => { const mv = e.target.closest('.mv'); if (mv) reviewGo(+mv.dataset.ply + 1); });

function drawGraph() {
  const cv = $('graph');
  const g = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#2b231d'; g.fillRect(0, 0, W, H);
  if (!G.review) return;
  const ev = G.review.evals, n = ev.length;
  const x = (i) => (n <= 1 ? 0 : 8 + (i / (n - 1)) * (W - 16));
  const y = (cp) => H - 8 - (winPct(cp) / 100) * (H - 16);
  g.beginPath(); g.moveTo(0, H);
  for (let i = 0; i < n; i++) g.lineTo(x(i), y(ev[i]));
  g.lineTo(W, H); g.closePath();
  g.fillStyle = '#efe6d6'; g.fill();
  g.strokeStyle = 'rgba(128,128,128,0.6)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
  // markers
  G.review.results.forEach((r, i) => {
    if (!['brilliant', 'great', 'mistake', 'miss', 'blunder'].includes(r.cls)) return;
    g.fillStyle = CLASSES[r.cls].color;
    g.beginPath(); g.arc(x(i + 1), y(ev[i + 1]), 7, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
  });
  // cursor
  g.strokeStyle = '#e3b866'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(x(G.reviewIdx), 0); g.lineTo(x(G.reviewIdx), H); g.stroke();
}
$('graph').addEventListener('click', (e) => {
  if (!G.review) return;
  const r = e.target.getBoundingClientRect();
  const n = G.review.evals.length;
  reviewGo(Math.round((((e.clientX - r.left) / r.width) * 600 - 8) / (600 - 16) * (n - 1)));
});

function reviewGo(idx) {
  if (!G.reviewing) return;
  idx = Math.max(0, Math.min(G.history.length, idx));
  G.reviewIdx = idx;
  const pos = positionAt(idx);
  S.setBoard(pos.board, capturedLists(idx));
  S.clearArrows(); S.clearBadges(); S.setMarkers([]); S.setSelected();
  S.setCheck(pos.inCheck() ? pos.kings[pos.side === WHITE ? 0 : 1] : -1);
  const info = $('rvInfo');
  if (idx === 0) {
    S.setLastMove();
    info.innerHTML = '<div class="t"><b>Starting position</b><br><span style="color:var(--muted)">Use ◀ ▶ (or arrow keys) to step through the game, or click the graph.</span></div>';
    if (G.review) {
      setEvalBar(G.review.evals[0]);
      const a = G.review.A[0];
      if (a && a.best) { const m = pos.moveFromUci(a.best); if (m) S.addArrow(mFrom(m), mTo(m), 0x81b64c, 0.75); }
    }
  } else {
    const h = G.history[idx - 1];
    S.setLastMove(h.from, h.to);
    const r = G.review && G.review.results[idx - 1];
    if (r) {
      S.showBadge(h.to, r.cls);
      const c = CLASSES[r.cls];
      const isBestish = ['best', 'brilliant', 'great', 'book'].includes(r.cls) || r.uci === r.best;
      // played move arrow in the class colour, the engine's choice in green
      S.addArrow(h.from, h.to, new THREE.Color(c.color).getHex(), 0.85, 0.15);
      if (!isBestish && r.best) {
        const before = positionAt(idx - 1);
        const bm = before.moveFromUci(r.best);
        if (bm) S.addArrow(mFrom(bm), mTo(bm), 0x81b64c, 0.8, 0.15, 0.002);
      }
      const evalTxt = Math.abs(r.evalAfterWhite) > MATE_BOUND ? (mateIn(r.evalAfterWhite) === 0 ? 'Checkmate' : `M${Math.abs(mateIn(r.evalAfterWhite))}`) : `${r.evalAfterWhite >= 0 ? '+' : ''}${(r.evalAfterWhite / 100).toFixed(2)}`;
      info.innerHTML = `${badgeHtml(r.cls)}<div class="t"><b>${Math.floor((idx - 1) / 2) + 1}${(idx - 1) % 2 ? '…' : '.'} ${escapeHtml(r.san)}</b> <span style="color:${c.color};font-weight:700">${c.label}</span> <span style="color:var(--muted);font-size:12px">${evalTxt}</span><br>${escapeHtml(r.text)}${!isBestish ? `<br><span style="color:#81b64c">Best: ${escapeHtml(r.bestSan)}</span>` : ''}</div>`;
      setEvalBar(r.evalAfterWhite);
    } else {
      info.innerHTML = `<div class="t"><b>${Math.floor((idx - 1) / 2) + 1}${(idx - 1) % 2 ? '…' : '.'} ${escapeHtml(h.san)}</b><br><span style="color:var(--muted)">Analysing…</span></div>`;
    }
  }
  drawGraph();
  updateHud();
}
$('rvFirst').onclick = () => reviewGo(0);
$('rvPrev').onclick = () => reviewGo(G.reviewIdx - 1);
$('rvNext').onclick = () => reviewGo(G.reviewIdx + 1);
$('rvLast').onclick = () => reviewGo(G.history.length);
$('rvClose').onclick = () => closeReview();
document.querySelector('#review .acc').addEventListener('click', () => { $('review').classList.toggle('showcounts'); resize(); });

function closeReview() {
  G.reviewing = false;
  $('review').classList.add('hidden');
  $('side').classList.remove('hidden');
  rebuildFromHistory(G.history.length);
  updateHud();
  resize();
  if (G.over) show('results');
}

// ---------- online ----------
$('bHost').onclick = () => {
  sfx.unlock();
  if (G.net) G.net.destroy();
  G.hostColorPref = segValue('segHostColor');
  G.hostClock = +segValue('segClockOnline');
  G.net = new Net(netHandlers());
  const code = G.net.host();
  if (code) {
    $('onlineChoose').classList.add('hidden');
    $('onlineWait').classList.remove('hidden');
    $('hostCode').textContent = code;
  }
};
$('bJoin').onclick = () => {
  sfx.unlock();
  if (G.net) G.net.destroy();
  G.net = new Net(netHandlers());
  G.net.join($('codeIn').value);
};
$('codeIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('bJoin').click(); });
$('bOnlineBack').onclick = () => {
  if (G.net) { G.net.destroy(); G.net = null; }
  $('onlineChoose').classList.remove('hidden'); $('onlineWait').classList.add('hidden'); $('netStatus').textContent = '';
  show('menu');
};

function netHandlers() {
  return {
    onStatus: (t) => { $('netStatus').textContent = t; },
    onOpen: (role) => {
      $('netStatus').textContent = 'Connected!';
      if (role === 'host') hostStart();
    },
    onMessage: (msg) => onNetMessage(msg),
    onClose: (reason) => {
      const inGame = G.mode === 'online';
      G.net = null;
      $('onlineChoose').classList.remove('hidden'); $('onlineWait').classList.add('hidden'); $('netStatus').textContent = '';
      if (inGame && G.over) {
        $('rematchStatus').textContent = 'Your opponent left.'; $('rematchStatus').classList.remove('hidden');
        G.mode = 'online-ended';
        return;
      }
      if (inGame || !$('setupOnline').classList.contains('hidden')) {
        G.mode = null;
        toMenu();
        message('Online game ended', reason);
      }
    },
  };
}

function hostStart(swap = false) {
  let hostColor;
  if (swap) hostColor = -G.myColor;
  else hostColor = G.hostColorPref === 'w' ? WHITE : G.hostColorPref === 'b' ? BLACK : (Math.random() < 0.5 ? WHITE : BLACK);
  const clockMin = swap ? G.clockMin : G.hostClock;
  G.net.send({ t: 'start', v: 1, hostColor, clockMin });
  startGame({ mode: 'online', myColor: hostColor, clockMin });
  toast(`Connected — you play ${hostColor === WHITE ? 'White' : 'Black'}`, 2500);
}

function onNetMessage(msg) {
  switch (msg.t) {
    case 'start': {
      if (G.net && G.net.role !== 'guest') return;
      const hc = msg.hostColor === BLACK ? BLACK : WHITE;
      const clockMin = [0, 5, 10].includes(msg.clockMin) ? msg.clockMin : 0;
      startGame({ mode: 'online', myColor: -hc, clockMin });
      toast(`Connected — you play ${-hc === WHITE ? 'White' : 'Black'}`, 2500);
      break;
    }
    case 'move': {
      if (G.mode !== 'online' || G.over) return;
      if (G.pos.side === G.myColor || msg.ply !== G.history.length + 1 || typeof msg.uci !== 'string') { console.warn('Ignoring out-of-turn move'); return; }
      const m = G.pos.moveFromUci(msg.uci.slice(0, 5));
      if (!m) { toast('Received an illegal move from your opponent — ignored.', 3000); return; }
      // trust the opponent's own clock for their time, but never let it go up
      if (msg.clock && G.clockMin) {
        const k = G.myColor === WHITE ? 'b' : 'w';
        const v = +msg.clock[k];
        if (Number.isFinite(v)) G.clocks[k] = Math.min(G.clocks[k] + 1500, Math.max(0, v));
      }
      if (G.animating) { setTimeout(() => onNetMessage(msg), 120); return; }
      playMove(m, { fromNet: true });
      break;
    }
    case 'resign':
      if (G.mode === 'online' && !G.over) endGame(G.myColor === WHITE ? '1-0' : '0-1', 'resignation');
      break;
    case 'timeout':
      if (G.mode === 'online' && !G.over) {
        const loser = -G.myColor;
        G.clocks[loser === WHITE ? 'w' : 'b'] = 0;
        const has = G.pos.board.some(p => p && Math.sign(p) === G.myColor && Math.abs(p) !== KING);
        endGame(has ? (loser === WHITE ? '0-1' : '1-0') : '1/2-1/2', 'time');
      }
      break;
    case 'rematch':
      G.rematchTheirs = true;
      if (G.over) { $('rematchStatus').textContent = G.rematchMine ? 'Starting…' : 'Your opponent wants a rematch!'; $('rematchStatus').classList.remove('hidden'); }
      tryRematch();
      break;
  }
}
function tryRematch() {
  if (G.rematchMine && G.rematchTheirs && G.net && G.net.role === 'host') hostStart(true);
}

// ---------- main loop ----------
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  let sx = 0, sy = 0;
  if (G.mode) {
    const shortLandscape = h <= 520 && w > h;
    const compact = w <= 820 || shortLandscape;
    if (shortLandscape) sx = ((G.reviewing ? 270 : 220) + 16) / 2;
    else if (!compact) sx = ((G.reviewing ? 330 : 290) + 24) / 2;
    else {
      const panel = G.reviewing ? $('review') : $('side');
      sy = Math.min(h * 0.3, (panel.getBoundingClientRect().height || 140) + 10) / 2;
    }
  }
  S.resize(w, h, sx, sy);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));
resize();

let last = performance.now(), running = true, hudAcc = 0;
document.addEventListener('visibilitychange', () => {
  running = !document.hidden;
  if (running) { last = performance.now(); requestAnimationFrame(loop); }
});
function loop(now) {
  if (!running) return;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  tickClocks(dt);
  hudAcc += dt;
  if (G.clockMin && G.mode && hudAcc > 0.1) { hudAcc = 0; updateClocksOnly(); }
  S.update(dt);
  requestAnimationFrame(loop);
}
function updateClocksOnly() {
  const bottom = G.viewWhite ? WHITE : BLACK;
  for (const [id, color] of [['pBot', bottom], ['pTop', -bottom]]) {
    const ck = $(id).querySelector('.clock');
    const ms = color === WHITE ? G.clocks.w : G.clocks.b;
    ck.textContent = fmtClock(ms);
    ck.classList.toggle('low', ms < 30000);
  }
}

// title screen: board set up, slow orbit
S.setBoard(G.pos.board, { byWhite: [], byBlack: [] });
S.camera.position.set(0, 9, 13).multiplyScalar(S.viewScale || 1);
show('menu');
requestAnimationFrame(loop);
const debugCbs = new Map(); let debugId = 0;
// test hook: ask the engine for a move in the current position (used by automated tests only)
const engineMove = (time = 300) => new Promise((res) => { const id = --debugId; debugCbs.set(id, res); aiWorker.postMessage({ type: 'hint', id, startFen: G.startFen, moves: movesAt(G.history.length), time }); });
window.__chess = { engineMove, G, S, playMove, positionAt, anCache, clsCache, startGame, endGame, openReview, reviewGo };
window.__ready = true;
