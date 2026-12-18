// Putt Planet — course definition. Pure data + helpers (no three.js).
import { BALL_R, heightAt } from './physics.js';

const PI = Math.PI;

// ---------- surface helpers ----------
function surf(pts3, type = 'turf', pri = 0, extra = {}) {
  // find three non-collinear points to define the plane
  const p1 = pts3[0];
  let nx = 0, ny = 0, nz = 0;
  for (let i = 1; i < pts3.length - 1 && Math.abs(ny) < 1e-9; i++) {
    const p2 = pts3[i], p3 = pts3[i + 1];
    const ux = p2[0] - p1[0], uy = p2[1] - p1[1], uz = p2[2] - p1[2];
    const vx = p3[0] - p1[0], vy = p3[1] - p1[1], vz = p3[2] - p1[2];
    nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
  }
  if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const b = -nx / ny, c = -nz / ny, a = p1[1] - b * p1[0] - c * p1[2];
  const L = Math.hypot(nx, ny, nz);
  const poly = pts3.map(p => [p[0], p[2]]);
  let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
  for (const [x, z] of poly) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); minz = Math.min(minz, z); maxz = Math.max(maxz, z); }
  return { poly, pts3, a, b, c, n: [nx / L, ny / L, nz / L], ny: ny / L, type, pri,
    minx: minx - 1e-6, maxx: maxx + 1e-6, minz: minz - 1e-6, maxz: maxz + 1e-6, ...extra };
}
const flatPoly = (pts2, y = 0, type, pri) => surf(pts2.map(([x, z]) => [x, y, z]), type, pri);
const rect = (x0, z0, x1, z1, y = 0, type, pri) => flatPoly([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y, type, pri);
// ramp along z: height y0 at z0 -> y1 at z1
const rampZ = (x0, x1, z0, z1, y0, y1) => surf([[x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]]);
function arcPts(cx, cz, r, a0, a1, n) {
  const out = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
  return out;
}
const halfDisc = (cx, cz, r, a0, a1, y = 0, n = 14) => flatPoly(arcPts(cx, cz, r, a0, a1, n), y);
const disc = (cx, cz, r, y = 0, n = 28, type, pri) => flatPoly(arcPts(cx, cz, r, 0, 2 * PI, n).slice(0, n), y, type, pri);
const ellipse = (cx, cz, rx, rz, y = 0, n = 14, type = 'sand', pri = 1) => {
  const p = [];
  for (let i = 0; i < n; i++) { const a = i / n * 2 * PI; p.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]); }
  return flatPoly(p, y, type, pri);
};
// annular arc as triangles; heightFn(frac, radialFrac) -> y
function annulus(cx, cz, r0, r1, a0, a1, n, hf) {
  const out = [];
  const P = (i, inner) => {
    const f = i / n, a = a0 + (a1 - a0) * f, r = inner ? r0 : r1;
    return [cx + Math.cos(a) * r, hf(f, inner ? 0 : 1), cz + Math.sin(a) * r];
  };
  for (let i = 0; i < n; i++) {
    const A = P(i, true), B = P(i + 1, true), C = P(i + 1, false), D = P(i, false);
    out.push(surf([A, B, C]), surf([A, C, D]));
  }
  return out;
}

// ---------- walls ----------
// w(points, opts) — polyline wall; opts: closed, h, invisible, base, top, e
function W(pts, o = {}) { return { pts, ...o }; }

