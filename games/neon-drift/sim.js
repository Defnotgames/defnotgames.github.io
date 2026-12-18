// Arcade car physics, race bookkeeping and AI drivers. Pure logic, no rendering.
import { wrapAngle } from './trackdata.js';

export const SPEC = {
  maxSpeed: 72,       // m/s (~260 km/h)
  accel: 25,
  brake: 40,
  reverseMax: 13,
  boostSpeed: 16,
  boostAccel: 20,
  steerRate: 2.35,
  wheelBase: 2.7,
};

export const DIFFICULTY = [
  { name: 'Rookie', aLat: 18, top: 0.86, decel: 20, boostUse: 0.0, rubber: 0.05 },
  { name: 'Pro', aLat: 24, top: 0.94, decel: 25, boostUse: 0.5, rubber: 0.035 },
  { name: 'Legend', aLat: 30, top: 1.0, decel: 29, boostUse: 1.0, rubber: 0.02 },
];

const _p = { f: 0, u: 0, y: 0, bank: 0, grade: 0, tx: 0, tz: 1, rx: -1, rz: 0 };
const _q = { x: 0, y: 0, z: 0 };

export class Car {
  constructor(id, opts = {}) {
    this.id = id;
    this.name = opts.name || `Car ${id + 1}`;
    this.human = !!opts.human;
    this.playerIndex = opts.playerIndex ?? -1;
    this.color = opts.color || 0xffffff;
    this.reset();
  }

  reset() {
    this.x = 0; this.y = 0; this.z = 0; this.h = 0;
    this.vx = 0; this.vz = 0; this.vF = 0; this.vR = 0;
    this.yawRate = 0; this.steer = 0;
    this.drifting = false; this.driftDir = 0; this.driftTime = 0; this.driftCharge = 0;
    this.boostMeter = 35; this.boostTimer = 0; this.boosting = false;
    this.f = 0; this.u = 0; this.bank = 0; this.grade = 0;
    this.progress = 0; this.lapsDone = 0;
    this.finished = false; this.finishTime = 0; this.finishPos = 0;
    this.lapStart = 0; this.lapTimes = []; this.bestLap = Infinity;
    this.wrongWayT = 0; this.offroad = false; this.onKerb = false;
    this.wallHit = 0; this.bump = 0; this.stuckT = 0;
    this.slip = 0; this.throttle = 0; this.braking = 0;
    this.events = [];
    this.wheelSpin = 0;
    this.trackTx = 0; this.trackTz = 1;
    this.airPitch = 0;
  }

  get speed() { return Math.hypot(this.vx, this.vz); }

  placeOnTrack(track, f, u) {
    track.pointAt(f, u, _q);
    track.project(_q.x, _q.z, f, _p);
    this.x = _q.x; this.z = _q.z; this.y = _p.y;
    this.h = track.headingAt(f);
    this.f = _p.f; this.u = _p.u; this.bank = _p.bank; this.grade = _p.grade;
    this.vx = this.vz = this.vF = this.vR = 0; this.yawRate = 0;
    // progress: grid slots sit behind the line so they read as negative
    this.progress = this.f > track.N / 2 ? this.f - track.N : this.f;
    this.lastF = this.f;
  }
}

