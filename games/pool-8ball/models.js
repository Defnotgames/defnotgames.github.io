// Corner Pocket — procedural models: table, balls, cue, chalk, lamp and the pub room.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { R, HL, HW, L, W, CUSHION_DEPTH, RAIL_W, RAILS, POCKETS, FOOT_X, HEAD_X } from './physics.js';

export const BED_Y = 0.80;               // height of the cloth above the floor
export const CUSHION_H = 0.042;
export const RAIL_TOP = 0.046;
const CD = CUSHION_DEPTH;
const RX = HL + CD, RY = HW + CD;        // cushion-back rectangle (half extents)
const OX = RX + RAIL_W, OY = RY + RAIL_W; // outer rail edge

// physics (x, y) → three (x, y_up, -y)
export const toV3 = (x, y, h = 0, v = new THREE.Vector3()) => v.set(x, BED_Y + h, -y);

// ---------------------------------------------------------------- textures
function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, { repeat = [1, 1], srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}
function rng(seed) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
function noise(ctx, w, h, amt, seed = 1, mono = true) {
  const img = ctx.getImageData(0, 0, w, h), d = img.data, r = rng(seed);
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amt;
    d[i] += n; d[i + 1] += mono ? n : (r() - 0.5) * amt; d[i + 2] += mono ? n : (r() - 0.5) * amt;
  }
  ctx.putImageData(img, 0, 0);
}

export function feltTextures(color = '#145a3a') {
  const [c, x] = canvas(512, 512);
  x.fillStyle = color; x.fillRect(0, 0, 512, 512);
  const r = rng(11);
  // woven fibres: many tiny short strokes
  for (let i = 0; i < 9000; i++) {
    const px = r() * 512, py = r() * 512, l = 1 + r() * 3;
    x.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + l, py + (r() - 0.5)); x.stroke();
  }
  noise(x, 512, 512, 14, 3);
  const map = tex(c, { repeat: [6, 6] });
  const [b, y] = canvas(256, 256);
  y.fillStyle = '#808080'; y.fillRect(0, 0, 256, 256);
  noise(y, 256, 256, 90, 7);
  const bump = tex(b, { repeat: [14, 14], srgb: false });
  return { map, bump };
}

export function woodTexture(base = '#5b2312', dark = '#2c0e06', light = '#8a3d20', seed = 5, size = 1024) {
  const [c, x] = canvas(size, size);
  const g = x.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, base); g.addColorStop(0.5, light); g.addColorStop(1, base);
  x.fillStyle = base; x.fillRect(0, 0, size, size);
  x.globalAlpha = 0.25; x.fillStyle = g; x.fillRect(0, 0, size, size); x.globalAlpha = 1;
  const r = rng(seed);
  for (let i = 0; i < 220; i++) {
    const y0 = r() * size, amp = 2 + r() * 10, freq = 0.002 + r() * 0.01, ph = r() * 6;
    x.strokeStyle = r() < 0.6 ? dark : light;
    x.globalAlpha = 0.08 + r() * 0.22;
    x.lineWidth = 0.6 + r() * 2.4;
    x.beginPath();
    for (let px = 0; px <= size; px += 8) {
      const py = y0 + Math.sin(px * freq + ph) * amp + Math.sin(px * freq * 3.1 + ph * 2) * amp * 0.3;
      px === 0 ? x.moveTo(px, py) : x.lineTo(px, py);
    }
    x.stroke();
  }
  // a few knots / rays
  for (let i = 0; i < 6; i++) {
    const kx = r() * size, ky = r() * size;
    x.globalAlpha = 0.25; x.strokeStyle = dark;
    for (let k = 1; k < 6; k++) { x.beginPath(); x.ellipse(kx, ky, k * 9, k * 3, 0, 0, Math.PI * 2); x.stroke(); }
  }
  x.globalAlpha = 1;
  noise(x, size, size, 10, seed + 1);
  return c;
}

function ballTexture(id) {
  const COLORS = ['#f6f1e2', '#f4bf14', '#1d3fae', '#cf2219', '#4d2a8c', '#ef6511', '#11743c', '#7d1a13', '#111111'];
  const [c, x] = canvas(512, 256);
  const ivory = '#f6f1e2';
  const col = id === 0 ? ivory : COLORS[id <= 8 ? id : id - 8];
  if (id >= 9) {
    x.fillStyle = ivory; x.fillRect(0, 0, 512, 256);
    x.fillStyle = col; x.fillRect(0, 74, 512, 108);
  } else { x.fillStyle = col; x.fillRect(0, 0, 512, 256); }
  if (id === 0) {
    // cue ball: six small red "measle" dots so spin reads clearly
    x.fillStyle = '#c3261d';
    const dots = [[64, 128], [192, 128], [320, 128], [448, 128], [128, 30], [384, 226]];
    for (const [dx, dy] of dots) { x.beginPath(); x.ellipse(dx, dy, 7, dy === 128 ? 7 : 14, 0, 0, Math.PI * 2); x.fill(); }
  } else {
    for (const cx of [128, 384]) {
      x.fillStyle = ivory;
      x.beginPath(); x.arc(cx, 128, 33, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#141414';
      x.font = `bold ${id >= 10 ? 34 : 40}px system-ui, Arial, sans-serif`;
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(String(id), cx, 130);
      if (id === 6 || id === 9) x.fillRect(cx - 9, 150, 18, 3);
    }
  }
  noise(x, 512, 256, 4, id + 20);
  const t = tex(c, { repeat: [1, 1] });
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function radialTexture(inner = 'rgba(0,0,0,0.85)', outer = 'rgba(0,0,0,0)', size = 128) {
  const [c, x] = canvas(size, size);
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner); g.addColorStop(0.45, inner.replace(/[\d.]+\)$/, m => (parseFloat(m) * 0.55) + ')'));
  g.addColorStop(1, outer);
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------- helpers
function lathe(points, segs = 32, phiStart = 0, phiLen = Math.PI * 2) {
  // LatheGeometry faces point outward when the profile runs bottom → top
  const pts = points[0][1] > points[points.length - 1][1] ? points.slice().reverse() : points;
  return new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), segs, phiStart, phiLen);
}
function shadowy(m, cast = true, receive = true) { m.castShadow = cast; m.receiveShadow = receive; return m; }

