// Glow Puck — hand-rolled air hockey physics.
// Pure JS (no three.js) so it can be unit-tested headlessly in Node.
//
// Coordinate frame: the table lies in the XY plane of this module
// (x = across the table, y = along its length). In the 3D scene y maps to z.
// Player 0 sits at +y and defends the goal at y = +hl; player 1 sits at -y.

export const T = {
  hw: 0.6,          // half width of the playing surface
  hl: 1.1,          // half length
  rc: 0.13,         // corner radius of the playing surface
  gh: 0.19,         // goal half width
  pr: 0.042,        // puck radius
  mr: 0.072,        // mallet radius
  centreGap: 0.036, // mallet centre may come this close to the centre line
  maxPuck: 9.5,     // puck speed cap (units/s)
  malletMax: 7.0,   // default mallet speed cap
  eWall: 0.9,       // restitution against rails
  eMallet: 0.9,     // restitution against mallets
  drag: 0.11,       // exponential air drag per second
};

const EPS = 1e-9;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function createWorld() {
  return {
    puck: { x: 0, y: 0, vx: 0, vy: 0 },
    mallets: [
      { x: 0, y: T.hl - 0.22, vx: 0, vy: 0 },
      { x: 0, y: -(T.hl - 0.22), vx: 0, vy: 0 },
    ],
  };
}

/** Clamp a mallet position to its own half (rounded corners included). */
export function clampMallet(side, x, y) {
  const r = T.mr;
  const xs = T.hw - r, ys = T.hl - r;
  x = clamp(x, -xs, xs);
  y = side === 0 ? clamp(y, T.centreGap, ys) : clamp(y, -ys, -T.centreGap);
  const cx = T.hw - T.rc, cy = T.hl - T.rc, cr = T.rc - r;
  if (Math.abs(x) > cx && Math.abs(y) > cy) {
    const sx = Math.sign(x), sy = Math.sign(y);
    const dx = x - sx * cx, dy = y - sy * cy;
    const d = Math.hypot(dx, dy);
    if (d > cr) { x = sx * cx + (dx / d) * cr; y = sy * cy + (dy / d) * cr; }
  }
  return { x, y };
}

/** Where the mallet ends up this step, moving toward a target at a capped speed. */
export function driveMallet(m, side, tx, ty, dt, maxSpeed) {
  const t = clampMallet(side, tx, ty);
  let dx = t.x - m.x, dy = t.y - m.y;
  const d = Math.hypot(dx, dy), maxD = maxSpeed * dt;
  if (d > maxD) { dx *= maxD / d; dy *= maxD / d; }
  return clampMallet(side, m.x + dx, m.y + dy);
}

// ---------------------------------------------------------------------------
// Continuous collision: earliest time of impact of the puck within tmax.
// Mallets move linearly: position at local time t = ms[i] + us[i] * t.

