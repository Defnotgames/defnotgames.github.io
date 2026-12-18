// Grandmaster 3D — search & evaluation (runs inside the Web Worker; also importable from Node for tests).
import {
  Position, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, WHITE, BLACK,
  F_CAPTURE, F_EP, F_CASTLE, mFrom, mTo, mPromo, mFlags, uci,
} from './engine.js';

export const MATE = 30000;
export const MATE_BOUND = MATE - 500;
const INF = 32000;

// ---------- evaluation ----------
const MG_VAL = [0, 82, 337, 365, 477, 1025, 0];
const EG_VAL = [0, 94, 281, 297, 512, 936, 0];
const PHASE_W = [0, 0, 1, 1, 2, 4, 0];

// Tables written from White's point of view, rank 8 first (index = (7-rank)*8 + file).
const T = {
  P: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  PE: [0, 0, 0, 0, 0, 0, 0, 0, 80, 80, 80, 80, 80, 80, 80, 80, 50, 50, 50, 50, 50, 50, 50, 50, 30, 30, 30, 30, 30, 30, 30, 30,
    15, 15, 15, 15, 15, 15, 15, 15, 5, 5, 5, 5, 5, 5, 5, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  N: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  B: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  R: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  Q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  K: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
  KE: [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50],
};
// PST[piece][sq] for white squares (sq = rank*8+file), mg and eg
const PST_MG = [], PST_EG = [];
{
  const mg = [null, T.P, T.N, T.B, T.R, T.Q, T.K];
  const eg = [null, T.PE, T.N, T.B, T.R, T.Q, T.KE];
  for (let p = 0; p <= 6; p++) {
    PST_MG.push(new Int16Array(64)); PST_EG.push(new Int16Array(64));
    if (!p) continue;
    for (let s = 0; s < 64; s++) {
      const idx = (7 - (s >> 3)) * 8 + (s & 7);
      PST_MG[p][s] = mg[p][idx] + MG_VAL[p];
      PST_EG[p][s] = eg[p][idx] + EG_VAL[p];
    }
  }
}
const mirror = s => (7 - (s >> 3)) * 8 + (s & 7);
const PASSED_BONUS = [0, 10, 15, 25, 45, 75, 120, 0];

export function evaluate(pos) {
  const b = pos.board;
  let mg = 0, eg = 0, phase = 0;
  const pawnFilesW = new Int8Array(8), pawnFilesB = new Int8Array(8);
  let bw = 0, bb = 0, matW = 0, matB = 0;
  for (let s = 0; s < 64; s++) {
    const p = b[s];
    if (!p) continue;
    if (p > 0) {
      mg += PST_MG[p][s]; eg += PST_EG[p][s]; phase += PHASE_W[p];
      if (p === PAWN) pawnFilesW[s & 7]++;
      else if (p === BISHOP) bw++;
      if (p !== PAWN && p !== KING) matW += MG_VAL[p];
    } else {
      const a = -p, m = mirror(s);
      mg -= PST_MG[a][m]; eg -= PST_EG[a][m]; phase += PHASE_W[a];
      if (a === PAWN) pawnFilesB[s & 7]++;
      else if (a === BISHOP) bb++;
      if (a !== PAWN && a !== KING) matB += MG_VAL[a];
    }
  }
  if (bw >= 2) { mg += 30; eg += 50; }
  if (bb >= 2) { mg -= 30; eg -= 50; }
  // pawn structure + rooks on files
  for (let s = 0; s < 64; s++) {
    const p = b[s];
    if (p === PAWN) {
      const f = s & 7, r = s >> 3;
      if (pawnFilesW[f] > 1) { mg -= 6; eg -= 12; }
      if ((f === 0 || !pawnFilesW[f - 1]) && (f === 7 || !pawnFilesW[f + 1])) { mg -= 10; eg -= 12; }
      let passed = true;
      for (let rr = r + 1; rr < 7 && passed; rr++)
        for (let ff = Math.max(0, f - 1); ff <= Math.min(7, f + 1); ff++) if (b[rr * 8 + ff] === -PAWN) { passed = false; break; }
      if (passed) { mg += PASSED_BONUS[r] >> 1; eg += PASSED_BONUS[r]; }
    } else if (p === -PAWN) {
      const f = s & 7, r = 7 - (s >> 3);
      if (pawnFilesB[f] > 1) { mg += 6; eg += 12; }
      if ((f === 0 || !pawnFilesB[f - 1]) && (f === 7 || !pawnFilesB[f + 1])) { mg += 10; eg += 12; }
      let passed = true;
      const rank = s >> 3;
      for (let rr = rank - 1; rr > 0 && passed; rr--)
        for (let ff = Math.max(0, f - 1); ff <= Math.min(7, f + 1); ff++) if (b[rr * 8 + ff] === PAWN) { passed = false; break; }
      if (passed) { mg -= PASSED_BONUS[r] >> 1; eg -= PASSED_BONUS[r]; }
    } else if (p === ROOK || p === -ROOK) {
      const f = s & 7, own = p > 0 ? pawnFilesW : pawnFilesB, opp = p > 0 ? pawnFilesB : pawnFilesW;
      const bonus = !own[f] ? (!opp[f] ? 20 : 10) : 0;
      if (p > 0) { mg += bonus; eg += bonus >> 1; } else { mg -= bonus; eg -= bonus >> 1; }
    }
  }
  // king pawn shield (middlegame)
  for (const side of [WHITE, BLACK]) {
    const k = pos.kings[side === WHITE ? 0 : 1], kf = k & 7, kr = k >> 3;
    let shield = 0;
    for (let ff = Math.max(0, kf - 1); ff <= Math.min(7, kf + 1); ff++) {
      const r1 = kr + side, r2 = kr + 2 * side;
      if (r1 >= 0 && r1 < 8 && b[r1 * 8 + ff] === PAWN * side) shield += 12;
      else if (r2 >= 0 && r2 < 8 && b[r2 * 8 + ff] === PAWN * side) shield += 6;
    }
    mg += side * shield;
  }
  if (phase > 24) phase = 24;
  let score = ((mg * phase) + (eg * (24 - phase))) / 24;
  // mop-up: drive a lone king to the edge when clearly winning
  const diff = matW - matB;
  if (Math.abs(diff) >= 400 && phase <= 8) {
    const strong = diff > 0 ? 0 : 1;
    const ks = pos.kings[strong], kw = pos.kings[1 - strong];
    const wf = kw & 7, wr = kw >> 3;
    const centerDist = Math.max(3 - wf, wf - 4) + Math.max(3 - wr, wr - 4);
    const kd = Math.abs((ks & 7) - wf) + Math.abs((ks >> 3) - wr);
    const mop = 10 * centerDist + 4 * (14 - kd);
    score += diff > 0 ? mop : -mop;
  }
  score = Math.round(score);
  return (pos.side === WHITE ? score : -score) + 10; // small tempo bonus
}

// ---------- static exchange (used by search ordering and by the review) ----------
// Returns material gain (cp) for the side to move capturing on `sq` with best sequence; 0 if none.
export function seeSquare(pos, sq, depth = 0) {
  if (depth > 12) return 0;
  const target = Math.abs(pos.board[sq]);
  if (!target) return 0;
  // least valuable legal attacker
  let best = 0, bestVal = 99999;
  for (const m of pos.pseudoMoves(true)) {
    if (mTo(m) !== sq || (mFlags(m) & F_EP)) continue;
    const v = Math.abs(pos.board[mFrom(m)]);
    const val = v === KING ? 20000 : SEE_VAL[v];
    if (val < bestVal || (val === bestVal && mPromo(m) === QUEEN)) {
      if (pos.make(m)) { best = m; bestVal = val; }
      pos.unmake();
    }
  }
  if (!best) return 0;
  pos.make(best);
  const gain = SEE_VAL[target] + (mPromo(best) ? SEE_VAL[mPromo(best)] - SEE_VAL[PAWN] : 0) - seeSquare(pos, sq, depth + 1);
  pos.unmake();
  return Math.max(0, gain);
}
export const SEE_VAL = [0, 100, 300, 320, 500, 900, 20000];

// ---------- search ----------
const TT_BITS = 20, TT_SIZE = 1 << TT_BITS, TT_MASK = TT_SIZE - 1;
const EXACT = 1, LOWER = 2, UPPER = 3;

export class Searcher {
  constructor() {
    this.ttKey = new Int32Array(TT_SIZE);
    this.ttMove = new Int32Array(TT_SIZE);
    this.ttScore = new Int16Array(TT_SIZE);
    this.ttDepth = new Int8Array(TT_SIZE);
    this.ttFlag = new Int8Array(TT_SIZE);
    this.killers = new Int32Array(128 * 2);
    this.history = new Int32Array(13 * 64);
  }
  clearTT() { this.ttKey.fill(0); this.ttFlag.fill(0); }

  ttStore(pos, depth, score, flag, move, ply) {
    const i = pos.hashLo & TT_MASK;
    if (this.ttFlag[i] && this.ttDepth[i] > depth && this.ttKey[i] === pos.hashHi) return;
    if (score > MATE_BOUND) score += ply; else if (score < -MATE_BOUND) score -= ply;
    this.ttKey[i] = pos.hashHi; this.ttMove[i] = move; this.ttScore[i] = score;
    this.ttDepth[i] = depth; this.ttFlag[i] = flag;
  }

  // opts: { maxDepth, timeMs, nodeLimit, exclude: [moves] , onInfo }
  search(pos, opts = {}) {
    const maxDepth = opts.maxDepth || 64;
    this.deadline = opts.timeMs ? Date.now() + opts.timeMs : Infinity;
    this.nodeLimit = opts.nodeLimit || Infinity;
    this.nodes = 0; this.stop = false;
    this.killers.fill(0);
    for (let i = 0; i < this.history.length; i++) this.history[i] >>= 2;
    const exclude = new Set(opts.exclude || []);
    let rootMoves = pos.legalMoves().filter(m => !exclude.has(m));
    if (!rootMoves.length) return { move: 0, score: pos.inCheck() ? -MATE : 0, depth: 0, pv: [], nodes: 0 };
    let best = { move: rootMoves[0], score: 0, depth: 0, pv: [rootMoves[0]] };
    const scores = new Map();
    for (let depth = 1; depth <= maxDepth; depth++) {
      // order root moves: previous best first, then by previous scores
      rootMoves.sort((a, b) => (b === best.move) - (a === best.move) || (scores.get(b) ?? -INF) - (scores.get(a) ?? -INF));
      let alpha = -INF, beta = INF, iterBest = 0, iterScore = -INF;
      for (let i = 0; i < rootMoves.length; i++) {
        const m = rootMoves[i];
        pos.make(m);
        let sc;
        const ext = pos.inCheck() ? 1 : 0;
        if (i === 0) sc = -this.negamax(pos, depth - 1 + ext, -beta, -alpha, 1, true);
        else {
          sc = -this.negamax(pos, depth - 1 + ext, -alpha - 1, -alpha, 1, true);
          if (!this.stop && sc > alpha) sc = -this.negamax(pos, depth - 1 + ext, -beta, -alpha, 1, true);
        }
        pos.unmake();
        if (this.stop) break;
        scores.set(m, sc);
        if (sc > iterScore) { iterScore = sc; iterBest = m; }
        if (sc > alpha) alpha = sc;
      }
      if (this.stop) {
        // keep a partially searched iteration only if it found a better move than last time
        if (iterBest && iterBest !== best.move && iterScore > best.score) best = { move: iterBest, score: iterScore, depth: depth - 1, pv: [iterBest] };
        break;
      }
      best = { move: iterBest, score: iterScore, depth, pv: this.extractPV(pos, iterBest) };
      if (opts.onInfo) opts.onInfo({ depth, score: iterScore, move: iterBest, nodes: this.nodes });
      if (Math.abs(iterScore) > MATE_BOUND && depth >= 4 && depth > (MATE - Math.abs(iterScore)) + 1) break;
      if (rootMoves.length === 1 && depth >= 4) break;
      if (opts.timeMs && Date.now() > this.deadline - (opts.timeMs * 0.45)) break; // next iteration unlikely to finish
    }
    best.nodes = this.nodes;
    best.scores = scores;
    return best;
  }

  extractPV(pos, first) {
    const pv = [first];
    pos.make(first);
    let n = 1;
    const seen = new Set();
    while (n < 12) {
      const i = pos.hashLo & TT_MASK;
      if (this.ttKey[i] !== pos.hashHi || !this.ttMove[i]) break;
      const key = pos.hashLo + ':' + pos.hashHi;
      if (seen.has(key)) break;
      seen.add(key);
      const m = this.ttMove[i];
      const legal = pos.legalMoves();
      if (!legal.includes(m)) break;
      pv.push(m); pos.make(m); n++;
    }
    while (n--) pos.unmake();
    return pv;
  }

  checkTime() {
    if ((this.nodes & 1023) === 0 && (Date.now() > this.deadline || this.nodes > this.nodeLimit)) this.stop = true;
  }

  isDraw(pos) {
    if (pos.halfmove >= 100) return true;
    // any repetition inside the search tree / game history counts as draw
    const L = pos.histLo.length;
    for (let i = L - 2, k = 2; i >= 0 && k <= pos.halfmove; i -= 2, k += 2)
      if (pos.histLo[i] === pos.hashLo && pos.histHi[i] === pos.hashHi) return true;
    return false;
  }

  scoreMoves(pos, moves, ttMove, ply) {
    const b = pos.board, sc = new Int32Array(moves.length);
    const k1 = this.killers[ply * 2], k2 = this.killers[ply * 2 + 1];
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      if (m === ttMove) { sc[i] = 1e7; continue; }
      const f = mFlags(m);
      if (f & F_CAPTURE) {
        const victim = (f & F_EP) ? PAWN : Math.abs(b[mTo(m)]);
        sc[i] = 1e6 + victim * 100 - Math.abs(b[mFrom(m)]);
      } else if (mPromo(m)) sc[i] = 9e5 + mPromo(m);
      else if (m === k1) sc[i] = 8e5;
      else if (m === k2) sc[i] = 7e5;
      else sc[i] = this.history[(b[mFrom(m)] + 6) * 64 + mTo(m)];
    }
    return sc;
  }

  negamax(pos, depth, alpha, beta, ply, allowNull) {
    if (depth <= 0) return this.quiesce(pos, alpha, beta, ply, 0);
    this.nodes++;
    this.checkTime();
    if (this.stop) return 0;
    if (ply > 0 && this.isDraw(pos)) return 0;
    if (ply >= 100) return evaluate(pos);
    // mate distance pruning
    alpha = Math.max(alpha, -MATE + ply); beta = Math.min(beta, MATE - ply - 1);
    if (alpha >= beta) return alpha;

    const ti = pos.hashLo & TT_MASK;
    let ttMove = 0;
    const pvNode = beta - alpha > 1;
    if (this.ttFlag[ti] && this.ttKey[ti] === pos.hashHi) {
      ttMove = this.ttMove[ti];
      if (this.ttDepth[ti] >= depth && !pvNode) {
        let s = this.ttScore[ti];
        if (s > MATE_BOUND) s -= ply; else if (s < -MATE_BOUND) s += ply;
        const fl = this.ttFlag[ti];
        if (fl === EXACT || (fl === LOWER && s >= beta) || (fl === UPPER && s <= alpha)) return s;
      }
    }
    const inCheck = pos.inCheck();
    // null move pruning
    if (allowNull && !inCheck && !pvNode && depth >= 3 && this.hasPieces(pos)) {
      const staticEval = evaluate(pos);
      if (staticEval >= beta) {
        pos.makeNull();
        const s = -this.negamax(pos, depth - 3, -beta, -beta + 1, ply + 1, false);
        pos.unmakeNull();
        if (this.stop) return 0;
        if (s >= beta && s < MATE_BOUND) return beta;
      }
    }
    const moves = pos.pseudoMoves();
    const sc = this.scoreMoves(pos, moves, ttMove, ply);
    let legal = 0, bestScore = -INF, bestMove = 0;
    const origAlpha = alpha;
    for (let i = 0; i < moves.length; i++) {
      // selection sort step
      let bi = i;
      for (let j = i + 1; j < moves.length; j++) if (sc[j] > sc[bi]) bi = j;
      if (bi !== i) { const tm = moves[i]; moves[i] = moves[bi]; moves[bi] = tm; const ts = sc[i]; sc[i] = sc[bi]; sc[bi] = ts; }
      const m = moves[i];
      if (!pos.make(m)) { pos.unmake(); continue; }
      legal++;
      const givesCheck = pos.inCheck();
      const quiet = !(mFlags(m) & F_CAPTURE) && !mPromo(m);
      let newDepth = depth - 1 + (givesCheck ? 1 : 0);
      let s;
      if (legal === 1) s = -this.negamax(pos, newDepth, -beta, -alpha, ply + 1, true);
      else {
        let r = 0;
        if (quiet && !inCheck && !givesCheck && depth >= 3 && legal > 3) r = legal > 10 ? 2 : 1;
        s = -this.negamax(pos, newDepth - r, -alpha - 1, -alpha, ply + 1, true);
        if (!this.stop && s > alpha && r) s = -this.negamax(pos, newDepth, -alpha - 1, -alpha, ply + 1, true);
        if (!this.stop && s > alpha && s < beta) s = -this.negamax(pos, newDepth, -beta, -alpha, ply + 1, true);
      }
      pos.unmake();
      if (this.stop) return 0;
      if (s > bestScore) {
        bestScore = s; bestMove = m;
        if (s > alpha) {
          alpha = s;
          if (s >= beta) {
            if (quiet) {
              if (this.killers[ply * 2] !== m) { this.killers[ply * 2 + 1] = this.killers[ply * 2]; this.killers[ply * 2] = m; }
              this.history[(pos.board[mFrom(m)] + 6) * 64 + mTo(m)] += depth * depth;
            }
            break;
          }
        }
      }
    }
    if (!legal) return inCheck ? -MATE + ply : 0;
    this.ttStore(pos, depth, bestScore, bestScore >= beta ? LOWER : bestScore > origAlpha ? EXACT : UPPER, bestMove, ply);
    return bestScore;
  }

  hasPieces(pos) {
    const b = pos.board, us = pos.side;
    for (let s = 0; s < 64; s++) { const p = b[s] * us; if (p > PAWN && p < KING) return true; }
    return false;
  }

  quiesce(pos, alpha, beta, ply, qd) {
    this.nodes++;
    this.checkTime();
    if (this.stop) return 0;
    if (ply >= 100) return evaluate(pos);
    const inCheck = qd < 2 && pos.inCheck();
    let best = -INF;
    if (!inCheck) {
      const stand = evaluate(pos);
      if (stand >= beta) return stand;
      if (stand > alpha) alpha = stand;
      best = stand;
    }
    const moves = pos.pseudoMoves(!inCheck);
    const sc = this.scoreMoves(pos, moves, 0, Math.min(ply, 127));
    let legal = 0;
    for (let i = 0; i < moves.length; i++) {
      let bi = i;
      for (let j = i + 1; j < moves.length; j++) if (sc[j] > sc[bi]) bi = j;
      if (bi !== i) { const tm = moves[i]; moves[i] = moves[bi]; moves[bi] = tm; const ts = sc[i]; sc[i] = sc[bi]; sc[bi] = ts; }
      const m = moves[i];
      // delta pruning
      if (!inCheck && !mPromo(m)) {
        const victim = (mFlags(m) & F_EP) ? PAWN : Math.abs(pos.board[mTo(m)]);
        if (best + SEE_VAL[victim] + 200 < alpha) continue;
      }
      if (!pos.make(m)) { pos.unmake(); continue; }
      legal++;
      const s = -this.quiesce(pos, -beta, -alpha, ply + 1, qd + 1);
      pos.unmake();
      if (this.stop) return 0;
      if (s > best) {
        best = s;
        if (s > alpha) { alpha = s; if (s >= beta) break; }
      }
    }
    if (inCheck && !legal) return -MATE + ply;
    return best;
  }
}

export const isMateScore = s => Math.abs(s) > MATE_BOUND;
export const mateIn = s => (s > 0 ? Math.ceil((MATE - s) / 2) : -Math.ceil((MATE + s) / 2));

// Analyse one position at fixed depth: best move, its score, second-best score (side-to-move POV).
export function analysePosition(searcher, fen, depth, nodeLimit = 400000, posWithHistory = null) {
  const pos = posWithHistory || new Position(fen);
  const legal = pos.legalMoves();
  if (!legal.length) {
    return { fen, best: null, score: pos.inCheck() ? -MATE : 0, second: null, secondScore: null, pv: [], terminal: true, legalCount: 0 };
  }
  const r1 = searcher.search(pos, { maxDepth: depth, nodeLimit });
  let r2 = null;
  if (legal.length > 1) r2 = searcher.search(pos, { maxDepth: Math.max(1, depth - 1), nodeLimit: nodeLimit >> 1, exclude: [r1.move] });
  return {
    fen,
    best: uci(r1.move),
    score: r1.score,
    pv: r1.pv.map(uci),
    second: r2 ? uci(r2.move) : null,
    secondScore: r2 ? r2.score : null,
    legalCount: legal.length,
    depth: r1.depth,
  };
}
