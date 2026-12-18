// Corner Pocket — computer opponent.
// Generates candidate shots (direct pots and one-cushion banks), checks the lines are
// clear, then verifies the most promising ones by running the real physics on a copy
// of the table. Difficulty controls how many lines are checked, whether position play
// is considered, and how much aim/power error is added when the shot is executed.
import { World, R, HL, HW, POCKETS, HEAD_X, segDist } from './physics.js';
import { legalTargets, applyShot, onEight } from './rules.js';

export const LEVELS = {
  easy:   { name: 'Easy',   aimErr: 0.022, spdErr: 0.12, top: 5,  variants: 2, robust: false, position: false, banks: false },
  medium: { name: 'Medium', aimErr: 0.012, spdErr: 0.08, top: 8,  variants: 3, robust: true,  position: true,  banks: true },
  hard:   { name: 'Hard',   aimErr: 0.0022, spdErr: 0.025, top: 12, variants: 4, robust: true, position: true,  banks: true },
};

const yieldFrame = () => new Promise(r => setTimeout(r, 0));

function aimPoint(P) {
  if (P.corner) return [P.mx + (P.x - P.mx) * 0.25, P.my + (P.y - P.my) * 0.25];
  return [P.mx, P.my + P.sy * 0.012];
}

function pathClear(world, ax, ay, bx, by, ignore) {
  for (const b of world.balls) {
    if (!b.on || ignore.includes(b.id)) continue;
    if (segDist(b.x, b.y, ax, ay, bx, by) < 2 * R + 0.002) return false;
  }
  return true;
}

// All geometric pot candidates for a cue position.
export function geometricCandidates(world, cx, cy, targets, banks = true) {
  const out = [];
  for (const id of targets) {
    const t = world.balls[id];
    for (let p = 0; p < POCKETS.length; p++) {
      const P = POCKETS[p];
      const [px, py] = aimPoint(P);
      tryLine(world, out, cx, cy, t, p, px, py, null, P);
      if (banks) {
        // one-cushion bank: mirror the pocket in each cushion line (ball centre reflects at distance R)
        const lines = [['y', HW - R], ['y', -(HW - R)], ['x', HL - R], ['x', -(HL - R)]];
        for (const [axis, v] of lines) {
          const mx = axis === 'x' ? 2 * v - px : px, my = axis === 'y' ? 2 * v - py : py;
          tryLine(world, out, cx, cy, t, p, mx, my, [axis, v, px, py], P);
        }
      }
    }
  }
  out.sort((a, b) => b.score - a.score);
  return out;
}

function tryLine(world, out, cx, cy, t, p, ax, ay, bank, P) {
  let dx = ax - t.x, dy = ay - t.y;
  const d2 = Math.sqrt(dx * dx + dy * dy);
  if (d2 < 1e-6) return;
  dx /= d2; dy /= d2;
  let hitX = 0, hitY = 0, legA = d2;
  if (bank) {
    const [axis, v, px, py] = bank;
    const s = axis === 'x' ? (v - t.x) / dx : (v - t.y) / dy;
    if (!(s > 0.05) || s > d2) return;
    hitX = t.x + dx * s; hitY = t.y + dy * s;
    if (axis === 'x' && Math.abs(hitY) > HW - 0.1) return;
    if (axis === 'y' && (Math.abs(hitX) > HL - 0.1 || Math.abs(hitX) < 0.11)) return;
    legA = s;
    if (!pathClear(world, t.x, t.y, hitX, hitY, [0, t.id])) return;
    if (!pathClear(world, hitX, hitY, px, py, [0, t.id])) return;
    // the final approach must suit the pocket
    const fx = px - hitX, fy = py - hitY, fl = Math.sqrt(fx * fx + fy * fy);
    if (!approachOk(P, fx / fl, fy / fl)) return;
  } else {
    if (!approachOk(P, dx, dy)) return;
    if (!pathClear(world, t.x, t.y, ax, ay, [0, t.id])) return;
  }
  const gx = t.x - dx * 2 * R, gy = t.y - dy * 2 * R;
  if (Math.abs(gx) > HL - R || Math.abs(gy) > HW - R) return;
  let ux = gx - cx, uy = gy - cy;
  const d1 = Math.sqrt(ux * ux + uy * uy);
  if (d1 < 1e-4) return;
  ux /= d1; uy /= d1;
  const cos = ux * dx + uy * dy;
  if (cos < 0.22) return;
  if (!pathClear(world, cx, cy, gx, gy, [0, t.id])) return;
  const travel = bank ? d2 * 1.15 + 0.1 : d2;
  let score = (cos * cos) / (1 + 0.55 * d1 + 1.1 * travel);
  if (bank) score *= 0.4;
  // object ball speed needed (rolling ≈ 0.1 m/s², plus losses) → cue speed
  const vObj = Math.sqrt(2 * 0.32 * (travel + 0.25)) + (bank ? 0.6 : 0.25);
  const vCue = Math.sqrt(vObj * vObj / (cos * cos * 0.9) + 2 * 0.45 * d1);
  out.push({ id: t.id, pocket: p, dir: [ux, uy], speed: Math.min(6.5, Math.max(0.55, vCue)), score, cut: cos, bank: !!bank, ghost: [gx, gy] });
}