// Catmull-Rom sampling for path elements
function catmull(pts, perSeg = 16) {
  const out = [];
  const P = i => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let j = 0; j < perSeg; j++) {
      const t = j / perSeg, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map(k => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t +
        (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}

const R = BALL_R;

// ---------- the nine holes ----------
function hole1() {
  return {
    name: 'First Tee', par: 2, tee: [0, 0], cup: [0, -12.6],
    surfaces: [
      rect(-1.3, 1.2, 1.3, -5),
      rampZ(-1.3, 1.3, -5, -6, 0, 0.15),
      rect(-1.3, -6, 1.3, -7, 0.15),
      rampZ(-1.3, 1.3, -7, -8, 0.15, 0),
      rect(-1.3, -8, 1.3, -13),
      halfDisc(0, -13, 1.3, PI, 2 * PI),
    ],
    walls: [W([[-1.3, 1.2], [-1.3, -13], ...arcPts(0, -13, 1.3, PI, 2 * PI, 10).slice(1, -1), [1.3, -13], [1.3, 1.2]], { closed: true })],
    circles: [], movers: [], paths: [],
    waypoints: [[0, 0], [0, -12.6]],
    islands: [{ core: [[-1.5, 2.2], [1.5, 2.2], [1.6, -13.5], [0, -14.6], [-1.6, -13.5]], m: 1.8 }],
    props: [
      { t: 'palm', x: -2.6, z: -2.5, s: 1.0, r: 0.3 }, { t: 'palm', x: 2.7, z: -9.5, s: 1.15, r: 2 },
      { t: 'rock', x: 2.6, z: -1.0, s: 0.5 }, { t: 'rock', x: -2.4, z: -11, s: 0.7 },
      { t: 'bush', x: -2.5, z: -7, s: 0.8 }, { t: 'bush', x: 2.5, z: -5, s: 0.6 },
      { t: 'flowers', x: 2.2, z: 0.8 }, { t: 'flowers', x: -2.3, z: -13 },
      { t: 'sign', x: -2.0, z: 1.6 },
    ],
  };
}

function hole2() {
  return {
    name: 'Dog Leg', par: 3, tee: [0, 0], cup: [9.4, -9],
    surfaces: [
      rect(-1.3, 1.2, 1.3, -10.3),
      rect(1.3, -7.7, 10, -10.3),
      halfDisc(10, -9, 1.3, -PI / 2, PI / 2),
    ],
    walls: [W([[-1.3, 1.2], [-1.3, -8.6], [0.4, -10.3], [10, -10.3], ...arcPts(10, -9, 1.3, -PI / 2, PI / 2, 10).slice(1, -1),
      [10, -7.7], [1.3, -7.7], [1.3, 1.2]], { closed: true })],
    circles: [{ x: 1.3, z: -7.7, r: 0.18, h: 0.32, e: 0.7, kind: 'post' }, { x: 5.6, z: -9.6, r: 0.26, h: 0.3, e: 0.75, kind: 'rock' }],
    movers: [], paths: [],
    waypoints: [[0, 0], [0, -9], [9.4, -9]],
    islands: [{ core: [[-1.6, 2.2], [1.6, 2.2], [1.6, -10.6], [-1.6, -10.6]], m: 1.6 }, { core: [[1.6, -7.4], [10.2, -7.4], [11.6, -9], [10.2, -10.6], [1.6, -10.6]], m: 1.6 }],
    props: [
      { t: 'palm', x: 2.9, z: -4.6, s: 1.2, r: 1 }, { t: 'palm', x: 5.5, z: -6.3, s: 0.95, r: 4 },
      { t: 'bush', x: 2.6, z: -6.5, s: 0.9 }, { t: 'rock', x: -2.6, z: -10.8, s: 0.8 },
      { t: 'rock', x: 8, z: -11.6, s: 0.6 }, { t: 'flowers', x: 7.5, z: -6.5 }, { t: 'flowers', x: -2.4, z: -3 },
      { t: 'sign', x: -2.0, z: 1.6 }, { t: 'palm', x: -2.8, z: -6, s: 1.0, r: 5 },
    ],
  };
}

function hole3() {
  return {
    name: 'Leap of Faith', par: 3, tee: [0, -0.2], cup: [0, -13.6],
    surfaces: [
      rect(-1.3, 1.2, 1.3, -3.4),
      rampZ(-1.3, 1.3, -3.4, -6, 0, 0.6),
      rect(-1.8, -8.2, 1.8, -15),
      halfDisc(0, -15, 1.8, PI, 2 * PI),
    ],
    walls: [
      W([[-1.3, -6], [-1.3, 1.2], [1.3, 1.2], [1.3, -6]]),
      W([[-1.8, -8.2], [-1.8, -15], ...arcPts(0, -15, 1.8, PI, 2 * PI, 12).slice(1, -1), [1.8, -15], [1.8, -8.2]]),
      W([[-1.8, -8.2], [1.8, -8.2]], { invisible: true, base: -1.2, top: 0 }),
      W([[-1.3, -6.0], [1.3, -6.0]], { invisible: true, base: -1.2, top: 0.6 - 0.04, th: 0.04 }),
    ],
    circles: [], movers: [], paths: [],
    waypoints: [[0, 0], [0, -6], [0, -13.6]],
    islands: [
      { core: [[-1.8, 2.0], [1.8, 2.0], [1.8, -4.6], [-1.8, -4.6]], m: 1.0 },
      { core: [[-2.2, -9.8], [2.2, -9.8], [2.2, -15.2], [0, -17], [-2.2, -15.2]], m: 1.0 },
    ],
    props: [
      { t: 'palm', x: -2.3, z: 0.5, s: 0.9, r: 2 }, { t: 'rock', x: 2.3, z: -3.6, s: 0.6 },
      { t: 'palm', x: 2.7, z: -11, s: 1.1, r: 1 }, { t: 'palm', x: -2.8, z: -14.5, s: 1.0, r: 3 },
      { t: 'rock', x: -2.6, z: -10.2, s: 0.5 }, { t: 'flowers', x: 2.5, z: -15.5 }, { t: 'bush', x: 2.2, z: 1.2, s: 0.6 },
      { t: 'sign', x: -2.0, z: 1.6 }, { t: 'buoy', x: -3.4, z: -7.2 }, { t: 'buoy', x: 3.4, z: -7.0 },
    ],
  };
}

function hole4() {
  // loop parameters
  const LR = 0.75, cz = -5.0, shift = 0.5;
  const pts = [], kappa = [], iny = [];
  const push = (p, k, ny) => { pts.push(p); kappa.push(k); iny.push(ny); };
  push([0, R, -4.7], 0, 1);
  push([0, R, -4.85], 0, 1);
  const N = 120;
  for (let i = 0; i <= N; i++) {
    const th = i / N * 2 * PI;
    push([shift * th / (2 * PI), R + LR - LR * Math.cos(th), cz - LR * Math.sin(th)], 1 / LR, Math.cos(th));
  }
  for (let z = cz - 0.15; z >= -6.4; z -= 0.15) push([shift, R, z], 0, 1);
  push([shift, R, -6.5], 0, 1);
  const loop = { kind: 'loop', stallDir: -1, pts, kappa, iny, entry: { kind: 'line', x: 0, z: -4.7, dx: 0, dz: -1, half: 0.5 },
    vis: { center: [0.25, R + LR, cz], LR, shift } };
  return {
    name: 'Loop-de-Loop', par: 3, tee: [0, 0], cup: [0.25, -11.9],
    surfaces: [
      rect(-1.3, 1.2, 1.3, -3),
      flatPoly([[-1.3, -3], [1.3, -3], [0.5, -4.6], [-0.5, -4.6]]),
      rect(-0.5, -4.6, 1.0, -6.6),
      flatPoly([[-0.5, -6.6], [1.0, -6.6], [1.8, -8.2], [-1.3, -8.2]]),
      rect(-1.3, -8.2, 1.8, -12.6),
      halfDisc(0.25, -12.6, 1.55, PI, 2 * PI),
    ],
    walls: [W([[-1.3, 1.2], [-1.3, -3], [-0.5, -4.6], [-0.5, -6.6], [-1.3, -8.2], [-1.3, -12.6],
      ...arcPts(0.25, -12.6, 1.55, PI, 2 * PI, 12).slice(1, -1), [1.8, -12.6], [1.8, -8.2], [1.0, -6.6], [1.0, -4.6], [0.5, -4.6],
      [1.3, -3], [1.3, 1.2]], { closed: true })],
    circles: [{ x: -0.5, z: -10, r: 0.24, h: 0.3, e: 0.9, kick: 4.5, kind: 'bumper' }, { x: 1.0, z: -9.4, r: 0.24, h: 0.3, e: 0.9, kick: 4.5, kind: 'bumper' }],
    movers: [], paths: [loop],
    waypoints: [[0, 0], [0, -4.6], [0.5, -6.6], [0.25, -11.9]],
    islands: [{ core: [[-1.6, 2.2], [1.6, 2.2], [2.1, -8], [2.0, -13], [0.25, -14.4], [-1.6, -13]], m: 1.6 }],
    props: [
      { t: 'palm', x: -2.5, z: -5.5, s: 1.1, r: 0.5 }, { t: 'palm', x: 2.9, z: -3.5, s: 1.0, r: 2 },
      { t: 'rock', x: 2.8, z: -9, s: 0.7 }, { t: 'bush', x: -2.6, z: -10, s: 0.8 }, { t: 'flowers', x: 2.5, z: 0.5 },
      { t: 'flowers', x: -2.3, z: -1.8 }, { t: 'sign', x: -2.0, z: 1.6 }, { t: 'rock', x: -2.3, z: -13.5, s: 0.5 },
    ],
  };
}

function hole5() {
  const wm = { type: 'windmill', hx: 0, z: -6.12, hubY: 2.05, bladeLen: 1.95, w: 1.35, ph: 0.4, half: 0.45, bladeW: 0.26, hgt: 1 };
  return {
    name: 'The Windmill', par: 3, tee: [0, 0], cup: [0.6, -12.2],
    surfaces: [
      rect(-1.5, 1.2, 1.5, -6.2),
      rect(-0.45, -6.2, 0.45, -7.8),
      rect(-1.5, -7.8, 1.5, -12.5),
      halfDisc(0, -12.5, 1.5, PI, 2 * PI),
    ],
    walls: [W([[-1.5, 1.2], [-1.5, -6.2], [-0.45, -6.2], [-0.45, -7.8], [-1.5, -7.8], [-1.5, -12.5],
      ...arcPts(0, -12.5, 1.5, PI, 2 * PI, 12).slice(1, -1), [1.5, -12.5], [1.5, -7.8], [0.45, -7.8], [0.45, -6.2],
      [1.5, -6.2], [1.5, 1.2]], { closed: true, hideIdx: [[1, 4], [18, 21]] })],
    circles: [], movers: [wm], paths: [],
    waypoints: [[0, 0], [0, -6.2], [0, -7.8], [0.6, -12.2]],
    islands: [{ core: [[-1.8, 2.2], [1.8, 2.2], [1.9, -12.6], [0, -14.4], [-1.9, -12.6]], m: 1.7 }],
    windmill: wm,
    props: [
      { t: 'palm', x: -2.8, z: -2, s: 1.0, r: 1 }, { t: 'flowers', x: 2.4, z: -4.5 }, { t: 'flowers', x: -2.4, z: -5 },
      { t: 'flowers', x: 2.3, z: -9 }, { t: 'bush', x: -2.6, z: -10.5, s: 0.9 }, { t: 'rock', x: 2.7, z: -12.8, s: 0.6 },
      { t: 'fence', x: 2.6, z: -1.5 }, { t: 'sign', x: -2.0, z: 1.6 }, { t: 'palm', x: 2.9, z: -10.5, s: 1.1, r: 3 },
    ],
  };
}

function hole6() {
  const outline = [[-2.5, 1.2], [2.5, 1.2], [2.6, -10.8], [1.2, -14], [-1.2, -14], [-2.6, -10.8]];
  return {
    name: 'Sandy Shores', par: 3, tee: [0, 0], cup: [0.4, -12.4],
    surfaces: [
      flatPoly(outline),
      ellipse(-1.35, -5.2, 0.85, 1.3),
      ellipse(1.5, -8.3, 0.75, 1.0),
      ellipse(-0.55, -11.0, 0.95, 0.5),
      ellipse(1.5, -11.7, 0.45, 0.6),
    ],
    walls: [W(outline, { closed: true })],
    circles: [
      { x: 0.1, z: -4.0, r: 0.27, h: 0.32, e: 0.9, kick: 5, kind: 'bumper' },
      { x: 1.3, z: -5.6, r: 0.27, h: 0.32, e: 0.9, kick: 5, kind: 'bumper' },
      { x: -0.8, z: -7.9, r: 0.27, h: 0.32, e: 0.9, kick: 5, kind: 'bumper' },
      { x: 0.5, z: -9.4, r: 0.27, h: 0.32, e: 0.9, kick: 5, kind: 'bumper' },
    ],
    movers: [], paths: [],
    waypoints: [[0, 0], [0.4, -12.4]],
    islands: [{ core: [[-2.8, 2.2], [2.8, 2.2], [2.9, -10.8], [1.3, -14.4], [-1.3, -14.4], [-2.9, -10.8]], m: 1.5 }],
    props: [
      { t: 'palm', x: -3.6, z: -3, s: 1.2, r: 0 }, { t: 'palm', x: 3.7, z: -7, s: 1.0, r: 2 }, { t: 'palm', x: -3.5, z: -12, s: 0.9, r: 4 },
      { t: 'rock', x: 3.6, z: 0, s: 0.6 }, { t: 'rock', x: 2.6, z: -14.5, s: 0.7 }, { t: 'umbrella', x: 3.5, z: -2.5 },
      { t: 'sign', x: -2.0, z: 1.6 }, { t: 'flowers', x: -3.4, z: -8 },
    ],
  };
}

function hole7() {
  return {
    name: 'Gatekeeper', par: 3, tee: [0, 0], cup: [0, -17.4],
    surfaces: [
      rect(-1.5, 1.2, 1.5, -18),
      halfDisc(0, -18, 1.5, PI, 2 * PI),
    ],
    walls: [W([[-1.5, 1.2], [-1.5, -18], ...arcPts(0, -18, 1.5, PI, 2 * PI, 12).slice(1, -1), [1.5, -18], [1.5, 1.2]], { closed: true })],
    circles: [{ x: 0, z: -14.6, r: 0.16, h: 0.5, e: 0.6, kind: 'post', hidden: true }],
    movers: [
      { type: 'pendulum', px: 0, pz: -3.6, pivotY: 2.3, L: 2.05, A: 0.78, w: 2.1, ph: 0, hx: 0.34, hz: 0.24, bobH: 0.22 },
      { type: 'pendulum', px: 0, pz: -5.0, pivotY: 2.3, L: 2.05, A: 0.78, w: 2.1, ph: 2.2, hx: 0.34, hz: 0.24, bobH: 0.22 },
      { type: 'slider', cx: 0, cz: -9.0, hx: 0.55, hz: 0.28, ax: 0.52, az: 0, w: 1.5, ph: 0, hgt: 0.42 },
      { type: 'slider', cx: 0, cz: -10.8, hx: 0.55, hz: 0.28, ax: 0.52, az: 0, w: 1.5, ph: PI, hgt: 0.42 },
      { type: 'spinner', cx: 0, cz: -14.6, L: 1.02, w: 1.25, ph: 0, th: 0.14, hgt: 0.3 },
    ],
    paths: [],
    waypoints: [[0, 0], [0, -17.4]],
    islands: [{ core: [[-1.8, 2.2], [1.8, 2.2], [1.9, -18.2], [0, -19.9], [-1.9, -18.2]], m: 1.7 }],
    props: [
      { t: 'palm', x: -2.9, z: -7, s: 1.1, r: 1 }, { t: 'palm', x: 3.0, z: -12.5, s: 1.0, r: 2 },
      { t: 'rock', x: 2.8, z: -6.5, s: 0.7 }, { t: 'rock', x: -2.6, z: -16, s: 0.6 }, { t: 'bush', x: 2.6, z: -16.5, s: 0.8 },
      { t: 'flowers', x: -2.5, z: -11 }, { t: 'sign', x: -2.0, z: 1.6 }, { t: 'flowers', x: 2.4, z: 0.4 },
    ],
  };
}

function hole8() {
  const Y = 1.0;
  const pipePts = catmull([
    [0, Y + R, -8.0], [0, Y - 0.25, -8.05], [0.2, 0.62, -8.75], [1.2, 0.42, -9.6],
    [2.6, 0.3, -10.4], [3.8, 0.18, -10.6], [4.3, R, -10.1], [4.3, R, -9.4],
  ], 14);
  const pipe = { kind: 'pipe', pts: pipePts, kappa: pipePts.map(() => 0), iny: pipePts.map(() => 1),
    entry: { kind: 'mouth', x: 0, z: -8.0, r: 0.2 } };
  return {
    name: 'Down the Pipe', par: 3, tee: [0, 0], cup: [4.6, -2.0],
    surfaces: [
      rect(-1.3, 1.2, 1.3, -7.6, Y),
      halfDisc(0, -7.6, 1.3, PI, 2 * PI, Y),
      rect(2.8, -9.7, 5.8, 1.0),
      halfDisc(4.3, 1.0, 1.5, 0, PI),
    ],
    walls: [
      W([[-1.3, 1.2], [-1.3, -7.6], ...arcPts(0, -7.6, 1.3, PI, 2 * PI, 12).slice(1, -1), [1.3, -7.6], [1.3, 1.2]], { closed: true }),
      W([[4.0, -9.7], [2.8, -9.7], [2.8, 1.0], ...arcPts(4.3, 1.0, 1.5, PI, 0, 12).slice(1, -1), [5.8, 1.0], [5.8, -9.7], [4.6, -9.7]]),
      W([[4.0, -9.8], [4.6, -9.8]], { invisible: true }),
    ],
    circles: [
      { x: -0.55, z: -3.6, r: 0.22, h: 0.3, e: 0.75, kind: 'rock' },
      { x: 0.6, z: -5.3, r: 0.22, h: 0.3, e: 0.75, kind: 'rock' },
      { x: 3.6, z: -5.0, r: 0.24, h: 0.3, e: 0.9, kick: 4, kind: 'bumper' },
    ],
    movers: [], paths: [pipe],
    turfHoles: [{ x: 0, z: -8.0, r: 0.24, pipe: true }],
    waypoints: [[0, 0], [0, -8.0], [4.3, -9.4], [4.6, -2.0]],
    islands: [{ core: [[-1.6, 2.2], [4.3, 3.0], [6.1, 2.4], [6.1, -10.9], [0, -10.9], [-1.6, -8.5]], m: 1.3 }],
    plateau: { y: Y },
    props: [
      { t: 'palm', x: 2.05, z: -2.0, s: 1.0, r: 1 }, { t: 'palm', x: -2.6, z: -6.5, s: 1.1, r: 3 },
      { t: 'rock', x: 6.8, z: -6, s: 0.8 }, { t: 'rock', x: -2.4, z: 0.5, s: 0.5 }, { t: 'flowers', x: 2.0, z: 1.8 },
      { t: 'bush', x: 6.7, z: -1, s: 0.8 }, { t: 'sign', x: -2.0, z: 1.6 }, { t: 'flowers', x: 6.6, z: -9.5 },
    ],
  };
}

function hole9() {
  const bank = 0.42;
  const hf = (f, outer) => {
    if (!outer) return 0;
    const ramp = Math.min(1, f / 0.15, (1 - f) / 0.15);
    return bank * Math.max(0, ramp);
  };
  const curve = annulus(3, -5, 1.7, 4.3, PI, 2 * PI, 16, hf);
  const gc = [6, 3.6], gr = 2.2, gap = Math.asin(0.45 / gr) + 0.01;
  return {
    name: 'Lighthouse Point', par: 4, tee: [0, 0], cup: [6, 4.5],
    surfaces: [
      rect(-1.3, 1.2, 1.3, -5),
      ...curve,
      rect(4.7, -5, 7.3, -1.5),
      rect(5.55, -1.5, 6.45, 1.55, 0, 'wood'),
      disc(gc[0], gc[1], gr, 0, 30),
    ],
    walls: [
      W([[1.3, 1.2], [-1.3, 1.2], [-1.3, -5], ...arcPts(3, -5, 4.3, PI, 2 * PI, 16).slice(1, -1), [7.3, -5], [7.3, -1.5], [6.45, -1.5]]),
      W([[1.3, 1.2], [1.3, -5], ...arcPts(3, -5, 1.7, PI, 2 * PI, 12).slice(1, -1), [4.7, -5], [4.7, -1.5], [5.55, -1.5]]),
      W(arcPts(gc[0], gc[1], gr, -PI / 2 + gap, 3 * PI / 2 - gap, 24)),
    ],
    circles: [],
    movers: [{ type: 'slider', cx: 6, cz: 2.75, hx: 0.42, hz: 0.22, ax: 0.95, az: 0, w: 1.2, ph: 0, hgt: 0.4 }],
    paths: [],
    waypoints: [[0, 0], [0, -5], [3, -8], [6, -5], [6, -1.5], [6, 1.5], [6, 4.5]],
    islands: [
      { core: [[-1.6, 2.0], [1.6, 2.0], [4.4, -2.3], [4.4, -5], [-1.6, -5]], m: 0.8 },
      { core: [[-1.6, -5], [0.2, -9.0], [3, -9.6], [5.8, -9.0], [7.6, -5], [7.6, -2.3], [4.4, -2.3], [1.6, -3.5]], m: 0.8 },
      { core: arcPts(gc[0], gc[1], gr - 0.25, 0, 2 * PI, 20).slice(0, 20), m: 0.55 },
    ],
    lighthouse: { x: 3, z: -5 },
    props: [
      { t: 'rock', x: -2.0, z: -3, s: 0.6 }, { t: 'palm', x: 8.0, z: -4.0, s: 1.0, r: 2 },
      { t: 'palm', x: 8.1, z: 4.3, s: 0.9, r: 1 }, { t: 'rock', x: 3.8, z: 3.2, s: 0.45 }, { t: 'flowers', x: 3.2, z: -2.6 },
      { t: 'sign', x: -2.0, z: 1.6 }, { t: 'buoy', x: 8.6, z: 0.4 }, { t: 'boat', x: 11, z: -2 }, { t: 'rock', x: 8.2, z: -8, s: 0.9 },
    ],
  };
}

// ---------- finalize ----------
function groundMax(h, x, z) {
  let m = -Infinity;
  for (const [ox, oz] of [[0, 0], [0.14, 0], [-0.14, 0], [0, 0.14], [0, -0.14]]) m = Math.max(m, heightAt(h, x + ox, z + oz));
  return m > -1e9 ? m : 0;
}

function finalize(h, idx) {
  h.index = idx;
  h.number = idx + 1;
  h.killY = -0.45;
  for (const p of h.paths) {
    p.s = [0];
    for (let i = 1; i < p.pts.length; i++) {
      const a = p.pts[i - 1], b = p.pts[i];
      p.s.push(p.s[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    }
    p.L = p.s[p.s.length - 1];
  }
  // walls -> pieces
  const pieces = [];
  h.wallLines = [];
  for (const w of h.walls) {
    const pts = w.pts.slice();
    if (w.closed) pts.push(pts[0]);
    const hgt = w.h ?? 0.22, th = w.th ?? 0.12;
    const line = { pts: [], invisible: !!w.invisible, hgt, th, hide: [] };
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
      const L = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.ceil(L / 0.9));
      const hidden = (w.hideIdx || []).some(([a, b]) => i >= a && i < b);
      for (let k = 0; k < n; k++) {
        const ax = x0 + (x1 - x0) * k / n, az = z0 + (z1 - z0) * k / n;
        const bx = x0 + (x1 - x0) * (k + 1) / n, bz = z0 + (z1 - z0) * (k + 1) / n;
        const b0 = w.base ?? groundMax(h, ax, az), b1 = w.base ?? groundMax(h, bx, bz);
        const t0 = w.top ?? b0 + hgt, t1 = w.top ?? b1 + hgt;
        const pc = { x0: ax, z0: az, x1: bx, z1: bz, b0, b1, t0, t1, th, e: w.e ?? 0.72,
          len2: (bx - ax) ** 2 + (bz - az) ** 2, invisible: !!w.invisible || hidden };
        if (pc.len2 > 1e-8) pieces.push(pc);
      }
    }
  }
  h.walls = pieces;
  for (const c of h.circles) { c.y0 = groundMax(h, c.x, c.z); c.y1 = c.y0 + (c.h ?? 0.3); }
  for (const m of h.movers) {
    const x = m.cx ?? m.px ?? m.hx, z = m.cz ?? m.pz ?? m.z;
    m.y0 = groundMax(h, x, z);
  }
  h.cup = { x: h.cup[0], z: h.cup[1], y: heightAt(h, h.cup[0], h.cup[1]) };
  h.teeY = heightAt(h, h.tee[0], h.tee[1]);
  h.turfHoles = [{ x: h.cup.x, z: h.cup.z, r: 0.2 }, ...(h.turfHoles || [])];
  return h;
}

export const HOLE_SPACING = 40;
export function buildCourse() {
  const defs = [hole1, hole2, hole3, hole4, hole5, hole6, hole7, hole8, hole9];
  const offsets = [[0, 0], [34, -16], [70, -8], [104, -26], [140, -14], [176, -30], [210, -12], [246, -28], [282, -10]];
  return defs.map((f, i) => {
    const h = finalize(f(), i);
    h.offset = offsets[i];
    return h;
  });
}
export const COURSE_PAR = 27;
