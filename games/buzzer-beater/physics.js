// Buzzer Beater — hand-rolled ball physics, analytic torus rim, verlet net, shot solvers.
import * as THREE from 'three';

export const G = 9.81;
export const BALL_R = 0.12;
export const DRAG_K = 0.0105;      // quadratic air drag (1/m)
export const MAGNUS_K = 0.0045;    // magnus lift coefficient
export const SPIN = 13;            // rad/s of backspin on release
export const RIM_Y = 3.05;
export const RIM_IN = 0.2286;      // inner radius (18" ring)
export const RIM_TUBE = 0.0095;
export const RIM_MAJOR = RIM_IN + RIM_TUBE;
export const RIM_Z = 0;
export const BOARD = { hw: 0.915, y0: 2.90, y1: 3.97, zf: -0.38, zb: -0.405 };
export const BASELINE_Z = -1.6;
export const STEP = 1 / 240;

const E_RIM = 0.56, MU_RIM = 0.28;
const E_BOARD = 0.63, MU_BOARD = 0.22;
const E_FLOOR = 0.78, MU_FLOOR = 0.5;
const E_PAD = 0.35, MU_PAD = 0.6;

const UP = new THREE.Vector3(0, 1, 0);
const ZERO = new THREE.Vector3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3();
const _sv = new THREE.Vector3();
const _q = new THREE.Quaternion();

export function makeHoopState() { return { x: 0, z: 0, vx: 0, vz: 0, wobble: 0, wobbleV: 0 }; }

export function makeBallBody() {
  return {
    p: new THREE.Vector3(), v: new THREE.Vector3(), w: new THREE.Vector3(), q: new THREE.Quaternion(),
    made: false, floorHit: false, touchedRim: false, touchedBoard: false, rimHits: 0, live: true,
    cool: { rim: 0, board: 0, floor: 0, pad: 0 },
  };
}

// Impulse response of a hollow sphere against a surface with normal n moving at surfVel.
function resolveContact(b, n, e, mu, surfVel) {
  _a.copy(b.v).sub(surfVel);
  const vn = _a.dot(n);
  if (vn >= 0) return 0;
  // contact point velocity: v + w x (-n R)
  _b.copy(n).multiplyScalar(-BALL_R);
  _c.crossVectors(b.w, _b).add(_a);
  _c.addScaledVector(n, -_c.dot(n));
  const jn = -(1 + e) * vn;
  b.v.addScaledVector(n, jn);
  const slip = _c.length();
  if (slip > 1e-6) {
    _c.multiplyScalar(1 / slip);
    const j = Math.min(mu * jn, slip / 2.5);
    b.v.addScaledVector(_c, -j);
    _b.crossVectors(n, _c).multiplyScalar(j * 1.5 / BALL_R);
    b.w.add(_b);
  }
  return -vn;
}

function hitBox(b, minx, miny, minz, maxx, maxy, maxz, e, mu, sv, ev, tag) {
  const p = b.p;
  const cx = Math.min(Math.max(p.x, minx), maxx);
  const cy = Math.min(Math.max(p.y, miny), maxy);
  const cz = Math.min(Math.max(p.z, minz), maxz);
  let dx = p.x - cx, dy = p.y - cy, dz = p.z - cz;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > BALL_R * BALL_R) return false;
  if (d2 < 1e-10) {
    // centre inside: push out along the shallowest axis
    const pen = [p.x - minx, maxx - p.x, p.y - miny, maxy - p.y, p.z - minz, maxz - p.z];
    let k = 0; for (let i = 1; i < 6; i++) if (pen[i] < pen[k]) k = i;
    _n.set(0, 0, 0);
    if (k === 0) { _n.x = -1; p.x = minx - BALL_R; } else if (k === 1) { _n.x = 1; p.x = maxx + BALL_R; }
    else if (k === 2) { _n.y = -1; p.y = miny - BALL_R; } else if (k === 3) { _n.y = 1; p.y = maxy + BALL_R; }
    else if (k === 4) { _n.z = -1; p.z = minz - BALL_R; } else { _n.z = 1; p.z = maxz + BALL_R; }
  } else {
    const d = Math.sqrt(d2);
    _n.set(dx / d, dy / d, dz / d);
    p.addScaledVector(_n, BALL_R - d);
  }
  const imp = resolveContact(b, _n, e, mu, sv);
  if (imp > 0.25 && ev) {
    if (b.cool[tag] <= 0) { ev.push({ type: tag, speed: imp, ball: b }); b.cool[tag] = 0.05; }
  }
  if (imp > 0) {
    if (tag === 'board') b.touchedBoard = true;
  }
  return imp > 0;
}