// ---------------------------------------------------------------------------------------------
// Physics step for one car. input: {throttle, brake, steer(-1 left..1 right), drift, boost}
export function stepCar(car, input, dt, track, opt = {}) {
  const topMul = opt.topMul ?? 1;
  let fx = Math.sin(car.h), fz = Math.cos(car.h);
  let rx = -fz, rz = fx;
  let vF = car.vx * fx + car.vz * fz;

  // steering input smoothing (faster return to centre)
  const want = input.steer;
  const rate = Math.abs(want) > Math.abs(car.steer) && Math.sign(want) === Math.sign(car.steer || want) ? 7 : 11;
  car.steer += (want - car.steer) * Math.min(1, dt * rate);

  // ----- drift state machine
  const spd = Math.abs(vF);
  if (input.drift && !car.drifting && Math.abs(car.steer) > 0.25 && vF > 13 && !car.offroad) {
    car.drifting = true;
    car.driftDir = Math.sign(car.steer);
    car.driftTime = 0;
    car.events.push('driftStart');
  }
  if (car.drifting && (!input.drift || vF < 9 || car.offroad)) {
    car.drifting = false;
    const t = car.driftTime;
    let tier = 0;
    if (t > 3.4) tier = 3; else if (t > 2.0) tier = 2; else if (t > 0.9) tier = 1;
    if (tier > 0 && !car.offroad) {
      car.boostTimer = Math.max(car.boostTimer, [0, 0.7, 1.25, 1.9][tier]);
      car.events.push('miniTurbo' + tier);
    }
    car.driftTime = 0;
  }

  let steerEff = car.steer;
  if (car.drifting) {
    steerEff = car.driftDir * (0.95 + 0.6 * car.steer * car.driftDir);
    car.driftTime += dt;
    car.boostMeter = Math.min(100, car.boostMeter + dt * 14);
  }
  const steerRate = SPEC.steerRate * Math.min(1, spd / 5) / (1 + spd / 34);
  const dirSign = vF >= -0.5 ? 1 : -1;
  const target = -steerEff * steerRate * (car.drifting ? 1.32 : 1) * dirSign;
  car.yawRate += (target - car.yawRate) * Math.min(1, dt * (car.drifting ? 4.5 : 9));
  car.h += car.yawRate * dt;

  fx = Math.sin(car.h); fz = Math.cos(car.h);
  rx = -fz; rz = fx;
  vF = car.vx * fx + car.vz * fz;
  let vR = car.vx * rx + car.vz * rz;

  // ----- boost
  car.boosting = false;
  if (car.boostTimer > 0) { car.boostTimer -= dt; car.boosting = true; }
  else if (input.boost && car.boostMeter > 0.5 && vF > 2) {
    car.boosting = true;
    car.boostMeter = Math.max(0, car.boostMeter - dt * 32);
  }

  // ----- longitudinal
  const off = car.offroad;
  let maxV = SPEC.maxSpeed * topMul * (off ? 0.5 : 1);
  if (car.boosting) maxV += SPEC.boostSpeed;
  const thr = input.throttle, brk = input.brake;
  if (thr > 0 && vF > -1) {
    const r = Math.min(1, Math.max(0, vF / maxV));
    vF += (SPEC.accel * thr * (1 - Math.pow(r, 1.7)) + (car.boosting ? SPEC.boostAccel : 0)) * dt;
  } else if (car.boosting) {
    vF += SPEC.boostAccel * dt;
  }
  if (vF > maxV) vF -= Math.min(vF - maxV, (vF - maxV) * 1.6 * dt + (off ? 14 : 3) * dt);
  if (brk > 0) {
    if (vF > 0.5) vF -= SPEC.brake * brk * dt;
    else vF = Math.max(-SPEC.reverseMax, vF - 11 * brk * dt);
  }
  if (thr > 0 && vF < -0.5) vF = Math.min(0, vF + SPEC.brake * thr * dt);
  // drag / rolling resistance
  const coast = thr === 0 && brk === 0 ? 3.2 : 0.8;
  const drag = (coast + 0.00045 * vF * vF + (off ? 5 : 0) + (car.drifting ? 1.4 : 0)) * dt;
  if (Math.abs(vF) <= drag) vF = 0; else vF -= Math.sign(vF) * drag;
  // gravity on slopes
  vF -= car.grade * 9.8 * dt * 0.6;

  // ----- lateral grip
  const grip = car.drifting ? 1.7 : off ? 4.5 : 10;
  const before = vR;
  vR *= Math.exp(-grip * dt);
  // drifting: part of the scrubbed lateral speed carries forward (keeps drift flowing)
  if (car.drifting) vF += Math.abs(before - vR) * 0.35;
  car.slip = vR;

  car.vx = fx * vF + rx * vR;
  car.vz = fz * vF + rz * vR;
  car.vF = vF; car.vR = vR;
  car.x += car.vx * dt;
  car.z += car.vz * dt;
  car.throttle = thr; car.braking = brk;
  car.wheelSpin += vF * dt / 0.36;

  collideTrack(car, track, dt);
}

