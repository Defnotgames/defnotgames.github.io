// Glow Puck — AI opponent. Works in a canonical frame where the AI defends y = -hl.
import { T } from './physics.js';

export const AI_LEVELS = [
  null,
  { name: 'Rookie',      speed: 2.4, react: 0.30, bounces: 0, err: 0.15, aggro: 0.30, follow: 0.16, bank: 0.0,  hesitate: 0.35, intercept: false },
  { name: 'Hustler',     speed: 3.6, react: 0.19, bounces: 1, err: 0.08, aggro: 0.60, follow: 0.24, bank: 0.15, hesitate: 0.12, intercept: false },
  { name: 'Shark',       speed: 4.6, react: 0.13, bounces: 2, err: 0.055, aggro: 0.85, follow: 0.32, bank: 0.35, hesitate: 0.0,  intercept: true },
  { name: 'Glow Master', speed: 6.0, react: 0.10, bounces: 4, err: 0.04, aggro: 1.0, follow: 0.40, bank: 0.5,  hesitate: 0.0,  intercept: true },
];

const DEF_Y = -T.hl + 0.145; // close enough to the end rail that the puck cannot slip behind

/** Straight-line puck prediction with rail reflections until it reaches line y=yLine. */
export function predictCross(px, py, vx, vy, yLine, maxBounces) {
  const xs = T.hw - T.pr;
  let x = px, y = py, t = 0, bounces = 0;
  if (Math.abs(vy) < 1e-4) return null;
  for (let k = 0; k < 8; k++) {
    const ty = (yLine - y) / vy;
    if (ty < 0) return null;
    const xAt = x + vx * ty;
    if (Math.abs(xAt) <= xs) return { x: xAt, t: t + ty, bounces };
    if (bounces >= maxBounces) return { x: Math.max(-xs, Math.min(xs, xAt)), t: t + ty, bounces, naive: true };
    const wall = vx > 0 ? xs : -xs;
    const tw = (wall - x) / vx;
    x = wall; y += vy * tw; t += tw; vx = -vx * T.eWall; vy *= 1;
    bounces++;
  }
  return null;
}

export class AIController {
  constructor(level = 1, side = 1) {
    this.setLevel(level);
    this.side = side; // 1 = defends -y (normal), 0 = mirrored (used for testing)
    this.hist = [];
    this.time = 0;
    this.mode = 'home';
    this.aim = null;
    this.strikeT = 0;
    this.errX = 0;
    this.hesitateT = 0;
    this.lastVyPos = true;
    this.target = { x: 0, y: DEF_Y };
  }

  setLevel(l) { this.level = l; this.cfg = AI_LEVELS[l]; }

  /** Call every physics substep with the true world. Returns the mallet target in world coords. */
  update(world, dt) {
    const f = this.side === 1 ? 1 : -1; // flip y for side 0
    const p = world.puck, m = world.mallets[this.side];
    this.time += dt;
    this.hist.push({ t: this.time, x: p.x, y: p.y * f, vx: p.vx, vy: p.vy * f });
    while (this.hist.length > 2 && this.hist[1].t <= this.time - this.cfg.react) this.hist.shift();
    const o = this.hist[0];
    // high levels extrapolate their delayed view toward the present
    const lag = this.time - o.t;
    const comp = this.level >= 3 ? lag : 0;
    const P = { x: o.x + o.vx * comp, y: o.y + o.vy * comp, vx: o.vx, vy: o.vy };
    P.x = Math.max(-(T.hw - T.pr), Math.min(T.hw - T.pr, P.x));
    const M = { x: m.x, y: m.y * f };
    const t = this.think(P, M, dt);
    this.target = { x: t.x, y: t.y * f };
    return this.target;
  }