function findHit(p, ms, us, tmax) {
  const { hw, hl, rc, gh, pr, mr } = T;
  const xs = hw - pr, ys = hl - pr, cx = hw - rc, cy = hl - rc;
  let bt = tmax, best = null;
  const vx = p.vx, vy = p.vy;

  // Side rails (straight part only)
  if (vx > EPS) {
    const t = Math.max(0, (xs - p.x) / vx);
    if (t <= bt && Math.abs(p.y + vy * t) <= cy) { bt = t; best = { t, nx: -1, ny: 0, kind: 'wall' }; }
  } else if (vx < -EPS) {
    const t = Math.max(0, (-xs - p.x) / vx);
    if (t <= bt && Math.abs(p.y + vy * t) <= cy) { bt = t; best = { t, nx: 1, ny: 0, kind: 'wall' }; }
  }
  // End rails (straight part, outside the goal mouth)
  if (vy > EPS) {
    const t = Math.max(0, (ys - p.y) / vy);
    const X = Math.abs(p.x + vx * t);
    if (t <= bt && X <= cx && X >= gh) { bt = t; best = { t, nx: 0, ny: -1, kind: 'wall' }; }
  } else if (vy < -EPS) {
    const t = Math.max(0, (-ys - p.y) / vy);
    const X = Math.abs(p.x + vx * t);
    if (t <= bt && X <= cx && X >= gh) { bt = t; best = { t, nx: 0, ny: 1, kind: 'wall' }; }
  }

  const a = vx * vx + vy * vy;
  if (a > EPS) {
    // Rounded corners: the puck is inside the corner circle and exits through the arc.
    const R = rc - pr;
    for (let sx = -1; sx <= 1; sx += 2) for (let sy = -1; sy <= 1; sy += 2) {
      const ccx = sx * cx, ccy = sy * cy;
      const dx = p.x - ccx, dy = p.y - ccy;
      const b = 2 * (dx * vx + dy * vy), c = dx * dx + dy * dy - R * R;
      const disc = b * b - 4 * a * c;
      if (disc < 0) continue;
      const t = Math.max(0, (-b + Math.sqrt(disc)) / (2 * a));
      if (t > bt) continue;
      const X = p.x + vx * t, Y = p.y + vy * t;
      if (sx * X < cx - 1e-7 || sy * Y < cy - 1e-7) continue;
      let nx = -(X - ccx), ny = -(Y - ccy);
      const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      if (vx * nx + vy * ny >= 0) continue;
      bt = t; best = { t, nx, ny, kind: 'wall' };
    }
    // Goal posts (rail ends at the goal mouth) — point vs circle.
    for (let sx = -1; sx <= 1; sx += 2) for (let sy = -1; sy <= 1; sy += 2) {
      const dx = p.x - sx * gh, dy = p.y - sy * hl;
      const b = 2 * (dx * vx + dy * vy);
      if (b >= 0) continue;
      const c = dx * dx + dy * dy - pr * pr;
      let t;
      if (c < 0) t = 0;
      else {
        const disc = b * b - 4 * a * c;
        if (disc < 0) continue;
        t = (-b - Math.sqrt(disc)) / (2 * a);
      }
      if (t < 0 || t > bt) continue;
      let nx = dx + vx * t, ny = dy + vy * t;
      const nl = Math.hypot(nx, ny) || 1;
      bt = t; best = { t, nx: nx / nl, ny: ny / nl, kind: 'post' };
    }
  }

  // Mallets — swept circle vs moving circle (relative motion).
  const Rs = pr + mr;
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i], u = us[i];
    const dx = p.x - m.x, dy = p.y - m.y;
    const wx = vx - u.x, wy = vy - u.y;
    const b = 2 * (dx * wx + dy * wy);
    if (b >= 0) continue; // separating
    const c = dx * dx + dy * dy - Rs * Rs;
    let t;
    if (c <= 0) t = 0;
    else {
      const aw = wx * wx + wy * wy;
      const disc = b * b - 4 * aw * c;
      if (disc < 0) continue;
      t = (-b - Math.sqrt(disc)) / (2 * aw);
    }
    if (t < 0 || t > bt) continue;
    let nx = dx + wx * t, ny = dy + wy * t;
    const nl = Math.hypot(nx, ny) || 1;
    bt = t; best = { t, nx: nx / nl, ny: ny / nl, kind: 'mallet', idx: i };
  }
  return best;
}

function capSpeed(p) {
  const s = Math.hypot(p.vx, p.vy);
  if (s > T.maxPuck) { p.vx *= T.maxPuck / s; p.vy *= T.maxPuck / s; }
}