function collideTrack(car, track, dt) {
  track.project(car.x, car.z, car.f, _p);
  const limit = track.wall - 1.05;
  const au = Math.abs(_p.u);
  car.wallHit = 0;
  if (au > limit) {
    const s = Math.sign(_p.u);
    const pen = au - limit;
    car.x -= _p.rx * s * pen;
    car.z -= _p.rz * s * pen;
    const vn = (car.vx * _p.rx + car.vz * _p.rz) * s;
    if (vn > 0) {
      car.vx -= _p.rx * s * vn * 1.4;
      car.vz -= _p.rz * s * vn * 1.4;
      const loss = 1 - Math.min(0.4, vn * 0.018);
      car.vx *= loss; car.vz *= loss;
      car.wallHit = vn;
      // straighten the car up along the wall
      const th = Math.atan2(_p.tx, _p.tz);
      const fwd = Math.sin(car.h) * _p.tx + Math.cos(car.h) * _p.tz >= 0 ? th : th + Math.PI;
      car.h += wrapAngle(fwd - car.h) * Math.min(0.5, vn * 0.03);
      if (car.drifting) { car.drifting = false; car.driftTime = 0; }
      car.yawRate *= 0.4;
    }
    track.project(car.x, car.z, _p.f, _p);
  }
  const hw = track.halfWidth;
  const au2 = Math.abs(_p.u);
  car.offroad = au2 > hw + track.kerbW;
  car.onKerb = !car.offroad && au2 > hw - 0.3 && (Math.abs(track.k[Math.floor(_p.f)]) > 1 / 160);
  car.f = _p.f; car.u = _p.u; car.bank = _p.bank; car.grade = _p.grade;
  car.trackTx = _p.tx; car.trackTz = _p.tz;
  const kerbLift = car.onKerb ? 0.04 : 0;
  car.y = _p.y + kerbLift;

  // progress / laps
  const N = track.N;
  let df = car.f - car.lastF;
  if (df > N / 2) df -= N; else if (df < -N / 2) df += N;
  car.progress += df;
  car.lastF = car.f;

  // wrong-way detection
  const dot = Math.sin(car.h) * _p.tx + Math.cos(car.h) * _p.tz;
  const moving = car.vx * _p.tx + car.vz * _p.tz;
  if (dot < -0.25 && moving < -3) car.wrongWayT += dt;
  else car.wrongWayT = Math.max(0, car.wrongWayT - dt * 2);
}

