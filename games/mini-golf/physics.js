// Putt Planet — hand-rolled ball physics. Pure JS (no three.js) so it can be
// unit-tested / shot-searched in node as well as run in the browser.

export const BALL_R = 0.1;
export const CUP_R = 0.2;
export const GRAV = 16;
export const MAX_SPEED = 13;
export const DT = 1 / 360;

export const SURF_PROPS = {
  turf: { a0: 0.85, k: 0.22, e: 0.28 },
  sand: { a0: 5.5, k: 2.6, e: 0.04 },
  wood: { a0: 0.8, k: 0.2, e: 0.35 },
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function powerToSpeed(p) {
  p = clamp(p, 0, 1);
  return MAX_SPEED * Math.pow(p, 1.25);
}

function inPoly(poly, x, z) {
  let sign = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const cr = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (cr > 1e-7) { if (sign < 0) return false; sign = 1; }
    else if (cr < -1e-7) { if (sign > 0) return false; sign = -1; }
  }
  return true;
}

export function surfHeight(s, x, z) { return s.a + s.b * x + s.c * z; }

// Highest surface under (x,z) that is not above the ball centre.
export function findGround(h, x, y, z) {
  let best = null, bh = -Infinity;
  for (const s of h.surfaces) {
    if (x < s.minx || x > s.maxx || z < s.minz || z > s.maxz) continue;
    if (!inPoly(s.poly, x, z)) continue;
    const hh = s.a + s.b * x + s.c * z;
    if ((y - hh) * s.ny < -BALL_R * 0.6) continue;
    if (hh > bh + 1e-4 || (best && Math.abs(hh - bh) <= 1e-4 && s.pri > best.pri)) { best = s; bh = hh; }
  }
  return best;
}

// Max height of any surface at (x,z) (used for placing things).
export function heightAt(h, x, z) {
  let bh = -Infinity;
  for (const s of h.surfaces) {
    if (x < s.minx || x > s.maxx || z < s.minz || z > s.maxz) continue;
    if (!inPoly(s.poly, x, z)) continue;
    bh = Math.max(bh, s.a + s.b * x + s.c * z);
  }
  return bh;
}

// ---- moving obstacles -------------------------------------------------------
// Returns a pose used by both physics and the renderer.
export function moverPose(m, t) {
  switch (m.type) {
    case 'slider': {
      const ph = m.w * t + m.ph, s = Math.sin(ph), c = Math.cos(ph);
      return { x: m.cx + m.ax * s, z: m.cz + m.az * s, vx: m.ax * m.w * c, vz: m.az * m.w * c };
    }
    case 'spinner': {
      const a = m.w * t + m.ph;
      return { angle: a, ux: Math.cos(a), uz: Math.sin(a) };
    }
    case 'pendulum': {
      const ph = m.w * t + m.ph;
      const th = m.A * Math.sin(ph), thd = m.A * m.w * Math.cos(ph);
      const off = m.L * Math.sin(th);
      return {
        theta: th,
        x: m.px + off, z: m.pz,
        y: m.pivotY - m.L * Math.cos(th),
        vx: m.L * Math.cos(th) * thd, vz: 0,
      };
    }
    case 'windmill': {
      const a = m.w * t + m.ph; // blade 0 angle (radians, in front-view plane)
      // angle of the blade closest to straight down (-PI/2)
      let rel = ((a + Math.PI / 2) % (Math.PI / 2) + Math.PI / 2) % (Math.PI / 2);
      if (rel > Math.PI / 4) rel -= Math.PI / 2; // -45..45 deg
      const reach = m.hubY - m.y0 - 0.1;
      const active = Math.abs(rel) < 0.42;
      const tn = Math.tan(rel);
      return {
        angle: a, rel, active,
        x: m.hx + reach * tn, z: m.z,
        vx: m.w * reach / (Math.cos(rel) ** 2), vz: 0,
      };
    }
  }
  return null;
}

// ---- simulation -------------------------------------------------------------
export class Sim {
  constructor(hole) {
    this.h = hole;
    this.time = 0;
    this.pos = [0, 0, 0];
    this.vel = [0, 0, 0];
    this.state = 'rest'; // rest | roll | path | cup | water
    this.events = [];
    this.grounded = true;
    this.surf = null;
    this.restTimer = 0;
    this.shotTime = 0;
    this.lipped = false;
    this.pathSt = null;
    this.recordEvents = true;
  }

  emit(type, v = 0) { if (this.recordEvents) this.events.push({ type, v }); }

