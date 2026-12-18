// Grandmaster 3D — move classification, explanations and accuracy (pure; runs on the main thread or in Node).
import { Position, PAWN, KING, WHITE, F_CAPTURE, F_EP, PIECE_NAMES, mFrom, mTo, mFlags, sqName } from './engine.js';
import { MATE, MATE_BOUND, seeSquare, SEE_VAL, mateIn } from './search.js';
import { isBookMove, bookEntry } from './book.js';

export const CLASSES = {
  brilliant: { label: 'Brilliant', sym: '!!', color: '#1baca6' },
  great: { label: 'Great', sym: '!', color: '#5c8bb0' },
  best: { label: 'Best', sym: '★', color: '#81b64c' },
  excellent: { label: 'Excellent', sym: '👍', color: '#96bc4b' },
  good: { label: 'Good', sym: '✓', color: '#95b776' },
  book: { label: 'Book', sym: '📖', color: '#a88865' },
  inaccuracy: { label: 'Inaccuracy', sym: '?!', color: '#f7c631' },
  mistake: { label: 'Mistake', sym: '?', color: '#ffa459' },
  miss: { label: 'Miss', sym: '✗', color: '#ff7769' },
  blunder: { label: 'Blunder', sym: '??', color: '#fa412d' },
};
export const CLASS_ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];

export const cpForWin = s => (Math.abs(s) > MATE_BOUND ? Math.sign(s) * 3000 : Math.max(-2500, Math.min(2500, s)));
export const winPct = s => 50 + 50 * (2 / (1 + Math.exp(-0.00368 * cpForWin(s))) - 1);
export const moveAccuracy = loss => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

function pieceMaterial(pos, side) {
  let m = 0;
  for (let s = 0; s < 64; s++) { const p = pos.board[s] * side; if (p > 0 && p !== KING) m += SEE_VAL[p]; }
  return m;
}

// Largest material the side to move can win right now by capturing (static exchange), and where.
function maxThreat(pos) {
  let best = 0, sq = -1;
  for (let s = 0; s < 64; s++) {
    const p = pos.board[s] * -pos.side;
    if (p <= 0 || p === KING) continue;
    const g = seeSquare(pos, s);
    if (g > best) { best = g; sq = s; }
  }
  return { gain: best, sq };
}

const describeScore = (s) => (Math.abs(s) > MATE_BOUND ? `mate in ${Math.abs(mateIn(s))}` : null);

function sanOf(fen, u) {
  if (!u) return '';
  const p = new Position(fen);
  const m = p.moveFromUci(u);
  return m ? p.san(m) : u;
}

/**
 * Classify ply i.
 * plies[i] = { fen (before), uci, terminalAfter?: {result, reason} }
 * A[i]     = analysis of plies[i].fen ; A[i+1] = analysis of the position after (may be terminal)
 * prev     = classification object of ply i-1 (or null)
 * Scores in A are from the side to move.
 */