/** Move the puck through dt with continuous collision against everything. */
export function sweepPuck(p, m0, us, dt, events) {
  let tau = 0;
  const ms = m0.map((m) => ({ x: m.x, y: m.y }));
  for (let iter = 0; iter < 48 && tau < dt - 1e-12; iter++) {
    const rem = dt - tau;
    for (let i = 0; i < ms.length; i++) { ms[i].x = m0[i].x + us[i].x * tau; ms[i].y = m0[i].y + us[i].y * tau; }
    const hit = findHit(p, ms, us, rem);
    if (!hit) { p.x += p.vx * rem; p.y += p.vy * rem; tau = dt; break; }
    p.x += p.vx * hit.t; p.y += p.vy * hit.t; tau += hit.t;
    if (hit.kind === 'mallet') {
      const u = us[hit.idx];
      const vn = (p.vx - u.x) * hit.nx + (p.vy - u.y) * hit.ny;
      if (vn < 0) {
        p.vx -= (1 + T.eMallet) * vn * hit.nx; p.vy -= (1 + T.eMallet) * vn * hit.ny;
        capSpeed(p);
        if (events) events.push({ type: 'hit', who: hit.idx, speed: -vn, x: p.x, y: p.y, nx: hit.nx, ny: hit.ny });
      }
    } else {
      const vn = p.vx * hit.nx + p.vy * hit.ny;
      if (vn < 0) {
        p.vx -= (1 + T.eWall) * vn * hit.nx; p.vy -= (1 + T.eWall) * vn * hit.ny;
        if (events && -vn > 0.15) events.push({ type: 'wall', speed: -vn, x: p.x, y: p.y, nx: hit.nx, ny: hit.ny });
      }
    }
  }
  if (tau < dt - 1e-12) { // iteration budget exhausted (pinned puck) — finish the move; overlap fix follows
    const rem = dt - tau; p.x += p.vx * rem; p.y += p.vy * rem;
    if (Math.abs(p.y) <= T.hl) confinePuck(p);
  }
}

/** Positional safety net: keep the puck inside the rails / out of the posts. */
export function confinePuck(p) {
  const { hw, hl, rc, gh, pr } = T;
  const xs = hw - pr, ys = hl - pr, cx = hw - rc, cy = hl - rc, R = rc - pr;
  const inMouth = Math.abs(p.x) < gh;
  if (Math.abs(p.y) <= hl + pr) {
    if (p.x > xs) { p.x = xs; if (p.vx > 0) p.vx = -p.vx * T.eWall; }
    if (p.x < -xs) { p.x = -xs; if (p.vx < 0) p.vx = -p.vx * T.eWall; }
  }
  if (!inMouth) {
    if (p.y > ys) { p.y = ys; if (p.vy > 0) p.vy = -p.vy * T.eWall; }
    if (p.y < -ys) { p.y = -ys; if (p.vy < 0) p.vy = -p.vy * T.eWall; }
  }
  if (Math.abs(p.x) > cx && Math.abs(p.y) > cy) {
    const sx = Math.sign(p.x), sy = Math.sign(p.y);
    const dx = p.x - sx * cx, dy = p.y - sy * cy, d = Math.hypot(dx, dy);
    if (d > R) {
      const nx = -dx / d, ny = -dy / d;
      p.x = sx * cx - nx * R; p.y = sy * cy - ny * R;
      const vn = p.vx * nx + p.vy * ny;
      if (vn < 0) { p.vx -= (1 + T.eWall) * vn * nx; p.vy -= (1 + T.eWall) * vn * ny; }
    }
  }
  for (let sx = -1; sx <= 1; sx += 2) for (let sy = -1; sy <= 1; sy += 2) {
    const dx = p.x - sx * gh, dy = p.y - sy * hl, d = Math.hypot(dx, dy);
    if (d < pr && d > 1e-9) { p.x = sx * gh + (dx / d) * pr; p.y = sy * hl + (dy / d) * pr; }
  }
}