// rectangle (half-extents rx, ry) traversed CCW with pocket arcs bulging outward or inward
function pocketPath(rx, ry, cutR, outward, segs = 20) {
  // walk the rectangle CCW starting from the bottom-left corner, splicing arcs where circles cut it
  const pockets = POCKETS.map(P => ({ P, r: cutR(P) }));
  const corners = [[-rx, -ry], [rx, -ry], [rx, ry], [-rx, ry]];
  const pts = [];
  // dense sample of the boundary, then replace runs inside each circle with an arc
  const dense = [];
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = corners[i], [bx, by] = corners[(i + 1) % 4];
    const n = 400;
    for (let k = 0; k < n; k++) dense.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]);
  }
  const inside = p => pockets.findIndex(({ P, r }) => (p[0] - P.x) ** 2 + (p[1] - P.y) ** 2 < r * r);
  // rotate start so we don't begin inside a circle
  let start = dense.findIndex(p => inside(p) < 0);
  const ring = dense.slice(start).concat(dense.slice(0, start));
  let i = 0;
  while (i < ring.length) {
    const k = inside(ring[i]);
    if (k < 0) { pts.push(ring[i]); i++; continue; }
    let j = i; while (j < ring.length && inside(ring[j]) === k) j++;
    const { P, r } = pockets[k];
    const e = ring[i - 1] || ring[ring.length - 1], x = ring[j % ring.length];
    let a0 = Math.atan2(e[1] - P.y, e[0] - P.x), a1 = Math.atan2(x[1] - P.y, x[0] - P.x);
    // two candidate sweeps; pick by whether the midpoint lies outside the rectangle
    let ccw = a1 - a0; while (ccw <= 0) ccw += Math.PI * 2;
    const cw = ccw - Math.PI * 2;
    const mid = s => { const a = a0 + s / 2; const px = P.x + Math.cos(a) * r, py = P.y + Math.sin(a) * r; return Math.abs(px) > rx || Math.abs(py) > ry; };
    const sweep = mid(ccw) === outward ? ccw : cw;
    for (let s = 1; s < segs; s++) {
      const a = a0 + sweep * s / segs;
      pts.push([P.x + Math.cos(a) * r, P.y + Math.sin(a) * r]);
    }
    i = j;
  }
  return pts.map(p => new THREE.Vector2(p[0], p[1]));
}

function roundedRectShape(rx, ry, rad) {
  const s = new THREE.Shape();
  s.moveTo(-rx + rad, -ry);
  s.lineTo(rx - rad, -ry); s.quadraticCurveTo(rx, -ry, rx, -ry + rad);
  s.lineTo(rx, ry - rad); s.quadraticCurveTo(rx, ry, rx - rad, ry);
  s.lineTo(-rx + rad, ry); s.quadraticCurveTo(-rx, ry, -rx, ry - rad);
  s.lineTo(-rx, -ry + rad); s.quadraticCurveTo(-rx, -ry, -rx + rad, -ry);
  return s;
}

// Extrude a top-view shape upward; returns geometry in three space with base at y=0.
function extrudeUp(shape, depth, bevel = 0, curveSegs = 24) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, curveSegments: curveSegs, steps: 1,
    bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel, 0);
  return g;
}

// ---------------------------------------------------------------- materials
export function makeMaterials(feltColor) {
  const felt = feltTextures(feltColor);
  const railWood = tex(woodTexture('#4a1a0c', '#1f0904', '#7b3218', 5), { repeat: [1.2, 1.2] });
  const legWood = tex(woodTexture('#3d150a', '#190603', '#6b2a12', 9, 512), { repeat: [1, 2] });
  const m = {
    felt: new THREE.MeshStandardMaterial({ color: 0xffffff, map: felt.map, bumpMap: felt.bump, bumpScale: 0.6, roughness: 0.92, metalness: 0 }),
    cushion: new THREE.MeshStandardMaterial({ color: 0xf2f2f2, map: felt.map, bumpMap: felt.bump, bumpScale: 0.6, roughness: 0.9 }),
    rail: new THREE.MeshPhysicalMaterial({ map: railWood, roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.18, envMapIntensity: 0.32 }),
    apron: new THREE.MeshPhysicalMaterial({ map: railWood, color: 0xb89a8a, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 0.5 }),
    leg: new THREE.MeshPhysicalMaterial({ map: legWood, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 0.5 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x2a1610, roughness: 0.62, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.4 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc8a050, roughness: 0.32, metalness: 1, envMapIntensity: 0.8, side: THREE.DoubleSide }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xb8b8bf, roughness: 0.22, metalness: 1, envMapIntensity: 0.55 }),
    pearl: new THREE.MeshPhysicalMaterial({ color: 0xc9c2b4, roughness: 0.35, iridescence: 0.8, iridescenceIOR: 1.6, clearcoat: 1, envMapIntensity: 1 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x0b0806, roughness: 0.9 }),
  };
  return m;
}

