// Rooftop Rush — deterministic simulation (no three.js; runs in node for the fairness bot).
// World convention: z = distance travelled in metres (rendered at -z), x = lateral, y = up.

export const LANE_W = 2.2;
export const DT = 1 / 120;
export const G = 40;
export const JUMP_V = 13;
export const DJUMP_V = 11.5;
export const FAST_FALL_V = -26;
export const HW = 0.32;
export const H_STAND = 1.7;
export const H_SLIDE = 0.8;
export const SLIDE_TIME = 0.7;
export const COYOTE = 0.1;
export const BUFFER = 0.15;
export const MIN_SPEED = 13;
export const MAX_SPEED = 30;
export const ZONE = 0.3; // player half depth

export function speedAt(d) { return MIN_SPEED + (MAX_SPEED - MIN_SPEED) * (1 - Math.exp(-Math.max(0, d) / 2600)); }
export function spacingScale(speed) { return 1 + 0.35 * (speed - MIN_SPEED) / (MAX_SPEED - MIN_SPEED); }

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ───────────────────────── Chunk patterns ─────────────────────────
// Lanes are letters a/b/c, mapped to a random permutation of -1/0/1 at spawn.
// z values are metres from chunk start (scaled with speed at spawn time).
// tier: minimum difficulty tier (0 from start, 1 ≥ 300 m, 2 ≥ 900 m, 3 ≥ 1800 m)
export const CHUNKS = [
  { name: 'warmup', tier: 0, len: 50, w: 1, items: [['hurdle', 'a', 18], ['ac', 'c', 28], ['coins', 'b', 8, 44], ['hurdle', 'b', 36]] },
  { name: 'acPair', tier: 0, len: 52, w: 1.2, items: [['ac', 'ab', 16], ['ac', 'bc', 36], ['coins', 'c', 6, 18], ['coins', 'a', 26, 46]] },
  { name: 'gapSmall', tier: 0, len: 42, w: 1, items: [['gap', 18, 4], ['coins', 'b', 6, 36]] },
  { name: 'boardAll', tier: 0, len: 42, w: 1, items: [['board', 'abc', 20], ['coins', 'a', 12, 30]] },
  { name: 'pipes', tier: 0, len: 52, w: 1, items: [['pipe', 'ab', 16], ['pipe', 'bc', 34], ['coins', 'c', 8, 20], ['coins', 'a', 26, 44]] },
  { name: 'hurdleRows', tier: 0, len: 50, w: 1, items: [['hurdle', 'abc', 16], ['hurdle', 'abc', 32], ['coins', 'b', 8, 44]] },
  { name: 'powerRun', tier: 0, len: 44, w: 0.7, items: [['power', 'b', 22], ['coins', 'a', 8, 34], ['coins', 'c', 8, 34], ['hurdle', 'b', 34]] },
  { name: 'towerAlley', tier: 1, len: 58, w: 1, items: [['tower', 'a', 14, 30], ['tower', 'c', 14, 30], ['ac', 'b', 28], ['coins', 'b', 8, 42]] },
  { name: 'rampUp', tier: 1, len: 64, w: 1.1, items: [['ramp', 'b', 10, 32], ['ac', 'a', 24], ['ac', 'c', 34], ['coins', 'b', 10, 46]] },
  { name: 'beam', tier: 1, len: 54, w: 1, items: [['beam', 'b', 18, 16], ['coins', 'b', 8, 40]] },
  { name: 'zip', tier: 1, len: 72, w: 0.8, items: [['zip', 14, 44]] },
  { name: 'gapThenAc', tier: 1, len: 52, w: 1, items: [['gap', 12, 4], ['ac', 'ab', 32], ['coins', 'c', 4, 44]] },
  { name: 'zigzag', tier: 1, len: 62, w: 1, items: [['ac', 'a', 12], ['ac', 'b', 22], ['ac', 'c', 32], ['ac', 'b', 42], ['coins', 'c', 8, 20], ['coins', 'a', 26, 38]] },
  { name: 'boardGap', tier: 1, len: 54, w: 1, items: [['board', 'abc', 14], ['gap', 32, 4.5], ['coins', 'b', 8, 48]] },
  { name: 'doubleGap', tier: 1, len: 58, w: 1, items: [['gap', 14, 4], ['gap', 34, 5], ['coins', 'b', 6, 50]] },
  { name: 'wallHurdle', tier: 1, len: 48, w: 1, items: [['tower', 'ab', 18, 7], ['hurdle', 'c', 21], ['coins', 'c', 8, 34]] },
  { name: 'combo', tier: 2, len: 62, w: 1, items: [['hurdle', 'abc', 12], ['pipe', 'abc', 26], ['gap', 40, 5], ['coins', 'b', 6, 56]] },
  { name: 'containers', tier: 2, len: 66, w: 1, items: [['ramp', 'a', 8, 40], ['tower', 'b', 18, 28], ['ac', 'c', 24], ['ac', 'c', 40], ['coins', 'a', 8, 50]] },
  { name: 'longGap', tier: 2, len: 52, w: 0.8, items: [['gap', 16, 9], ['coins', 'b', 6, 40]] },
  { name: 'slalom', tier: 2, len: 58, w: 1, items: [['pipe', 'a', 12], ['board', 'b', 20], ['ac', 'c', 28], ['hurdle', 'ab', 40], ['coins', 'b', 30, 50]] },
  { name: 'bigRamp', tier: 2, len: 74, w: 0.9, items: [['ramp', 'abc', 10, 32], ['gap', 56, 4], ['coins', 'b', 10, 68]] },
  { name: 'beamSwitch', tier: 2, len: 64, w: 1, items: [['beam', 'a', 14, 12], ['ac', 'a', 40], ['pipe', 'bc', 48], ['coins', 'a', 8, 32]] },
  { name: 'gauntlet', tier: 3, len: 72, w: 1, items: [['tower', 'a', 12, 12], ['tower', 'c', 28, 12], ['tower', 'b', 46, 10], ['hurdle', 'b', 18], ['coins', 'b', 8, 24], ['coins', 'a', 30, 44]] },
  { name: 'gapAc', tier: 3, len: 64, w: 1, items: [['gap', 12, 5], ['ac', 'ab', 32], ['board', 'c', 32], ['gap', 48, 4], ['coins', 'c', 6, 58]] },
  { name: 'beamPipes', tier: 3, len: 62, w: 1, items: [['beam', 'c', 12, 14], ['pipe', 'c', 36], ['ac', 'ab', 44], ['coins', 'c', 6, 50]] },
];
export const START_CHUNK = { name: 'start', tier: 0, len: 44, items: [['coins', 'b', 16, 40]] };
export const TIER_AT = [0, 300, 900, 1800];
export const POWER_TYPES = ['magnet', 'shield', 'jet', 'double'];