function approachOk(P, dx, dy) {
  if (P.corner) {
    const c = (dx * P.sx + dy * P.sy) * 0.7071;   // cos to pocket axis
    return c > 0.42;
  }
  return dy * P.sy > 0.5;                          // side pockets need a steep entry
}

// Simulate a shot on copies; returns { ok, win, lose, value, world, state }
function trial(world, state, shot, me, level) {
  const w = world.clone();
  const s = JSON.parse(JSON.stringify(state));
  const pre = { onEight: onEight(s, w, me), called: shot.pocket ?? -1 };
  w.strike(shot.dir[0], shot.dir[1], shot.speed, shot.side || 0, shot.vert || 0);
  w.runToRest(240 * 25);
  const out = applyShot(s, w, pre);
  const win = s.over && s.winner === me;
  const lose = s.over && s.winner !== me;
  const potted = w.log.pocketed.some(e => e.id === shot.id);
  const ok = !out.foul && !lose && (win || (out.continueTurn && potted));
  return { ok, win, lose, foul: !!out.foul, out, w, s };
}

function positionValue(w, s, me) {
  if (!w.balls[0].on) return 0;
  const targets = legalTargets(s, w, me);
  if (!targets.length) return 0.3;
  const c = geometricCandidates(w, w.balls[0].x, w.balls[0].y, targets, false);
  return c.length ? Math.min(0.6, c[0].score * 1.5) : 0;
}

function rotate(dir, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [dir[0] * c - dir[1] * s, dir[0] * s + dir[1] * c];
}

function gauss() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// ---------- ball in hand ----------
export async function choosePlacement(world, state, levelKey) {
  const level = LEVELS[levelKey];
  const me = state.turn;
  if (state.breakShot || state.kitchen) {
    for (let k = 0; k < 20; k++) {
      const y = (Math.random() - 0.5) * 0.3;
      if (world.canPlace(HEAD_X - 0.03, y, true)) return [HEAD_X - 0.03, y];
    }
    return [HEAD_X - 0.05, 0];
  }
  const targets = legalTargets(state, world, me);
  let best = null, bestScore = -1;
  const tries = [];
  for (const id of targets) {
    const t = world.balls[id];
    for (const P of POCKETS) {
      const [px, py] = aimPoint(P);
      let dx = px - t.x, dy = py - t.y; const d = Math.sqrt(dx * dx + dy * dy); dx /= d; dy /= d;
      for (const back of [0.18, 0.32]) for (const off of [0, 0.35, -0.35]) {
        const [rx, ry] = rotate([dx, dy], off);
        tries.push([t.x - dx * 2 * R - rx * back, t.y - dy * 2 * R - ry * back]);
      }
    }
  }
  for (let i = 0; i < 40; i++) tries.push([(Math.random() - 0.5) * (2 * HL - 0.2), (Math.random() - 0.5) * (2 * HW - 0.2)]);
  let n = 0;
  for (const [x, y] of tries) {
    if (!world.canPlace(x, y, false)) continue;
    const c = geometricCandidates(world, x, y, targets, false);
    const sc = c.length ? c[0].score + (c[1] ? c[1].score * 0.2 : 0) : 0;
    if (sc > bestScore) { bestScore = sc; best = [x, y]; }
    if (++n % 40 === 0) await yieldFrame();
  }
  if (!best) {
    for (let k = 0; k < 200 && !best; k++) {
      const x = (Math.random() - 0.5) * (2 * HL - 0.2), y = (Math.random() - 0.5) * (2 * HW - 0.2);
      if (world.canPlace(x, y, false)) best = [x, y];
    }
  }
  return best || [HEAD_X, 0];
}