  place(x, z) {
    const g = heightAt(this.h, x, z);
    const y = (g > -1e9 ? g : 0) + BALL_R + 0.001;
    this.pos = [x, y, z];
    this.vel = [0, 0, 0];
    this.state = 'rest';
    this.pathSt = null;
    this.restTimer = 0;
    this.shotTime = 0;
    this.grounded = true;
    this.surf = findGround(this.h, x, y, z);
  }

  shoot(angle, power) {
    const sp = powerToSpeed(power);
    // angle: 0 -> -z (forward), measured towards +x
    this.vel = [Math.sin(angle) * sp, 0, -Math.cos(angle) * sp];
    this.state = 'roll';
    this.restTimer = 0;
    this.shotTime = 0;
    this.lipped = false;
    this.emit('putt', sp);
  }

  speed() { const v = this.vel; return Math.hypot(v[0], v[1], v[2]); }

  advance(dt) {
    // advance by dt using fixed sub-steps
    this._acc = (this._acc || 0) + dt;
    let n = 0;
    while (this._acc >= DT && n < 200) { this.step(DT); this._acc -= DT; n++; }
    if (n >= 200) this._acc = 0;
  }

  step(dt) {
    this.time += dt;
    if (this.state === 'path') { this.stepPath(dt); return; }
    if (this.state === 'rest') { this.moverCollide(true); return; }
    if (this.state !== 'roll') return;
    this.shotTime += dt;
    const h = this.h, p = this.pos, v = this.vel;
    const px = p[0], pz = p[2];

    v[1] -= GRAV * dt;
    p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;

    // ground
    const s = findGround(h, p[0], p[1], p[2]);
    const wasGrounded = this.grounded;
    this.grounded = false;
    if (s) {
      const d = (p[1] - (s.a + s.b * p[0] + s.c * p[2])) * s.ny - BALL_R;
      if (d < 0.004) {
        const n = s.n;
        if (d < 0) { p[0] -= n[0] * d; p[1] -= n[1] * d; p[2] -= n[2] * d; }
        const vn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
        if (vn < 0) {
          const props = SURF_PROPS[s.type] || SURF_PROPS.turf;
          const e = vn < -2.2 ? props.e : 0;
          v[0] -= (1 + e) * vn * n[0]; v[1] -= (1 + e) * vn * n[1]; v[2] -= (1 + e) * vn * n[2];
          if (!wasGrounded && vn < -1.2) this.emit(s.type === 'sand' ? 'sandland' : 'land', -vn);
        }
        this.grounded = true;
        if (this.surf && this.surf.type !== s.type && s.type === 'sand') this.emit('sand', this.speed());
        this.surf = s;
      }
    }

    // friction
    const nearWall = this.time - (this.touchT ?? -9) < 0.15;
    if (this.grounded) {
      const s2 = this.surf, n = s2.n, props = SURF_PROPS[s2.type] || SURF_PROPS.turf;
      const vn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
      let tx = v[0] - vn * n[0], ty = v[1] - vn * n[1], tz = v[2] - vn * n[2];
      const sp = Math.hypot(tx, ty, tz);
      const dec = (props.a0 + props.k * sp) * dt;
      const gt = GRAV * Math.sqrt(Math.max(0, 1 - n[1] * n[1]));
      if (sp <= dec) {
        tx = ty = tz = 0;
        if (gt < props.a0 || nearWall) this.restTimer += dt; else this.restTimer = 0;
      } else {
        const f = (sp - dec) / sp; tx *= f; ty *= f; tz *= f;
        if (sp < 0.06 && (gt < props.a0 || nearWall)) this.restTimer += dt; else this.restTimer = 0;
      }
      v[0] = tx + vn * n[0]; v[1] = ty + vn * n[1]; v[2] = tz + vn * n[2];
    } else this.restTimer = 0;

    // obstacles (walls last so they always win)
    this.touching = false;
    this.moverCollide(false);
    for (const c of h.circles) this.collideCircle(c);
    for (const w of h.walls) this.collideWall(w);

    // cup
    const cup = h.cup;
    if (this.grounded && Math.abs(p[1] - BALL_R - cup.y) < 0.08) {
      const dx = p[0] - cup.x, dz = p[2] - cup.z, dist = Math.hypot(dx, dz);
      const hs = Math.hypot(v[0], v[2]);
      if (dist < CUP_R) {
        if (!this.lipped) {
          if (hs < 2.9 || (dist < CUP_R * 0.5 && hs < 4.6)) {
            this.state = 'cup';
            this.emit('cup', hs);
            return;
          }
          // lip-out: deflect & slow
          this.lipped = true;
          const side = (dx * v[2] - dz * v[0]) >= 0 ? 1 : -1;
          const a = 0.32 * side, ca = Math.cos(a), sa = Math.sin(a);
          const nx = v[0] * ca - v[2] * sa, nz = v[0] * sa + v[2] * ca;
          v[0] = nx * 0.82; v[2] = nz * 0.82; v[1] += 0.6;
          this.emit('lip', hs);
        }
      } else if (dist > CUP_R + 0.05) {
        this.lipped = false;
        if (dist < CUP_R + 0.16 && hs < 1.6) {
          v[0] -= dx / dist * 2.6 * dt; v[2] -= dz / dist * 2.6 * dt;
        }
      }
    }

    // paths (loops / pipes)
    for (const pa of h.paths) {
      const en = pa.entry;
      if (en.kind === 'line') {
        if (!this.grounded) continue;
        const a0 = (px - en.x) * en.dx + (pz - en.z) * en.dz;
        const a1 = (p[0] - en.x) * en.dx + (p[2] - en.z) * en.dz;
        const lat = Math.abs((p[0] - en.x) * -en.dz + (p[2] - en.z) * en.dx);
        if (a0 < 0 && a1 >= 0 && lat < en.half && (v[0] * en.dx + v[2] * en.dz) > 0) {
          this.enterPath(pa, Math.hypot(v[0], v[2]));
          return;
        }
      } else if (en.kind === 'mouth') {
        const dx = p[0] - en.x, dz = p[2] - en.z, dist = Math.hypot(dx, dz);
        const hs = Math.hypot(v[0], v[2]);
        if (dist < en.r && this.grounded && hs < 7.5) {
          this.enterPath(pa, Math.max(0.8, hs * 0.4));
          return;
        }
        if (dist < en.r + 0.3 && dist > 1e-4 && hs < 2.2 && this.grounded) {
          v[0] -= dx / dist * 3.5 * dt; v[2] -= dz / dist * 3.5 * dt;
        }
      }
    }

    if (p[1] < h.killY) { this.state = 'water'; this.emit('water'); return; }

    if (this.restTimer > 0.18) {
      this.state = 'rest';
      v[0] = v[1] = v[2] = 0;
      this.emit('stop');
    }
  }