export function classifyPly(i, plies, A, prev, bookStreak = true) {
  const ply = plies[i];
  const a = A[i], b = A[i + 1];
  const pos = new Position(ply.fen);
  const m = pos.moveFromUci(ply.uci);
  const san = pos.san(m);
  const mover = pos.side;
  const res = { ply: i, uci: ply.uci, san, mover };

  // scores from the mover's point of view
  const bestCp = a.score;
  let playedCp;
  if (ply.terminalAfter) {
    playedCp = ply.terminalAfter.reason === 'checkmate' ? MATE - 1 : 0;
  } else playedCp = -b.score;
  const isTopMove = ply.uci === a.best;
  if (isTopMove) playedCp = Math.max(playedCp, bestCp);
  if (playedCp > bestCp && !isTopMove) playedCp = Math.min(playedCp, bestCp + 30);

  const wBest = winPct(bestCp), wPlayed = winPct(playedCp);
  const loss = Math.max(0, wBest - wPlayed);
  res.bestCp = bestCp; res.playedCp = playedCp; res.loss = loss;
  res.best = a.best; res.bestSan = sanOf(ply.fen, a.best);
  res.evalAfterWhite = mover === WHITE ? playedCp : -playedCp;   // eval of the resulting position, White POV
  res.accuracy = moveAccuracy(loss);

  // ---- book ----
  if (bookStreak && isBookMove(pos, m)) {
    pos.make(m);
    const e = bookEntry(pos);
    pos.unmake();
    res.cls = 'book'; res.opening = e && e.name; res.accuracy = 100;
    res.text = `Book move${e && e.name ? ' — ' + e.name : ''}.`;
    return res;
  }

  // "Best" = the engine's move, or one that scores the same (within 12cp; same mate distance)
  const bothMate = bestCp > MATE_BOUND && playedCp > MATE_BOUND;
  const sameScore = bothMate ? playedCp >= bestCp - 1
    : (Math.abs(bestCp) <= MATE_BOUND && Math.abs(playedCp) <= MATE_BOUND && bestCp - playedCp <= 12);
  const isBest = isTopMove || a.legalCount === 1 || (sameScore && loss <= 1);
  let cls;
  if (isBest) cls = 'best';
  else if (loss <= 2) cls = 'excellent';
  else if (loss <= 5) cls = 'good';
  else if (loss <= 10) cls = 'inaccuracy';
  else if (loss <= 20) cls = 'mistake';
  else cls = 'blunder';

  // ---- miss: failed to punish / missed a mate ----
  if (!isBest && loss > 5) {
    const hadMate = bestCp > MATE_BOUND && !(playedCp > MATE_BOUND);
    const oppErred = prev && (prev.cls === 'blunder' || prev.cls === 'mistake' || prev.cls === 'miss') && prev.mover !== mover;
    if ((hadMate && wPlayed >= 50) || (oppErred && wBest - wPlayed >= 8 && wPlayed >= 30 && wBest >= 60)) cls = 'miss';
  }

  // ---- brilliant / great ----
  if (cls === 'best' || cls === 'excellent') {
    const capturedVal = (mFlags(m) & F_EP) ? 100 : (mFlags(m) & F_CAPTURE) ? SEE_VAL[Math.abs(pos.board[mTo(m)])] : 0;
    const matEdge = pieceMaterial(pos, mover) - pieceMaterial(pos, -mover);
    // threats the opponent would have had anyway (null move) vs after our move
    let before = 0;
    if (!pos.inCheck()) { pos.makeNull(); before = maxThreat(pos).gain; pos.unmakeNull(); }
    pos.make(m);
    const after = maxThreat(pos);
    pos.unmake();
    const sacrifice = after.gain - capturedVal >= 200 && after.gain > before + 150 && Math.abs(pos.board[mFrom(m)]) !== PAWN;
    if (sacrifice && matEdge < 400 && wPlayed >= 50) {
      cls = 'brilliant';
      res.sacSq = after.sq;
    } else if (cls === 'best' && a.secondScore != null && a.legalCount > 1) {
      const wSecond = winPct(a.secondScore);
      const prevPly = i > 0 ? plies[i - 1] : null;
      const recapture = prevPly && prevPly.uci.slice(2, 4) === ply.uci.slice(2, 4) && prevPly.capture;
      const mates = ply.terminalAfter && ply.terminalAfter.reason === 'checkmate';
      if (wBest - wSecond >= 15 && wPlayed >= 35 && !recapture && wSecond < 85 && !mates) cls = 'great';
    }
  }
  res.cls = cls;
  res.text = explain(res, ply, a, b, pos, m);
  return res;
}

