// Digital clay: describe a form as smoothly blended volumes (a signed distance field) and get back one
// continuous, smooth-shaded mesh. Runs once at load; nothing here is evaluated per frame.
import * as THREE from 'three';

const smin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);

export class Clay {
  constructor() { this.ops = []; }
  _push(f, k, mode) { this.ops.push({ f, k, mode }); return this; }
  // tapered capsule from a (radius ra) to b (radius rb); squash scales thickness per axis
  cone(a, b, ra, rb, k = 0.05, mode = 1, squash = null) {
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz || 1e-9;
    const [sx, sy, sz] = squash || [1, 1, 1], ms = Math.min(sx, sy, sz);
    return this._push((x, y, z) => {
      const px = x - a[0], py = y - a[1], pz = z - a[2];
      const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / l2));
      return (Math.hypot((px - bx * t) / sx, (py - by * t) / sy, (pz - bz * t) / sz) - (ra + (rb - ra) * t)) * ms;
    }, k, mode);
  }
  ball(c, r, k = 0.05, mode = 1, rot = null) {
    const [rx, ry, rz] = typeof r === 'number' ? [r, r, r] : r;
    const q = rot && new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).transpose().elements;
    return this._push((x, y, z) => {
      let px = x - c[0], py = y - c[1], pz = z - c[2];
      if (q) { const a = q[0] * px + q[4] * py + q[8] * pz, b = q[1] * px + q[5] * py + q[9] * pz; pz = q[2] * px + q[6] * py + q[10] * pz; px = a; py = b; }
      const k0 = Math.hypot(px / rx, py / ry, pz / rz), k1 = Math.hypot(px / (rx * rx), py / (ry * ry), pz / (rz * rz));
      return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
    }, k, mode);
  }
  box(c, h, round = 0.02, k = 0.05, mode = 1) {
    return this._push((x, y, z) => {
      const qx = Math.abs(x - c[0]) - h[0] + round, qy = Math.abs(y - c[1]) - h[1] + round, qz = Math.abs(z - c[2]) - h[2] + round;
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - round;
    }, k, mode);
  }
  // both sides of the z (or x) mirror plane
  pair(axis, fn) { for (const s of [-1, 1]) fn(s, (p) => { const q = [...p]; q[axis] *= s; return q; }); return this; }
  cut(name, ...args) { return this[name](...args); }
  // keep only the part where fn < 0
  clip(fn, k = 0.005) { return this._push(fn, k, 2); }
  // surface relief: fn returns a height added to the surface
  relief(fn) { return this._push(fn, 0, 3); }
  at(x, y, z) {
    let d = 1e3;
    for (const o of this.ops) {
      const v = o.f(x, y, z);
      if (o.mode === 1) d = smin(d, v, o.k);
      else if (o.mode === -1) d = smax(d, -v, o.k);
      else if (o.mode === 2) d = smax(d, v, o.k);
      else d -= v;
    }
    return d;
  }

  // Naive surface nets. cell = grid size.
  mesh(min, max, cell, uvScale = 1) {
    const nx = Math.ceil((max[0] - min[0]) / cell) + 1, ny = Math.ceil((max[1] - min[1]) / cell) + 1, nz = Math.ceil((max[2] - min[2]) / cell) + 1;
    const F = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx;) {
      const v = this.at(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
      F[id(i, j, k)] = v; i++;
      // far from the surface: skip ahead, the field cannot cross zero that quickly
      for (let n = Math.floor((Math.abs(v) * 0.5) / cell) - 1; n > 0 && i < nx; n--) F[id(i++, j, k)] = v;
    }
    const pos = [], vi = new Int32Array(nx * ny * nz).fill(-1), idx = [];
    const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
    const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const f = new Float32Array(8);
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let m = 0;
      for (let c = 0; c < 8; c++) { f[c] = F[id(i + C[c][0], j + C[c][1], k + C[c][2])]; if (f[c] < 0) m |= 1 << c; }
      if (m === 0 || m === 255) continue;
      let x = 0, y = 0, z = 0, n = 0;
      for (const [a, b] of E) {
        if ((f[a] < 0) === (f[b] < 0)) continue;
        const t = f[a] / (f[a] - f[b]);
        x += C[a][0] + (C[b][0] - C[a][0]) * t; y += C[a][1] + (C[b][1] - C[a][1]) * t; z += C[a][2] + (C[b][2] - C[a][2]) * t; n++;
      }
      vi[id(i, j, k)] = pos.length / 3;
      pos.push(min[0] + (i + x / n) * cell, min[1] + (j + y / n) * cell, min[2] + (k + z / n) * cell);
    }
    const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const s = F[id(i, j, k)] < 0;
      if (s !== (F[id(i + 1, j, k)] < 0)) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i, j - 1, k)], !s);
      if (s !== (F[id(i, j + 1, k)] < 0)) quad(vi[id(i - 1, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], vi[id(i, j, k - 1)], !s);
      if (s !== (F[id(i, j, k + 1)] < 0)) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i, j, k)], vi[id(i - 1, j, k)], !s);
    }
    const nor = new Float32Array(pos.length), uv = new Float32Array((pos.length / 3) * 2), e = cell * 0.6;
    for (let v = 0; v < pos.length; v += 3) {
      const x = pos[v], y = pos[v + 1], z = pos[v + 2];
      const gx = this.at(x + e, y, z) - this.at(x - e, y, z), gy = this.at(x, y + e, z) - this.at(x, y - e, z), gz = this.at(x, y, z + e) - this.at(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1;
      nor[v] = gx / l; nor[v + 1] = gy / l; nor[v + 2] = gz / l;
      const d = this.at(x, y, z); // settle onto the true surface
      pos[v] -= nor[v] * d * 0.9; pos[v + 1] -= nor[v + 1] * d * 0.9; pos[v + 2] -= nor[v + 2] * d * 0.9;
      uv[(v / 3) * 2] = (x + z * 0.7) * uvScale; uv[(v / 3) * 2 + 1] = y * uvScale;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }
}

// Bind a sculpted garment to animated joints. bones: [{ joint, a, b, r }] segments in the sculpting pose.
export function skinWeights(geo, bones, sharp = 5) {
  const p = geo.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const w = bones.map((b, k) => {
      const dx = b.b[0] - b.a[0], dy = b.b[1] - b.a[1], dz = b.b[2] - b.a[2];
      const t = Math.max(0, Math.min(1, ((x - b.a[0]) * dx + (y - b.a[1]) * dy + (z - b.a[2]) * dz) / (dx * dx + dy * dy + dz * dz)));
      return [k, Math.pow(b.r / (Math.hypot(x - b.a[0] - dx * t, y - b.a[1] - dy * t, z - b.a[2] - dz * t) + 1e-4), sharp)];
    }).sort((u, v) => v[1] - u[1]).slice(0, 4);
    const sum = w.reduce((s, q) => s + q[1], 0);
    w.forEach((q, k) => { si[i * 4 + k] = q[0]; sw[i * 4 + k] = q[1] / sum; });
  }
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return geo;
}
