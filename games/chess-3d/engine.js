// Grandmaster 3D — chess rules engine (shared by the UI and the worker).
// Board: Int8Array(64), square = rank*8 + file (a1 = 0, h8 = 63).
// Pieces: 1 P, 2 N, 3 B, 4 R, 5 Q, 6 K; positive = white, negative = black.
// Move: int = from | to<<6 | promo<<12 | flags<<15.

export const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
export const WHITE = 1, BLACK = -1;
export const F_CAPTURE = 1, F_EP = 2, F_CASTLE = 4, F_DOUBLE = 8;
export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const mFrom = m => m & 63;
export const mTo = m => (m >> 6) & 63;
export const mPromo = m => (m >> 12) & 7;
export const mFlags = m => (m >> 15) & 15;
export const makeMove = (from, to, promo = 0, flags = 0) => from | (to << 6) | (promo << 12) | (flags << 15);

export const FILES = 'abcdefgh';
export const sqName = s => FILES[s & 7] + ((s >> 3) + 1);
export const sqFromName = n => (n.charCodeAt(1) - 49) * 8 + (n.charCodeAt(0) - 97);
export const PIECE_CHARS = ' pnbrqk';
export const PIECE_NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
export const PIECE_VALUE = [0, 100, 320, 330, 500, 900, 20000];

// ---------- precomputed tables ----------
const KNIGHT_T = [], KING_T = [];
// RAYS[dir][sq] = list of squares; dirs 0-3 orthogonal (N,S,E,W), 4-7 diagonal (NE,NW,SE,SW)
const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]];
const RAYS = DIRS.map(() => []);
for (let s = 0; s < 64; s++) {
  const f = s & 7, r = s >> 3;
  const kn = [];
  for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) {
    const nf = f + df, nr = r + dr;
    if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) kn.push(nr * 8 + nf);
  }
  KNIGHT_T.push(kn);
  const kg = [];
  for (const [df, dr] of DIRS) {
    const nf = f + df, nr = r + dr;
    if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) kg.push(nr * 8 + nf);
  }
  KING_T.push(kg);
  DIRS.forEach(([df, dr], d) => {
    const ray = [];
    let nf = f + df, nr = r + dr;
    while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) { ray.push(nr * 8 + nf); nf += df; nr += dr; }
    RAYS[d].push(ray);
  });
}
export { KNIGHT_T, KING_T, RAYS };

// ---------- zobrist (two 32-bit halves) ----------
let seed = 0x9e3779b9;
function rnd32() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; }
const Z_PIECE_LO = new Int32Array(13 * 64), Z_PIECE_HI = new Int32Array(13 * 64);
for (let i = 0; i < 13 * 64; i++) { Z_PIECE_LO[i] = rnd32(); Z_PIECE_HI[i] = rnd32(); }
const Z_CASTLE_LO = new Int32Array(16), Z_CASTLE_HI = new Int32Array(16);
for (let i = 0; i < 16; i++) { Z_CASTLE_LO[i] = rnd32(); Z_CASTLE_HI[i] = rnd32(); }
const Z_EP_LO = new Int32Array(8), Z_EP_HI = new Int32Array(8);
for (let i = 0; i < 8; i++) { Z_EP_LO[i] = rnd32(); Z_EP_HI[i] = rnd32(); }
const Z_SIDE_LO = rnd32(), Z_SIDE_HI = rnd32();
const zi = (p, s) => (p + 6) * 64 + s;

// castling rights mask updates per square touched
const CASTLE_MASK = new Uint8Array(64).fill(15);
CASTLE_MASK[0] = 15 & ~2; CASTLE_MASK[7] = 15 & ~1; CASTLE_MASK[4] = 15 & ~3;
CASTLE_MASK[56] = 15 & ~8; CASTLE_MASK[63] = 15 & ~4; CASTLE_MASK[60] = 15 & ~12;

export class Position {
  constructor(fen = START_FEN) { this.load(fen); }