// One fixed sub-step for one ball. ev (array) collects sound/logic events; may be null for solver sims.
export function stepBall(b, dt, hoop, ev) {
  const p = b.p, v = b.v, w = b.w;
  for (const k in b.cool) if (b.cool[k] > 0) b.cool[k] -= dt;
  const sp = v.length();
  _a.crossVectors(w, v).multiplyScalar(MAGNUS_K);
  v.x += (-DRAG_K * sp * v.x + _a.x) * dt;
  v.y += (-G - DRAG_K * sp * v.y + _a.y) * dt;
  v.z += (-DRAG_K * sp * v.z + _a.z) * dt;
  const prevY = p.y;
  p.addScaledVector(v, dt);
  w.multiplyScalar(1 - 0.06 * dt);
  if (ev) {
    const wl = w.length();
    if (wl > 1e-5) { _q.setFromAxisAngle(_a.copy(w).multiplyScalar(1 / wl), wl * dt); b.q.premultiply(_q); }
  }

  const hx = hoop.x, hz = hoop.z + RIM_Z;
  _sv.set(hoop.vx, 0, hoop.vz);

  // --- rim: analytic torus (ring of radius RIM_MAJOR, tube RIM_TUBE) ---
  const dxr = p.x - hx, dzr = p.z - hz, dyr = p.y - RIM_Y;
  if (Math.abs(dyr) < BALL_R + RIM_TUBE + 0.02) {
    const r = Math.sqrt(dxr * dxr + dzr * dzr);
    if (r > 1e-6 && Math.abs(r - RIM_MAJOR) < BALL_R + RIM_TUBE + 0.02) {
      const qx = hx + dxr / r * RIM_MAJOR, qz = hz + dzr / r * RIM_MAJOR;
      _n.set(p.x - qx, p.y - RIM_Y, p.z - qz);
      const d = _n.length(), minD = BALL_R + RIM_TUBE;
      if (d < minD && d > 1e-6) {
        _n.multiplyScalar(1 / d);
        p.addScaledVector(_n, minD - d);
        const imp = resolveContact(b, _n, E_RIM, MU_RIM, _sv);
        if (imp > 0) {
          b.touchedRim = true;
          if (imp > 0.35) {
            b.rimHits++;
            if (ev && b.cool.rim <= 0) { ev.push({ type: 'rim', speed: imp, ball: b, ny: _n.y }); b.cool.rim = 0.06; }
            hoop.wobbleV -= Math.max(0, -_n.y) * imp * 0.6 + imp * 0.08;
          }
        }
      }
    }
  }

  // --- backboard (glass slab) + shot-clock housing + stanchion (move with hoop) ---
  if (p.z < BOARD.zf + 0.3 + hoop.z) {
    hitBox(b, hx - BOARD.hw, BOARD.y0, BOARD.zb + hoop.z, hx + BOARD.hw, BOARD.y1, BOARD.zf + hoop.z, E_BOARD, MU_BOARD, _sv, ev, 'board');
    hitBox(b, hx - 0.26, BOARD.y1, -0.58 + hoop.z, hx + 0.26, BOARD.y1 + 0.3, -0.36 + hoop.z, E_PAD, MU_PAD, _sv, ev, 'pad');
    // padded stanchion base and post
    hitBox(b, hx - 0.75, 0, -4.3 + hoop.z, hx + 0.75, 1.0, -2.35 + hoop.z, E_PAD, MU_PAD, _sv, ev, 'pad');
    hitBox(b, hx - 0.27, 1.0, -3.3 + hoop.z, hx + 0.27, 3.0, -2.75 + hoop.z, E_PAD, MU_PAD, _sv, ev, 'pad');
  }

  // --- floor ---
  if (p.y < BALL_R) {
    p.y = BALL_R;
    if (v.y < 0) {
      const imp = -v.y;
      resolveContact(b, UP, imp < 0.45 ? 0 : E_FLOOR, MU_FLOOR, ZERO);
      if (imp > 0.45) {
        if (ev && b.cool.floor <= 0) { ev.push({ type: 'floor', speed: imp, ball: b }); b.cool.floor = 0.05; }
        if (!b.floorHit) { b.floorHit = true; if (ev) ev.push({ type: 'firstFloor', ball: b }); }
      }
    }
  }
  if (p.y <= BALL_R + 0.002) {
    const f = 1 - 0.35 * dt;
    v.x *= f; v.z *= f; w.multiplyScalar(1 - 0.5 * dt);
  }

  // --- arena walls (courtside boards) ---
  if (p.x > 9.6) { p.x = 9.6; if (v.x > 0) v.x *= -0.45; }
  if (p.x < -9.6) { p.x = -9.6; if (v.x < 0) v.x *= -0.45; }
  if (p.z < -5.0) { p.z = -5.0; if (v.z < 0) v.z *= -0.45; }
  if (p.z > 19) { p.z = 19; if (v.z > 0) v.z *= -0.45; }

  // --- made basket: ball centre crosses rim plane downward inside the ring ---
  if (b.live && !b.made && !b.floorHit && prevY >= RIM_Y && p.y < RIM_Y && v.y < 0) {
    const ddx = p.x - hx, ddz = p.z - hz;
    if (ddx * ddx + ddz * ddz < RIM_IN * RIM_IN) {
      b.made = true;
      if (ev) ev.push({ type: 'made', ball: b });
    }
  }
}