// ---------------------------------------------------------------- table
export function buildTable(mats) {
  const g = new THREE.Group();
  g.position.y = BED_Y;

  // slate bed + cloth (pocket holes cut out)
  const bedShape = new THREE.Shape(pocketPath(RX + 0.001, RY + 0.001, P => P.vr, false));
  const bed = shadowy(new THREE.Mesh(extrudeUp(bedShape, 0.03, 0, 32), mats.felt), false, true);
  bed.position.y = -0.03;
  g.add(bed);

  // spots on the cloth
  const spotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 });
  for (const sx of [FOOT_X, HEAD_X]) {
    const s = new THREE.Mesh(new THREE.CircleGeometry(0.0055, 20), spotMat);
    s.rotation.x = -Math.PI / 2; s.position.set(sx, 0.0006, 0); g.add(s);
  }

  // cushions: footprint polygons from the physics rail polylines
  for (const rail of RAILS) {
    const pts = rail.map(p => new THREE.Vector2(p[0], p[1]));
    // close along the cushion-back line, slightly overlapping into the rail
    const first = rail[0], last = rail[rail.length - 1];
    const back = (p) => {
      const ax = Math.abs(p[0]) > HL + 0.01 && Math.abs(p[1]) < HW ? [Math.sign(p[0]) * (RX + 0.004), p[1]] : [p[0], Math.sign(p[1]) * (RY + 0.004)];
      return new THREE.Vector2(ax[0], ax[1]);
    };
    pts.push(back(last)); pts.unshift(back(first));
    const shape = new THREE.Shape(pts);
    const geo = extrudeUp(shape, CUSHION_H - 0.008, 0.004, 4);
    g.add(shadowy(new THREE.Mesh(geo, mats.cushion), true, true));
  }

  // wooden rails with pocket cut-outs
  const railShape = roundedRectShape(OX, OY, 0.07);
  railShape.holes.push(new THREE.Path(pocketPath(RX, RY, P => P.vr + 0.006, true)));
  const rail = shadowy(new THREE.Mesh(extrudeUp(railShape, RAIL_TOP + 0.02 - 0.012, 0.006, 32), mats.rail));
  rail.position.y = -0.02;
  g.add(rail);

  // diamond sights (mother of pearl)
  const dShape = new THREE.Shape([new THREE.Vector2(-0.011, 0), new THREE.Vector2(0, 0.0055), new THREE.Vector2(0.011, 0), new THREE.Vector2(0, -0.0055)]);
  const dGeo = extrudeUp(dShape, 0.0012, 0, 1);
  const midR = CD + RAIL_W * 0.52;
  const addDiamond = (x, y, rotY) => {
    const d = new THREE.Mesh(dGeo, mats.pearl);
    d.position.set(x, RAIL_TOP - 0.0006, -y); d.rotation.y = rotY; g.add(d);
  };
  for (let k = 1; k <= 7; k++) if (k !== 4) for (const sy of [-1, 1]) addDiamond(-HL + k * L / 8, sy * (HW + midR), 0);
  for (let k = 1; k <= 3; k++) for (const sx of [-1, 1]) addDiamond(sx * (HL + midR), -HW + k * W / 4, Math.PI / 2);

  // pockets: leather drop cups + leather lip over the rail cut
  const pocketGroup = new THREE.Group();
  for (const P of POCKETS) {
    const vr = P.vr;
    const cup = lathe([[vr + 0.004, 0.001], [vr, -0.03], [vr * 0.92, -0.06], [vr * 0.78, -0.1], [vr * 0.55, -0.125], [0.0, -0.132]], 28);
    const cm = new THREE.Mesh(cup, mats.leather);
    cm.receiveShadow = true;
    cm.position.set(P.x, 0, -P.y);
    pocketGroup.add(cm);
    // lip: arc around the outward side of the hole
    const theta = Math.atan2(P.sy, P.sx || 0);
    const span = P.corner ? THREE.MathUtils.degToRad(214) : Math.PI * 1.02;
    const r0 = vr + 0.004;
    const lip = lathe([[r0 - 0.002, RAIL_TOP - 0.012], [r0 - 0.003, RAIL_TOP + 0.001], [r0 + 0.006, RAIL_TOP + 0.0045], [r0 + 0.022, RAIL_TOP + 0.003], [r0 + 0.027, RAIL_TOP - 0.004]], 40,
      theta + Math.PI / 2 - span / 2, span);
    const lm = shadowy(new THREE.Mesh(lip, mats.leather), true, true);
    lm.position.set(P.x, 0, -P.y);
    pocketGroup.add(lm);
    // brass trim ring on the lip edge
    const trim = lathe([[r0 + 0.026, RAIL_TOP - 0.004], [r0 + 0.029, RAIL_TOP - 0.001], [r0 + 0.029, RAIL_TOP - 0.01]], 40, theta + Math.PI / 2 - span / 2, span);
    const tm = new THREE.Mesh(trim, mats.brass); tm.position.copy(lm.position); pocketGroup.add(tm);
  }
  g.add(pocketGroup);

  // apron / skirt
  const ax = OX - 0.012, ay = OY - 0.012;
  const apronShape = roundedRectShape(ax, ay, 0.05);
  apronShape.holes.push(new THREE.Path(roundedRectShape(ax - 0.028, ay - 0.028, 0.03).getPoints(8)));
  const apron = shadowy(new THREE.Mesh(extrudeUp(apronShape, 0.15, 0.008, 12), mats.apron));
  apron.position.y = -0.2;
  g.add(apron);
  // a moulding bead at the bottom of the apron
  const bead = new THREE.Shape(); bead.copy(roundedRectShape(ax + 0.006, ay + 0.006, 0.055));
  bead.holes.push(new THREE.Path(roundedRectShape(ax - 0.03, ay - 0.03, 0.03).getPoints(8)));
  const beadM = shadowy(new THREE.Mesh(extrudeUp(bead, 0.012, 0.006, 12), mats.rail));
  beadM.position.y = -0.215; g.add(beadM);
  // dark underside so the inside of the frame never shows the floor through it
  const under = new THREE.Mesh(new THREE.PlaneGeometry(2 * ax - 0.05, 2 * ay - 0.05), mats.dark);
  under.rotation.x = -Math.PI / 2; under.position.y = -0.19; g.add(under);

  // turned legs
  const legH = BED_Y - 0.215;
  const prof = [[0, 0], [0.062, 0], [0.066, 0.018], [0.058, 0.04], [0.042, 0.06], [0.036, 0.09], [0.05, 0.14], [0.074, 0.22], [0.077, 0.27], [0.068, 0.33],
    [0.046, 0.39], [0.036, 0.43], [0.046, 0.455], [0.05, 0.47], [0.04, 0.49], [0.044, 0.51], [0.06, 0.53], [0.06, legH], [0, legH]];
  const legGeo = lathe(prof, 36);
  const blockGeo = new RoundedBoxGeometry(0.14, 0.09, 0.14, 3, 0.012);
  const footGeo = lathe([[0, 0], [0.07, 0], [0.072, 0.012], [0.062, 0.02], [0, 0.02]], 32);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const mid of [false]) {
    const lx = sx * (HL - 0.02), lz = sy * (HW - 0.02);
    const leg = shadowy(new THREE.Mesh(legGeo, mats.leg));
    leg.position.set(lx, -BED_Y, lz); g.add(leg);
    const blk = shadowy(new THREE.Mesh(blockGeo, mats.leg));
    blk.position.set(lx, -BED_Y + legH - 0.04, lz); g.add(blk);
    const foot = shadowy(new THREE.Mesh(footGeo, mats.brass));
    foot.position.set(lx, -BED_Y, lz); g.add(foot);
  }
  // centre stretcher beam under the bed
  const beam = shadowy(new THREE.Mesh(new RoundedBoxGeometry(2 * HL, 0.06, 0.08, 2, 0.01), mats.apron));
  beam.position.y = -0.24; g.add(beam);

  return g;
}

