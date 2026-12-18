// Corner Pocket — deterministic 2D pool physics on the table plane.
//
// Coordinates: metres, x along the table length, y across, z up (right-handed).
// The simulation uses only + - * / and Math.sqrt (all IEEE-exact), never trig or
// Math.hypot, so two browsers fed the same shot parameters produce bit-identical
// results. That is what online play relies on.
//
// Collisions are event-based inside each fixed step: we find the earliest time of
// impact (ball–ball, ball–cushion capsule, ball–pocket) inside the remaining step,
// advance everything to it, resolve, and repeat. Balls therefore never tunnel no
// matter how fast they move. Friction (sliding → rolling, rolling resistance, side
// spin decay) is integrated once per fixed step.

export const R = 0.028575;            // ball radius (57.15 mm balls)
export const L = 1.98, W = 0.99;      // playing surface between cushion noses (7 ft pub table)
export const HL = L / 2, HW = W / 2;
export const CUSHION_DEPTH = 0.05;    // nose → back of cushion
export const RAIL_W = 0.10;           // wooden rail width beyond the cushion
export const DT = 1 / 240;            // fixed physics step
export const HEAD_X = -HL + L / 4;    // head string (kitchen line)
export const FOOT_X = HL - L / 4;     // foot spot x

const G = 9.81;
const MU_SLIDE = 0.2;                 // ball–cloth sliding friction
const MU_ROLL = 0.0105;               // rolling resistance
const SPIN_DECEL = 9;                 // rad/s² decay of vertical-axis (side) spin
const E_BALL = 0.95;                  // ball–ball restitution
const MU_CUSHION = 0.18;              // cushion friction (english transfer)
const SLIDE_SNAP = 3.5 * MU_SLIDE * G * DT;
const ROLL_DV = MU_ROLL * G * DT;
const SPIN_DW = SPIN_DECEL * DT;
const K_SPIN = 5 / (2 * R);

// ---- pocket & cushion geometry (literal constants: no trig at module load) ----
const SQRT1_2 = 0.7071067811865476;
const CORNER_MOUTH = 0.118, SIDE_MOUTH = 0.132;
const CC = CORNER_MOUTH * SQRT1_2;    // nose points sit CC from the corner along each rail
const SS = SIDE_MOUTH / 2;
const CJ_X = 0.064, CJ_Y = CUSHION_DEPTH;   // corner jaw run (≈142° facing angle)
const SJ_X = 0.0125, SJ_Y = CUSHION_DEPTH;  // side jaw run (≈104° facing angle)

export const POCKETS = [];  // {x, y, r (capture), vr (visual hole radius), corner, sx, sy, mx, my (mouth centre)}
for (const sy of [-1, 1]) for (const sx of [-1, 1]) {
  POCKETS.push({ x: sx * (HL + 0.012), y: sy * (HW + 0.012), r: 0.062, vr: 0.07, corner: true, sx, sy,
    mx: sx * (HL - CC / 2), my: sy * (HW - CC / 2) });
}
for (const sy of [-1, 1]) {
  POCKETS.push({ x: 0, y: sy * (HW + 0.05), r: 0.058, vr: 0.066, corner: false, sx: 0, sy, mx: 0, my: sy * HW });
}
// order: 0 BL(-x,-y) 1 BR 2 TL(-x,+y) 3 TR 4 side -y 5 side +y
export const POCKET_NAMES = ['bottom-left corner', 'bottom-right corner', 'top-left corner',
  'top-right corner', 'bottom side', 'top side'];

// Cushion polylines (each rail: jaw → nose → jaw). Stored as points; segments derived.
export const RAILS = [];
for (const sy of [-1, 1]) {
  // long rails, split by the side pocket
  RAILS.push([[-HL + CC - CJ_X, sy * (HW + CJ_Y)], [-HL + CC, sy * HW], [-SS, sy * HW], [-SS + SJ_X, sy * (HW + SJ_Y)]]);
  RAILS.push([[SS - SJ_X, sy * (HW + SJ_Y)], [SS, sy * HW], [HL - CC, sy * HW], [HL - CC + CJ_X, sy * (HW + CJ_Y)]]);
}
for (const sx of [-1, 1]) {
  RAILS.push([[sx * (HL + CJ_Y), -HW + CC - CJ_X], [sx * HL, -HW + CC], [sx * HL, HW - CC], [sx * (HL + CJ_Y), HW - CC + CJ_X]]);
}