  enterPath(pa, speed) {
    this.state = 'path';
    this.pathSt = { pa, s: 0, sp: speed, idx: 0 };
    this.emit(pa.kind === 'pipe' ? 'pipe' : 'loop', speed);
  }

  stepPath(dt) {
    const st = this.pathSt, pa = st.pa;
    this.shotTime += dt;
    // locate segment
    let i = st.idx;
    const S = pa.s;
    while (i < S.length - 2 && st.s > S[i + 1]) i++;
    while (i > 0 && st.s < S[i]) i--;
    st.idx = i;
    const a = pa.pts[i], b = pa.pts[i + 1];
    const segL = S[i + 1] - S[i] || 1e-6;
    const dyds = (b[1] - a[1]) / segL;
    const sign = st.sp >= 0 ? 1 : -1;
    st.sp += (-GRAV * dyds - sign * (0.45 + 0.06 * Math.abs(st.sp))) * dt;
    if (Math.abs(st.sp) < 0.05 && Math.abs(dyds) < 0.05) st.sp = 0.3 * (pa.stallDir || 1); // never stall on flat bits
    st.s += st.sp * dt;
    const f = clamp((st.s - S[i]) / segL, 0, 1);
    const p = this.pos;
    p[0] = a[0] + (b[0] - a[0]) * f; p[1] = a[1] + (b[1] - a[1]) * f; p[2] = a[2] + (b[2] - a[2]) * f;
    const tx = (b[0] - a[0]) / segL, ty = (b[1] - a[1]) / segL, tz = (b[2] - a[2]) / segL;
    this.vel = [tx * st.sp, ty * st.sp, tz * st.sp];

    // falling off an inverted loop section
    const k = pa.kappa[i], iny = pa.iny[i];
    if (k > 0 && st.sp * st.sp * k + GRAV * iny < 0) {
      this.state = 'roll'; this.grounded = false; this.pathSt = null;
      this.emit('fall');
      return;
    }
    if (st.s <= 0) {
      const a0 = pa.pts[0], b0 = pa.pts[1];
      const L = Math.hypot(b0[0] - a0[0], b0[2] - a0[2]) || 1;
      this.pos = [a0[0] - (b0[0] - a0[0]) / L * 0.02, a0[1], a0[2] - (b0[2] - a0[2]) / L * 0.02];
      const sp = Math.abs(st.sp);
      this.vel = [-(b0[0] - a0[0]) / L * sp, 0, -(b0[2] - a0[2]) / L * sp];
      this.state = 'roll'; this.pathSt = null; this.grounded = true;
      return;
    }
    if (st.s >= pa.L) {
      const n = pa.pts.length, e = pa.pts[n - 1], d = pa.pts[n - 2];
      const L = Math.hypot(e[0] - d[0], e[2] - d[2]) || 1;
      this.pos = [e[0], e[1], e[2]];
      const sp = Math.max(0.3, st.sp);
      this.vel = [(e[0] - d[0]) / L * sp, 0, (e[2] - d[2]) / L * sp];
      this.state = 'roll'; this.pathSt = null; this.grounded = true;
      this.emit('pathexit', sp);
    }
  }

