// Track centre-line sampling and projection maths (no rendering here).
import * as THREE from 'three';

const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

function smoothArray(src, radius, passes = 1) {
  const n = src.length;
  let a = Float32Array.from(src);
  for (let p = 0; p < passes; p++) {
    const out = new Float32Array(n);
    let sum = 0;
    for (let j = -radius; j <= radius; j++) sum += a[(j + n) % n];
    for (let i = 0; i < n; i++) {
      out[i] = sum / (radius * 2 + 1);
      sum += a[(i + radius + 1) % n] - a[(i - radius + n) % n];
    }
    a = out;
  }
  return a;
}

export class TrackData {
  constructor(def) {
    this.def = def;
    this.halfWidth = def.halfWidth;
    this.wall = def.halfWidth + def.runoff;
    this.kerbW = 1.4;
    const curve = new THREE.CatmullRomCurve3(def.points.map((p) => new THREE.Vector3(p[0], p[1], p[2])), true, 'centripetal');
    this.length = curve.getLength();
    const N = (this.N = Math.round(this.length / 2));
    this.ds = this.length / N;
    const pts = curve.getSpacedPoints(N);
    pts.pop();
    const px = (this.px = new Float32Array(N));
    const py = (this.py = new Float32Array(N));
    const pz = (this.pz = new Float32Array(N));
    for (let i = 0; i < N; i++) { px[i] = pts[i].x; py[i] = pts[i].y; pz[i] = pts[i].z; }
    // gentle vertical smoothing so the road surface has no kinks
    this.py = smoothArray(py, 6, 2);
    const tx = (this.tx = new Float32Array(N));
    const tz = (this.tz = new Float32Array(N));
    const rx = (this.rx = new Float32Array(N));
    const rz = (this.rz = new Float32Array(N));
    const heading = new Float32Array(N);
    const grade = (this.grade = new Float32Array(N));
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N, b = (i + 1) % N;
      let dx = px[b] - px[a], dz = pz[b] - pz[a];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      tx[i] = dx; tz[i] = dz;
      rx[i] = -dz; rz[i] = dx;
      heading[i] = Math.atan2(dx, dz);
      grade[i] = (this.py[b] - this.py[a]) / l;
    }
    this.heading = heading;
    const k = new Float32Array(N);
    for (let i = 0; i < N; i++) k[i] = wrapAngle(heading[(i + 1) % N] - heading[i]) / this.ds;
    this.k = smoothArray(k, 5, 2);
    this.kWide = smoothArray(k, 18, 2);
    const bank = new Float32Array(N);
    for (let i = 0; i < N; i++) bank[i] = THREE.MathUtils.clamp(this.k[i] * 6.5, -0.14, 0.14);
    this.bank = smoothArray(bank, 14, 2);
    this.tanBank = this.bank.map((b) => Math.tan(b));
    this._buildRacingLine();
  }

  _buildRacingLine() {
    const N = this.N, hw = this.halfWidth;
    const off = new Float32Array(N);
    for (let i = 0; i < N; i++) off[i] = -THREE.MathUtils.clamp(this.kWide[i] * 120, -1, 1) * (hw - 2.6);
    this.racing = smoothArray(off, 10, 2);
  }

  // max-speed profile for a given lateral grip, with braking look-ahead
  speedProfile(aLat, vMax, decel) {
    const N = this.N;
    const v = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const kk = Math.max(Math.abs(this.k[i]), 1e-4);
      v[i] = Math.min(vMax, Math.sqrt(aLat / kk));
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let j = N * 2 - 1; j >= 0; j--) {
        const i = j % N, n = (i + 1) % N;
        const lim = Math.sqrt(v[n] * v[n] + 2 * decel * this.ds);
        if (v[i] > lim) v[i] = lim;
      }
    }
    return v;
  }

  wrapF(f) { const N = this.N; f %= N; return f < 0 ? f + N : f; }

  // linear interpolation of a per-sample array at fractional index
  sample(arr, f) {
    const N = this.N;
    f = this.wrapF(f);
    const i = Math.floor(f), t = f - i;
    return arr[i] * (1 - t) + arr[(i + 1) % N] * t;
  }

  // world position of a point at fractional index f and lateral offset u (on road surface)
  pointAt(f, u, out) {
    const N = this.N;
    f = this.wrapF(f);
    const i = Math.floor(f), t = f - i, j = (i + 1) % N;
    const x = this.px[i] * (1 - t) + this.px[j] * t;
    const z = this.pz[i] * (1 - t) + this.pz[j] * t;
    const y = this.py[i] * (1 - t) + this.py[j] * t;
    const rxx = this.rx[i] * (1 - t) + this.rx[j] * t;
    const rzz = this.rz[i] * (1 - t) + this.rz[j] * t;
    const tb = this.tanBank[i] * (1 - t) + this.tanBank[j] * t;
    out.x = x + rxx * u;
    out.z = z + rzz * u;
    out.y = y + u * tb;
    return out;
  }

  headingAt(f) {
    const N = this.N;
    f = this.wrapF(f);
    const i = Math.floor(f), t = f - i, j = (i + 1) % N;
    return this.heading[i] + wrapAngle(this.heading[j] - this.heading[i]) * t;
  }

  // Project world (x,z) onto the centre line. hint = previous fractional index or -1 for global search.
  project(x, z, hint, out) {
    const N = this.N, px = this.px, pz = this.pz;
    let best = -1, bestD = Infinity;
    if (hint < 0) {
      for (let i = 0; i < N; i += 2) {
        const d = (px[i] - x) ** 2 + (pz[i] - z) ** 2;
        if (d < bestD) { bestD = d; best = i; }
      }
      hint = best;
    }
    const c = Math.round(hint);
    bestD = Infinity;
    for (let o = -14; o <= 14; o++) {
      const i = (((c + o) % N) + N) % N;
      const d = (px[i] - x) ** 2 + (pz[i] - z) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    // refine on the segment best->next or prev->best
    let i0 = best, i1 = (best + 1) % N;
    let sx = px[i1] - px[i0], sz = pz[i1] - pz[i0];
    let t = ((x - px[i0]) * sx + (z - pz[i0]) * sz) / (sx * sx + sz * sz);
    if (t < 0) {
      i1 = i0; i0 = (best - 1 + N) % N;
      sx = px[i1] - px[i0]; sz = pz[i1] - pz[i0];
      t = ((x - px[i0]) * sx + (z - pz[i0]) * sz) / (sx * sx + sz * sz);
    }
    t = Math.min(1, Math.max(0, t));
    const f = i0 + t;
    const cx = px[i0] + sx * t, cz = pz[i0] + sz * t;
    const rxx = this.rx[i0] * (1 - t) + this.rx[i1] * t;
    const rzz = this.rz[i0] * (1 - t) + this.rz[i1] * t;
    const u = (x - cx) * rxx + (z - cz) * rzz;
    const tb = this.tanBank[i0] * (1 - t) + this.tanBank[i1] * t;
    out.f = f;
    out.u = u;
    out.y = this.py[i0] * (1 - t) + this.py[i1] * t + u * tb;
    out.bank = this.bank[i0] * (1 - t) + this.bank[i1] * t;
    out.grade = this.grade[i0] * (1 - t) + this.grade[i1] * t;
    out.tx = this.tx[i0] * (1 - t) + this.tx[i1] * t;
    out.tz = this.tz[i0] * (1 - t) + this.tz[i1] * t;
    out.rx = rxx;
    out.rz = rzz;
    return out;
  }
}

export { wrapAngle, smoothArray };