  think(P, M, dt) {
    const c = this.cfg;
    const Rs = T.pr + T.mr;
    const speed = Math.hypot(P.vx, P.vy);
    const inMine = P.y < 0;
    // new rally direction → re-roll aim error
    const towardMe = P.vy < -0.2;
    if (towardMe !== this.lastVyPos) {
      this.lastVyPos = towardMe;
      this.errX = (Math.random() * 2 - 1) * c.err;
      if (towardMe && Math.random() < c.hesitate) this.hesitateT = 0.12 + Math.random() * 0.25;
    }
    if (this.hesitateT > 0) { this.hesitateT -= dt; return this.target ? { x: this.target.x, y: this.target.y * (this.side === 1 ? 1 : -1) } : { x: 0, y: DEF_Y }; }

    // continue a strike in progress
    if (this.mode === 'strike') {
      this.strikeT -= dt;
      const dir = this.aimDir(P);
      if (this.strikeT <= 0 || !inMine || P.vy > 1.2 || P.y < M.y - 0.02) this.mode = 'home';
      else return { x: P.x + dir.x * c.follow, y: P.y + dir.y * c.follow };
    }

    // Puck has slipped between me and my goal: never push down onto it — get around the side first.
    if (inMine && P.y < M.y - 0.01 && P.vy > 0.3) {
      // it is coming back up off my end rail toward the underside of my mallet: step aside, don't knock it in
      const tt = Math.max(0, (M.y - P.y) / P.vy);
      const xAt = P.x + P.vx * tt;
      const away = Math.sign(M.x - xAt) || 1;
      this.mode = 'dodge';
      if (Math.abs(M.x - xAt) < Rs + 0.05) return { x: xAt + away * (Rs + 0.1), y: M.y + 0.04 };
      return { x: M.x, y: M.y + 0.03 };
    }
    if (inMine && P.y < M.y - 0.01 && speed < 3.5) {
      const jammed = P.y < -T.hl + T.pr + 0.035; // against my end rail: mallet can't get below it
      const dxm = M.x - P.x;
      let s = jammed ? -(Math.sign(P.x) || 1) : (Math.sign(dxm) || 1);
      if (!jammed && Math.abs(P.x + s * (Rs + 0.05)) > T.hw - T.mr) s = -s; // no room against the rail
      const clear = Math.abs(dxm) > Rs + 0.012 && Math.sign(dxm) === s;
      this.mode = 'recover';
      if (jammed && Math.abs(P.x) < T.gh + T.pr) {
        // sitting on my goal lip where I can't get beside it — touching it would knock it in: keep clear
        return { x: P.x + (Math.sign(M.x - P.x) || 1) * (Rs + 0.08), y: Math.max(M.y, P.y + Rs + 0.04) };
      }
      if (!clear) return { x: P.x + s * (Rs + 0.07), y: Math.max(M.y, P.y + Rs + 0.025) };
      if (jammed) return { x: P.x - s * 0.3, y: P.y + 0.015 }; // sweep it out along the rail, away from the goal
      // drop in beside it (never closing in sideways while above it), then the attack logic takes over
      return { x: P.x + s * Math.max(Math.abs(dxm), Rs + 0.03), y: P.y - 0.06 };
    }

    const reachLine = -T.hl * 0.45;
    // Fast incoming puck: defend (or, for good AIs, intercept and counter).
    if (towardMe && (P.y > reachLine || speed > 2.2)) {
      const cross = predictCross(P.x, P.y, P.vx, P.vy, DEF_Y, c.bounces);
      if (c.intercept && speed < 4.5 && P.y > -0.15 && Math.random() < c.aggro * dt * 30) {
        const atk = predictCross(P.x, P.y, P.vx, P.vy, reachLine, c.bounces);
        if (atk && !atk.naive) {
          const travel = Math.hypot(atk.x - M.x, reachLine - Rs - M.y) / c.speed;
          if (travel < atk.t * 0.7) {
            this.aim = this.pickAim();
            this.mode = 'approach';
            const fut = { x: atk.x, y: reachLine };
            const dir = this.aimDir(fut);
            return { x: fut.x - dir.x * (Rs + 0.02), y: fut.y - dir.y * (Rs + 0.02) };
          }
        }
      }
      this.mode = 'defend';
      let x = cross ? cross.x : P.x;
      // stand between the puck path and the goal centre, slightly toward the middle
      x = x * 0.85 + this.errX;
      const lim = T.gh + T.mr * 0.6;
      x = Math.max(-lim, Math.min(lim, x));
      let y = DEF_Y;
      // When the puck is already very close, step into it for a block-hit.
      return { x, y };
    }

    // Puck in my half and slow-ish (or moving away slowly): attack.
    if (inMine && (P.vy <= 1.2) && (speed < 3.0 || this.level >= 3)) {
      if (this.mode !== 'approach' || !this.aim) { this.aim = this.pickAim(); this.mode = 'approach'; }
      const dir = this.aimDir(P);
      const bx = P.x - dir.x * (Rs + 0.03), by = P.y - dir.y * (Rs + 0.03);
      const rx = M.x - P.x, ry = M.y - P.y;
      const along = rx * dir.x + ry * dir.y; // negative = behind the puck
      const lateral = Math.abs(rx * dir.y - ry * dir.x);
      if (along < -Rs * 0.6 && lateral < 0.035 + Rs * 0.2) {
        this.mode = 'strike';
        this.strikeT = 0.35;
        return { x: P.x + dir.x * c.follow, y: P.y + dir.y * c.follow };
      }
      if (along > -Rs * 0.4) {
        // wrong side of the puck — go around it
        const px = -dir.y, py = dir.x;
        const s = (rx * px + ry * py) >= 0 ? 1 : -1;
        return { x: P.x + px * s * (Rs + 0.06) - dir.x * (Rs * 0.8), y: P.y + py * s * (Rs + 0.06) - dir.y * (Rs * 0.8) };
      }
      // lead slightly for moving pucks
      return { x: bx + P.vx * 0.06, y: by + P.vy * 0.06 };
    }

    // Otherwise: recover to a guarding position on the goal–puck line.
    this.mode = 'home';
    const gx = 0, gy = -T.hl;
    let dx = P.x - gx, dy = P.y - gy; const d = Math.hypot(dx, dy) || 1;
    const k = this.level >= 2 ? 0.26 : 0.2;
    let x = gx + (dx / d) * k + this.errX * 0.5;
    let y = Math.max(DEF_Y, gy + (dy / d) * k);
    // creep forward a bit when the puck is far away
    if (P.y > 0.4 && this.level >= 3) y = DEF_Y + 0.08;
    return { x, y };
  }

  pickAim() {
    const c = this.cfg;
    const gx = (Math.random() * 2 - 1) * T.gh * 0.55;
    if (Math.random() < c.bank) {
      const s = Math.random() < 0.5 ? -1 : 1;
      const xs = T.hw - T.pr;
      return { x: 2 * xs * s - gx, y: T.hl, bank: true };
    }
    return { x: gx, y: T.hl, bank: false };
  }

  aimDir(P) {
    const a = this.aim || { x: 0, y: T.hl };
    let dx = a.x - P.x, dy = a.y - P.y;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    if (dy < 0.35) { dy = 0.35; const n = Math.hypot(dx, dy); dx /= n; dy /= n; }
    return { x: dx, y: dy };
  }
}