export function collideBalls(a, b, ev) {
  _a.subVectors(b.p, a.p);
  const d = _a.length();
  if (d >= 2 * BALL_R || d < 1e-6) return;
  _a.multiplyScalar(1 / d);
  const pen = 2 * BALL_R - d;
  a.p.addScaledVector(_a, -pen / 2); b.p.addScaledVector(_a, pen / 2);
  const rel = _b.subVectors(b.v, a.v).dot(_a);
  if (rel < 0) {
    const j = -(1.75) * rel / 2;
    a.v.addScaledVector(_a, -j); b.v.addScaledVector(_a, j);
    if (ev && -rel > 0.6) ev.push({ type: 'ballball', speed: -rel, ball: a });
  }
}

export function stepHoopWobble(hoop, dt) {
  // damped spring for breakaway rim flex
  hoop.wobbleV += (-180 * hoop.wobble - 9 * hoop.wobbleV) * dt;
  hoop.wobble += hoop.wobbleV * dt;
  hoop.wobble = Math.max(-0.12, Math.min(0.05, hoop.wobble));
}

// ---------------------------------------------------------------------------
// Net: K rings x N particles, diamond mesh of diagonals + soft hoops. Ring 0 pinned to the rim.
export class Net {
  constructor(N = 12) {
    this.N = N;
    this.radii = [RIM_MAJOR - 0.004, 0.205, 0.178, 0.158, 0.146, 0.142];
    this.ys = [0, -0.085, -0.175, -0.265, -0.355, -0.44];
    this.K = this.radii.length;
    const count = N * this.K;
    this.pos = new Float32Array(count * 3);
    this.prev = new Float32Array(count * 3);
    this.cons = []; // [i, j, rest, stiffness]
    this.edges = []; // render edges [i, j]
    const rest = this._restPositions(0, 0, 0);
    for (let k = 0; k < this.K - 1; k++) {
      for (let i = 0; i < N; i++) {
        const a = k * N + i;
        const b1 = (k + 1) * N + i;
        const b2 = (k + 1) * N + ((i - 1 + N) % N);
        for (const b of [b1, b2]) {
          this.cons.push([a, b, this._dist(rest, a, b) * 1.02, 1]);
          this.edges.push([a, b]);
        }
      }
    }
    for (let k = 1; k < this.K; k++) {
      for (let i = 0; i < N; i++) {
        const a = k * N + i, b = k * N + ((i + 1) % N);
        this.cons.push([a, b, this._dist(rest, a, b), 0.22]);
      }
    }
    this.reset(0, 0, 0);
  }
  _dist(arr, a, b) { const dx = arr[a * 3] - arr[b * 3], dy = arr[a * 3 + 1] - arr[b * 3 + 1], dz = arr[a * 3 + 2] - arr[b * 3 + 2]; return Math.hypot(dx, dy, dz); }
  _restPositions(cx, cz, wob) {
    const out = new Float32Array(this.N * this.K * 3);
    for (let k = 0; k < this.K; k++) for (let i = 0; i < this.N; i++) {
      const ang = (i + 0.5 * k) / this.N * Math.PI * 2;
      const idx = (k * this.N + i) * 3;
      const lx = Math.cos(ang) * this.radii[k], lz = Math.sin(ang) * this.radii[k];
      out[idx] = cx + lx; out[idx + 1] = RIM_Y + this.ys[k] - wob * (lz + 0.24); out[idx + 2] = cz + lz;
    }
    return out;
  }
  reset(cx, cz, wob) { const r = this._restPositions(cx, cz, wob); this.pos.set(r); this.prev.set(r); }
  step(dt, cx, cz, wob, balls) {
    const N = this.N, pos = this.pos, prev = this.prev;
    // pins
    for (let i = 0; i < N; i++) {
      const ang = i / N * Math.PI * 2, idx = i * 3;
      const lx = Math.cos(ang) * this.radii[0], lz = Math.sin(ang) * this.radii[0];
      pos[idx] = prev[idx] = cx + lx; pos[idx + 1] = prev[idx + 1] = RIM_Y - 0.008 - wob * (lz + 0.24); pos[idx + 2] = prev[idx + 2] = cz + lz;
    }
    const damp = 0.992, g = -G * dt * dt;
    for (let i = N; i < N * this.K; i++) {
      const idx = i * 3;
      for (let c = 0; c < 3; c++) {
        const x = pos[idx + c], vx = (x - prev[idx + c]) * damp;
        prev[idx + c] = x; pos[idx + c] = x + vx + (c === 1 ? g : 0);
      }
    }
    for (let it = 0; it < 3; it++) {
      for (const [a, b, rest, s] of this.cons) {
        const ia = a * 3, ib = b * 3;
        const dx = pos[ib] - pos[ia], dy = pos[ib + 1] - pos[ia + 1], dz = pos[ib + 2] - pos[ia + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        let diff = (d - rest) / d;
        if (s < 1 && d < rest) diff *= 0.3; // hoops resist stretch more than compression
        diff *= 0.5 * s;
        const pinA = a < N, pinB = b < N;
        if (pinA && pinB) continue;
        const wa = pinA ? 0 : (pinB ? 2 : 1), wb = pinB ? 0 : (pinA ? 2 : 1);
        pos[ia] += dx * diff * wa; pos[ia + 1] += dy * diff * wa; pos[ia + 2] += dz * diff * wa;
        pos[ib] -= dx * diff * wb; pos[ib + 1] -= dy * diff * wb; pos[ib + 2] -= dz * diff * wb;
      }
      // ball vs net particles
      for (const bl of balls) {
        const bp = bl.p;
        if (Math.abs(bp.y - (RIM_Y - 0.25)) > 0.55) continue;
        if (Math.abs(bp.x - cx) > 0.5 || Math.abs(bp.z - cz) > 0.5) continue;
        const rr = BALL_R + 0.012;
        for (let i = N; i < N * this.K; i++) {
          const idx = i * 3;
          const dx = pos[idx] - bp.x, dy = pos[idx + 1] - bp.y, dz = pos[idx + 2] - bp.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < rr * rr && d2 > 1e-10) {
            const d = Math.sqrt(d2), push = (rr - d) / d;
            pos[idx] += dx * push; pos[idx + 1] += dy * push; pos[idx + 2] += dz * push;
            if (bl.v) {
              const k = 0.0035 / dt;
              bl.v.x -= dx * push * k; bl.v.y -= dy * push * k * 0.6; bl.v.z -= dz * push * k;
              bl.netTouch = (bl.netTouch || 0) + 1;
            }
          }
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Shot helpers & solvers
export function launchVec(v, yaw, pitch, out = new THREE.Vector3()) {
  const c = Math.cos(pitch);
  return out.set(Math.sin(yaw) * c * v, Math.sin(pitch) * v, Math.cos(yaw) * c * v);
}
export function backspin(yaw, out = new THREE.Vector3()) {
  return out.set(-Math.cos(yaw) * SPIN, 0, Math.sin(yaw) * SPIN);
}
// Launch angle chosen so the ball enters the hoop at roughly 44 degrees (tanθ = tanα + 2h/d).
export function pitchFor(dist, dh = 1.1) {
  const th = Math.atan(Math.tan(THREE.MathUtils.degToRad(44)) + 2 * dh / Math.max(0.5, dist));
  return THREE.MathUtils.clamp(th, THREE.MathUtils.degToRad(45), THREE.MathUtils.degToRad(66));
}

const simBall = makeBallBody();
const simHoop = makeHoopState();

// Pure flight (no collisions) — horizontal distance travelled when descending through targetY.
function flightRange(p0, v, yaw, pitch, targetY) {
  simBall.p.copy(p0); launchVec(v, yaw, pitch, simBall.v); backspin(yaw, simBall.w);
  const dt = 1 / 120;
  for (let i = 0; i < 600; i++) {
    const b = simBall, sp = b.v.length();
    _a.crossVectors(b.w, b.v).multiplyScalar(MAGNUS_K);
    b.v.x += (-DRAG_K * sp * b.v.x + _a.x) * dt;
    b.v.y += (-G - DRAG_K * sp * b.v.y + _a.y) * dt;
    b.v.z += (-DRAG_K * sp * b.v.z + _a.z) * dt;
    const py = b.p.y;
    b.p.addScaledVector(b.v, dt);
    if (b.v.y < 0 && py >= targetY && b.p.y < targetY) {
      const f = (py - targetY) / (py - b.p.y);
      const x = b.p.x - b.v.x * dt * (1 - f), z = b.p.z - b.v.z * dt * (1 - f);
      return Math.hypot(x - p0.x, z - p0.z);
    }
    if (b.p.y < 0) return -1;
  }
  return -1;
}

export function predictPath(p0, v, yaw, pitch, maxT, out) {
  simBall.p.copy(p0); launchVec(v, yaw, pitch, simBall.v); backspin(yaw, simBall.w);
  const dt = 1 / 60; out.length = 0;
  for (let t = 0; t < maxT; t += dt) {
    const b = simBall, sp = b.v.length();
    _a.crossVectors(b.w, b.v).multiplyScalar(MAGNUS_K);
    b.v.x += (-DRAG_K * sp * b.v.x + _a.x) * dt;
    b.v.y += (-G - DRAG_K * sp * b.v.y + _a.y) * dt;
    b.v.z += (-DRAG_K * sp * b.v.z + _a.z) * dt;
    b.p.addScaledVector(b.v, dt);
    out.push(b.p.clone());
  }
  return out;
}

// Full sim including rim / board collisions (no net). Returns outcome flags.
export function simulateShot(p0, v, yaw, pitch, hoop) {
  const b = simBall;
  b.p.copy(p0); launchVec(v, yaw, pitch, b.v); backspin(yaw, b.w);
  b.made = b.floorHit = b.touchedRim = b.touchedBoard = false; b.rimHits = 0; b.live = true;
  simHoop.x = hoop.x; simHoop.z = hoop.z; simHoop.vx = simHoop.vz = 0;
  for (let i = 0; i < 240 * 3; i++) {
    stepBall(b, STEP, simHoop, null);
    if (b.made) break;
    if (b.p.y < 1.4 && b.v.y < 0) break;
  }
  return { made: b.made, board: b.touchedBoard, rim: b.touchedRim };
}

function bisectV(p0, yaw, pitch, dist, targetY) {
  let lo = 3, hi = 16;
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2;
    const r = flightRange(p0, mid, yaw, pitch, targetY);
    if (r < 0 || r < dist) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export function solveDirect(p0, hoop) {
  const tx = hoop.x, tz = hoop.z + RIM_Z;
  const dx = tx - p0.x, dz = tz - p0.z, dist = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz), pitch = pitchFor(dist, RIM_Y - p0.y);
  const v = bisectV(p0, yaw, pitch, dist, RIM_Y);
  return { v, yaw, pitch, kind: 'direct' };
}

// Numerical search for the centre of the clean-bank "make window".
export function solveBank(p0, hoop) {
  const tx = hoop.x, tz = hoop.z + RIM_Z;
  const ang = Math.abs(Math.atan2(p0.x - tx, p0.z - tz));
  if (ang < THREE.MathUtils.degToRad(14) || ang > THREE.MathUtils.degToRad(80)) return null;
  const zf = BOARD.zf + hoop.z;
  const vz = zf - (tz - zf) / 0.62; // virtual (mirrored) rim behind the glass
  const dx = tx - p0.x, dz = vz - p0.z, dist = Math.hypot(dx, dz);
  const pitch = pitchFor(dist, RIM_Y + 0.1 - p0.y);
  const yaw0 = Math.atan2(dx, dz);
  const v0 = bisectV(p0, yaw0, pitch, dist, RIM_Y + 0.1);
  let sv = 0, sy = 0, n = 0, svAny = 0, syAny = 0, nAny = 0;
  for (let i = -7; i <= 7; i++) for (let j = -7; j <= 7; j++) {
    const v = v0 * (1 + i * 0.0085), yaw = yaw0 + j * 0.0075;
    const r = simulateShot(p0, v, yaw, pitch, hoop);
    if (r.made && r.board) {
      svAny += v; syAny += yaw; nAny++;
      if (!r.rim) { sv += v; sy += yaw; n++; }
    }
  }
  if (n >= 2) return { v: sv / n, yaw: sy / n, pitch, kind: 'bank' };
  if (nAny >= 2) return { v: svAny / nAny, yaw: syAny / nAny, pitch, kind: 'bank' };
  return null;
}