  collideWall(w) {
    const p = this.pos;
    const ex = w.x1 - w.x0, ez = w.z1 - w.z0;
    let t = ((p[0] - w.x0) * ex + (p[2] - w.z0) * ez) / w.len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cx = w.x0 + ex * t, cz = w.z0 + ez * t;
    let dx = p[0] - cx, dz = p[2] - cz;
    const d2 = dx * dx + dz * dz, R = BALL_R + w.th * 0.5;
    if (d2 >= R * R) return;
    const base = w.b0 + (w.b1 - w.b0) * t, top = w.t0 + (w.t1 - w.t0) * t;
    if (p[1] - BALL_R * 0.7 > top || p[1] + BALL_R < base) return;
    let d = Math.sqrt(d2);
    if (d < 1e-6) {
      dx = -ez; dz = ex; d = Math.hypot(dx, dz);
      if (dx * this.vel[0] + dz * this.vel[2] > 0) { dx = -dx; dz = -dz; }
    }
    const nx = dx / d, nz = dz / d;
    p[0] += nx * (R - d); p[2] += nz * (R - d);
    this.touching = true; this.touchT = this.time;
    this.impact(nx, nz, 0, 0, w.e, 'wall', 0);
  }

  collideCircle(c) {
    const p = this.pos;
    let dx = p[0] - c.x, dz = p[2] - c.z;
    const R = BALL_R + c.r, d2 = dx * dx + dz * dz;
    if (d2 >= R * R) return;
    if (p[1] - BALL_R * 0.7 > c.y1 || p[1] + BALL_R < c.y0) return;
    let d = Math.sqrt(d2);
    if (d < 1e-6) { dx = 1; dz = 0; d = 1; }
    const nx = dx / d, nz = dz / d;
    p[0] += nx * (R - d); p[2] += nz * (R - d);
    if (!c.kick) { this.touching = true; this.touchT = this.time; }
    this.impact(nx, nz, 0, 0, c.e, c.kick ? 'bumper' : 'post', c.kick || 0, c);
  }

  collideBox(cx, cz, hx, hz, vbx, vbz, e, kind, ref) {
    const p = this.pos;
    const qx = clamp(p[0], cx - hx, cx + hx), qz = clamp(p[2], cz - hz, cz + hz);
    const dx = p[0] - qx, dz = p[2] - qz, d2 = dx * dx + dz * dz;
    if (d2 >= BALL_R * BALL_R) return false;
    let nx, nz, pen;
    if (d2 > 1e-12) { const d = Math.sqrt(d2); nx = dx / d; nz = dz / d; pen = BALL_R - d; }
    else {
      const ox = hx - Math.abs(p[0] - cx), oz = hz - Math.abs(p[2] - cz);
      if (ox < oz) { nx = Math.sign(p[0] - cx) || 1; nz = 0; pen = ox + BALL_R; }
      else { nx = 0; nz = Math.sign(p[2] - cz) || 1; pen = oz + BALL_R; }
    }
    p[0] += nx * pen; p[2] += nz * pen;
    this.impact(nx, nz, vbx, vbz, e, kind, 0, ref);
    return true;
  }

  // hammer head: a capsule along x; contact normal always gets a push out of the swing lane
  collideHammer(ps, m) {
    const p = this.pos;
    const half = m.hx - m.hz;
    const qx = clamp(p[0], ps.x - half, ps.x + half);
    let dx = p[0] - qx, dz = p[2] - ps.z;
    const R = BALL_R + m.hz, d2 = dx * dx + dz * dz;
    if (d2 >= R * R) return false;
    if (Math.abs(dz) < 0.06) dz = 0.06; // bias towards +z (back towards the tee)
    let d = Math.hypot(dx, dz);
    const nx = dx / d, nz = dz / d;
    p[0] += nx * Math.max(0, R - d); p[2] += nz * Math.max(0, R - d);
    this.impact(nx, nz, ps.vx, 0, 0.55, 'hammer', 0, m);
    // a little shove out of the lane so a ball can never be trapped under the swing
    this.vel[2] += Math.sign(dz) * 0.6;
    return true;
  }