/** Separate puck and mallets after the mallets have moved (handles pinning in corners). */
export function resolveOverlaps(w) {
  const p = w.puck, Rs = T.pr + T.mr, M = w.mallets;
  const overl = (m) => Math.hypot(p.x - m.x, p.y - m.y) < Rs - 1e-7;
  for (let pass = 0; pass < 3; pass++) {
    let any = false;
    for (let i = 0; i < M.length; i++) {
      const m = M[i];
      let dx = p.x - m.x, dy = p.y - m.y, d = Math.hypot(dx, dy);
      if (d >= Rs - 1e-7) continue;
      any = true;
      if (d < 1e-9) { dx = 0; dy = i === 0 ? -1 : 1; d = 1; }
      let nx = dx / d, ny = dy / d;
      p.x = m.x + nx * (Rs + 1e-5); p.y = m.y + ny * (Rs + 1e-5);
      // give the puck at least the mallet's normal speed so it squirts out instead of sticking
      const un = m.vx * nx + m.vy * ny, vn = p.vx * nx + p.vy * ny;
      if (un > vn) { p.vx += (un - vn) * nx; p.vy += (un - vn) * ny; }
      confinePuck(p);
      const other = M[1 - i];
      if (overl(m) || (other && overl(other))) {
        // Pinned against a rail or the other mallet: this mallet gives way instead.
        dx = p.x - m.x; dy = p.y - m.y; d = Math.hypot(dx, dy);
        if (d < 1e-9) { dx = 0; dy = i === 0 ? -1 : 1; d = 1; }
        nx = dx / d; ny = dy / d;
        const c = clampMallet(i, p.x - nx * (Rs + 1e-4), p.y - ny * (Rs + 1e-4));
        m.x = c.x; m.y = c.y;
      }
    }
    if (!any) break;
  }
  capSpeed(p);
}

/**
 * Advance the world by dt.
 * targets: [{x,y},{x,y}] desired mallet positions; speeds: per-mallet speed caps.
 * frozen: puck held in place (serve countdown); mallets still move but cannot overlap it.
 */
export function step(w, targets, speeds, dt, events, frozen = false) {
  const M = w.mallets;
  const m0 = [], us = [];
  for (let i = 0; i < M.length; i++) {
    const m = M[i];
    const n = driveMallet(m, i, targets[i].x, targets[i].y, dt, speeds[i]);
    m0.push({ x: m.x, y: m.y });
    us.push({ x: (n.x - m.x) / dt, y: (n.y - m.y) / dt });
    m.vx = us[i].x; m.vy = us[i].y;
    m._nx = n.x; m._ny = n.y;
  }
  const p = w.puck;
  if (!frozen) {
    sweepPuck(p, m0, us, dt, events);
    const k = Math.exp(-T.drag * dt);
    p.vx *= k; p.vy *= k;
    // a puck resting on the goal lip tips in
    if (Math.abs(p.x) < T.gh && Math.abs(p.y) > T.hl - T.pr) p.vy += Math.sign(p.y) * 2.5 * dt;
  }
  for (let i = 0; i < M.length; i++) { M[i].x = M[i]._nx; M[i].y = M[i]._ny; }
  if (frozen) {
    const pv = { vx: p.vx, vy: p.vy };
    // mallets give way around a held puck
    const Rs = T.pr + T.mr;
    for (let i = 0; i < M.length; i++) {
      const m = M[i];
      let dx = m.x - p.x, dy = m.y - p.y, d = Math.hypot(dx, dy);
      if (d < Rs) {
        if (d < 1e-9) { dx = 0; dy = i === 0 ? 1 : -1; d = 1; }
        const c = clampMallet(i, p.x + (dx / d) * Rs, p.y + (dy / d) * Rs);
        m.x = c.x; m.y = c.y;
      }
    }
    p.vx = pv.vx; p.vy = pv.vy;
  } else {
    resolveOverlaps(w);
    if (Math.abs(p.y) <= T.hl) confinePuck(p);
  }
}

/** 1 if puck is in player 0's goal (player 1 scores), 0 for the other, -1 otherwise. */
export function goalScorer(p) {
  if (p.y > T.hl + T.pr * 0.5) return 1;
  if (p.y < -(T.hl + T.pr * 0.5)) return 0;
  return -1;
}