// ───────────────────────── Track ─────────────────────────
const BUCKET = 8;

export class Track {
  constructor(seed, opts = {}) {
    this.seed = seed >>> 0;
    this.rng = mulberry32(this.seed);
    this.chunks = [];
    this.end = 0;
    this.buckets = new Map();
    this.nextId = 1;
    this.stamp = 0;
    this.recent = [];
    this.fixedSpeed = opts.fixedSpeed || 0;
    this.sequence = opts.sequence || null; // [{def, perm}] for tests
    this.noPowers = !!opts.noPowers;
    this.boost = opts.boost || {};
    this.forcePower = opts.forcePower || null;
    this.minTier = opts.minTier || 0;
    this.onChunk = null;
    this.q = { boxes: [], ramps: [], coins: [], picks: [], zips: [] };
    this.end = opts.startZ || 0;
    if (!opts.noStart) this.addChunk(START_CHUNK, [-1, 0, 1]);
  }

  tierFor(z) { let t = this.minTier || 0; for (let i = 0; i < TIER_AT.length; i++) if (z >= TIER_AT[i]) t = Math.max(t, i); return t; }

  ensure(z) {
    while (this.end < z) {
      if (this.sequence) {
        if (!this.sequence.length) { this.addChunk({ name: 'pad', len: 60, items: [] }, [-1, 0, 1]); continue; }
        const s = this.sequence.shift();
        this.addChunk(s.def, s.perm);
      } else {
        const tier = this.tierFor(this.end);
        const pool = CHUNKS.filter(c => c.tier <= tier && !this.recent.includes(c.name));
        const wt = c => (c.w || 1) * (c.tier === tier ? 1.4 : 1) * (this.boost[c.name] || 1);
        let tot = 0; for (const c of pool) tot += wt(c);
        let r = this.rng() * tot, def = pool[0];
        for (const c of pool) { r -= wt(c); if (r <= 0) { def = c; break; } }
        this.recent.push(def.name); if (this.recent.length > 3) this.recent.shift();
        const perm = [-1, 0, 1];
        for (let i = 2; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
        this.addChunk(def, perm);
      }
    }
  }

  addChunk(def, perm) {
    const z0 = this.end;
    const speed = this.fixedSpeed || speedAt(z0);
    const s = spacingScale(speed);
    const len = def.len * s;
    const L = ch => perm['abc'.indexOf(ch)];
    const chunk = { index: this.chunks.length, name: def.name, z0, z1: z0 + len, boxes: [], ramps: [], coins: [], picks: [], zips: [], buildings: [], beams: [], seed: Math.floor(this.rng() * 1e9) };
    const holes = []; // [z0,z1] where there is no full-width roof
    const addBox = b => { b.id = this.nextId++; b.chunk = chunk.index; chunk.boxes.push(b); return b; };
    const laneGroups = str => {
      const ls = [...str].map(L).sort((a, b) => a - b);
      const groups = []; let cur = [ls[0]];
      for (let i = 1; i < ls.length; i++) { if (ls[i] === cur[cur.length - 1] + 1) cur.push(ls[i]); else { groups.push(cur); cur = [ls[i]]; } }
      groups.push(cur);
      return groups.map(g => ({ cx: (g[0] + g[g.length - 1]) / 2 * LANE_W, n: g.length, lanes: g }));
    };
    for (const it of def.items) {
      const t = it[0];
      if (t === 'gap') { const zz = z0 + it[1] * s, w = it[2] * s; holes.push([zz, zz + w]); }
      else if (t === 'beam') {
        const zz = z0 + it[2] * s, w = it[3] * s; holes.push([zz, zz + w]);
        const b = addBox({ kind: 'beam', cx: L(it[1]) * LANE_W, hw: 0.5, y0: -0.45, y1: 0, z0: zz - 0.5, z1: zz + w + 0.5, landable: true, crash: true });
        chunk.beams.push(b);
      } else if (t === 'zip') {
        const zz = z0 + it[1] * s, w = it[2] * s;
        holes.push([zz + 3, zz + w - 2]);
        chunk.zips.push({ id: this.nextId++, z0: zz, z1: zz + w, x: 0, y: 4.6 });
        for (let k = 0; k < Math.floor(w / 2.4) - 2; k++) {
          const cz = zz + 3 + k * 2.4;
          chunk.coins.push({ id: this.nextId++, x: 0, y: 2.6 - 0.25 * Math.sin(Math.PI * (cz - zz) / w), z: cz, owner: 0 });
        }
      } else if (t === 'hurdle') {
        for (const g of laneGroups(it[1])) addBox({ kind: 'hurdle', cx: g.cx, hw: g.n * 1.1 - 0.15, n: g.n, y0: 0, y1: 0.6, z0: z0 + it[2] * s - 0.25, z1: z0 + it[2] * s + 0.25, trip: true });
      } else if (t === 'ac') {
        for (const ch of it[1]) addBox({ kind: 'ac', cx: L(ch) * LANE_W, hw: 0.85, y0: 0, y1: 1.3, z0: z0 + it[2] * s - 0.8, z1: z0 + it[2] * s + 0.8, landable: true, crash: true });
      } else if (t === 'pipe') {
        for (const g of laneGroups(it[1])) addBox({ kind: 'pipe', cx: g.cx, hw: g.n * 1.1 - 0.05, n: g.n, y0: 1.05, y1: 1.45, z0: z0 + it[2] * s - 0.22, z1: z0 + it[2] * s + 0.22, crash: true, overhead: true });
      } else if (t === 'board') {
        for (const g of laneGroups(it[1])) addBox({ kind: 'board', cx: g.cx, hw: g.n * 1.1 - 0.05, n: g.n, y0: 1.05, y1: 3.9, z0: z0 + it[2] * s - 0.2, z1: z0 + it[2] * s + 0.2, crash: true, overhead: true, ad: Math.floor(this.rng() * 6) });
      } else if (t === 'tower') {
        for (const ch of it[1]) addBox({ kind: 'tower', cx: L(ch) * LANE_W, hw: 0.98, y0: 0, y1: 3.2, z0: z0 + it[2] * s, z1: z0 + (it[2] + it[3]) * s, landable: true, crash: true, style: Math.floor(this.rng() * 3) });
      } else if (t === 'ramp') {
        for (const g of laneGroups(it[1])) {
          const rz0 = z0 + it[2] * s, rz1 = rz0 + 7 * s;
          chunk.ramps.push({ id: this.nextId++, cx: g.cx, hw: g.n * 1.1 - 0.12, n: g.n, z0: rz0, z1: rz1, y0: 0, y1: 2.6 });
          addBox({ kind: 'container', cx: g.cx, hw: g.n * 1.1 - 0.12, n: g.n, y0: 0, y1: 2.6, z0: rz1, z1: rz1 + it[3] * s, landable: true, crash: true, color: Math.floor(this.rng() * 4) });
        }
      } else if (t === 'power') {
        if (!this.noPowers) {
          const type = this.forcePower || POWER_TYPES[Math.floor(this.rng() * POWER_TYPES.length)];
          chunk.picks.push({ id: this.nextId++, type, x: L(it[1]) * LANE_W, y: 1.1, z: z0 + it[2] * s });
        }
      }
    }
    // occasional bonus power-up on long safe chunks
    if (!this.noPowers && !this.sequence && def.name !== 'start' && def.name !== 'powerRun' && this.rng() < 0.12) {
      const lane = perm[Math.floor(this.rng() * 3)];
      chunk.pendingPower = { lane, z: z0 + 4 };
    }
    // roofs (full width) everywhere except holes
    holes.sort((a, b) => a[0] - b[0]);
    let cur = z0;
    const segs = [];
    for (const h of holes) { if (h[0] > cur) segs.push([cur, h[0]]); cur = Math.max(cur, h[1]); }
    if (z0 + len > cur) segs.push([cur, z0 + len]);
    for (const [a, b] of segs) {
      addBox({ kind: 'roof', cx: 0, hw: 5.2, y0: -90, y1: 0, z0: a, z1: b, landable: true, crash: true });
      // visual buildings (split long roofs)
      let p = a;
      while (b - p > 46) { const cut = p + 22 + this.rng() * 18; chunk.buildings.push({ z0: p, z1: cut, style: Math.floor(this.rng() * 1e6) }); p = cut; }
      chunk.buildings.push({ z0: p, z1: b, style: Math.floor(this.rng() * 1e6), openFront: holes.some(h => Math.abs(h[1] - a) < 0.01), openBack: holes.some(h => Math.abs(h[0] - b) < 0.01) });
    }
    chunk.holes = holes;
    // coins
    for (const it of def.items) {
      if (it[0] !== 'coins') continue;
      const x = L(it[1]) * LANE_W;
      const a = z0 + it[2] * s, b = z0 + it[3] * s;
      for (let z = a; z <= b + 0.01; z += 2.3) {
        const y = this.coinY(chunk, x, z);
        if (y === null) continue;
        chunk.coins.push({ id: this.nextId++, x, y, z, owner: 0 });
      }
    }
    if (chunk.pendingPower) {
      const pp = chunk.pendingPower;
      if (this.coinY(chunk, pp.lane * LANE_W, pp.z) !== null) chunk.picks.push({ id: this.nextId++, type: POWER_TYPES[Math.floor(this.rng() * 4)], x: pp.lane * LANE_W, y: 1.1, z: pp.z });
    }
    this.end = z0 + len;
    this.chunks.push(chunk);
    for (const b of chunk.boxes) this.insert('boxes', b, b.z0, b.z1);
    for (const r of chunk.ramps) this.insert('ramps', r, r.z0, r.z1);
    for (const c of chunk.coins) this.insert('coins', c, c.z, c.z);
    for (const p of chunk.picks) this.insert('picks', p, p.z, p.z);
    for (const zp of chunk.zips) this.insert('zips', zp, zp.z0 - 1, zp.z1);
    if (this.onChunk) this.onChunk(chunk);
    return chunk;
  }

  // height for a guiding coin at (x,z): follows ground, arcs over jumpables and gaps, dips under overheads
  coinY(chunk, x, z) {
    let ground = null;
    for (const b of chunk.boxes) {
      if (!b.landable || Math.abs(x - b.cx) > b.hw || z < b.z0 - 0.4 || z > b.z1 + 0.4) continue;
      if (b.kind === 'ac') continue;
      if (b.y1 > 3) return null; // inside a tower: skip
      ground = Math.max(ground ?? -99, b.y1);
    }
    for (const r of chunk.ramps) {
      if (Math.abs(x - r.cx) > r.hw || z < r.z0 || z > r.z1) continue;
      ground = Math.max(ground ?? -99, r.y0 + (r.y1 - r.y0) * (z - r.z0) / (r.z1 - r.z0));
    }
    let y = (ground ?? 0) + 0.9;
    if (ground === null) {
      const h = chunk.holes.find(h => z >= h[0] - 0.5 && z <= h[1] + 0.5);
      if (h) { const mid = (h[0] + h[1]) / 2, half = (h[1] - h[0]) / 2 + 3; y = 0.9 + (1.0 + 0.12 * (h[1] - h[0])) * Math.max(0, 1 - ((z - mid) / half) ** 2); }
    } else {
      for (const h of chunk.holes) {
        const mid = (h[0] + h[1]) / 2, half = (h[1] - h[0]) / 2 + 3;
        const bridged = chunk.boxes.some(q => q.kind === 'beam' && Math.abs(x - q.cx) <= q.hw && q.z0 <= mid && q.z1 >= mid);
        if (!bridged && Math.abs(z - mid) < half && ground <= 0.01) y = Math.max(y, 0.9 + (1.0 + 0.12 * (h[1] - h[0])) * (1 - ((z - mid) / half) ** 2));
      }
    }
    for (const b of chunk.boxes) {
      if (Math.abs(x - b.cx) > b.hw + 0.1) continue;
      const mid = (b.z0 + b.z1) / 2, dz = Math.abs(z - mid);
      if (b.overhead) { if (dz < 1.2 && b.kind === 'board') y = 0.45; else if (dz < 1.2) y = 0.45; }
      else if (b.kind === 'ac' || b.kind === 'hurdle') {
        const reach = 4.5;
        if (dz < reach) y = Math.max(y, b.y1 + 0.95 * (1 - (dz / reach) ** 2) + 0.4);
      }
    }
    return y;
  }

  insert(kind, item, z0, z1) {
    const a = Math.floor(z0 / BUCKET), b = Math.floor(z1 / BUCKET);
    for (let i = a; i <= b; i++) {
      let bk = this.buckets.get(i);
      if (!bk) { bk = { boxes: [], ramps: [], coins: [], picks: [], zips: [] }; this.buckets.set(i, bk); }
      bk[kind].push(item);
    }
  }

  // Fill this.q with unique items whose buckets touch [z0, z1]
  query(z0, z1) {
    const q = this.q; const st = ++this.stamp;
    q.boxes.length = q.ramps.length = q.coins.length = q.picks.length = q.zips.length = 0;
    const a = Math.floor(z0 / BUCKET), b = Math.floor(z1 / BUCKET);
    for (let i = a; i <= b; i++) {
      const bk = this.buckets.get(i); if (!bk) continue;
      for (const k in bk) { const arr = bk[k], out = q[k]; for (let j = 0; j < arr.length; j++) { const it = arr[j]; if (it._st !== st) { it._st = st; out.push(it); } } }
    }
    return q;
  }

  prune(zMin) {
    const lim = Math.floor(zMin / BUCKET) - 1;
    for (const k of this.buckets.keys()) if (k < lim) this.buckets.delete(k);
    const removed = [];
    while (this.chunks.length && this.chunks[0] && this.chunks[0].z1 < zMin) removed.push(this.chunks.shift());
    return removed;
  }

  // Highest landable surface top at (x,z) with top <= maxTop
  support(x, z, maxTop) {
    const q = this.query(z - 1, z + 1);
    let best = -Infinity;
    for (const b of q.boxes) {
      if (!b.landable || b.y1 > maxTop) continue;
      if (Math.abs(x - b.cx) > b.hw + 0.12 || z < b.z0 - 0.05 || z > b.z1 + 0.05) continue;
      if (b.y1 > best) best = b.y1;
    }
    for (const r of q.ramps) {
      if (Math.abs(x - r.cx) > r.hw + 0.12 || z < r.z0 || z > r.z1 + 0.05) continue;
      const y = r.y0 + (r.y1 - r.y0) * Math.min(1, (z - r.z0) / (r.z1 - r.z0));
      if (y <= maxTop && y > best) best = y;
    }
    return best;
  }
}

// ───────────────────────── Player ─────────────────────────
export function makePlayer(id = 1, opts = {}) {
  return {
    id, lane: 0, prevLane: 0, x: 0, prevX: 0, y: 0, vy: 0, z: 2, prevZ: 2, grounded: true, coyote: 0,
    jumpBuf: 0, slideBuf: 0, jumps: 0, slide: 0, slideStartT: -9, slideOnLand: false, fastFall: false,
    speed: MIN_SPEED, speedMul: 1, fixedSpeed: opts.fixedSpeed || 0, t: 0,
    dead: false, deathType: null, deathT: 0, stumbleT: 0, chase: 0, ghost: 0,
    zip: null, jet: 0, jetLand: false, magnet: 0, shield: 0, dbl: 0,
    coins: 0, score: 0, airT: 0, lastLandV: 0,
    bot: !!opts.bot, events: [],
    collected: new Set(), passed: new Set(), tripped: new Set(), xHist: new Float32Array(48), xHistI: 0,
    stats: { slides: 0, jumps: 0, djumps: 0, zips: 0, powers: 0, near: 0, stumbles: 0, jumpOvers: 0, slideUnders: 0, coins: 0, cleanRun: 0 },
  };
}

export function clonePlayer(p) {
  const c = Object.assign({}, p);
  c.events = p.events; // bot ignores
  return c;
}

const ev = (p, type, data) => { if (!p.bot) p.events.push(data ? Object.assign({ type }, data) : { type }); };

function stumble(p, box) {
  if (p.bot) { kill(p, 'stumble'); return; }
  p.stats.stumbles++;
  p.stats.cleanRun = 0;
  p.speedMul = 0.7;
  p.stumbleT = 0.55;
  if (p.chase > 0) { kill(p, 'caught'); return; }
  p.chase = 6.5;
  ev(p, 'stumble', { x: p.x, y: p.y, z: p.z });
}

function kill(p, type) {
  if (p.dead) return;
  p.dead = true; p.deathType = type; p.deathT = 0; p.slide = 0;
  if (type === 'crash' || type === 'caught') p.vy = 5;
  ev(p, 'death', { cause: type, x: p.x, y: p.y, z: p.z });
}

function crash(p, box) {
  if (p.ghost > 0) return false;
  if (p.shield > 0 && !p.bot) {
    p.shield = 0; p.ghost = 1.1;
    ev(p, 'shieldBreak', { x: p.x, y: p.y + 1, z: p.z });
    return false;
  }
  kill(p, p.y < -0.3 ? 'fall' : 'crash');
  return true;
}

function startJet(p, track) {
  p.jet = 5.5; p.jetLand = false; p.slide = 0; p.grounded = false; p.zip = null;
  // a private trail of sky coins
  let lane = p.lane;
  const sp = speedAt(p.z) * 1.1;
  const rnd = mulberry32((p.z * 1000) | 0);
  for (let t = 0.9; t < 5.2; t += 0.12) {
    if (rnd() < 0.08) lane = Math.max(-1, Math.min(1, lane + (rnd() < 0.5 ? -1 : 1)));
    const c = { id: track.nextId++, x: lane * LANE_W, y: 8.6 + 0.35 * Math.sin(t * 3), z: p.z + sp * t, owner: p.id };
    track.insert('coins', c, c.z, c.z);
    const ch = track.chunks.find(k => c.z >= k.z0 && c.z < k.z1) || track.chunks[track.chunks.length - 1];
    if (ch) ch.coins.push(c);
  }
}

export function stepPlayer(p, track, inp, dt = DT) {
  if (p.dead) {
    p.deathT += dt;
    if (p.deathType === 'fall') { p.vy -= G * dt; p.y += p.vy * dt; p.z += p.speed * 0.35 * dt; p.speed *= 0.99; }
    else {
      p.vy -= G * dt; p.y += p.vy * dt;
      const floor = track.support(p.x, p.z, p.y + 0.5 + Math.max(0, -p.vy * dt));
      if (p.y < floor) { p.y = floor; p.vy = 0; }
      p.z -= Math.max(0, 2.5 - p.deathT * 4) * dt;
    }
    return;
  }
  p.t += dt;
  // ── input
  if (inp) {
    if (inp.left && p.lane > -1) { p.prevLane = p.lane; p.lane--; ev(p, 'lane', { dir: -1 }); }
    if (inp.right && p.lane < 1) { p.prevLane = p.lane; p.lane++; ev(p, 'lane', { dir: 1 }); }
    if (inp.left && p.lane === -1 && p.x < -LANE_W + 0.01 && !inp.right) ev(p, 'bump', {});
    if (inp.jump) p.jumpBuf = BUFFER;
    if (inp.slide) p.slideBuf = BUFFER;
  }
  p.jumpBuf = Math.max(0, p.jumpBuf - dt);
  p.slideBuf = Math.max(0, p.slideBuf - dt);
  p.coyote = Math.max(0, p.coyote - dt);
  p.stumbleT = Math.max(0, p.stumbleT - dt);
  p.ghost = Math.max(0, p.ghost - dt);
  p.chase = Math.max(0, p.chase - dt);
  p.magnet = Math.max(0, p.magnet - dt);
  p.dbl = Math.max(0, p.dbl - dt);
  p.speedMul += (1 - p.speedMul) * Math.min(1, dt * 1.1);
  p.speed = (p.fixedSpeed || speedAt(p.z)) * p.speedMul;
  p.xHist[p.xHistI] = p.x; p.xHistI = (p.xHistI + 1) % p.xHist.length;

  const prevY = p.y; p.prevX = p.x; p.prevZ = p.z;
  const tx = p.lane * LANE_W;
  const laneSpeed = 11.5 + p.speed * 0.28;
  const dx = tx - p.x;
  p.x += Math.sign(dx) * Math.min(Math.abs(dx), laneSpeed * dt);
  p.z += p.speed * dt;
  if (!p.bot) {
    p.score += p.speed * dt * (p.dbl > 0 ? 2 : 1);
    p.stats.cleanRun += p.speed * dt;
  }

  // ── zip-line ride
  if (p.zip) {
    const zp = p.zip;
    const k = Math.min(1, (p.z - zp.z0) / (zp.z1 - zp.z0));
    p.x += (zp.x - p.x) * Math.min(1, dt * 8); p.lane = 0;
    const target = zp.y - 2.35 - 0.5 * Math.sin(Math.PI * k);
    p.y += (target - p.y) * Math.min(1, dt * 10); p.vy = 0;
    if (p.z >= zp.z1 - 1.5) { p.zip = null; p.grounded = false; p.vy = 3; p.jumps = 1; ev(p, 'zipEnd', {}); }
    if (!p.bot) pickups(p, track);
    return;
  }
  // ── jetpack flight
  if (p.jet > 0) {
    p.jet -= dt;
    p.vy = (9 - p.y) * 3.5; p.y += p.vy * dt; p.grounded = false; p.jumps = 2; p.slide = 0;
    if (p.jet <= 0) { p.jet = 0; p.jetLand = true; p.vy = 0; ev(p, 'jetEnd', {}); }
    if (!p.bot) pickups(p, track);
    return;
  }

  // ── jump / slide / fast-fall
  if (p.jumpBuf > 0) {
    if (p.grounded || p.coyote > 0) {
      p.vy = JUMP_V; p.grounded = false; p.coyote = 0; p.jumps = 1; p.jumpBuf = 0; p.slide = 0; p.fastFall = false;
      if (!p.bot) p.stats.jumps++; ev(p, 'jump', {});
    } else if (p.jumps < 2 && !p.jetLand) {
      p.vy = DJUMP_V; p.jumps = 2; p.jumpBuf = 0; p.fastFall = false; p.slideOnLand = false;
      if (!p.bot) p.stats.djumps++; ev(p, 'djump', {});
    }
  }
  if (p.slideBuf > 0) {
    if (p.grounded) {
      if (p.slide <= 0) { if (!p.bot) p.stats.slides++; p.slideStartT = p.t; ev(p, 'slide', {}); }
      p.slide = SLIDE_TIME; p.slideBuf = 0;
    } else if (!p.fastFall && !p.jetLand) {
      p.fastFall = true; p.vy = Math.min(p.vy, FAST_FALL_V); p.slideBuf = 0; p.slideOnLand = true; ev(p, 'fastfall', {});
    }
  }
  if (p.slide > 0) {
    p.slide -= dt;
    if (p.slide <= 0) {
      // keep sliding while something overhead would hit a standing player
      if (overheadBlocked(p, track)) p.slide = 0.05; else p.slide = 0;
    }
  }

  // ── vertical motion & ground
  if (!p.grounded) {
    p.vy -= G * dt;
    if (p.fastFall) p.vy = Math.min(p.vy, FAST_FALL_V);
    if (p.jetLand) {
      p.vy = Math.max(p.vy, -9);
      const below = track.support(p.x, p.z, p.y + 0.05);
      if (below < -1 && p.y < 3) p.vy = Math.max(p.vy, 0); // glide over gaps
    }
    p.y += p.vy * dt;
    p.airT += dt;
    if (p.vy <= 0) {
      const sup = track.support(p.x, p.z, prevY + 0.02);
      if (p.y <= sup) {
        p.lastLandV = -p.vy;
        p.y = sup; p.vy = 0; p.grounded = true; p.jumps = 0; p.fastFall = false;
        if (p.jetLand) { p.jetLand = false; p.ghost = Math.max(p.ghost, 0.7); }
        ev(p, 'land', { v: p.lastLandV, x: p.x, y: p.y, z: p.z, air: p.airT });
        p.airT = 0;
        if (p.slideOnLand) { p.slideOnLand = false; if (p.slide <= 0) { if (!p.bot) p.stats.slides++; p.slideStartT = p.t; ev(p, 'slide', {}); } p.slide = SLIDE_TIME; }
      }
    }
  } else {
    const sup = track.support(p.x, p.z, p.y + 0.5);
    if (sup >= p.y - 0.3) p.y = sup;
    else { p.grounded = false; p.coyote = COYOTE; p.vy = 0; p.airT = 0; p.jumps = 0; }
  }

  // ── obstacle collisions
  if (!p.jetLand) collide(p, track);
  if (p.dead) return;
  if (p.y < -2.2) { kill(p, 'fall'); return; }

  // ── zip attach
  const q = track.query(p.z - 2, p.z + 2);
  for (const zp of q.zips) {
    if (p.prevZ < zp.z0 && p.z >= zp.z0 && p.y > -1.2) {
      p.zip = zp; p.slide = 0; p.grounded = false; p.fastFall = false; p.jet = 0; p.jetLand = false;
      if (!p.bot) { p.stats.zips++; ev(p, 'zipStart', {}); }
      return;
    }
  }
  if (!p.bot) { pickups(p, track); passing(p, track); }
}

function overheadBlocked(p, track) {
  const q = track.query(p.z - 1, p.z + 1);
  for (const b of q.boxes) {
    if (!b.overhead) continue;
    if (Math.abs(p.x - b.cx) < HW + b.hw && p.z + ZONE > b.z0 && p.z - ZONE < b.z1 + p.speed * 0.06 && p.y + H_STAND > b.y0) return true;
  }
  return false;
}

function collide(p, track) {
  const h = p.slide > 0 ? H_SLIDE : H_STAND;
  const q = track.query(p.z - 3, p.z + 3);
  for (const b of q.boxes) {
    if (Math.abs(p.x - b.cx) >= HW + b.hw) continue;
    if (!(p.z + ZONE > b.z0 && p.z - ZONE < b.z1)) continue;
    if (!(p.y < b.y1 - 0.03 && p.y + h > b.y0)) continue;
    const wasZ = p.prevZ + ZONE > b.z0;
    const wasX = Math.abs(p.prevX - b.cx) < HW + b.hw;
    if (!wasZ || wasX) {
      // frontal (or overlapping from above/below)
      if (b.landable && p.y >= b.y1 - (b.kind === 'roof' ? 0.35 : 0.5)) { p.y = b.y1; p.vy = 0; p.grounded = true; p.jumps = 0; p.fastFall = false; continue; }
      if (b.trip) {
        if (p.ghost > 0) continue;
        if (p.bot) { kill(p, 'stumble'); return; }
        if (!p.tripped.has(b.id)) { p.tripped.add(b.id); stumble(p, b); }
        if (p.dead) return;
        continue;
      }
      if (crash(p, b)) return;
    } else {
      // side hit
      if (p.ghost > 0) continue;
      if (p.bot) { kill(p, 'stumble'); return; }
      if (b.trip && p.tripped.has(b.id)) continue;
      if (b.trip) p.tripped.add(b.id);
      const back = p.prevLane;
      p.x = p.prevX; p.lane = (p.lane === back) ? Math.round(p.prevX / LANE_W) : back;
      stumble(p, b);
      if (p.dead) return;
    }
  }
  // ramps: side hits on the tall part
  for (const r of q.ramps) {
    if (Math.abs(p.x - r.cx) >= HW + r.hw || p.z < r.z0 || p.z > r.z1) continue;
    const ry = r.y0 + (r.y1 - r.y0) * (p.z - r.z0) / (r.z1 - r.z0);
    if (p.y < ry - 0.9 && Math.abs(p.prevX - r.cx) >= HW + r.hw && p.ghost <= 0) {
      p.x = p.prevX; p.lane = p.prevLane; stumble(p, r); if (p.dead) return;
    } else if (p.y < ry && p.y > ry - 0.9) { p.y = ry; if (!p.grounded) { p.grounded = true; p.vy = 0; p.jumps = 0; } }
  }
}

function pickups(p, track) {
  const q = track.query(p.z - 8, p.z + 9);
  const cy = p.y + 0.9;
  const mag = p.magnet > 0;
  for (const c of q.coins) {
    if (c.owner && c.owner !== p.id) continue;
    if (p.collected.has(c.id)) continue;
    const dx = c.x - p.x, dy = c.y - cy, dz = c.z - p.z;
    const hit = Math.abs(dx) < 0.95 && Math.abs(dy) < 1.15 && Math.abs(dz) < 1.0;
    const pull = mag && dz > -2 && dz < 9 && Math.abs(dx) < 5.5 && Math.abs(dy) < 6;
    if (hit || pull) {
      p.collected.add(c.id);
      p.coins++; p.stats.coins++;
      p.score += 10 * (p.dbl > 0 ? 2 : 1);
      ev(p, 'coin', { x: c.x, y: c.y, z: c.z, pulled: !hit });
    }
  }
  for (const k of q.picks) {
    if (p.collected.has(k.id)) continue;
    if (Math.abs(k.x - p.x) < 1.1 && Math.abs(k.y - cy) < 1.4 && Math.abs(k.z - p.z) < 1.2) {
      p.collected.add(k.id);
      p.stats.powers++;
      if (k.type === 'magnet') p.magnet = 10;
      else if (k.type === 'shield') p.shield = 1;
      else if (k.type === 'double') p.dbl = 12;
      else if (k.type === 'jet' && !p.zip) startJet(p, track);
      ev(p, 'power', { kind: k.type, x: k.x, y: k.y, z: k.z });
    }
  }
}

function passing(p, track) {
  const q = track.q; // reuse latest query window around player (pickups query)
  const xAgo = p.xHist[(p.xHistI + p.xHist.length - 36) % p.xHist.length];
  for (const b of q.boxes) {
    if (b.kind === 'roof' || b.kind === 'beam' || p.passed.has(b.id)) continue;
    if (b.z1 > p.z - ZONE) continue;
    p.passed.add(b.id);
    const over = Math.abs(p.x - b.cx) < HW + b.hw;
    let near = false;
    if (over) {
      if (b.overhead && p.slide > 0) { p.stats.slideUnders++; if (p.t - p.slideStartT < 0.28) near = true; }
      else if (p.y >= b.y1 - 0.05 && !p.grounded) {
        if (b.kind === 'ac' || b.kind === 'hurdle' || b.kind === 'pipe') { p.stats.jumpOvers++; if (p.y - b.y1 < 0.45) near = true; }
      }
    } else if (b.crash && Math.abs(xAgo - b.cx) < HW + b.hw && p.y < b.y1 && p.y + H_STAND > b.y0 && b.z1 - b.z0 < 4) {
      near = true;
    }
    if (near) {
      p.stats.near++;
      p.score += 50 * (p.dbl > 0 ? 2 : 1);
      ev(p, 'near', { x: p.x, y: p.y, z: p.z });
    }
  }
  if (p.passed.size > 400) { const keep = [...p.passed].slice(-200); p.passed = new Set(keep); }
  if (p.collected.size > 3000) { const keep = [...p.collected].slice(-1500); p.collected = new Set(keep); }
}