  collideSeg(x0, z0, x1, z1, th, vfn, e, kind, ref) {
    const p = this.pos;
    const ex = x1 - x0, ez = z1 - z0, l2 = ex * ex + ez * ez;
    let t = ((p[0] - x0) * ex + (p[2] - z0) * ez) / l2;
    t = clamp(t, 0, 1);
    const cx = x0 + ex * t, cz = z0 + ez * t;
    let dx = p[0] - cx, dz = p[2] - cz;
    const R = BALL_R + th * 0.5, d2 = dx * dx + dz * dz;
    if (d2 >= R * R) return false;
    let d = Math.sqrt(d2);
    if (d < 1e-6) { dx = -ez; dz = ex; d = Math.hypot(dx, dz); }
    const nx = dx / d, nz = dz / d;
    p[0] += nx * (R - d); p[2] += nz * (R - d);
    const vb = vfn(cx, cz);
    this.impact(nx, nz, vb[0], vb[1], e, kind, 0, ref);
    return true;
  }

  moverCollide(resting) {
    const h = this.h, p = this.pos, t = this.time;
    let hit = false;
    for (const m of h.movers) {
      if (p[1] - BALL_R > m.y0 + (m.hgt || 0.4) && m.type !== 'pendulum') continue;
      const ps = moverPose(m, t);
      if (m.type === 'slider') {
        hit = this.collideBox(ps.x, ps.z, m.hx, m.hz, ps.vx, ps.vz, 0.6, 'block', m) || hit;
      } else if (m.type === 'pendulum') {
        if (ps.y - m.bobH > p[1] + BALL_R * 0.8) continue;
        hit = this.collideHammer(ps, m) || hit;
      } else if (m.type === 'windmill') {
        if (!ps.active) continue;
        if (ps.x < m.hx - m.half - 0.3 || ps.x > m.hx + m.half + 0.3) continue;
        hit = this.collideBox(ps.x, ps.z, m.bladeW, 0.06, ps.vx, 0, 0.45, 'blade', m) || hit;
      } else if (m.type === 'spinner') {
        const L = m.L, w = m.w;
        hit = this.collideSeg(m.cx - ps.ux * L, m.cz - ps.uz * L, m.cx + ps.ux * L, m.cz + ps.uz * L, m.th,
          (qx, qz) => [-w * (qz - m.cz), w * (qx - m.cx)], 0.5, 'spinner', m) || hit;
      }
    }
    if (hit && resting) {
      this.state = 'roll'; this.restTimer = 0; this.shotTime = 0; this.pushed = true;
    }
  }

  impact(nx, nz, vbx, vbz, e, kind, kick, ref) {
    const v = this.vel;
    const rvx = v[0] - vbx, rvz = v[2] - vbz;
    const vn = rvx * nx + rvz * nz;
    if (vn >= 0) {
      // already separating relative to obstacle; make sure we're not slower than a pusher
      return;
    }
    const j = -(1 + e) * vn;
    v[0] += j * nx; v[2] += j * nz;
    const tx = -nz, tz = nx;
    const vt = (v[0] - vbx) * tx + (v[2] - vbz) * tz;
    v[0] -= vt * 0.05 * tx; v[2] -= vt * 0.05 * tz;
    if (kick) {
      const out = v[0] * nx + v[2] * nz;
      if (out < kick) { v[0] += (kick - out) * nx; v[2] += (kick - out) * nz; }
    }
    if (this.recordEvents) this.events.push({ type: kind, v: -vn, ref });
  }
}

// Simulate a whole shot headlessly. Returns final state info.
export function simulateShot(hole, x, z, angle, power, t0 = 0, maxT = 25) {
  const sim = new Sim(hole);
  sim.recordEvents = false;
  sim.place(x, z);
  sim.time = t0;
  sim.shoot(angle, power);
  let t = 0;
  while (t < maxT && (sim.state === 'roll' || sim.state === 'path')) { sim.step(DT); t += DT; }
  return { state: sim.state, x: sim.pos[0], y: sim.pos[1], z: sim.pos[2], t, time: sim.time };
}