function explain(res, ply, a, b, pos, m) {
  const cls = res.cls;
  if (cls === 'brilliant') return 'A brilliant sacrifice — and it works!';
  if (cls === 'great') return 'The only move that holds the position. Great find!';
  if (cls === 'best') return res.playedCp > MATE_BOUND ? `Best — forced ${describeScore(res.playedCp)}.` : 'The best move in the position.';
  if (cls === 'excellent') return 'An excellent move, almost as good as the best.';
  if (cls === 'good') return `A good move. Best was ${res.bestSan}.`;
  if (cls === 'miss') {
    if (res.bestCp > MATE_BOUND) return `Missed mate in ${mateIn(res.bestCp)}: ${res.bestSan}.`;
    const bm = pos.moveFromUci(a.best);
    if (bm && (mFlags(bm) & F_CAPTURE)) {
      const victim = (mFlags(bm) & F_EP) ? PAWN : Math.abs(pos.board[mTo(bm)]);
      return `Missed ${res.bestSan}, winning the ${PIECE_NAMES[victim]} on ${sqName(mTo(bm))}.`;
    }
    return `Missed ${res.bestSan}, which punishes your opponent's mistake.`;
  }
  // inaccuracy / mistake / blunder: what does the move allow?
  const after = pos.clone();
  after.make(m);
  const bestTail = ` Best was ${res.bestSan}.`;
  if (b && b.best) {
    const reply = after.moveFromUci(b.best);
    const replySan = reply ? after.san(reply) : b.best;
    if (b.score > MATE_BOUND) return `This allows mate in ${mateIn(b.score)}: ${replySan}.${bestTail}`;
    if (reply && (mFlags(reply) & F_CAPTURE)) {
      const victimSq = mTo(reply);
      const victim = (mFlags(reply) & F_EP) ? PAWN : Math.abs(after.board[victimSq]);
      const gain = seeSquare(after, victimSq);
      if (gain >= 100) {
        if (victimSq === mTo(m)) return `This hangs the ${PIECE_NAMES[victim]} on ${sqName(victimSq)}.${bestTail}`;
        return `This leaves the ${PIECE_NAMES[victim]} on ${sqName(victimSq)} undefended — ${replySan} wins it.${bestTail}`;
      }
    }
    // largest static threat after the move
    const t = maxThreat(after);
    if (t.gain >= 200) {
      const v = Math.abs(after.board[t.sq]);
      return `This leaves the ${PIECE_NAMES[v]} on ${sqName(t.sq)} en prise.${bestTail}`;
    }
    if (res.bestCp > MATE_BOUND) return `Missed mate in ${mateIn(res.bestCp)}: ${res.bestSan}.`;
    return `${replySan} is now strong for your opponent.${bestTail}`;
  }
  return `Best was ${res.bestSan}.`;
}

// Classify the whole game. plies: [{fen, uci, capture, terminalAfter}], A: analyses (length plies.length+1)
export function reviewGame(plies, A) {
  const out = [];
  let bookStreak = true;
  for (let i = 0; i < plies.length; i++) {
    const r = classifyPly(i, plies, A, out[i - 1] || null, bookStreak);
    if (r.cls !== 'book') bookStreak = false;
    out.push(r);
  }
  return out;
}

export function summarise(results) {
  const sides = { w: { counts: {}, accs: [] }, b: { counts: {}, accs: [] } };
  for (const k of CLASS_ORDER) { sides.w.counts[k] = 0; sides.b.counts[k] = 0; }
  for (const r of results) {
    const s = r.mover === WHITE ? sides.w : sides.b;
    s.counts[r.cls]++;
    s.accs.push(r.accuracy);
  }
  for (const s of [sides.w, sides.b]) {
    if (!s.accs.length) { s.accuracy = null; continue; }
    const mean = s.accs.reduce((x, y) => x + y, 0) / s.accs.length;
    const harm = s.accs.length / s.accs.reduce((x, y) => x + 1 / Math.max(5, y), 0);
    s.accuracy = Math.round(((mean + harm) / 2) * 10) / 10;
  }
  return sides;
}