const SEGS = [];
const POINTS = [];
for (const rail of RAILS) {
  for (let i = 0; i < rail.length - 1; i++) {
    const [ax, ay] = rail[i], [bx, by] = rail[i + 1];
    const dx = bx - ax, dy = by - ay, len = Math.sqrt(dx * dx + dy * dy);
    SEGS.push({ ax, ay, ux: dx / len, uy: dy / len, nx: -dy / len, ny: dx / len, len });
  }
  for (const p of rail) POINTS.push({ x: p[0], y: p[1] });
}

// Pockets the solver also needs a back-stop for: anything that escapes the rails is swallowed.
const OUT_X = HL + 0.09, OUT_Y = HW + 0.09;
const EDGE_MARGIN_X = HL - R - 0.002, EDGE_MARGIN_Y = HW - R - 0.002;

// ---- balls --------------------------------------------------------------------
export function makeBall(id, x, y) {
  return { id, x, y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, on: true, pocket: -1, moving: false };
}

export function rackBalls(rand = Math.random) {
  // Standard 8-ball rack: 8 in the centre, a solid and a stripe in the back corners.
  const gap = 0.00012;
  const d = 2 * R + gap;
  const rowDx = d * 0.8660254037844386;
  const spots = [];
  for (let row = 0; row < 5; row++) {
    for (let k = 0; k <= row; k++) {
      spots.push([FOOT_X + row * rowDx, (k - row / 2) * d]);
    }
  }
  // index 4 is the centre of row 3 (rows: 1,2,3...) → spots[4]
  const solids = [1, 2, 3, 4, 5, 6, 7], stripes = [9, 10, 11, 12, 13, 14, 15];
  shuffle(solids, rand); shuffle(stripes, rand);
  const order = new Array(15);
  order[4] = 8;
  order[10] = solids.pop();      // back-left corner
  order[14] = stripes.pop();     // back-right corner
  const rest = solids.concat(stripes); shuffle(rest, rand);
  for (let i = 0; i < 15; i++) if (order[i] === undefined) order[i] = rest.pop();
  const balls = [makeBall(0, HEAD_X, 0)];
  for (let i = 0; i < 15; i++) {
    const jitter = (rand() - 0.5) * 0.00008;
    balls.push(makeBall(order[i], spots[i][0] + jitter, spots[i][1] + (rand() - 0.5) * 0.00008));
  }
  balls.sort((a, b) => a.id - b.id);
  return balls;
}

function shuffle(a, rand) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
}

// ---- world --------------------------------------------------------------------
export class World {
  constructor(balls) {
    this.balls = balls || rackBalls();
    this.time = 0;
    this.events = [];      // transient: consumed by the renderer (sounds, particles)
    this.resetLog();
  }

  resetLog() {
    this.log = { first: -1, railAfter: false, railBalls: [], pocketed: [], cueRails: 0, contacts: 0 };
  }

  clone() {
    const w = new World(this.balls.map(b => ({ ...b })));
    w.time = this.time;
    w.log = { ...this.log, railBalls: this.log.railBalls.slice(), pocketed: this.log.pocketed.slice() };
    w.quiet = true;
    return w;
  }

  ball(id) { return this.balls[id]; }

  serialize() {
    return this.balls.map(b => [b.x, b.y, b.on ? 1 : 0, b.pocket]);
  }

  load(data) {
    data.forEach((d, i) => {
      const b = this.balls[i];
      b.x = d[0]; b.y = d[1]; b.on = !!d[2]; b.pocket = d[3];
      b.vx = b.vy = b.wx = b.wy = b.wz = 0; b.moving = false;
    });
  }

  hash() {
    // FNV-1a over the raw float64 bits of every ball position.
    const buf = new DataView(new ArrayBuffer(8));
    let h = 0x811c9dc5;
    for (const b of this.balls) {
      for (const v of [b.on ? b.x : 99, b.on ? b.y : b.pocket]) {
        buf.setFloat64(0, v);
        for (let i = 0; i < 8; i++) { h ^= buf.getUint8(i); h = Math.imul(h, 0x01000193) >>> 0; }
      }
    }
    return h.toString(16);
  }

  isMoving() {
    for (const b of this.balls) if (b.on && b.moving) return true;
    return false;
  }