// ---------- shot selection ----------
export async function chooseShot(world, state, levelKey) {
  const level = LEVELS[levelKey];
  const me = state.turn;
  const cue = world.balls[0];

  if (state.breakShot) {
    // aim at the apex ball (closest to the foot spot), full power
    let apex = null, bd = Infinity;
    for (const b of world.balls) if (b.on && b.id) { const d = b.x; if (d < bd) { bd = d; apex = b; } }
    let dx = apex.x - cue.x, dy = apex.y - cue.y; const d = Math.sqrt(dx * dx + dy * dy);
    const dir = rotate([dx / d, dy / d], gauss() * level.aimErr * 0.5);
    return { dir, speed: levelKey === 'easy' ? 6.2 : 7.6, side: 0, vert: -0.15, pocket: -1, kind: 'break' };
  }

  const targets = legalTargets(state, world, me);
  const cands = geometricCandidates(world, cue.x, cue.y, targets, level.banks).slice(0, level.top);
  const variants = [[1, 0, 0.0], [1.3, 0, 0.35], [0.85, 0, -0.35], [1.15, 0.3, 0.1]].slice(0, level.variants);

  let best = null, bestVal = -1, n = 0;
  for (const c of cands) {
    for (const [sm, side, vert] of variants) {
      const shot = { id: c.id, pocket: c.pocket, dir: c.dir, speed: Math.min(6.8, c.speed * sm), side, vert };
      const r = trial(world, state, shot, me, level);
      if (++n % 6 === 0) await yieldFrame();
      if (!r.ok) continue;
      let val = 1 + c.score + (r.win ? 5 : 0);
      if (level.position && !r.win) val += positionValue(r.w, r.s, me);
      if (level.robust) {
        let good = 0;
        for (const sgn of [-1, 1]) {
          const j = trial(world, state, { ...shot, dir: rotate(shot.dir, sgn * Math.max(level.aimErr * 1.5, 0.004)) }, me, level);
          if (j.ok) good++;
        }
        val *= 0.55 + 0.225 * good;
      }
      if (val > bestVal) { bestVal = val; best = { ...shot, kind: c.bank ? 'bank' : 'pot' }; }
    }
  }

  if (levelKey === 'easy' && best && Math.random() < 0.25 && cands.length > 1) {
    // easy opponents sometimes go for a riskier line
    const c = cands[1 + Math.floor(Math.random() * Math.min(2, cands.length - 1))];
    best = { id: c.id, pocket: c.pocket, dir: c.dir, speed: c.speed, side: 0, vert: 0, kind: 'pot' };
  }

  if (!best) best = await chooseSafety(world, state, me, targets);

  // execution error
  const dir = rotate(best.dir, gauss() * level.aimErr);
  const speed = Math.max(0.4, best.speed * (1 + gauss() * level.spdErr));
  let pocket = best.pocket;
  if (onEight(state, world, me) && (pocket === undefined || pocket < 0)) pocket = nearestPocketAlong(world.balls[8], best.dir);
  return { dir, speed, side: best.side || 0, vert: best.vert || 0, pocket, kind: best.kind };
}

async function chooseSafety(world, state, me, targets) {
  const cue = world.balls[0];
  let best = null, bestVal = -Infinity, n = 0;
  const opp = 1 - me;
  for (const id of targets) {
    const t = world.balls[id];
    let dx = t.x - cue.x, dy = t.y - cue.y; const d = Math.sqrt(dx * dx + dy * dy); dx /= d; dy /= d;
    for (const off of [0, 1.5, -1.5, 0.8, -0.8]) {
      // aim to contact at a perpendicular offset (thin cut either side)
      const gx = t.x - dx * 2 * R * 0.9 + -dy * R * off, gy = t.y - dy * 2 * R * 0.9 + dx * R * off;
      let ux = gx - cue.x, uy = gy - cue.y; const l = Math.sqrt(ux * ux + uy * uy); ux /= l; uy /= l;
      for (const sp of [0.9, 1.6, 2.6]) {
        const shot = { id, pocket: -1, dir: [ux, uy], speed: sp, side: 0, vert: -0.2 };
        const r = trial(world, state, shot, me);
        if (++n % 6 === 0) await yieldFrame();
        let val;
        if (r.lose) val = -100;
        else if (r.foul) val = -10;
        else if (r.out.continueTurn) val = 5;  // lucky pot
        else {
          const s2 = r.s; s2.turn = opp;
          val = -positionValue(r.w, s2, opp) * 3 + Math.random() * 0.05;
        }
        if (val > bestVal) { bestVal = val; best = { ...shot, kind: 'safety' }; }
      }
    }
  }
  if (!best) {
    const t = world.balls[targets[0] ?? 8];
    let dx = t.x - cue.x, dy = t.y - cue.y; const d = Math.sqrt(dx * dx + dy * dy);
    best = { dir: [dx / d, dy / d], speed: 2, side: 0, vert: 0, pocket: -1, kind: 'safety' };
  }
  return best;
}

export function nearestPocketAlong(ball, dir) {
  let best = 0, bv = -Infinity;
  for (let p = 0; p < POCKETS.length; p++) {
    const P = POCKETS[p];
    let dx = P.mx - ball.x, dy = P.my - ball.y; const d = Math.sqrt(dx * dx + dy * dy);
    const v = (dx * dir[0] + dy * dir[1]) / d - d * 0.05;
    if (v > bv) { bv = v; best = p; }
  }
  return best;
}
