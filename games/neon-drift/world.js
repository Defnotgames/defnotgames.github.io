// Builds the visual world for a track: road ribbon, kerbs, barriers, props, skyline, sky.
import * as THREE from 'three';
import { merge as mergeGeometries } from './geo.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as TX from './textures.js';

export const THEMES = {
  night: {
    skyTop: [0.004, 0.002, 0.018], skyMid: [0.11, 0.025, 0.2], skyBottom: [0.02, 0.008, 0.04],
    fog: 0x1c0a2e, fogNear: 140, fogFar: 1500,
    sun: [2.6, 0.35, 1.5], sun2: [3.2, 1.3, 0.3], sunDir: [0.2, 0.09, -1], sunSize: 0.11, stars: 1,
    hemiSky: 0x7f6bff, hemiGround: 0x241028, hemi: 1.15,
    dir: 0xa8b8ff, dirI: 1.3, dirFrom: [0.35, 1, 0.45],
    env: 0.75, exposure: 1.05,
    neonA: 0x19e6ff, neonB: 0xff2bd6, neonCss: ['#19e6ff', '#ff2bd6'],
    kerb: ['#ff2bd6', '#f2f2ff'],
    ground: ['#07060d', '#1b5a7a', '#19e6ff'], gridTile: 24,
    bloom: 0.7, lampColor: 0xbfe6ff, lampPool: 0.32,
    buildingDensity: 1, windowGlow: 1.05, mountains: 0x120822, mountainWire: 0x6b2bff,
  },
  sunset: {
    skyTop: [0.05, 0.02, 0.2], skyMid: [1.1, 0.32, 0.32], skyBottom: [0.25, 0.06, 0.18],
    fog: 0x6a2a55, fogNear: 160, fogFar: 1600,
    sun: [1.7, 1.05, 0.25], sun2: [1.6, 0.25, 0.5], sunDir: [0.12, 0.07, -1], sunSize: 0.2, stars: 0.25,
    hemiSky: 0xffa070, hemiGround: 0x2a1040, hemi: 1.25,
    dir: 0xffb080, dirI: 2.3, dirFrom: [0.25, 0.55, -1],
    env: 1.0, exposure: 1.0,
    neonA: 0xff3d9a, neonB: 0x26f0ff, neonCss: ['#ff3d9a', '#26f0ff'],
    kerb: ['#e8283c', '#f6f2ee'],
    ground: ['#1d0b2c', '#a0207a', '#ff3db4'], gridTile: 30,
    bloom: 0.6, lampColor: 0xffd2a0, lampPool: 0.18,
    buildingDensity: 0.45, windowGlow: 0.7, mountains: 0x1a0830, mountainWire: 0xff3db4,
  },
};

const tmpM = new THREE.Matrix4();
const tmpV = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3(1, 1, 1);
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();

// local frame on the track (right-handed): X = right (outward when side=+1), Y = up, Z = backward (-tangent)
function frame(track, i, u, side = 1, banked = false, out = tmpM) {
  i = ((i % track.N) + track.N) % track.N;
  const rx = track.rx[i], rz = track.rz[i], tb = track.tanBank[i];
  const x = track.px[i] + rx * u, z = track.pz[i] + rz * u, y = track.py[i] + u * tb;
  if (banked) X.set(rx, tb, rz).normalize(); else X.set(rx, 0, rz);
  Z.set(-track.tx[i], 0, -track.tz[i]);
  if (side < 0) { X.multiplyScalar(-1); Z.multiplyScalar(-1); }
  Y.crossVectors(Z, X).normalize();
  out.makeBasis(X, Y, Z);
  out.setPosition(x, y, z);
  return out;
}

