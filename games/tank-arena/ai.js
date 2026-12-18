// Grid navigation helpers: A* pathfinding, line of sight and cover search.
import { T } from './maps.js';

const SQ2 = Math.SQRT2;

function freeFn(arena, big) {
  const free = (i, j) => !arena.cell(i, j);
  if (!big) return free;
  return (i, j) => {
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (!free(i + di, j + dj)) return false;
    return true;
  };
}

// A* over the tile grid with 8-way moves (no corner cutting). Returns world-space waypoints.
// If the goal is unreachable, returns the path to the closest reachable tile.
export function findPath(arena, sx, sz, tx, tz, big = false) {
  const W = arena.W, H = arena.H, N = W * H;
  const free = freeFn(arena, big);
  const s = arena.tileOf(sx, sz), t = arena.tileOf(tx, tz);
  const si = s.j * W + s.i, ti = t.j * W + t.i;
  const g = new Float32Array(N).fill(Infinity), f = new Float32Array(N).fill(Infinity);
  const parent = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const h = (i, j) => { const dx = Math.abs(i - t.i), dy = Math.abs(j - t.j); return (dx + dy) + (SQ2 - 2) * Math.min(dx, dy); };
  const open = [si];
  g[si] = 0; f[si] = h(s.i, s.j);
  let best = si, bestH = f[si];
  let guard = 0;
  while (open.length && guard++ < 4000) {
    let bi = 0;
    for (let k = 1; k < open.length; k++) if (f[open[k]] < f[open[bi]]) bi = k;
    const cur = open[bi]; open[bi] = open[open.length - 1]; open.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === ti) { best = cur; break; }
    const ci = cur % W, cj = (cur / W) | 0;
    const hh = h(ci, cj); if (hh < bestH) { bestH = hh; best = cur; }
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = ci + di, nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const n = nj * W + ni;
      if (closed[n] || !free(ni, nj)) continue;
      if (di && dj && (!free(ci + di, cj) || !free(ci, cj + dj))) continue;
      const ng = g[cur] + (di && dj ? SQ2 : 1);
      if (ng < g[n]) { g[n] = ng; f[n] = ng + h(ni, nj); parent[n] = cur; open.push(n); }
    }
  }
  const out = [];
  let c = best;
  while (c !== -1 && c !== si) { out.push(c); c = parent[c]; }
  out.reverse();
  // string-pull: drop waypoints that are directly visible from the previous kept one
  const pts = out.map(n => arena.toWorld(n % W, (n / W) | 0));
  return smooth(arena, sx, sz, pts, big ? 1.6 : 0.9);
}

function smooth(arena, sx, sz, pts, rad) {
  if (pts.length < 3) return pts;
  const res = [];
  let ax = sx, az = sz, k = 0;
  while (k < pts.length) {
    let far = k;
    for (let m = pts.length - 1; m > k; m--) if (clearWide(arena, ax, az, pts[m].x, pts[m].z, rad)) { far = m; break; }
    res.push(pts[far]); ax = pts[far].x; az = pts[far].z; k = far + 1;
  }
  return res;
}

// segment clear for a tank of radius rad (three parallel rays)
export function clearWide(arena, x0, z0, x1, z1, rad) {
  const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1;
  const px = -dz / L * rad, pz = dx / L * rad;
  return los(arena, x0, z0, x1, z1) && los(arena, x0 + px, z0 + pz, x1 + px, z1 + pz) && los(arena, x0 - px, z0 - pz, x1 - px, z1 - pz);
}

export function los(arena, x0, z0, x1, z1, step = 0.4) {
  const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz);
  const n = Math.ceil(L / step);
  for (let k = 1; k < n; k++) {
    const t = k / n;
    if (arena.solidAt(x0 + dx * t, z0 + dz * t)) return false;
  }
  return true;
}

// Pick a reachable tile near `self` that the threat cannot see.
export function findCover(arena, self, threat, big = false) {
  const free = freeFn(arena, big);
  const s = arena.tileOf(self.x, self.z);
  let best = null, bestScore = -Infinity;
  for (let dj = -7; dj <= 7; dj++) for (let di = -7; di <= 7; di++) {
    const i = s.i + di, j = s.j + dj;
    if (i < 1 || j < 1 || i >= arena.W - 1 || j >= arena.H - 1 || !free(i, j)) continue;
    const p = arena.toWorld(i, j);
    if (los(arena, threat.x, threat.z, p.x, p.z)) continue;
    const dThreat = Math.hypot(p.x - threat.x, p.z - threat.z), dSelf = Math.hypot(p.x - self.x, p.z - self.z);
    const score = Math.min(dThreat, 18) - dSelf * 0.6 + Math.random() * 1.5;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

export function randomFreeTile(arena, rnd = Math.random, filter = null) {
  for (let k = 0; k < 200; k++) {
    const i = 1 + Math.floor(rnd() * (arena.W - 2)), j = 1 + Math.floor(rnd() * (arena.H - 2));
    if (arena.cell(i, j)) continue;
    const p = arena.toWorld(i, j);
    if (!filter || filter(p)) return p;
  }
  return null;
}
export { T };
