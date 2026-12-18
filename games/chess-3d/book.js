// Grandmaster 3D — compact opening book. Positions are indexed by key (transpositions are recognised).
import { Position, START_FEN, uci } from './engine.js';

// [name, moves]  (deeper lines refine the name of shallower ones)
export const OPENINGS = [
  ["King's Pawn Opening", 'e4'],
  ["Queen's Pawn Opening", 'd4'],
  ['English Opening', 'c4'],
  ['Réti Opening', 'Nf3'],
  ['Open Game', 'e4 e5'],
  ["Queen's Pawn Game", 'd4 d5'],
  ['Indian Defence', 'd4 Nf6'],
  ['Indian Defence', 'd4 Nf6 c4'],
  ["King's Knight Opening: Normal", 'e4 e5 Nf3 Nc6'],
  ['Sicilian Defence', 'e4 c5 Nf3'],
  ['Sicilian Defence', 'e4 c5 Nf3 d6'],
  ['Sicilian Defence: Open', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4'],
  ['Queen\'s Pawn Game', 'd4 d5 Nf3'],
  ['Queen\'s Pawn Game', 'd4 d5 Nf3 Nf6'],
  ["King's Knight Opening", 'e4 e5 Nf3'],
  ['Petrov Defence', 'e4 e5 Nf3 Nf6'],
  ['Petrov Defence: Classical', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4'],
  ['Philidor Defence', 'e4 e5 Nf3 d6'],
  ['Italian Game', 'e4 e5 Nf3 Nc6 Bc4'],
  ['Italian Game: Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5'],
  ['Italian Game: Giuoco Pianissimo', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3'],
  ['Italian Game: Evans Gambit', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4'],
  ['Italian Game: Two Knights Defence', 'e4 e5 Nf3 Nc6 Bc4 Nf6'],
  ['Two Knights: Fried Liver Attack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7'],
  ['Two Knights: Main Line', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5'],
  ['Two Knights: Modern', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O'],
  ['Ruy López', 'e4 e5 Nf3 Nc6 Bb5'],
  ['Ruy López: Morphy Defence', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O'],
  ['Ruy López: Berlin Defence', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5'],
  ['Ruy López: Exchange Variation', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'],
  ['Scotch Game', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5'],
  ['Scotch Game: Classical', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5'],
  ['Four Knights Game', 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4'],
  ['Vienna Game', 'e4 e5 Nc3 Nf6 f4'],
  ["King's Gambit", 'e4 e5 f4 exf4 Nf3 g5'],
  ["King's Gambit Declined", 'e4 e5 f4 Bc5'],
  ['Sicilian Defence', 'e4 c5'],
  ['Sicilian Defence: Open', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3'],
  ['Sicilian: Najdorf Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5'],
  ['Sicilian: Dragon Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O'],
  ['Sicilian: Classical', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6'],
  ['Sicilian: Sveshnikov', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6'],
  ['Sicilian: Taimanov', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7'],
  ['Sicilian: Alapin', 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4'],
  ['Sicilian: Closed', 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7'],
  ['French Defence', 'e4 e6 d4 d5'],
  ['French: Advance Variation', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3'],
  ['French: Winawer', 'e4 e6 d4 d5 Nc3 Bb4 e5 c5'],
  ['French: Classical', 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7'],
  ['French: Tarrasch', 'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7'],
  ['French: Exchange', 'e4 e6 d4 d5 exd5 exd5'],
  ['Caro-Kann Defence', 'e4 c6 d4 d5'],
  ['Caro-Kann: Classical', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6'],
  ['Caro-Kann: Advance', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6'],
  ['Caro-Kann: Exchange', 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6'],
  ['Scandinavian Defence', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6'],
  ['Pirc Defence', 'e4 d6 d4 Nf6 Nc3 g6'],
  ['Modern Defence', 'e4 g6 d4 Bg7'],
  ["Alekhine's Defence", 'e4 Nf6 e5 Nd5 d4 d6'],
  ["Queen's Gambit", 'd4 d5 c4'],
  ["Queen's Gambit Declined", 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3'],
  ["Queen's Gambit Accepted", 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5'],
  ['Slav Defence', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4'],
  ['Semi-Slav Defence', 'd4 d5 c4 c6 Nc3 Nf6 Nf3 e6'],
  ['London System', 'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6'],
  ['London System', 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O'],
  ['London System', 'd4 d5 Nf3 Nf6 Bf4 e6 e3'],
  ['Colle System', 'd4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3'],
  ["King's Indian Defence", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5'],
  ["King's Indian: Sämisch", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3 O-O'],
  ['Grünfeld Defence', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7'],
  ['Nimzo-Indian Defence', 'd4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O'],
  ['Nimzo-Indian: Rubinstein', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O'],
  ["Queen's Indian Defence", 'd4 Nf6 c4 e6 Nf3 b6 g3 Ba6'],
  ['Catalan Opening', 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O'],
  ['Benoni Defence', 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6'],
  ['Dutch Defence', 'd4 f5 g3 Nf6 Bg2 g6'],
  ['Dutch Defence', 'd4 f5 c4 Nf6 Nc3 e6'],
  ['English: Symmetrical', 'c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7'],
  ['English: Reversed Sicilian', 'c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2'],
  ['English Opening', 'c4 Nf6 Nc3 e6 Nf3 d5'],
  ['Réti Opening', 'Nf3 d5 g3 Nf6 Bg2 c6 O-O'],
  ["King's Indian Attack", 'Nf3 Nf6 g3 g6 Bg2 Bg7 O-O O-O d3'],
];

const book = new Map(); // position key -> { name, moves: Map(uci -> count) }
let built = false;

export function buildBook() {
  if (built) return book;
  built = true;
  for (const [name, line] of OPENINGS) {
    const pos = new Position(START_FEN);
    const keys = [pos.key()];
    if (!book.has(keys[0])) book.set(keys[0], { name: null, depth: 0, moves: new Map() });
    let ply = 0;
    for (const san of line.split(' ')) {
      const m = pos.moveFromSan(san);
      if (!m) { console.warn('Book line error', name, san); break; }
      const from = book.get(pos.key());
      from.moves.set(uci(m), (from.moves.get(uci(m)) || 0) + 1);
      pos.make(m);
      ply++;
      const k = pos.key();
      let e = book.get(k);
      // a line's final position takes its full name; positions on the way take the family name,
      // unless some other line ends exactly there
      const final = ply === line.split(' ').length;
      const nm = final ? name : name.split(':')[0];
      if (!e) { e = { name: nm, final, depth: ply, moves: new Map() }; book.set(k, e); }
      else if (final && !e.final) { e.name = nm; e.final = true; }
    }
  }
  return book;
}

export function bookEntry(pos) { buildBook(); return book.get(pos.key()) || null; }

// Is the position after making `m` (on `pos`) a book position? pos is restored.
export function isBookMove(pos, m) {
  buildBook();
  pos.make(m);
  const hit = book.has(pos.key());
  pos.unmake();
  return hit;
}

// Pick a random book move (uci) for the side to move, or null.
export function bookMove(pos, rand = Math.random) {
  const e = bookEntry(pos);
  if (!e || !e.moves.size) return null;
  const list = [...e.moves.entries()];
  let total = list.reduce((a, [, c]) => a + c, 0), r = rand() * total;
  for (const [u, c] of list) { r -= c; if (r <= 0) return u; }
  return list[0][0];
}