// Sweep a set of (u, y) columns along the track to make a ribbon strip.
function ribbon(track, i0, count, cols, vScale) {
  const nc = cols.length;
  const pos = new Float32Array(count * nc * 3);
  const uv = new Float32Array(count * nc * 2);
  const idx = [];
  for (let k = 0; k < count; k++) {
    const i = (i0 + k) % track.N;
    const s = (i0 + k) * track.ds;
    for (let c = 0; c < nc; c++) {
      const [u, y] = cols[c](i);
      const o = (k * nc + c);
      pos[o * 3] = track.px[i] + track.rx[i] * u;
      pos[o * 3 + 1] = y;
      pos[o * 3 + 2] = track.pz[i] + track.rz[i] * u;
      uv[o * 2] = c / (nc - 1);
      uv[o * 2 + 1] = s / vScale;
    }
  }
  for (let k = 0; k < count - 1; k++) {
    for (let c = 0; c < nc - 1; c++) {
      const a = k * nc + c, b = (k + 1) * nc + c, d = a + 1, e = b + 1;
      idx.push(a, d, b, b, d, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function skyMaterial(th) {
  const v3 = (a) => new THREE.Vector3(...a);
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: v3(th.skyTop) }, mid: { value: v3(th.skyMid) }, bottom: { value: v3(th.skyBottom) },
      sunA: { value: v3(th.sun) }, sunB: { value: v3(th.sun2) },
      sunDir: { value: v3(th.sunDir).normalize() }, sunSize: { value: th.sunSize }, stars: { value: th.stars },
      time: { value: 0 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `
      uniform vec3 top, mid, bottom, sunA, sunB, sunDir; uniform float sunSize, stars, time;
      varying vec3 vDir;
      float hash(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = h > 0.0 ? mix(mid, top, pow(clamp(h*2.2,0.0,1.0), 0.55)) : mix(mid, bottom, clamp(-h*10.0,0.0,1.0));
        // sun disc with retro stripes on its lower half
        vec3 sd = normalize(sunDir);
        vec3 sx = normalize(cross(sd, vec3(0.0,1.0,0.0)));
        vec3 sy = cross(sx, sd);
        vec2 q = vec2(dot(d, sx), dot(d, sy)) / sunSize;
        float r = length(q);
        float facing = step(0.0, dot(d, sd));
        if (r < 1.0 && facing > 0.5) {
          vec3 sc = mix(sunB, sunA, clamp(q.y*0.5+0.5, 0.0, 1.0));
          float band = 1.0;
          if (q.y < 0.15) { float f = fract((q.y+1.0)*5.5 + time*0.15); float gap = mix(0.42, 0.05, clamp((q.y+1.0)/1.15,0.0,1.0)); band = step(gap, f); }
          col = mix(col, sc, band * smoothstep(1.0, 0.97, r));
        }
        float glow = exp(-max(r-1.0,0.0)*1.6) * facing;
        col += sunA * 0.07 * glow + sunB * 0.04 * exp(-abs(h)*14.0) ;
        // stars
        if (stars > 0.0 && h > 0.02) {
          vec3 cell = floor(d*260.0);
          float s = hash(cell);
          float tw = 0.6 + 0.4*sin(time*2.0 + s*40.0);
          col += vec3(0.9,0.85,1.0) * step(0.9965, s) * stars * tw * smoothstep(0.02, 0.25, h) * 1.4;
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function makeEnvironment(renderer, th) {
  const scene = new THREE.Scene();
  const box = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(th.fog).multiplyScalar(0.6), side: THREE.BackSide }));
  scene.add(box);
  const panel = (w, h, col, k, x, y, z, ry, rx = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.y = ry; m.rotation.x = rx;
    scene.add(m);
  };
  panel(14, 3, th.neonA, 3, 0, 6, -9.9, 0);
  panel(14, 3, th.neonB, 3, 0, 6, 9.9, Math.PI);
  panel(3, 12, th.neonB, 2.5, -9.9, 2, 0, Math.PI / 2);
  panel(3, 12, th.neonA, 2.5, 9.9, 2, 0, -Math.PI / 2);
  panel(12, 12, th.hemiSky, 1.6, 0, 9.9, 0, 0, Math.PI / 2);
  panel(20, 4, th.hemiGround, 1.0, 0, -6, 0, 0, -Math.PI / 2);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.03);
  pmrem.dispose();
  box.geometry.dispose();
  return rt.texture;
}

const BILLBOARDS = [
  ['NEON DRIFT', 'HOLD DRIFT • RELEASE • BOOST'],
  ['VOLT COLA', 'TASTE THE VOLTAGE'],
  ['HYPERGRIP', 'TYRES FOR THE NIGHT SHIFT'],
  ['SYNTH FM 88.8', 'RETRO WAVES ALL NIGHT'],
  ['DEFNOT GAMES', 'PLAY MORE • WORRY LESS'],
  ['MIDNIGHT MOTORS', 'BUILT FOR THE GRID'],
  ['TURBO NOODLE', 'FAST FOOD, FASTER'],
  ['CHROME CITY', 'NEXT EXIT 2 KM'],
];

export function buildWorld(track, th, renderer) {
  const group = new THREE.Group();
  const disposables = [];
  const keep = (o) => { disposables.push(o); return o; };
  const N = track.N, hw = track.halfWidth, W = track.wall, ds = track.ds;
  const surf = (i, u) => track.py[i] + u * track.tanBank[i];
  const theme = track.def.theme;

  // ---------------- road
  const rt = TX.roadTextures(hw, theme);
  Object.values(rt).forEach(keep);
  const roadMat = keep(new THREE.MeshStandardMaterial({
    map: rt.map, roughnessMap: rt.rough, roughness: 0.85, metalness: 0.05,
    emissiveMap: rt.emissive, emissive: 0xffffff, emissiveIntensity: 0.5,
  }));
  const roadGeo = keep(ribbon(track, 0, N + 1, [(i) => [-hw, surf(i, -hw)], (i) => [0, surf(i, 0)], (i) => [hw, surf(i, hw)]], 12));
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.receiveShadow = true;
  group.add(road);

  // ---------------- run-off
  const runTex = keep(TX.runoffTexture(theme));
  runTex.repeat.set(1, 1);
  const runMat = keep(new THREE.MeshStandardMaterial({ map: runTex, roughness: 0.95 }));
  const runGeo = keep(mergeGeometries([
    ribbon(track, 0, N + 1, [(i) => [-W, surf(i, -W) - 0.03], (i) => [-hw, surf(i, -hw) - 0.03]], 6),
    ribbon(track, 0, N + 1, [(i) => [hw, surf(i, hw) - 0.03], (i) => [W, surf(i, W) - 0.03]], 6),
  ]));
  const run = new THREE.Mesh(runGeo, runMat);
  run.receiveShadow = true;
  group.add(run);

  // ---------------- kerbs on corners
  const kerbTex = keep(TX.kerbTexture(th.kerb[0], th.kerb[1]));
  const kerbMat = keep(new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.6, emissive: new THREE.Color(th.kerb[0]), emissiveIntensity: theme === 'night' ? 0.18 : 0.05, emissiveMap: kerbTex }));
  const kerbGeos = [];
  const kw = track.kerbW;
  let i = 0;
  const isCorner = (j) => Math.abs(track.k[((j % N) + N) % N]) > 1 / 150;
  // find runs (handle wrap by starting at a non-corner sample)
  let startScan = 0;
  while (isCorner(startScan) && startScan < N) startScan++;
  for (let k = 0; k < N; k++) {
    const j = (startScan + k) % N;
    if (isCorner(j)) {
      let len = 0;
      while (isCorner(startScan + k + len) && len < N) len++;
      const a = j - 5, count = len + 10;
      const a0 = ((a % N) + N) % N;
      kerbGeos.push(ribbon(track, a0, count, [(q) => [hw - 0.25, surf(q, hw - 0.25) + 0.035], (q) => [hw + kw, surf(q, hw + kw) + 0.01]], 4));
      kerbGeos.push(ribbon(track, a0, count, [(q) => [-hw - kw, surf(q, -hw - kw) + 0.01], (q) => [-hw + 0.25, surf(q, -hw + 0.25) + 0.035]], 4));
      k += len;
    }
  }
  i = 0;
  if (kerbGeos.length) {
    const kerbs = new THREE.Mesh(keep(mergeGeometries(kerbGeos)), kerbMat);
    kerbs.receiveShadow = true;
    group.add(kerbs);
  }

  // ---------------- barriers
  const wallTex = keep(TX.wallTexture());
  const wallMat = keep(new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.8, metalness: 0.1 }));
  const H = 1.15, T = 0.5, base = -0.9;
  const wallGeos = [
    // right side
    ribbon(track, 0, N + 1, [(q) => [W, surf(q, W) - 0.1], (q) => [W, surf(q, W) + H]], 4),
    ribbon(track, 0, N + 1, [(q) => [W, surf(q, W) + H], (q) => [W + T, surf(q, W) + H]], 4),
    ribbon(track, 0, N + 1, [(q) => [W + T, surf(q, W) + H], (q) => [W + T, base]], 4),
    // left side
    ribbon(track, 0, N + 1, [(q) => [-W, surf(q, -W) + H], (q) => [-W, surf(q, -W) - 0.1]], 4),
    ribbon(track, 0, N + 1, [(q) => [-W - T, surf(q, -W) + H], (q) => [-W, surf(q, -W) + H]], 4),
    ribbon(track, 0, N + 1, [(q) => [-W - T, base], (q) => [-W - T, surf(q, -W) + H]], 4),
  ];
  const walls = new THREE.Mesh(keep(mergeGeometries(wallGeos)), wallMat);
  walls.castShadow = true;
  walls.receiveShadow = true;
  group.add(walls);
  const stripA = keep(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: th.neonA, emissiveIntensity: 1.7 }));
  const stripB = keep(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: th.neonB, emissiveIntensity: 1.7 }));
  group.add(new THREE.Mesh(keep(mergeGeometries([
    ribbon(track, 0, N + 1, [(q) => [W - 0.02, surf(q, W) + 0.62], (q) => [W - 0.02, surf(q, W) + 0.8]], 4),
    ribbon(track, 0, N + 1, [(q) => [W, surf(q, W) + H + 0.01], (q) => [W + 0.12, surf(q, W) + H + 0.01]], 4),
  ])), stripB));
  group.add(new THREE.Mesh(keep(mergeGeometries([
    ribbon(track, 0, N + 1, [(q) => [-W + 0.02, surf(q, -W) + 0.8], (q) => [-W + 0.02, surf(q, -W) + 0.62]], 4),
    ribbon(track, 0, N + 1, [(q) => [-W - 0.12, surf(q, -W) + H + 0.01], (q) => [-W, surf(q, -W) + H + 0.01]], 4),
  ])), stripA));

  // ---------------- start line + grid boxes
  const checker = keep(TX.checkerTexture());
  const lineMat = keep(new THREE.MeshStandardMaterial({ map: checker, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }));
  const line = new THREE.Mesh(keep(new THREE.PlaneGeometry(hw * 2, 2.2)), lineMat);
  line.rotation.x = -Math.PI / 2;
  const lineHolder = new THREE.Group();
  lineHolder.add(line);
  frame(track, 0, 0, 1, true).decompose(lineHolder.position, lineHolder.quaternion, lineHolder.scale);
  lineHolder.position.y += 0.02;
  line.receiveShadow = true;
  group.add(lineHolder);
  const slotMat = keep(new THREE.MeshBasicMaterial({ color: 0xe8e8f0, transparent: true, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }));
  const slotGeo = keep(mergeGeometries([
    new THREE.PlaneGeometry(3.2, 0.25).translate(0, 0, 0),
    new THREE.PlaneGeometry(0.2, 1.4).translate(-1.5, 0.7, 0),
    new THREE.PlaneGeometry(0.2, 1.4).translate(1.5, 0.7, 0),
  ]).rotateX(-Math.PI / 2));
  const slots = new THREE.InstancedMesh(slotGeo, slotMat, 8);
  for (let k = 0; k < 8; k++) {
    const s = -(10 + k * 8);
    const f = Math.round(N + s / ds) % N;
    frame(track, f, k % 2 ? 3.5 : -3.5, 1, true);
    tmpM.decompose(tmpV, tmpQ, tmpS);
    tmpV.y += 0.025;
    tmpM.compose(tmpV, tmpQ, tmpS);
    slots.setMatrixAt(k, tmpM);
  }
  group.add(slots);

  // ---------------- start gantry with countdown lights
  const darkMetal = keep(new THREE.MeshStandardMaterial({ color: 0x1a1a22, metalness: 0.8, roughness: 0.35 }));
  const gantry = new THREE.Group();
  frame(track, 0, 0, 1, false).decompose(gantry.position, gantry.quaternion, gantry.scale);
  const span = W + 1.4;
  for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(keep(new RoundedBoxGeometry(0.9, 9.5, 0.9, 2, 0.12)), darkMetal);
    p.position.set(sx * span, 4.75, 0);
    p.castShadow = true;
    gantry.add(p);
  }
  const beam = new THREE.Mesh(keep(new RoundedBoxGeometry(span * 2 + 1, 1.6, 1.0, 2, 0.15)), darkMetal);
  beam.position.y = 8.6;
  beam.castShadow = true;
  gantry.add(beam);
  const banTex = keep(TX.bannerTexture('START  •  FINISH', th.neonCss[0]));
  const banMat = keep(new THREE.MeshStandardMaterial({ map: banTex, emissiveMap: banTex, emissive: 0xffffff, emissiveIntensity: 0.9 }));
  for (const sz of [-0.52, 0.52]) {
    const b = new THREE.Mesh(keep(new THREE.PlaneGeometry(span * 1.4, span * 1.4 / 8)), banMat);
    b.position.set(0, 8.6, sz);
    if (sz < 0) b.rotation.y = Math.PI;
    gantry.add(b);
  }
  const stripG = new THREE.Mesh(keep(new THREE.BoxGeometry(span * 2 + 1, 0.08, 0.08)), stripA);
  stripG.position.set(0, 7.75, 0.52);
  gantry.add(stripG);
  const lightMats = [];
  const podGeo = keep(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 20).rotateX(Math.PI / 2));
  const lensGeo = keep(new THREE.CircleGeometry(0.34, 20));
  for (let k = 0; k < 5; k++) {
    const pod = new THREE.Mesh(podGeo, darkMetal);
    const x = (k - 2) * 1.3;
    pod.position.set(x, 7.3, 0.6);
    gantry.add(pod);
    const m = keep(new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff1020, emissiveIntensity: 0 }));
    lightMats.push(m);
    const lens = new THREE.Mesh(lensGeo, m);
    lens.position.set(x, 7.3, 0.86);
    gantry.add(lens);
  }
  group.add(gantry);

  // ---------------- lamp posts + light pools
  const lampPositions = [];
  const standZone = (s) => (s > -130 && s < 60);
  const lampEvery = theme === 'sunset' ? 56 : 38;
  for (let s = 20, side = 1; s < track.length - 10; s += lampEvery, side = -side) {
    const ss = s > track.length / 2 ? s - track.length : s;
    if (side > 0 && standZone(ss)) continue;
    lampPositions.push([Math.round(s / ds) % N, side]);
  }
  const poleGeo = keep(mergeGeometries([
    new THREE.CylinderGeometry(0.11, 0.16, 9.2, 10).translate(0, 4.6, 0),
    new THREE.CylinderGeometry(0.35, 0.42, 0.5, 10).translate(0, 0.25, 0),
    new THREE.BoxGeometry(3.6, 0.14, 0.14).translate(-1.7, 9.0, 0),
    new RoundedBoxGeometry(1.3, 0.2, 0.5, 2, 0.06).translate(-3.4, 8.95, 0),
  ]));
  const headGeo = keep(new THREE.PlaneGeometry(1.1, 0.34).rotateX(Math.PI / 2).translate(-3.4, 8.84, 0));
  const poles = new THREE.InstancedMesh(poleGeo, darkMetal, lampPositions.length);
  const headMat = keep(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: th.lampColor, emissiveIntensity: 4 }));
  const heads = new THREE.InstancedMesh(headGeo, headMat, lampPositions.length);
  const poolTex = keep(TX.radialTexture([[0, 'rgba(255,255,255,1)'], [0.45, 'rgba(255,255,255,0.45)'], [1, 'rgba(255,255,255,0)']]));
  const poolMat = keep(new THREE.MeshBasicMaterial({ map: poolTex, color: th.lampColor, transparent: true, opacity: th.lampPool, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  const poolGeo = keep(new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2));
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, lampPositions.length);
  lampPositions.forEach(([fi, side], n) => {
    frame(track, fi, side * (W + 1.1), side, false);
    poles.setMatrixAt(n, tmpM);
    heads.setMatrixAt(n, tmpM);
    frame(track, fi, side * (W - 2.3), 1, true);
    tmpM.decompose(tmpV, tmpQ, tmpS); tmpV.y += 0.06; tmpM.compose(tmpV, tmpQ, tmpS);
    pools.setMatrixAt(n, tmpM);
  });
  poles.castShadow = true;
  group.add(poles, heads, pools);

  // ---------------- neon arches over the elevated section(s)
  const archIdx = [];
  for (let k = 0; k < N; k += Math.round(26 / ds)) if (track.py[k] > 4.5) archIdx.push(k);
  if (archIdx.length) {
    const archGeo = keep(new THREE.TorusGeometry(W + 0.6, 0.22, 8, 48, Math.PI));
    const archA = new THREE.InstancedMesh(archGeo, stripA, archIdx.length);
    const archB = new THREE.InstancedMesh(archGeo, stripB, archIdx.length);
    let na = 0, nb = 0;
    archIdx.forEach((k, n) => {
      frame(track, k, 0, 1, true);
      tmpM.decompose(tmpV, tmpQ, tmpS);
      tmpV.y -= 0.6;
      tmpM.compose(tmpV, tmpQ, tmpS);
      if (n % 2) archB.setMatrixAt(nb++, tmpM); else archA.setMatrixAt(na++, tmpM);
    });
    archA.count = na; archB.count = nb;
    group.add(archA, archB);
  }

  // ---------------- billboards
  const legGeo = keep(new THREE.CylinderGeometry(0.22, 0.26, 7, 10).translate(0, 3.5, 0));
  const panelGeo = keep(new THREE.BoxGeometry(14, 5, 0.35));
  const rimGeo = keep(new THREE.BoxGeometry(14.7, 5.7, 0.2));
  const boardBack = keep(new THREE.MeshStandardMaterial({ color: 0x15141c, roughness: 0.6, metalness: 0.5 }));
  let bbi = 0;
  for (let s = 150; s < track.length - 120; s += 230) {
    const side = bbi % 2 ? 1 : -1;
    const fi = Math.round(s / ds) % N;
    const [title, sub] = BILLBOARDS[(bbi + (theme === 'sunset' ? 3 : 0)) % BILLBOARDS.length];
    const c1 = bbi % 2 ? th.neonCss[0] : th.neonCss[1], c2 = bbi % 2 ? th.neonCss[1] : th.neonCss[0];
    const t = keep(TX.billboardTexture(title, sub, c1, c2, theme));
    const faceMat = keep(new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 1.25, roughness: 0.5 }));
    const rimMat = bbi % 2 ? stripA : stripB;
    const bb = new THREE.Group();
    frame(track, fi, side * (W + 9), side, false).decompose(bb.position, bb.quaternion, bb.scale);
    bb.position.y = Math.min(bb.position.y, track.py[fi]) ;
    const inner = new THREE.Group();
    inner.rotation.y = side > 0 ? -0.45 : Math.PI + 0.45; // face oncoming cars, angled to the road
    bb.add(inner);
    for (const lx of [-4.5, 4.5]) { const l = new THREE.Mesh(legGeo, darkMetal); l.position.x = lx; l.castShadow = true; inner.add(l); }
    const panel = new THREE.Mesh(panelGeo, [boardBack, boardBack, boardBack, boardBack, faceMat, boardBack]);
    panel.position.y = 8.6;
    panel.castShadow = true;
    inner.add(panel);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.set(0, 8.6, -0.12);
    inner.add(rim);
    group.add(bb);
    bbi++;
  }

  // ---------------- grandstands with crowd
  const standMat = keep(new THREE.MeshStandardMaterial({ color: 0x3b3a46, roughness: 0.85 }));
  const seatShape = new THREE.Shape();
  const rows = 10, stepH = 0.62, stepD = 1.0, base0 = 1.3;
  seatShape.moveTo(0, -1);
  seatShape.lineTo(0, base0);
  for (let r = 0; r < rows; r++) {
    seatShape.lineTo(r * stepD + stepD, base0 + r * stepH);
    if (r < rows - 1) seatShape.lineTo(r * stepD + stepD, base0 + (r + 1) * stepH);
  }
  seatShape.lineTo(rows * stepD, -1);
  seatShape.lineTo(0, -1);
  const standLen = 46;
  const standGeo = keep(new THREE.ExtrudeGeometry(seatShape, { depth: standLen, bevelEnabled: false }).translate(0, 0, -standLen / 2));
  const roofGeo = keep(mergeGeometries([
    new THREE.BoxGeometry(rows * stepD + 2, 0.3, standLen + 1).translate(rows * stepD / 2, base0 + rows * stepH + 3.6, 0),
    ...[-1, -0.33, 0.33, 1].map((z) => new THREE.BoxGeometry(0.35, rows * stepH + 4.6, 0.35).translate(rows * stepD - 0.1, (base0 + rows * stepH + 3.5) / 2 + 0.3, z * standLen / 2.1)),
  ]));
  const roofEdgeGeo = keep(new THREE.BoxGeometry(0.15, 0.15, standLen + 1).translate(-0.95, base0 + rows * stepH + 3.6, 0));
  const railGeo = keep(new THREE.BoxGeometry(0.08, 0.08, standLen).translate(-0.05, base0 + 0.75, 0));
  const personGeo = keep(mergeGeometries([
    new RoundedBoxGeometry(0.46, 0.6, 0.32, 1, 0.08).translate(0, 0.3, 0),
    new THREE.SphereGeometry(0.14, 8, 6).translate(0, 0.76, 0),
  ]));
  const personMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.8 }));
  const standCenters = [-70, 8];
  const crowdCount = standCenters.length * rows * Math.floor(standLen / 0.8);
  const crowd = new THREE.InstancedMesh(personGeo, personMat, crowdCount);
  const pal = [0xff3d9a, 0x26f0ff, 0xffd23d, 0xf2f2f2, 0x7a5cff, 0x22232c, 0xff6a3d, 0x3dff9a];
  const col = new THREE.Color();
  let ci = 0;
  const crowdBase = [];
  for (const sc of standCenters) {
    const fi = Math.round(N + sc / ds) % N;
    const st = new THREE.Group();
    frame(track, fi, W + 4.2, 1, false).decompose(st.position, st.quaternion, st.scale);
    st.position.y = track.py[fi] - 0.2;
    const m = new THREE.Mesh(standGeo, standMat); m.castShadow = true; m.receiveShadow = true;
    const roof = new THREE.Mesh(roofGeo, darkMetal); roof.castShadow = true;
    st.add(m, roof, new THREE.Mesh(roofEdgeGeo, stripA), new THREE.Mesh(railGeo, stripB));
    group.add(st);
    st.updateMatrixWorld(true);
    for (let r = 0; r < rows; r++) {
      for (let zz = -standLen / 2 + 0.6; zz < standLen / 2 - 0.4; zz += 0.8) {
        if (Math.random() < 0.18 || ci >= crowdCount) continue;
        tmpV.set(r * stepD + 0.5 + (Math.random() - 0.5) * 0.15, base0 + r * stepH, zz + (Math.random() - 0.5) * 0.2);
        tmpV.applyMatrix4(st.matrixWorld);
        tmpQ.setFromRotationMatrix(tmpM.extractRotation(st.matrixWorld));
        const sc2 = 0.9 + Math.random() * 0.2;
        tmpS.set(sc2, sc2, sc2);
        tmpM.compose(tmpV, tmpQ, tmpS);
        crowd.setMatrixAt(ci, tmpM);
        crowd.setColorAt(ci, col.setHex(pal[Math.floor(Math.random() * pal.length)]));
        crowdBase.push(tmpV.y);
        ci++;
      }
    }
  }
  tmpS.set(1, 1, 1);
  crowd.count = ci;
  group.add(crowd);

  // ---------------- palms (sunset)
  if (theme === 'sunset') {
    const trunkCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.3, 5, 0), new THREE.Vector3(1.6, 10, 0));
    const trunk = new THREE.TubeGeometry(trunkCurve, 10, 0.28, 7, false);
    const top = new THREE.Vector3(1.6, 10, 0);
    const fronds = [];
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + 0.3;
      const pts = [], segs = 8, len = 4.2 + (k % 3) * 0.5;
      const verts = [], idx = [];
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const r = t * len;
        const y = Math.sin(t * Math.PI * 0.75) * 1.0 - t * t * 2.6;
        const w = Math.sin(t * Math.PI) * 0.75 + 0.05;
        const cx = Math.cos(a), cz = Math.sin(a);
        const px = top.x + cx * r, pz = top.z + cz * r, py = top.y + y;
        verts.push(px - cz * w, py, pz + cx * w, px + cz * w, py, pz - cx * w, px, py + 0.12, pz);
        pts.push(1);
      }
      for (let s = 0; s < segs; s++) {
        const a0 = s * 3, b0 = (s + 1) * 3;
        idx.push(a0, a0 + 2, b0, b0, a0 + 2, b0 + 2, a0 + 2, a0 + 1, b0 + 2, b0 + 2, a0 + 1, b0 + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      fronds.push(g);
    }
    const frondGeo = keep(mergeGeometries(fronds));
    keep(trunk);
    const trunkMat = keep(new THREE.MeshStandardMaterial({ color: 0x4a3226, roughness: 0.9 }));
    const frondMat = keep(new THREE.MeshStandardMaterial({ color: 0x1e4a33, roughness: 0.7, side: THREE.DoubleSide, emissive: 0x220a20, emissiveIntensity: 0.4 }));
    const spots = [];
    for (let s = 8; s < track.length; s += 21) {
      const ss = s > track.length / 2 ? s - track.length : s;
      if (Math.abs(ss) < 14) continue;
      for (const side of [-1, 1]) {
        if (side > 0 && standZone(ss)) continue;
        if (Math.random() < 0.25) continue;
        spots.push([Math.round(s / ds) % N, side, W + 3 + Math.random() * 6]);
      }
    }
    const trunks = new THREE.InstancedMesh(trunk, trunkMat, spots.length);
    const leaves = new THREE.InstancedMesh(frondGeo, frondMat, spots.length);
    spots.forEach(([fi, side, u], n) => {
      frame(track, fi, side * u, side, false);
      tmpM.decompose(tmpV, tmpQ, tmpS);
      tmpV.y = Math.min(tmpV.y, track.py[fi]) - 0.4;
      tmpQ.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI * 2));
      const sc = 0.85 + Math.random() * 0.4;
      tmpS.set(sc, sc, sc);
      tmpM.compose(tmpV, tmpQ, tmpS);
      trunks.setMatrixAt(n, tmpM);
      leaves.setMatrixAt(n, tmpM);
    });
    tmpS.set(1, 1, 1);
    trunks.castShadow = leaves.castShadow = true;
    group.add(trunks, leaves);
  }

  // ---------------- city skyline
  const bt = TX.buildingTextures(theme, theme === 'sunset' ? 11 : 7);
  keep(bt.map); keep(bt.emissive);
  const bMat = keep(new THREE.MeshStandardMaterial({ map: bt.map, emissiveMap: bt.emissive, emissive: 0xffffff, emissiveIntensity: th.windowGlow, roughness: 0.7, metalness: 0.3 }));
  const variants = [];
  const foot = [[18, 18], [26, 16], [30, 30], [14, 22], [22, 22]];
  const heights = [22, 42, 70, 110, 160];
  for (const [w, d] of foot) for (const h of heights) {
    const g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2 - 1, 0);
    const uvA = g.attributes.uv;
    // face order: +x, -x, +y, -y, +z, -z ; 4 verts each
    const dims = [[d, h], [d, h], null, null, [w, h], [w, h]];
    for (let f = 0; f < 6; f++) {
      for (let v = 0; v < 4; v++) {
        const o = f * 4 + v;
        if (!dims[f]) { uvA.setXY(o, 0.003, 0.003); continue; }
        uvA.setXY(o, uvA.getX(o) * dims[f][0] / 48, uvA.getY(o) * dims[f][1] / 112);
      }
    }
    variants.push({ g: keep(g), h, list: [] });
  }
  // candidate grid
  let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
  for (let k = 0; k < N; k++) { minx = Math.min(minx, track.px[k]); maxx = Math.max(maxx, track.px[k]); minz = Math.min(minz, track.pz[k]); maxz = Math.max(maxz, track.pz[k]); }
  const cx = (minx + maxx) / 2, cz = (minz + maxz) / 2;
  const R = TX.rng(theme === 'sunset' ? 99 : 42);
  const step = 36, ext = 950;
  const beaconPos = [];
  for (let gx = minx - ext; gx <= maxx + ext; gx += step) {
    for (let gz = minz - ext; gz <= maxz + ext; gz += step) {
      const x = gx + (R() - 0.5) * 14, z = gz + (R() - 0.5) * 14;
      if (theme === 'sunset' && x > 60) continue; // sea
      let md = Infinity;
      for (let k = 0; k < N; k += 3) { const d = (track.px[k] - x) ** 2 + (track.pz[k] - z) ** 2; if (d < md) md = d; }
      md = Math.sqrt(md);
      if (md < W + 34) continue;
      const pDensity = (md < 400 ? 0.75 : md < 800 ? 0.45 : 0.2) * th.buildingDensity;
      if (R() > pDensity) continue;
      let hi = md < 90 ? Math.floor(R() * 2) : md < 250 ? Math.floor(R() * 4) : Math.floor(1 + R() * 4);
      hi = Math.min(4, hi);
      if (theme === 'sunset' && md < 200) hi = Math.min(hi, 1);
      const vi = Math.floor(R() * foot.length) * heights.length + hi;
      variants[vi].list.push([x, z, Math.floor(R() * 4) * Math.PI / 2 + (R() - 0.5) * 0.2]);
      if (heights[hi] >= 110 && R() < 0.6) beaconPos.push([x, heights[hi] - 1 + 1.5, z]);
    }
  }
  const bcol = new THREE.Color();
  for (const v of variants) {
    if (!v.list.length) continue;
    const im = new THREE.InstancedMesh(v.g, bMat, v.list.length);
    v.list.forEach(([x, z, ry], n) => {
      tmpQ.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, ry);
      tmpV.set(x, -0.3, z);
      tmpM.compose(tmpV, tmpQ, tmpS);
      im.setMatrixAt(n, tmpM);
      const tint = 0.55 + R() * 0.6;
      im.setColorAt(n, bcol.setRGB(tint * (0.85 + R() * 0.3), tint * 0.9, tint * (0.95 + R() * 0.3)));
    });
    group.add(im);
  }
  const beaconMat = keep(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff2030, emissiveIntensity: 3 }));
  if (beaconPos.length) {
    const beacons = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.9, 8, 6)), beaconMat, beaconPos.length);
    beaconPos.forEach(([x, y, z], n) => { tmpM.makeTranslation(x, y, z); beacons.setMatrixAt(n, tmpM); });
    group.add(beacons);
  }

  // ---------------- ground + sea
  const gt = keep(TX.gridTexture(th.ground[0], th.ground[1], th.ground[2]));
  const gsize = 9000;
  gt.repeat.set(gsize / th.gridTile, gsize / th.gridTile);
  const groundMat = keep(new THREE.MeshStandardMaterial({ map: gt, emissiveMap: gt, emissive: 0xffffff, emissiveIntensity: theme === 'night' ? 0.35 : 0.45, roughness: 0.9 }));
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(gsize, gsize).rotateX(-Math.PI / 2)), groundMat);
  ground.position.set(cx, -0.35, cz);
  ground.receiveShadow = true;
  group.add(ground);
  if (theme === 'sunset') {
    const seaMat = keep(new THREE.MeshStandardMaterial({ color: 0x1a0f3a, metalness: 0.9, roughness: 0.18, emissive: 0x200a30, emissiveIntensity: 0.4 }));
    const sea = new THREE.Mesh(keep(new THREE.PlaneGeometry(4000, 6000).rotateX(-Math.PI / 2)), seaMat);
    sea.position.set(90 + 2000, -0.2, cz);
    sea.receiveShadow = true;
    group.add(sea);
    // promenade wall along the shore
  }

  // ---------------- mountains ring
  {
    const segs = 160, ringsN = 7, r0 = 1900, r1 = 2500;
    const verts = [], idx = [];
    const mr = TX.rng(theme === 'sunset' ? 5 : 9);
    const phase = [mr() * 10, mr() * 10, mr() * 10];
    for (let rI = 0; rI <= ringsN; rI++) {
      const t = rI / ringsN;
      const rad = r0 + (r1 - r0) * t;
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const n = Math.sin(a * 5 + phase[0]) * 0.5 + Math.sin(a * 13 + phase[1]) * 0.3 + Math.sin(a * 29 + phase[2]) * 0.2;
        const env = Math.sin(t * Math.PI);
        const h = Math.max(0, (0.55 + n * 0.6) * env * (theme === 'sunset' ? 330 : 240) * (0.7 + mr() * 0.3));
        verts.push(cx + Math.cos(a) * rad, h - 2, cz + Math.sin(a) * rad);
      }
    }
    for (let rI = 0; rI < ringsN; rI++) for (let s = 0; s < segs; s++) {
      const a0 = rI * (segs + 1) + s, b0 = a0 + segs + 1;
      idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    mg.setIndex(idx);
    mg.computeVertexNormals();
    keep(mg);
    const mMat = keep(new THREE.MeshStandardMaterial({ color: th.mountains, roughness: 1, flatShading: true, side: THREE.DoubleSide }));
    const wMat = keep(new THREE.MeshBasicMaterial({ color: th.mountainWire, wireframe: true, transparent: true, opacity: theme === 'sunset' ? 0.55 : 0.35 }));
    group.add(new THREE.Mesh(mg, mMat));
    const wire = new THREE.Mesh(mg, wMat);
    wire.scale.setScalar(1.0005);
    group.add(wire);
  }

  // ---------------- sky
  const skyMat = keep(skyMaterial(th));
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(4000, 48, 24)), skyMat);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  group.add(sky);

  // ---------------- minimap outline
  const mm = [];
  for (let k = 0; k < N; k += 3) mm.push([track.px[k], track.pz[k]]);

  return {
    group,
    sky,
    lightMats,
    beaconMat,
    crowd,
    minimap: { pts: mm, minx, maxx, minz, maxz },
    center: new THREE.Vector3(cx, 0, cz),
    update(time) {
      skyMat.uniforms.time.value = time;
      beaconMat.emissiveIntensity = (Math.sin(time * 3) > 0.6) ? 4 : 0.3;
    },
    dispose() {
      for (const d of disposables) d.dispose && d.dispose();
      group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
    },
  };
}
