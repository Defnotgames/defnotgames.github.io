// Grandmaster 3D — engine worker. Two instances run: one plays, one analyses (so neither blocks the other or the UI).
import { Position, uci, START_FEN } from './engine.js';
import { Searcher, analysePosition, MATE_BOUND } from './search.js';
import { bookMove } from './book.js';

const searcher = new Searcher();

// Level settings: depth/time and how sloppy the move choice is.
const LEVELS = {
  1: { depth: 2, noise: 180, blunder: 0.22, book: 0.6 },
  2: { depth: 3, noise: 60, blunder: 0.06, book: 0.85 },
  3: { time: 500, maxDepth: 7, noise: 0, blunder: 0, book: 1 },
  4: { time: 1600, maxDepth: 30, noise: 0, blunder: 0, book: 1 },
};

function build(startFen, moves) {
  const pos = new Position(startFen || START_FEN);
  for (const u of moves || []) {
    const m = pos.moveFromUci(u);
    if (!m) break;
    pos.make(m);
  }
  return pos;
}

function gauss() { return (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 0.58; }

function chooseMove(pos, level) {
  const L = LEVELS[level] || LEVELS[3];
  if (Math.random() < L.book) {
    const b = bookMove(pos);
    if (b) return { uci: b, book: true };
  }
  if (L.time) {
    const r = searcher.search(pos, { timeMs: L.time, maxDepth: L.maxDepth });
    return { uci: uci(r.move), score: r.score, depth: r.depth };
  }
  // weak levels: score every root move with a shallow full-window search, then pick with noise
  const legal = pos.legalMoves();
  const scored = [];
  for (const m of legal) {
    pos.make(m);
    const s = -searcher.negamaxRoot(pos, L.depth - 1);
    pos.unmake();
    scored.push({ m, s });
  }
  scored.sort((a, b) => b.s - a.s);
  // never miss a mate in one, even as a beginner (keeps games finishing), but do miss other things
  if (scored[0].s > MATE_BOUND && Math.random() < 0.7) return { uci: uci(scored[0].m), score: scored[0].s };
  if (Math.random() < L.blunder) {
    // a "human" blunder: pick from the bottom-ish half but avoid instantly suicidal mates
    const ok = scored.filter(x => x.s > -MATE_BOUND);
    const pool = ok.length ? ok : scored;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return { uci: uci(pick.m), score: pick.s };
  }
  let best = null, bestV = -Infinity;
  for (const x of scored) {
    const v = x.s + gauss() * L.noise;
    if (v > bestV) { bestV = v; best = x; }
  }
  return { uci: uci(best.m), score: best.s };
}

Searcher.prototype.negamaxRoot = function (pos, depth) {
  this.deadline = Infinity; this.nodeLimit = Infinity; this.stop = false; this.nodes = 0;
  return depth <= 0 ? this.quiesce(pos, -32000, 32000, 1, 0) : this.negamax(pos, depth, -32000, 32000, 1, true);
};

self.onmessage = (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'move') {
      const pos = build(msg.startFen, msg.moves);
      const r = chooseMove(pos, msg.level);
      self.postMessage({ type: 'move', id: msg.id, ...r });
    } else if (msg.type === 'analyse') {
      // msg.items: [{ key, startFen, moves }] — analyse each position and stream results back
      for (const it of msg.items) {
        const pos = build(it.startFen, it.moves);
        const a = analysePosition(searcher, pos.fen(), msg.depth || 7, msg.nodeLimit || 300000, pos);
        self.postMessage({ type: 'analysis', id: msg.id, key: it.key, a });
      }
      self.postMessage({ type: 'analysis-done', id: msg.id });
    } else if (msg.type === 'hint') {
      const pos = build(msg.startFen, msg.moves);
      const r = searcher.search(pos, { timeMs: msg.time || 900 });
      self.postMessage({ type: 'hint', id: msg.id, uci: uci(r.move), score: r.score });
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: msg.id, message: String(err && err.message || err) });
  }
};
self.postMessage({ type: 'ready' });