// ---------------------------------------------------------------- balls
export function buildBalls() {
  const geo = new THREE.SphereGeometry(R, 48, 32);
  const shadowTex = radialTexture('rgba(0,0,0,0.75)');
  const shadowGeo = new THREE.PlaneGeometry(R * 3.4, R * 3.4); shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const balls = [];
  for (let id = 0; id < 16; id++) {
    const mat = new THREE.MeshPhysicalMaterial({
      map: ballTexture(id), roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04,
      envMapIntensity: 1.0, specularIntensity: 0.8,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    // random initial orientation so the numbers face every which way
    mesh.quaternion.setFromEuler(new THREE.Euler(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28));
    const sh = new THREE.Mesh(shadowGeo, shadowMat);
    sh.renderOrder = 1;
    balls.push({ id, mesh, shadow: sh, drop: null });
  }
  return balls;
}

// ---------------------------------------------------------------- cue stick
export const CUE_LEN = 1.47;
export function buildCue() {
  const grp = new THREE.Group();
  const pts = (arr) => arr.map(([r, y]) => [r, y]);
  // forearm texture: ebony with four maple points
  const [fc, fx] = canvas(512, 512);
  fx.fillStyle = '#1a0e08'; fx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) {
    const cx = i * 128 + 64;
    fx.fillStyle = '#e4c98f';
    fx.beginPath(); fx.moveTo(cx - 34, 512); fx.lineTo(cx, 60); fx.lineTo(cx + 34, 512); fx.fill();
    fx.fillStyle = '#a2271b';
    fx.beginPath(); fx.moveTo(cx - 20, 512); fx.lineTo(cx, 170); fx.lineTo(cx + 20, 512); fx.fill();
    fx.fillStyle = '#1a0e08';
    fx.beginPath(); fx.moveTo(cx - 9, 512); fx.lineTo(cx, 280); fx.lineTo(cx + 9, 512); fx.fill();
  }
  noise(fx, 512, 512, 8, 4);
  const foreTex = tex(fc); foreTex.wrapT = THREE.ClampToEdgeWrapping;
  const [wc, wx] = canvas(256, 256);
  wx.fillStyle = '#121212'; wx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) { wx.fillStyle = y % 6 ? '#1d1d1f' : '#0c0c0c'; wx.fillRect(0, y, 256, 1.5); }
  noise(wx, 256, 256, 30, 6);
  const wrapTex = tex(wc, { repeat: [2, 10] });
  const shaftTex = tex(woodTexture('#e8d3a8', '#c9a86f', '#f4e6c6', 12, 512), { repeat: [1, 1] });
  shaftTex.rotation = Math.PI / 2;
  const butTex = tex(woodTexture('#3a1209', '#150402', '#6b2610', 13, 512));

  const M = (o) => new THREE.MeshPhysicalMaterial({ envMapIntensity: 0.9, clearcoat: 0.8, clearcoatRoughness: 0.15, roughness: 0.35, ...o });
  const sections = [
    [[[0, 0], [0.0042, 0.0007], [0.0058, 0.0028], [0.0061, 0.009]], new THREE.MeshStandardMaterial({ color: 0x2f6fd0, roughness: 0.95 })],
    [[[0.0061, 0.009], [0.0063, 0.009], [0.0064, 0.032], [0.0062, 0.032]], M({ color: 0xf5f2ea, roughness: 0.25 })],
    [[[0.0064, 0.032], [0.0066, 0.3], [0.0084, 0.55], [0.0106, 0.72]], M({ map: shaftTex, color: 0xb8a68a, roughness: 0.5, clearcoat: 0.35, envMapIntensity: 0.5 })],
    [[[0.0106, 0.72], [0.0112, 0.721], [0.0112, 0.744], [0.0110, 0.745]], new THREE.MeshStandardMaterial({ color: 0xdedede, metalness: 1, roughness: 0.15, envMapIntensity: 1.1 })],
    [[[0.0110, 0.745], [0.0128, 1.08]], M({ map: foreTex })],
    [[[0.0128, 1.08], [0.0131, 1.082], [0.0134, 1.338], [0.0133, 1.34]], new THREE.MeshStandardMaterial({ map: wrapTex, roughness: 0.85 })],
    [[[0.0133, 1.34], [0.0138, 1.345], [0.0145, 1.455]], M({ map: butTex })],
    [[[0.0145, 1.455], [0.0143, 1.462], [0.0105, 1.47], [0, 1.47]], new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.7 })],
  ];
  for (const [p, mat] of sections) {
    const geo = lathe(pts(p), 28);
    geo.rotateX(Math.PI / 2);         // tip at origin, butt along +Z
    const m = new THREE.Mesh(geo, mat); m.castShadow = true;
    grp.add(m);
  }
  // decorative rings
  for (const z of [1.08, 1.34, 1.36, 1.44]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0136 + (z - 1.08) * 0.004, 0.0009, 6, 28), new THREE.MeshStandardMaterial({ color: 0xe8e1d0, metalness: 0.3, roughness: 0.3, envMapIntensity: 0.9 }));
    ring.position.z = z; grp.add(ring);
  }
  return grp;
}