  // Strike the cue ball. dir must be a unit vector (dx, dy); speed in m/s;
  // side ∈ [-1,1] (right english positive), vert ∈ [-1,1] (top positive).
  // Offsets are scaled to at most half a ball radius from centre.
  strike(dx, dy, speed, side = 0, vert = 0) {
    const n = Math.sqrt(dx * dx + dy * dy);
    dx /= n; dy /= n;
    const c = this.balls[0];
    const a = side * 0.5, b = vert * 0.5;
    c.vx = dx * speed; c.vy = dy * speed;
    const k = K_SPIN * speed;     // 5V/(2R) per unit offset fraction
    c.wx = -dy * k * b;
    c.wy = dx * k * b;
    c.wz = k * a;
    c.moving = true;
    this.resetLog();
  }

  step() {
    let remaining = DT;
    let guard = 0;
    while (remaining > 0) {
      const ev = this.findEvent(remaining);
      if (!ev || guard++ > 400) { this.advance(remaining); break; }
      this.advance(ev.t);
      remaining -= ev.t;
      this.resolve(ev);
    }
    this.applyFriction();
    this.time += DT;
  }

  advance(t) {
    if (t <= 0) return;
    for (const b of this.balls) {
      if (!b.on || !b.moving) continue;
      b.x += b.vx * t; b.y += b.vy * t;
    }
  }