  load(fen) {
    const parts = fen.trim().split(/\s+/);
    this.board = new Int8Array(64);
    const rows = parts[0].split('/');
    if (rows.length !== 8) throw new Error('Bad FEN');
    for (let i = 0; i < 8; i++) {
      let f = 0; const r = 7 - i;
      for (const ch of rows[i]) {
        if (ch >= '1' && ch <= '8') f += +ch;
        else {
          const t = PIECE_CHARS.indexOf(ch.toLowerCase());
          if (t <= 0) throw new Error('Bad FEN piece');
          this.board[r * 8 + f] = ch === ch.toUpperCase() ? t : -t;
          f++;
        }
      }
    }
    this.side = parts[1] === 'b' ? BLACK : WHITE;
    const c = parts[2] || '-';
    this.castle = (c.includes('K') ? 1 : 0) | (c.includes('Q') ? 2 : 0) | (c.includes('k') ? 4 : 0) | (c.includes('q') ? 8 : 0);
    this.ep = parts[3] && parts[3] !== '-' ? sqFromName(parts[3]) : -1;
    this.halfmove = parseInt(parts[4] || '0', 10);
    this.fullmove = parseInt(parts[5] || '1', 10);
    this.kings = [0, 0];
    for (let s = 0; s < 64; s++) {
      if (this.board[s] === KING) this.kings[0] = s;
      else if (this.board[s] === -KING) this.kings[1] = s;
    }
    this.stack = [];
    this.computeHash();
    this.history = [];   // repetition keys of earlier positions (hash lo/hi pairs as strings not needed)
    this.histLo = []; this.histHi = [];
  }

  computeHash() {
    let lo = 0, hi = 0;
    for (let s = 0; s < 64; s++) {
      const p = this.board[s];
      if (p) { lo ^= Z_PIECE_LO[zi(p, s)]; hi ^= Z_PIECE_HI[zi(p, s)]; }
    }
    lo ^= Z_CASTLE_LO[this.castle]; hi ^= Z_CASTLE_HI[this.castle];
    if (this.ep >= 0) { lo ^= Z_EP_LO[this.ep & 7]; hi ^= Z_EP_HI[this.ep & 7]; }
    if (this.side === BLACK) { lo ^= Z_SIDE_LO; hi ^= Z_SIDE_HI; }
    this.hashLo = lo; this.hashHi = hi;
  }

  clone() {
    const p = Object.create(Position.prototype);
    p.board = this.board.slice();
    p.side = this.side; p.castle = this.castle; p.ep = this.ep;
    p.halfmove = this.halfmove; p.fullmove = this.fullmove;
    p.kings = this.kings.slice(); p.stack = [];
    p.hashLo = this.hashLo; p.hashHi = this.hashHi;
    p.histLo = this.histLo.slice(); p.histHi = this.histHi.slice();
    p.history = [];
    return p;
  }