export function buildChalk() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.023, 0.021, 0.023, 2, 0.002), new THREE.MeshStandardMaterial({ color: 0x2d6fd6, roughness: 0.95 }));
  body.castShadow = true;
  const [c, x] = canvas(64, 64);
  x.fillStyle = '#2b5fc0'; x.fillRect(0, 0, 64, 64); noise(x, 64, 64, 60, 3);
  const top = new THREE.Mesh(new THREE.CircleGeometry(0.0085, 20), new THREE.MeshStandardMaterial({ map: tex(c), color: 0x8fb5ff, roughness: 1 }));
  top.rotation.x = -Math.PI / 2; top.position.y = 0.0106;
  g.add(body, top);
  return g;
}

// ---------------------------------------------------------------- lamp
export function buildLamp(mats) {
  const g = new THREE.Group();
  const h = BED_Y + 0.98;
  const shadeOuter = new THREE.MeshPhysicalMaterial({ color: 0x0f4d26, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.8 });
  const shadeInner = new THREE.MeshStandardMaterial({ color: 0xfff3dc, emissive: 0xffe2b0, emissiveIntensity: 1.6, side: THREE.BackSide, roughness: 0.6 });
  const prof = [[0.026, 0.13], [0.03, 0.125], [0.05, 0.11], [0.1, 0.07], [0.15, 0.03], [0.175, 0.006], [0.18, 0.0]];
  const shadeGeo = lathe(prof, 40);
  const innerGeo = lathe(prof.map(([r, y]) => [r - 0.002, y - 0.001]), 40);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff6e0 });
  bulbMat.color.multiplyScalar(4);
  const xs = [-0.6, 0, 0.6];
  for (const x of xs) {
    const s = new THREE.Mesh(shadeGeo, shadeOuter); s.position.set(x, h, 0); s.castShadow = false; g.add(s);
    const si = new THREE.Mesh(innerGeo, shadeInner); si.position.copy(s.position); g.add(si);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.004, 8, 48), mats.brass); rim.rotation.x = Math.PI / 2; rim.position.set(x, h, 0); g.add(rim);
    const cap = new THREE.Mesh(lathe([[0, 0.17], [0.022, 0.165], [0.03, 0.135], [0.03, 0.125]], 20), mats.brass); cap.position.set(x, h, 0); g.add(cap);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 20, 14), bulbMat); bulb.position.set(x, h + 0.05, 0); g.add(bulb);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.08, 10), mats.brass); stem.position.set(x, h + 0.2, 0); g.add(stem);
  }
  // brass bar
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.5, 16), mats.brass);
  bar.rotation.z = Math.PI / 2; bar.position.set(0, h + 0.24, 0); g.add(bar);
  for (const sx of [-1, 1]) {
    const end = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), mats.brass); end.position.set(sx * 0.75, h + 0.24, 0); g.add(end);
  }
  // chains to the ceiling
  const ceil = 2.8;
  const link = new THREE.TorusGeometry(0.011, 0.0028, 6, 14);
  const n = Math.floor((ceil - (h + 0.25)) / 0.017);
  const chains = new THREE.InstancedMesh(link, mats.brass, n * 2);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s1 = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  let k = 0;
  for (const sx of [-0.5, 0.5]) for (let i = 0; i < n; i++) {
    e.set(0, i % 2 ? Math.PI / 2 : 0, Math.PI / 2); q.setFromEuler(e);
    p.set(sx, h + 0.26 + i * 0.017, 0);
    m4.compose(p, q, s1); chains.setMatrixAt(k++, m4);
  }
  g.add(chains);
  for (const sx of [-0.5, 0.5]) {
    const rose = new THREE.Mesh(lathe([[0, 0], [0.05, 0], [0.04, -0.02], [0.01, -0.03], [0, -0.03]], 24), mats.brass);
    rose.position.set(sx, ceil, 0); g.add(rose);
  }
  return { group: g, height: h, xs };
}