  findEvent(tmax) {
    let best = null, bt = tmax;
    const balls = this.balls;
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (!a.on) continue;
      // ball–ball
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        if (!b.on || (!a.moving && !b.moving)) continue;
        const px = b.x - a.x, py = b.y - a.y;
        const vx = b.vx - a.vx, vy = b.vy - a.vy;
        const bb = px * vx + py * vy;
        if (bb >= 0) continue;                       // separating
        const c = px * px + py * py - 4 * R * R;
        const aa = vx * vx + vy * vy;
        let t;
        if (c <= 0) t = 0;
        else {
          const disc = bb * bb - aa * c;
          if (disc < 0) continue;
          t = (-bb - Math.sqrt(disc)) / aa;
        }
        if (t < bt) { bt = t; best = { k: 0, a: i, b: j, t }; }
      }
      if (!a.moving) continue;
      const spd2 = a.vx * a.vx + a.vy * a.vy;
      if (spd2 === 0) continue;
      const reach = Math.sqrt(spd2) * bt + 0.003;
      const ax = a.x < 0 ? -a.x : a.x, ay = a.y < 0 ? -a.y : a.y;
      if (ax + reach < EDGE_MARGIN_X && ay + reach < EDGE_MARGIN_Y) continue;  // far from every rail
      // pockets
      for (let p = 0; p < POCKETS.length; p++) {
        const P = POCKETS[p];
        const px = a.x - P.x, py = a.y - P.y;
        const c = px * px + py * py - P.r * P.r;
        let t;
        if (c <= 0) t = 0;
        else {
          const bb = px * a.vx + py * a.vy;
          if (bb >= 0) continue;
          const disc = bb * bb - spd2 * c;
          if (disc < 0) continue;
          t = (-bb - Math.sqrt(disc)) / spd2;
        }
        if (t < bt) { bt = t; best = { k: 2, a: i, p, t }; }
      }
      // cushions: capsule line parts
      for (let s = 0; s < SEGS.length; s++) {
        const S = SEGS[s];
        const px = a.x - S.ax, py = a.y - S.ay;
        const d0 = px * S.nx + py * S.ny;
        const dv = a.vx * S.nx + a.vy * S.ny;
        const side = d0 >= 0 ? 1 : -1;
        const ad = d0 * side, av = dv * side;
        if (av >= 0) continue;
        if (ad > R + 0.5) continue;
        let t = (ad - R) / -av;
        if (t < 0) { if (ad < R * 0.25) continue; t = 0; }
        if (t >= bt) continue;
        const proj = (px + a.vx * t) * S.ux + (py + a.vy * t) * S.uy;
        if (proj < 0 || proj > S.len) continue;
        bt = t; best = { k: 1, a: i, nx: S.nx * side, ny: S.ny * side, t };
      }
      // cushion knuckles / jaw ends
      for (let q = 0; q < POINTS.length; q++) {
        const Q = POINTS[q];
        const px = a.x - Q.x, py = a.y - Q.y;
        const bb = px * a.vx + py * a.vy;
        if (bb >= 0) continue;
        const c = px * px + py * py - R * R;
        let t;
        if (c <= 0) t = 0;
        else {
          const disc = bb * bb - spd2 * c;
          if (disc < 0) continue;
          t = (-bb - Math.sqrt(disc)) / spd2;
        }
        if (t < bt) {
          const ex = px + a.vx * t, ey = py + a.vy * t;
          const el = Math.sqrt(ex * ex + ey * ey) || 1;
          bt = t; best = { k: 1, a: i, nx: ex / el, ny: ey / el, t };
        }
      }
    }
    return best;
  }

  resolve(ev) {
    const balls = this.balls, log = this.log;
    if (ev.k === 0) {
      const a = balls[ev.a], b = balls[ev.b];
      let nx = b.x - a.x, ny = b.y - a.y;
      const d = Math.sqrt(nx * nx + ny * ny) || 1;
      nx /= d; ny /= d;
      const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (rel <= 0) return;
      const j = rel * (1 + E_BALL) / 2;
      a.vx -= j * nx; a.vy -= j * ny;
      b.vx += j * nx; b.vy += j * ny;
      a.moving = b.moving = true;
      // gently separate any numerical overlap
      if (d < 2 * R) {
        const push = (2 * R - d) / 2;
        a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
      }
      if (log.first === -1) {
        if (a.id === 0) log.first = b.id; else if (b.id === 0) log.first = a.id;
      }
      log.contacts++;
      if (!this.quiet) this.events.push({ type: 'ball', a: a.id, b: b.id, speed: rel, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    } else if (ev.k === 1) {
      const b = balls[ev.a];
      const nx = ev.nx, ny = ev.ny;
      const vn = b.vx * nx + b.vy * ny;
      if (vn >= 0) return;
      let e = 0.9 + 0.035 * vn; if (e < 0.62) e = 0.62;
      const jn = -(1 + e) * vn;
      const tx = -ny, ty = nx;
      const vt = b.vx * tx + b.vy * ty;
      const s = vt - R * b.wz;
      let jt = -s / 3.5;
      const lim = MU_CUSHION * jn;
      if (jt > lim) jt = lim; else if (jt < -lim) jt = -lim;
      b.vx += jn * nx + jt * tx; b.vy += jn * ny + jt * ty;
      b.wz -= K_SPIN * jt;
      // Top/back spin: reflect the rolling-equivalent velocity (R·wy, −R·wx) off the
      // cushion with a soft restitution — the nose sits above centre and grips the ball.
      const rx = R * b.wy, ry = -R * b.wx;
      const rn = rx * nx + ry * ny, rt = rx * tx + ry * ty;
      const rn2 = rn < 0 ? -0.55 * rn : rn * 0.3;
      const nrx = rn2 * nx + rt * 0.8 * tx, nry = rn2 * ny + rt * 0.8 * ty;
      b.wy = nrx / R; b.wx = -nry / R;
      b.moving = true;
      if (log.first !== -1) log.railAfter = true;
      if (b.id === 0) log.cueRails++;
      else if (log.railBalls.indexOf(b.id) < 0) log.railBalls.push(b.id);
      if (!this.quiet) this.events.push({ type: 'cushion', a: b.id, speed: -vn, x: b.x, y: b.y });
    } else {
      this.pocketBall(balls[ev.a], ev.p);
    }
  }

  pocketBall(b, p) {
    b.on = false; b.pocket = p; b.moving = false;
    const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    if (!this.quiet) this.events.push({ type: 'pocket', a: b.id, pocket: p, speed, vx: b.vx, vy: b.vy });
    b.vx = b.vy = b.wx = b.wy = b.wz = 0;
    this.log.pocketed.push({ id: b.id, pocket: p });
  }

  applyFriction() {
    for (const b of this.balls) {
      if (!b.on || !b.moving) continue;
      // contact-point slip velocity u = v + w × (−R ẑ)
      const ux = b.vx - R * b.wy, uy = b.vy + R * b.wx;
      const un = Math.sqrt(ux * ux + uy * uy);
      if (un > SLIDE_SNAP) {
        const fx = -MU_SLIDE * G * ux / un * DT, fy = -MU_SLIDE * G * uy / un * DT;
        b.vx += fx; b.vy += fy;
        b.wx += K_SPIN * fy; b.wy -= K_SPIN * fx;
      } else {
        // finish the slide exactly: friction changes v by −u·(2/7) when u reaches 0
        b.vx -= ux / 3.5; b.vy -= uy / 3.5;
        const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
        if (sp <= ROLL_DV) { b.vx = 0; b.vy = 0; }
        else { const k = (sp - ROLL_DV) / sp; b.vx *= k; b.vy *= k; }
        b.wx = -b.vy / R; b.wy = b.vx / R;
      }
      if (b.wz > SPIN_DW) b.wz -= SPIN_DW; else if (b.wz < -SPIN_DW) b.wz += SPIN_DW; else b.wz = 0;
      if (b.vx === 0 && b.vy === 0 && b.wx === 0 && b.wy === 0 && b.wz === 0) b.moving = false;
      // safety net: anything that leaves the bed is swallowed by the nearest pocket
      if (b.x > OUT_X || b.x < -OUT_X || b.y > OUT_Y || b.y < -OUT_Y) {
        let bp = 0, bd = Infinity;
        for (let p = 0; p < POCKETS.length; p++) {
          const dx = b.x - POCKETS[p].x, dy = b.y - POCKETS[p].y, d = dx * dx + dy * dy;
          if (d < bd) { bd = d; bp = p; }
        }
        this.pocketBall(b, bp);
      }
    }
  }

  // Run until everything stops (used by the AI and tests). Returns steps taken.
  runToRest(maxSteps = 240 * 45) {
    let n = 0;
    while (this.isMoving() && n < maxSteps) { this.step(); n++; }
    if (n >= maxSteps) for (const b of this.balls) { b.vx = b.vy = b.wx = b.wy = b.wz = 0; b.moving = false; }
    return n;
  }

  // ---- placement helpers ----
  canPlace(x, y, kitchen, ignoreId = 0) {
    if (x < -HL + R || x > HL - R || y < -HW + R || y > HW - R) return false;
    if (kitchen && x > HEAD_X) return false;
    for (const b of this.balls) {
      if (!b.on || b.id === ignoreId) continue;
      const dx = b.x - x, dy = b.y - y;
      if (dx * dx + dy * dy < (2 * R + 0.0006) * (2 * R + 0.0006)) return false;
    }
    for (const P of POCKETS) {
      const dx = P.x - x, dy = P.y - y;
      if (dx * dx + dy * dy < (P.r + R) * (P.r + R)) return false;
    }
    return true;
  }

  placeCue(x, y) {
    const c = this.balls[0];
    c.x = x; c.y = y; c.on = true; c.pocket = -1;
    c.vx = c.vy = c.wx = c.wy = c.wz = 0; c.moving = false;
  }

  respot(id) {
    const b = this.balls[id];
    let x = FOOT_X;
    while (!this.canPlace(x, 0, false, id) && x < HL - R) x += 0.002;
    b.x = x; b.y = 0; b.on = true; b.pocket = -1;
    b.vx = b.vy = b.wx = b.wy = b.wz = 0; b.moving = false;
    this.log.pocketed = this.log.pocketed.filter(e => e.id !== id);
  }
}

// ---- aiming helper: first thing the cue ball would touch along a straight line ----
export function castCue(world, x, y, dx, dy, maxLen = 4) {
  let best = { t: maxLen, kind: 'none' };
  for (const b of world.balls) {
    if (!b.on || b.id === 0) continue;
    const px = b.x - x, py = b.y - y;
    const proj = px * dx + py * dy;
    if (proj <= 0) continue;
    const perp2 = px * px + py * py - proj * proj;
    const rr = 4 * R * R;
    if (perp2 >= rr) continue;
    const t = proj - Math.sqrt(rr - perp2);
    if (t < best.t) best = { t, kind: 'ball', id: b.id };
  }
  for (const S of SEGS) {
    const px = x - S.ax, py = y - S.ay;
    const d0 = px * S.nx + py * S.ny, dv = dx * S.nx + dy * S.ny;
    const side = d0 >= 0 ? 1 : -1;
    if (dv * side >= 0) continue;
    const t = (d0 * side - R) / (-dv * side);
    if (t < 0 || t >= best.t) continue;
    const proj = (px + dx * t) * S.ux + (py + dy * t) * S.uy;
    if (proj < 0 || proj > S.len) continue;
    best = { t, kind: 'rail', nx: S.nx * side, ny: S.ny * side };
  }
  return best;
}

// Shortest distance from point (px,py) to segment (ax,ay)-(bx,by)
export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  const ex = ax + dx * t - px, ey = ay + dy * t - py;
  return Math.sqrt(ex * ex + ey * ey);
}