  fen() {
    let s = '';
    for (let r = 7; r >= 0; r--) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.board[r * 8 + f];
        if (!p) { empty++; continue; }
        if (empty) { s += empty; empty = 0; }
        const ch = PIECE_CHARS[Math.abs(p)];
        s += p > 0 ? ch.toUpperCase() : ch;
      }
      if (empty) s += empty;
      if (r) s += '/';
    }
    let c = '';
    if (this.castle & 1) c += 'K'; if (this.castle & 2) c += 'Q';
    if (this.castle & 4) c += 'k'; if (this.castle & 8) c += 'q';
    return `${s} ${this.side === WHITE ? 'w' : 'b'} ${c || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.halfmove} ${this.fullmove}`;
  }

  // position key for repetition / book: first four FEN fields, ep only if capturable
  key() {
    const f = this.fen().split(' ');
    if (this.ep >= 0 && !this.epCapturable()) f[3] = '-';
    return f.slice(0, 4).join(' ');
  }

  epCapturable() {
    if (this.ep < 0) return false;
    return this.legalMoves().some(m => mFlags(m) & F_EP);
  }

  // ---------- attacks ----------
  isAttacked(sq, by) {
    const b = this.board;
    // pawns
    const f = sq & 7;
    if (by === WHITE) {
      if (sq >= 8) {
        if (f > 0 && b[sq - 9] === PAWN) return true;
        if (f < 7 && b[sq - 7] === PAWN) return true;
      }
    } else {
      if (sq < 56) {
        if (f > 0 && b[sq + 7] === -PAWN) return true;
        if (f < 7 && b[sq + 9] === -PAWN) return true;
      }
    }
    const kn = KNIGHT_T[sq];
    for (let i = 0; i < kn.length; i++) if (b[kn[i]] === KNIGHT * by) return true;
    const kg = KING_T[sq];
    for (let i = 0; i < kg.length; i++) if (b[kg[i]] === KING * by) return true;
    const rq = ROOK * by, bq = BISHOP * by, q = QUEEN * by;
    for (let d = 0; d < 8; d++) {
      const ray = RAYS[d][sq];
      const slider = d < 4 ? rq : bq;
      for (let i = 0; i < ray.length; i++) {
        const p = b[ray[i]];
        if (p) { if (p === slider || p === q) return true; break; }
      }
    }
    return false;
  }

  inCheck(side = this.side) {
    return this.isAttacked(this.kings[side === WHITE ? 0 : 1], -side);
  }

  // ---------- move generation ----------
  pseudoMoves(capturesOnly = false, out = []) {
    const b = this.board, us = this.side;
    for (let s = 0; s < 64; s++) {
      const p = b[s] * us;
      if (p <= 0) continue;
      if (p === PAWN) {
        const fwd = us === WHITE ? 8 : -8;
        const r = s >> 3, f = s & 7;
        const promoRank = us === WHITE ? 6 : 1, startRank = us === WHITE ? 1 : 6;
        const t = s + fwd;
        if (!b[t]) {
          if (r === promoRank) {
            for (let pr = QUEEN; pr >= KNIGHT; pr--) out.push(makeMove(s, t, pr));
          } else if (!capturesOnly) {
            out.push(makeMove(s, t));
            if (r === startRank && !b[t + fwd]) out.push(makeMove(s, t + fwd, 0, F_DOUBLE));
          }
        }
        for (const df of [-1, 1]) {
          if (f + df < 0 || f + df > 7) continue;
          const c = t + df;
          if (b[c] * us < 0) {
            if (r === promoRank) for (let pr = QUEEN; pr >= KNIGHT; pr--) out.push(makeMove(s, c, pr, F_CAPTURE));
            else out.push(makeMove(s, c, 0, F_CAPTURE));
          } else if (c === this.ep) {
            out.push(makeMove(s, c, 0, F_CAPTURE | F_EP));
          }
        }
      } else if (p === KNIGHT || p === KING) {
        const tbl = p === KNIGHT ? KNIGHT_T[s] : KING_T[s];
        for (let i = 0; i < tbl.length; i++) {
          const t = tbl[i], q = b[t] * us;
          if (q > 0) continue;
          if (q < 0) out.push(makeMove(s, t, 0, F_CAPTURE));
          else if (!capturesOnly) out.push(makeMove(s, t));
        }
        if (p === KING && !capturesOnly) this.genCastles(s, out);
      } else {
        const d0 = p === BISHOP ? 4 : 0, d1 = p === ROOK ? 4 : 8;
        for (let d = d0; d < d1; d++) {
          const ray = RAYS[d][s];
          for (let i = 0; i < ray.length; i++) {
            const t = ray[i], q = b[t] * us;
            if (q > 0) break;
            if (q < 0) { out.push(makeMove(s, t, 0, F_CAPTURE)); break; }
            if (!capturesOnly) out.push(makeMove(s, t));
          }
        }
      }
    }
    return out;
  }

  genCastles(s, out) {
    const b = this.board, us = this.side, them = -us;
    if (us === WHITE && s === 4) {
      if ((this.castle & 1) && b[7] === ROOK && !b[5] && !b[6] &&
        !this.isAttacked(4, them) && !this.isAttacked(5, them) && !this.isAttacked(6, them)) out.push(makeMove(4, 6, 0, F_CASTLE));
      if ((this.castle & 2) && b[0] === ROOK && !b[1] && !b[2] && !b[3] &&
        !this.isAttacked(4, them) && !this.isAttacked(3, them) && !this.isAttacked(2, them)) out.push(makeMove(4, 2, 0, F_CASTLE));
    } else if (us === BLACK && s === 60) {
      if ((this.castle & 4) && b[63] === -ROOK && !b[61] && !b[62] &&
        !this.isAttacked(60, them) && !this.isAttacked(61, them) && !this.isAttacked(62, them)) out.push(makeMove(60, 62, 0, F_CASTLE));
      if ((this.castle & 8) && b[56] === -ROOK && !b[57] && !b[58] && !b[59] &&
        !this.isAttacked(60, them) && !this.isAttacked(59, them) && !this.isAttacked(58, them)) out.push(makeMove(60, 58, 0, F_CASTLE));
    }
  }

  legalMoves(capturesOnly = false) {
    const ps = this.pseudoMoves(capturesOnly), out = [];
    for (const m of ps) {
      if (this.make(m)) out.push(m);
      this.unmake();
    }
    return out;
  }

  // Makes a move; returns false if it leaves own king in check (caller must still unmake).
  make(m) {
    const b = this.board, us = this.side;
    const from = m & 63, to = (m >> 6) & 63, promo = (m >> 12) & 7, flags = (m >> 15) & 15;
    const piece = b[from];
    let captured = b[to];
    let capSq = to;
    this.stack.push({ m, captured: 0, castle: this.castle, ep: this.ep, halfmove: this.halfmove, lo: this.hashLo, hi: this.hashHi, capSq: to });
    const st = this.stack[this.stack.length - 1];
    this.histLo.push(this.hashLo); this.histHi.push(this.hashHi);
    let lo = this.hashLo, hi = this.hashHi;
    if (this.ep >= 0) { lo ^= Z_EP_LO[this.ep & 7]; hi ^= Z_EP_HI[this.ep & 7]; }
    lo ^= Z_CASTLE_LO[this.castle]; hi ^= Z_CASTLE_HI[this.castle];

    if (flags & F_EP) {
      capSq = to - 8 * us;
      captured = b[capSq];
      b[capSq] = 0;
      lo ^= Z_PIECE_LO[zi(captured, capSq)]; hi ^= Z_PIECE_HI[zi(captured, capSq)];
    } else if (captured) {
      lo ^= Z_PIECE_LO[zi(captured, to)]; hi ^= Z_PIECE_HI[zi(captured, to)];
    }
    st.captured = captured; st.capSq = capSq;

    lo ^= Z_PIECE_LO[zi(piece, from)]; hi ^= Z_PIECE_HI[zi(piece, from)];
    b[from] = 0;
    const placed = promo ? promo * us : piece;
    b[to] = placed;
    lo ^= Z_PIECE_LO[zi(placed, to)]; hi ^= Z_PIECE_HI[zi(placed, to)];

    if (flags & F_CASTLE) {
      let rf, rt;
      if (to === from + 2) { rf = from + 3; rt = from + 1; } else { rf = from - 4; rt = from - 1; }
      const rook = b[rf];
      b[rf] = 0; b[rt] = rook;
      lo ^= Z_PIECE_LO[zi(rook, rf)] ^ Z_PIECE_LO[zi(rook, rt)];
      hi ^= Z_PIECE_HI[zi(rook, rf)] ^ Z_PIECE_HI[zi(rook, rt)];
    }
    if (piece * us === KING) this.kings[us === WHITE ? 0 : 1] = to;

    this.castle &= CASTLE_MASK[from] & CASTLE_MASK[to];
    lo ^= Z_CASTLE_LO[this.castle]; hi ^= Z_CASTLE_HI[this.castle];
    this.ep = -1;
    if (flags & F_DOUBLE) {
      // only record an en-passant square when an enemy pawn could take (keeps repetition keys exact)
      const tf = to & 7, ep = -PAWN * us;
      if ((tf > 0 && b[to - 1] === ep) || (tf < 7 && b[to + 1] === ep)) this.ep = from + 8 * us;
    }
    if (this.ep >= 0) { lo ^= Z_EP_LO[this.ep & 7]; hi ^= Z_EP_HI[this.ep & 7]; }
    this.halfmove = (captured || piece * us === PAWN) ? 0 : this.halfmove + 1;
    if (us === BLACK) this.fullmove++;
    this.side = -us;
    lo ^= Z_SIDE_LO; hi ^= Z_SIDE_HI;
    this.hashLo = lo; this.hashHi = hi;
    return !this.isAttacked(this.kings[us === WHITE ? 0 : 1], -us);
  }

  unmake() {
    const st = this.stack.pop();
    this.histLo.pop(); this.histHi.pop();
    const b = this.board;
    const m = st.m, from = m & 63, to = (m >> 6) & 63, promo = (m >> 12) & 7, flags = (m >> 15) & 15;
    this.side = -this.side;
    const us = this.side;
    if (us === BLACK) this.fullmove--;
    const moved = promo ? PAWN * us : b[to];
    b[from] = moved;
    b[to] = 0;
    if (st.captured) b[st.capSq] = st.captured;
    if (flags & F_CASTLE) {
      let rf, rt;
      if (to === from + 2) { rf = from + 3; rt = from + 1; } else { rf = from - 4; rt = from - 1; }
      b[rf] = b[rt]; b[rt] = 0;
    }
    if (moved * us === KING) this.kings[us === WHITE ? 0 : 1] = from;
    this.castle = st.castle; this.ep = st.ep; this.halfmove = st.halfmove;
    this.hashLo = st.lo; this.hashHi = st.hi;
  }

  // null move for search
  makeNull() {
    this.stack.push({ m: 0, captured: 0, castle: this.castle, ep: this.ep, halfmove: this.halfmove, lo: this.hashLo, hi: this.hashHi, capSq: 0, nul: true });
    this.histLo.push(this.hashLo); this.histHi.push(this.hashHi);
    let lo = this.hashLo, hi = this.hashHi;
    if (this.ep >= 0) { lo ^= Z_EP_LO[this.ep & 7]; hi ^= Z_EP_HI[this.ep & 7]; }
    this.ep = -1;
    this.side = -this.side;
    lo ^= Z_SIDE_LO; hi ^= Z_SIDE_HI;
    this.hashLo = lo; this.hashHi = hi;
    this.halfmove++;
  }
  unmakeNull() {
    const st = this.stack.pop();
    this.histLo.pop(); this.histHi.pop();
    this.side = -this.side;
    this.ep = st.ep; this.halfmove = st.halfmove; this.hashLo = st.lo; this.hashHi = st.hi;
  }

  // repetition count of current position within reversible history
  repetitions() {
    let n = 0;
    const L = this.histLo.length;
    for (let i = L - 2, k = 0; i >= 0 && k < this.halfmove; i -= 2, k += 2) {
      if (this.histLo[i] === this.hashLo && this.histHi[i] === this.hashHi) n++;
    }
    return n;
  }

  insufficientMaterial() {
    let minors = 0, bishopsW = [], bishopsB = [], others = 0;
    for (let s = 0; s < 64; s++) {
      const p = this.board[s], a = Math.abs(p);
      if (!p || a === KING) continue;
      if (a === KNIGHT) minors++;
      else if (a === BISHOP) { minors++; (p > 0 ? bishopsW : bishopsB).push(((s >> 3) + (s & 7)) & 1); }
      else others++;
    }
    if (others) return false;
    if (minors <= 1) return true;
    // only bishops, all on same colour
    const all = bishopsW.concat(bishopsB);
    if (all.length === minors && all.every(c => c === all[0])) return true;
    return false;
  }

  // ---------- notation ----------
  san(m, legal = this.legalMoves()) {
    const from = mFrom(m), to = mTo(m), promo = mPromo(m), flags = mFlags(m);
    const p = Math.abs(this.board[from]);
    let s;
    if (flags & F_CASTLE) s = to > from ? 'O-O' : 'O-O-O';
    else {
      s = '';
      if (p === PAWN) {
        if (flags & F_CAPTURE) s += FILES[from & 7] + 'x';
        s += sqName(to);
        if (promo) s += '=' + PIECE_CHARS[promo].toUpperCase();
      } else {
        s += PIECE_CHARS[p].toUpperCase();
        const amb = legal.filter(o => o !== m && mTo(o) === to && Math.abs(this.board[mFrom(o)]) === p);
        if (amb.length) {
          const sameFile = amb.some(o => (mFrom(o) & 7) === (from & 7));
          const sameRank = amb.some(o => (mFrom(o) >> 3) === (from >> 3));
          if (!sameFile) s += FILES[from & 7];
          else if (!sameRank) s += (from >> 3) + 1;
          else s += sqName(from);
        }
        if (flags & F_CAPTURE) s += 'x';
        s += sqName(to);
      }
    }
    this.make(m);
    if (this.inCheck()) s += this.legalMoves().length ? '+' : '#';
    this.unmake();
    return s;
  }

  moveFromSan(san) {
    const clean = san.replace(/[+#?!]/g, '').replace('0-0-0', 'O-O-O').replace('0-0', 'O-O');
    const legal = this.legalMoves();
    for (const m of legal) if (this.san(m, legal).replace(/[+#]/g, '') === clean) return m;
    return 0;
  }

  moveFromUci(u) {
    if (!u || u.length < 4) return 0;
    const from = sqFromName(u.slice(0, 2)), to = sqFromName(u.slice(2, 4));
    const pr = u[4] ? PIECE_CHARS.indexOf(u[4]) : 0;
    for (const m of this.legalMoves()) if (mFrom(m) === from && mTo(m) === to && mPromo(m) === pr) return m;
    return 0;
  }

  // Game status for the side to move.
  status() {
    const legal = this.legalMoves();
    if (!legal.length) return this.inCheck() ? { over: true, result: this.side === WHITE ? '0-1' : '1-0', reason: 'checkmate' } : { over: true, result: '1/2-1/2', reason: 'stalemate' };
    if (this.insufficientMaterial()) return { over: true, result: '1/2-1/2', reason: 'insufficient material' };
    if (this.halfmove >= 100) return { over: true, result: '1/2-1/2', reason: 'fifty-move rule' };
    if (this.repetitions() >= 2) return { over: true, result: '1/2-1/2', reason: 'threefold repetition' };
    return { over: false, legal };
  }
}

export const uci = m => sqName(mFrom(m)) + sqName(mTo(m)) + (mPromo(m) ? PIECE_CHARS[mPromo(m)] : '');

export function perft(pos, depth) {
  if (depth === 0) return 1;
  const ms = pos.pseudoMoves();
  let n = 0;
  for (const m of ms) {
    if (pos.make(m)) n += depth === 1 ? 1 : perft(pos, depth - 1);
    pos.unmake();
  }
  return n;
}