// ---------------------------------------------------------------- pub room
export function buildRoom(mats, cueFactory) {
  const g = new THREE.Group();
  const RW = 8.5, RD = 7, RH = 2.8;
  // floor planks
  const [fc, fx] = canvas(1024, 1024);
  const r = rng(21);
  const pw = 1024 / 8;
  for (let i = 0; i < 8; i++) {
    let y = -r() * 400;
    while (y < 1024) {
      const len = 300 + r() * 500;
      const tone = 70 + r() * 30;
      fx.fillStyle = `rgb(${tone + 30},${tone * 0.6 + 10},${tone * 0.35})`;
      fx.fillRect(i * pw, y, pw, len);
      fx.globalAlpha = 0.18;
      for (let k = 0; k < 14; k++) {
        fx.strokeStyle = r() < 0.5 ? '#2a140a' : '#a06a40';
        fx.beginPath(); const gx = i * pw + r() * pw;
        fx.moveTo(gx, y); fx.bezierCurveTo(gx + (r() - 0.5) * 12, y + len * 0.3, gx + (r() - 0.5) * 12, y + len * 0.7, gx + (r() - 0.5) * 6, y + len); fx.stroke();
      }
      fx.globalAlpha = 1;
      fx.fillStyle = '#140904'; fx.fillRect(i * pw, y, pw, 3);
      y += len;
    }
    fx.fillStyle = '#140904'; fx.fillRect(i * pw, 0, 3, 1024);
  }
  noise(fx, 1024, 1024, 16, 22);
  const floorTex = tex(fc, { repeat: [3, 3] });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(RW, RD), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55, metalness: 0, envMapIntensity: 0.5 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  // rug under the table
  const [rc, rx] = canvas(512, 256);
  rx.fillStyle = '#5a1518'; rx.fillRect(0, 0, 512, 256);
  rx.strokeStyle = '#c8a050'; rx.lineWidth = 6; rx.strokeRect(14, 14, 484, 228);
  rx.strokeStyle = '#2a0a0c'; rx.lineWidth = 14; rx.strokeRect(30, 30, 452, 196);
  rx.fillStyle = 'rgba(200,160,80,0.35)';
  for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) { rx.beginPath(); rx.ellipse(70 + i * 46, 80 + j * 48, 14, 8, 0, 0, Math.PI * 2); rx.fill(); }
  noise(rx, 512, 256, 26, 9);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.4), new THREE.MeshStandardMaterial({ map: tex(rc), roughness: 1 }));
  rug.rotation.x = -Math.PI / 2; rug.position.y = 0.003; rug.receiveShadow = true; g.add(rug);

  // walls: wallpaper above, panelled wainscot below
  const [wc, wx] = canvas(256, 256);
  wx.fillStyle = '#123227'; wx.fillRect(0, 0, 256, 256);
  wx.fillStyle = '#1b4535';
  for (const [cx, cy] of [[64, 64], [192, 192], [192, 64], [64, 192]]) {
    wx.save(); wx.translate(cx, cy); wx.rotate(((cx + cy) / 128) % 2 ? Math.PI / 4 : 0);
    wx.beginPath(); wx.ellipse(0, 0, 26, 40, 0, 0, Math.PI * 2); wx.fill();
    wx.fillStyle = '#0e2a20'; wx.beginPath(); wx.ellipse(0, 0, 10, 20, 0, 0, Math.PI * 2); wx.fill(); wx.fillStyle = '#1b4535';
    wx.restore();
  }
  wx.strokeStyle = 'rgba(200,160,80,0.25)'; wx.lineWidth = 2;
  for (let x = 0; x <= 256; x += 128) { wx.beginPath(); wx.moveTo(x, 0); wx.lineTo(x, 256); wx.stroke(); }
  noise(wx, 256, 256, 12, 31);
  const paper = tex(wc, { repeat: [12, 3] });
  const [pc, px] = canvas(512, 256);
  px.fillStyle = '#2d1209'; px.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 2; i++) {
    const x0 = i * 256 + 24;
    px.fillStyle = '#3a180c'; px.fillRect(x0, 30, 208, 196);
    px.strokeStyle = '#190802'; px.lineWidth = 8; px.strokeRect(x0, 30, 208, 196);
    px.strokeStyle = '#5a2a14'; px.lineWidth = 2; px.strokeRect(x0 + 6, 36, 196, 184);
  }
  noise(px, 512, 256, 14, 32);
  const panel = tex(pc, { repeat: [8, 1] });
  const paperMat = new THREE.MeshStandardMaterial({ map: paper, roughness: 0.85 });
  const panelMat = new THREE.MeshPhysicalMaterial({ map: panel, roughness: 0.5, clearcoat: 0.4, envMapIntensity: 0.4 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x2a0f06, roughness: 0.5 });
  const WAIN = 1.05;
  const walls = [
    { w: RW, pos: [0, 0, -RD / 2], ry: 0 }, { w: RW, pos: [0, 0, RD / 2], ry: Math.PI },
    { w: RD, pos: [-RW / 2, 0, 0], ry: Math.PI / 2 }, { w: RD, pos: [RW / 2, 0, 0], ry: -Math.PI / 2 },
  ];
  for (const wl of walls) {
    const wg = new THREE.Group(); wg.position.set(...wl.pos); wg.rotation.y = wl.ry;
    const up = new THREE.Mesh(new THREE.PlaneGeometry(wl.w, RH - WAIN), paperMat.clone());
    up.material.map = paper.clone(); up.material.map.repeat.set(wl.w / 0.7, (RH - WAIN) / 0.7); up.material.map.needsUpdate = true;
    up.position.y = WAIN + (RH - WAIN) / 2; up.receiveShadow = true; wg.add(up);
    const low = new THREE.Mesh(new THREE.PlaneGeometry(wl.w, WAIN), panelMat.clone());
    low.material.map = panel.clone(); low.material.map.repeat.set(wl.w / 1.1, 1); low.material.map.needsUpdate = true;
    low.position.y = WAIN / 2; low.receiveShadow = true; wg.add(low);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(wl.w, 0.06, 0.04), trimMat); rail.position.set(0, WAIN, 0.02); wg.add(rail);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(wl.w, 0.14, 0.03), trimMat); skirt.position.set(0, 0.07, 0.015); wg.add(skirt);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(wl.w, 0.1, 0.06), trimMat); crown.position.set(0, RH - 0.05, 0.03); wg.add(crown);
    g.add(wg);
  }
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(RW, RD), new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: 0.95 }));
  ceiling.rotation.x = Math.PI / 2; ceiling.position.y = RH; ceiling.userData.ceiling = true; g.add(ceiling);
  // ceiling beams
  for (let i = -3; i <= 3; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, RD), trimMat); b.position.set(i * 1.25, RH - 0.07, 0); b.userData.ceiling = true; g.add(b);
  }

  // ---- the bar along the back wall
  const bar = new THREE.Group(); bar.position.set(0.6, 0, -RD / 2 + 0.95);
  const barWood = new THREE.MeshPhysicalMaterial({ map: tex(woodTexture('#3d1609', '#170602', '#6b2c12', 41, 512), { repeat: [3, 1] }), roughness: 0.4, clearcoat: 0.7 });
  const counter = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.0, 0.55), barWood); counter.position.y = 0.5; counter.castShadow = counter.receiveShadow = true; bar.add(counter);
  const top = new THREE.Mesh(new RoundedBoxGeometry(3.55, 0.06, 0.7, 2, 0.02), new THREE.MeshPhysicalMaterial({ color: 0x241008, roughness: 0.18, clearcoat: 1 }));
  top.position.y = 1.03; top.receiveShadow = true; bar.add(top);
  const footRail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 3.3, 12), mats.brass); footRail.rotation.z = Math.PI / 2; footRail.position.set(0, 0.2, 0.36); bar.add(footRail);
  // back bar shelves with bottles
  const shelfMat = new THREE.MeshStandardMaterial({ color: 0x1d0a04, roughness: 0.6 });
  const back = new THREE.Group(); back.position.set(0.6, 0, -RD / 2 + 0.12);
  const mirror = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.95), new THREE.MeshStandardMaterial({ color: 0x20262a, roughness: 0.08, metalness: 0.9 }));
  mirror.position.set(0, 1.75, 0.0); back.add(mirror);
  const glow = new THREE.MeshBasicMaterial({ color: 0xffb060 }); glow.color.multiplyScalar(1.6);
  for (const y of [1.32, 1.72, 2.1]) {
    const sh = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.035, 0.24), shelfMat); sh.position.set(0, y, 0.12); back.add(sh);
    const led = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.006, 0.01), glow); led.position.set(0, y - 0.02, 0.23); back.add(led);
  }
  const bottleGeos = [
    lathe([[0, 0], [0.035, 0], [0.036, 0.2], [0.03, 0.23], [0.012, 0.26], [0.011, 0.31], [0, 0.31]], 16),
    lathe([[0, 0], [0.042, 0], [0.042, 0.16], [0.02, 0.2], [0.013, 0.27], [0, 0.27]], 16),
    lathe([[0, 0], [0.03, 0], [0.032, 0.12], [0.034, 0.2], [0.014, 0.24], [0.012, 0.3], [0, 0.3]], 16),
  ];
  const glassCols = [0x2f6b2a, 0x6b3a12, 0x9a7a20, 0x203a6a, 0x5a1010, 0xd8d0c0, 0x3a5a20];
  const glassMats = glassCols.map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.88, emissive: c, emissiveIntensity: 0.15 }));
  for (const y of [1.34, 1.74]) for (let i = 0; i < 14; i++) {
    const b = new THREE.Mesh(bottleGeos[(i * 7 + Math.round(y * 10)) % 3], glassMats[(i * 3 + Math.round(y * 5)) % glassMats.length]);
    b.position.set(-1.4 + i * 0.21 + r() * 0.04, y + 0.018, 0.12); back.add(b);
  }
  g.add(bar, back);
  // stools
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x5a1414, roughness: 0.55 });
  const stoolGeo = lathe([[0, 0], [0.2, 0], [0.18, 0.02], [0.03, 0.04], [0.025, 0.7], [0, 0.7]], 24);
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Group(); s.position.set(-0.6 + i * 0.75, 0, -RD / 2 + 1.55);
    const post = new THREE.Mesh(stoolGeo, mats.chrome); post.castShadow = true; s.add(post);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.01, 8, 28), mats.chrome); ring.rotation.x = Math.PI / 2; ring.position.y = 0.3; s.add(ring);
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.08, 28), seatMat); seat.position.y = 0.74; seat.castShadow = true; s.add(seat);
    g.add(s);
  }

  // ---- neon sign on the left wall
  const [nc, nx] = canvas(1024, 256);
  nx.clearRect(0, 0, 1024, 256);
  nx.font = 'italic bold 120px "Brush Script MT", "Segoe Script", cursive, system-ui';
  nx.textAlign = 'center'; nx.textBaseline = 'middle';
  nx.shadowColor = '#ff3d8b'; nx.shadowBlur = 30; nx.strokeStyle = '#ff7ab0'; nx.lineWidth = 10; nx.strokeText('Corner Pocket', 512, 120);
  nx.shadowBlur = 8; nx.strokeStyle = '#ffe1ee'; nx.lineWidth = 3; nx.strokeText('Corner Pocket', 512, 120);
  nx.shadowColor = '#40d8ff'; nx.shadowBlur = 20; nx.strokeStyle = '#7fe8ff'; nx.lineWidth = 6;
  nx.beginPath(); nx.moveTo(220, 212); nx.lineTo(804, 212); nx.stroke();
  const neonTex = new THREE.CanvasTexture(nc); neonTex.colorSpace = THREE.SRGBColorSpace;
  const neonMat = new THREE.MeshBasicMaterial({ map: neonTex, transparent: true, depthWrite: false, toneMapped: false });
  neonMat.color.setScalar(1.6);
  const neon = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.5), neonMat);
  neon.position.set(-RW / 2 + 0.03, 1.85, -0.6); neon.rotation.y = Math.PI / 2; g.add(neon);
  const neonLight = new THREE.PointLight(0xff4d90, 1.6, 4, 1.6); neonLight.position.set(-RW / 2 + 0.4, 1.85, -0.6); g.add(neonLight);

  // ---- dartboard on the right wall
  const [dc, dx] = canvas(512, 512);
  dx.fillStyle = '#111'; dx.beginPath(); dx.arc(256, 256, 256, 0, Math.PI * 2); dx.fill();
  const rings = [[200, true], [180, false], [120, true], [100, false], [20, true]];
  for (let s = 0; s < 20; s++) {
    const a0 = (s - 0.5) * Math.PI / 10 - Math.PI / 2, a1 = a0 + Math.PI / 10;
    for (const [rad, dbl] of [[205, true], [190, false], [125, true], [112, false]]) {
      dx.fillStyle = dbl ? (s % 2 ? '#1b7a3a' : '#c8231c') : (s % 2 ? '#e9dcc0' : '#151515');
      dx.beginPath(); dx.moveTo(256, 256); dx.arc(256, 256, rad, a0, a1); dx.fill();
    }
  }
  dx.fillStyle = '#1b7a3a'; dx.beginPath(); dx.arc(256, 256, 22, 0, Math.PI * 2); dx.fill();
  dx.fillStyle = '#c8231c'; dx.beginPath(); dx.arc(256, 256, 10, 0, Math.PI * 2); dx.fill();
  dx.fillStyle = '#ddd'; dx.font = 'bold 24px system-ui'; dx.textAlign = 'center'; dx.textBaseline = 'middle';
  const nums = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  nums.forEach((n, i) => { const a = i * Math.PI / 10 - Math.PI / 2; dx.fillText(n, 256 + Math.cos(a) * 232, 256 + Math.sin(a) * 232); });
  const dartTex = new THREE.CanvasTexture(dc); dartTex.colorSpace = THREE.SRGBColorSpace;
  const dart = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.04, 48), [new THREE.MeshStandardMaterial({ color: 0x111111 }), new THREE.MeshStandardMaterial({ map: dartTex, roughness: 0.9 }), new THREE.MeshStandardMaterial({ color: 0x111111 })]);
  dart.position.set(RW / 2 - 0.05, 1.7, 1.3);
  dart.rotation.set(0, 0, Math.PI / 2); g.add(dart);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.62, 0.62), trimMat); cab.position.set(RW / 2 - 0.015, 1.7, 1.3); g.add(cab);

  // ---- wall cue rack on the right wall
  const rack = new THREE.Group(); rack.position.set(RW / 2 - 0.02, 0, -1.2); rack.rotation.y = -Math.PI / 2;
  const board = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.08, 0.05, 2, 0.01), barWood); board.position.y = 1.5; rack.add(board);
  const foot = board.clone(); foot.position.y = 0.25; rack.add(foot);
  if (cueFactory) for (let i = 0; i < 6; i++) {
    const c = cueFactory(); c.rotation.x = Math.PI / 2; c.position.set(-0.4 + i * 0.16, 0.2 + CUE_LEN, 0.05); c.rotation.z = 0;
    c.traverse(o => { o.castShadow = false; });
    rack.add(c);
  }
  g.add(rack);

  // ---- framed pictures
  const pic = (x, y, z, ry, hue) => {
    const [ic, ix] = canvas(256, 320);
    const gr = ix.createLinearGradient(0, 0, 0, 320);
    gr.addColorStop(0, `hsl(${hue},45%,30%)`); gr.addColorStop(0.6, `hsl(${hue + 30},55%,55%)`); gr.addColorStop(1, `hsl(${hue + 60},40%,20%)`);
    ix.fillStyle = gr; ix.fillRect(0, 0, 256, 320);
    ix.fillStyle = 'rgba(0,0,0,0.5)'; ix.beginPath(); ix.ellipse(128, 230, 90, 18, 0, 0, Math.PI * 2); ix.fill();
    for (let i = 0; i < 4; i++) { ix.fillStyle = ['#f4bf14', '#cf2219', '#1d3fae', '#111'][i]; ix.beginPath(); ix.arc(70 + i * 40, 215 - (i % 2) * 8, 15, 0, Math.PI * 2); ix.fill(); }
    noise(ix, 256, 320, 20, hue);
    const f = new THREE.Group(); f.position.set(x, y, z); f.rotation.y = ry;
    const frame = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.76, 0.04, 2, 0.008), mats.brass); f.add(frame);
    const art = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.66), new THREE.MeshStandardMaterial({ map: tex(ic), roughness: 0.7 })); art.position.z = 0.021; f.add(art);
    g.add(f);
  };
  pic(-RW / 2 + 0.03, 1.8, 1.6, Math.PI / 2, 20);
  pic(-1.6, 1.8, RD / 2 - 0.03, Math.PI, 200);
  pic(1.6, 1.8, RD / 2 - 0.03, Math.PI, 280);

  // warm practical lights
  for (const [x, z] of [[-0.6, -RD / 2 + 1.1], [1.8, -RD / 2 + 1.1]]) {
    const l = new THREE.PointLight(0xffa860, 2.2, 5, 1.5); l.position.set(x, 2.2, z); g.add(l);
    const shade = new THREE.Mesh(lathe([[0.02, 0.18], [0.12, 0.02], [0.13, 0]], 20), new THREE.MeshStandardMaterial({ color: 0x8a5a20, metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide }));
    shade.position.set(x, 2.25, z); g.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), glow); bulb.position.set(x, 2.27, z); g.add(bulb);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, RH - 2.43, 6), trimMat); cord.position.set(x, (RH + 2.43) / 2, z); g.add(cord);
  }
  return g;
}

// ---------------------------------------------------------------- aim overlay
export function makeRibbon(color, width, opacity = 0.7, dashed = false) {
  const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2); geo.translate(0.5, 0, 0);
  let map = null;
  if (dashed) {
    const [c, x] = canvas(64, 4); x.fillStyle = '#fff'; x.fillRect(0, 0, 38, 4);
    map = new THREE.CanvasTexture(c); map.wrapS = THREE.RepeatWrapping;
  }
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, map });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 3;
  m.userData.width = width;
  m.setSeg = (x1, y1, x2, y2, h = 0.002) => {
    const dx = x2 - x1, dy = y2 - y1, len = Math.sqrt(dx * dx + dy * dy);
    m.position.set(x1, BED_Y + h, -y1);
    m.rotation.y = Math.atan2(dy, dx);
    m.scale.set(Math.max(len, 1e-4), 1, width);
    if (map) map.repeat.set(len / 0.03, 1);
    m.visible = len > 0.002;
  };
  return m;
}

export function makeGlowSprite(color = 'rgba(255,255,255,1)') {
  const t = radialTexture(color.replace(/[\d.]+\)$/, '1)'), 'rgba(0,0,0,0)', 64);
  return t;
}