// Car-to-car contact: each car is two circles (front/rear axle).
export function collideCars(cars) {
  const R = 1.05, R2 = (R * 2) ** 2;
  for (let a = 0; a < cars.length; a++) {
    const A = cars[a];
    if (A.ghost) continue;
    for (let b = a + 1; b < cars.length; b++) {
      const B = cars[b];
      if (B.ghost) continue;
      const dx0 = B.x - A.x, dz0 = B.z - A.z;
      if (dx0 * dx0 + dz0 * dz0 > 49) continue;
      if (Math.abs(A.y - B.y) > 3) continue;
      const afx = Math.sin(A.h), afz = Math.cos(A.h), bfx = Math.sin(B.h), bfz = Math.cos(B.h);
      for (let i = -1; i <= 1; i += 2) {
        for (let j = -1; j <= 1; j += 2) {
          const ax = A.x + afx * 1.15 * i, az = A.z + afz * 1.15 * i;
          const bx = B.x + bfx * 1.15 * j, bz = B.z + bfz * 1.15 * j;
          let dx = bx - ax, dz = bz - az;
          const d2 = dx * dx + dz * dz;
          if (d2 >= R2 || d2 < 1e-6) continue;
          const d = Math.sqrt(d2);
          dx /= d; dz /= d;
          const pen = (R * 2 - d) * 0.5;
          A.x -= dx * pen; A.z -= dz * pen;
          B.x += dx * pen; B.z += dz * pen;
          const rv = (B.vx - A.vx) * dx + (B.vz - A.vz) * dz;
          if (rv < 0) {
            const imp = -rv * 0.65;
            A.vx -= dx * imp; A.vz -= dz * imp;
            B.vx += dx * imp; B.vz += dz * imp;
            A.bump = Math.max(A.bump, imp); B.bump = Math.max(B.bump, imp);
            // a little yaw kick
            A.yawRate += (Math.random() - 0.5) * imp * 0.05;
            B.yawRate += (Math.random() - 0.5) * imp * 0.05;
          }
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// AI driver
export class AIDriver {
  constructor(car, track, diff, seed = 0) {
    this.car = car;
    this.track = track;
    this.diff = diff;
    const rnd = (n) => { const x = Math.sin(seed * 91.7 + n * 13.1) * 43758.5453; return x - Math.floor(x); };
    this.skill = 1 + (rnd(1) - 0.5) * 0.05;
    this.lane = (rnd(2) - 0.5) * 3.2;
    this.avoid = 0;
    this.profile = track.speedProfile(diff.aLat * this.skill, SPEC.maxSpeed * diff.top, diff.decel);
    this.boostCooldown = 2 + rnd(3) * 4;
    this.input = { throttle: 0, brake: 0, steer: 0, drift: false, boost: false };
    this.rubber = 1;
  }

  update(dt, cars, leaderHumanProgress) {
    const c = this.car, t = this.track, inp = this.input;
    const spd = Math.max(0, c.vF);
    // rubber banding relative to the human players (mild)
    if (leaderHumanProgress !== null) {
      const gap = (c.progress - leaderHumanProgress) * t.ds;
      const r = this.diff.rubber;
      this.rubber = 1 + Math.max(-r * 2, Math.min(r, -gap / 400 * r * 2));
    }
    // avoidance: look for a car just ahead in a similar lane
    let want = 0;
    for (const o of cars) {
      if (o === c || o.ghost) continue;
      let dp = (o.progress - c.progress) * t.ds;
      if (dp < 0.5 || dp > 20) continue;
      const du = o.u - c.u;
      if (Math.abs(du) < 2.6 && o.vF < c.vF + 2) {
        want = du > 0 ? -3.6 : 3.6;
        if (Math.abs(c.u + want) > t.halfWidth - 1.5) want = -want;
      }
    }
    this.avoid += (want - this.avoid) * Math.min(1, dt * 2.5);

    const la = (7 + spd * 0.42) / t.ds;
    const fT = c.f + la;
    let u = t.sample(t.racing, fT) * 0.85 + this.lane * 0.6 + this.avoid;
    u = Math.max(-t.halfWidth + 1.3, Math.min(t.halfWidth - 1.3, u));
    const p = t.pointAt(fT, u, _q);
    const desired = Math.atan2(p.x - c.x, p.z - c.z);
    const diff = wrapAngle(desired - c.h);
    inp.steer = Math.max(-1, Math.min(1, -diff * 2.6));

    const look = c.f + (spd * 0.3) / t.ds;
    const target = t.sample(this.profile, look) * this.rubber;
    inp.throttle = spd < target - 0.5 ? 1 : spd < target + 1 ? 0.4 : 0;
    inp.brake = spd > target + 2.5 ? Math.min(1, (spd - target) / 8) : 0;

    // boost on long fast stretches
    inp.boost = false;
    this.boostCooldown -= dt;
    c.boostMeter = Math.min(100, c.boostMeter + dt * 3.5);
    if (this.diff.boostUse > 0 && this.boostCooldown <= 0 && c.boostMeter > 30) {
      const ahead = t.sample(this.profile, c.f + 60 / t.ds);
      if (ahead >= SPEC.maxSpeed * this.diff.top * 0.98 && Math.abs(diff) < 0.1) {
        this.boostTimerAI = 1.2 * this.diff.boostUse + 0.3;
        this.boostCooldown = 6 + Math.random() * 6;
      }
    }
    if (this.boostTimerAI > 0) { this.boostTimerAI -= dt; inp.boost = true; }

    // stuck recovery
    if (Math.abs(c.vF) < 2) c.stuckT += dt; else c.stuckT = 0;
    if (c.stuckT > 2.5 || c.wrongWayT > 2.5) {
      respawn(c, t);
    }
    return inp;
  }
}

export function respawn(car, track) {
  const f = car.f;
  let u = Math.max(-track.halfWidth + 2, Math.min(track.halfWidth - 2, car.u * 0.5));
  const prog = car.progress, last = car.lastF;
  car.placeOnTrack(track, f, u);
  car.progress = prog; car.lastF = last;
  car.stuckT = 0; car.wrongWayT = 0;
  car.drifting = false;
  car.events.push('respawn');
}
