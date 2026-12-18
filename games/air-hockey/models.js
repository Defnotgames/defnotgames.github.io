// Glow Puck — procedural models: table, arcade room, mallets, puck, scoreboard.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { T } from './physics.js';

export const COLORS = {
  p0: new THREE.Color('#22d3ff'), // home / player 1 — cyan
  p1: new THREE.Color('#ff2e88'), // away / player 2 — magenta
  puck: new THREE.Color('#d8ff3c'),
};
const RAIL_W = 0.095;     // rail width
const RAIL_TOP = 0.056;   // rail height above the playfield
const DECK = -0.15;       // underside of the rails / top of cabinet

/**
 * Collapse a static hierarchy into one mesh per (material, shadow flags) to cut draw calls.
 * Materials are kept as-is, so animating a shared material still works after merging.
 */
export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  const remove = [];
  root.traverse((o) => {
    if (!o.isMesh || o.userData.keep || Array.isArray(o.material)) return;
    const k = o.material.uuid + '|' + o.castShadow + '|' + o.receiveShadow + '|' + o.renderOrder;
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(o);
  });
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const out = new THREE.Group();
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      g.clearGroups();
      return g;
    });
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, list[0].material);
    mesh.castShadow = list[0].castShadow; mesh.receiveShadow = list[0].receiveShadow; mesh.renderOrder = list[0].renderOrder;
    out.add(mesh);
    remove.push(...list);
  }
  for (const m of remove) m.parent.remove(m);
  // drop now-empty groups
  const empties = [];
  root.traverse((o) => { if (o !== root && !o.isMesh && o.children.length === 0 && o.type === 'Group') empties.push(o); });
  for (const e of empties) e.parent && e.parent.remove(e);
  root.add(out);
  return root;
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function hex(c) { return '#' + c.getHexString(); }

// ---------------------------------------------------------------------------
// Playfield textures

function playfieldTextures() {
  const W = 1024, H = Math.round(1024 * (T.hl / T.hw));
  const [c, g] = canvas(W, H);
  const [e, ge] = canvas(W, H);
  const sx = W / (2 * T.hw), sy = H / (2 * T.hl);
  const P = (x, z) => [(x + T.hw) * sx, (z + T.hl) * sy]; // canvas y grows toward +z (player 0)

  // base: deep blue-black with a soft centre sheen
  const grd = g.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, H * 0.62);
  grd.addColorStop(0, '#16204a'); grd.addColorStop(1, '#070a1c');
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  // faint hex mesh
  g.strokeStyle = 'rgba(120,150,255,0.05)'; g.lineWidth = 1.2;
  const hr = 22;
  for (let row = 0, y = 0; y < H + hr; row++, y += hr * 1.5) {
    for (let x = (row % 2) * hr * 0.866; x < W + hr; x += hr * 1.732) {
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 6 + (k * Math.PI) / 3;
        g.lineTo(x + Math.cos(a) * hr, y + Math.sin(a) * hr);
      }
      g.closePath(); g.stroke();
    }
  }
  // air holes
  const step = 0.04 * sx;
  for (let y = step / 2; y < H; y += step) for (let x = step / 2; x < W; x += step) {
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); g.arc(x, y, 2.4, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(160,190,255,0.10)'; g.beginPath(); g.arc(x - 0.8, y - 0.8, 1.2, 0, Math.PI * 2); g.fill();
  }
  ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);

  // markings drawn on both canvases (emissive copy glows)
  const both = (fn) => { fn(g, 1); fn(ge, 0.85); };
  const line = (ctx, a, b, col, w) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); };
  both((ctx, k) => {
    ctx.save();
    ctx.globalAlpha = k;
    ctx.lineCap = 'round';
    // centre line
    line(ctx, P(-T.hw, 0), P(T.hw, 0), '#ff4466', 9);
    // blue lines
    line(ctx, P(-T.hw, 0.42), P(T.hw, 0.42), hex(COLORS.p0), 5);
    line(ctx, P(-T.hw, -0.42), P(T.hw, -0.42), hex(COLORS.p1), 5);
    // centre circle + dot
    ctx.strokeStyle = '#ff4466'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(...P(0, 0), 0.2 * sx, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ff4466'; ctx.beginPath(); ctx.arc(...P(0, 0), 10, 0, Math.PI * 2); ctx.fill();
    // goal creases (semi-circles)
    for (const [s, col] of [[1, COLORS.p0], [-1, COLORS.p1]]) {
      ctx.strokeStyle = hex(col); ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(...P(0, s * T.hl), 0.27 * sx, s > 0 ? Math.PI : 0, s > 0 ? Math.PI * 2 : Math.PI); ctx.stroke();
      ctx.fillStyle = hex(col).replace('#', '#') + '22';
      ctx.globalAlpha = k * 0.18; ctx.fill(); ctx.globalAlpha = k;
      // face-off circles
      for (const fx of [-0.3, 0.3]) {
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(...P(fx, s * 0.7), 0.09 * sx, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(...P(fx, s * 0.7), 5, 0, Math.PI * 2); ctx.fillStyle = hex(col); ctx.fill();
      }
    }
    // boundary inlay
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 3;
    const inset = 0.025 * sx, rr = (T.rc - 0.02) * sx;
    ctx.beginPath(); ctx.roundRect(inset, inset, W - 2 * inset, H - 2 * inset, rr); ctx.stroke();
    ctx.restore();
  });
  // logo in the centre circle
  const drawLogo = (ctx, k) => {
    ctx.save();
    ctx.translate(...P(0, 0));
    ctx.globalAlpha = k;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `italic 900 ${Math.round(0.07 * sx)}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
    ctx.fillStyle = '#d8ff3c'; ctx.shadowColor = '#d8ff3c'; ctx.shadowBlur = 12;
    ctx.fillText('GLOW', 0, -0.04 * sy);
    ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#22d3ff';
    ctx.fillText('PUCK', 0, 0.045 * sy);
    ctx.restore();
  };
  drawLogo(g, 1); drawLogo(ge, 0.4);
  // "DEFNOTGAMES" small print near each end
  for (const ctx of [g]) {
    ctx.save(); ctx.fillStyle = 'rgba(200,210,255,0.25)';
    ctx.font = `700 ${Math.round(0.03 * sx)}px system-ui, sans-serif`; ctx.textAlign = 'center';
    ctx.fillText('DEFNOTGAMES  •  REGULATION ARCADE TABLE', ...P(0, 0.93));
    ctx.translate(...P(0, -0.93)); ctx.rotate(Math.PI);
    ctx.fillText('DEFNOTGAMES  •  REGULATION ARCADE TABLE', 0, 0);
    ctx.restore();
  }
  // roughness variation (smudges) — linear data
  const [r, gr] = canvas(256, 512);
  gr.fillStyle = 'rgb(220,220,220)'; gr.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 260; i++) {
    const v = Math.random() < 0.5 ? 255 : 150;
    gr.fillStyle = `rgba(${v},${v},${v},0.1)`;
    gr.beginPath(); gr.ellipse(Math.random() * 256, Math.random() * 512, 4 + Math.random() * 28, 3 + Math.random() * 14, Math.random() * 3, 0, Math.PI * 2); gr.fill();
  }
  const rough = tex(r, false);
  return { map: tex(c), emissiveMap: tex(e), roughnessMap: rough };
}

// rounded-rect outline points (centre 0,0), corner radius rc, as [x,z] list (counter-clockwise from +x,+z corner)
function roundRectPoints(hw, hl, rc, seg = 10) {
  const pts = [];
  const corners = [[hw - rc, hl - rc, 0], [-(hw - rc), hl - rc, Math.PI / 2], [-(hw - rc), -(hl - rc), Math.PI], [hw - rc, -(hl - rc), Math.PI * 1.5]];
  for (const [cx, cz, a0] of corners) for (let i = 0; i <= seg; i++) {
    const a = a0 + (i / seg) * (Math.PI / 2);
    pts.push([cx + Math.cos(a) * rc, cz + Math.sin(a) * rc]);
  }
  return pts;
}

// C-shaped rail half (side s = -1 left / +1 right) as a closed shape in (x, z)
function railShape(s, inset) {
  const { hw, hl, rc, gh } = T;
  const shape = new THREE.Shape();
  const seg = 14;
  const ri = rc + inset, ro = rc + RAIL_W - inset;
  const cx = s * (hw - rc), cz = hl - rc;
  const pts = [];
  // inner edge: from goal post at +z end around the corner, down the side, to the -z post
  pts.push([s * (gh + inset), hl + inset]);
  for (let i = 0; i <= seg; i++) { const a = Math.PI / 2 - (i / seg) * (Math.PI / 2); pts.push([cx + s * Math.cos(a) * ri, cz + Math.sin(a) * ri]); }
  for (let i = 0; i <= seg; i++) { const a = (i / seg) * (Math.PI / 2); pts.push([cx + s * Math.cos(a) * ri, -cz - Math.sin(a) * ri]); }
  pts.push([s * (gh + inset), -(hl + inset)]);
  // outer edge back
  pts.push([s * (gh + inset), -(hl + RAIL_W - inset)]);
  for (let i = 0; i <= seg; i++) { const a = Math.PI / 2 - (i / seg) * (Math.PI / 2); pts.push([cx + s * Math.cos(a) * ro, -cz - Math.sin(a) * ro]); }
  for (let i = 0; i <= seg; i++) { const a = (i / seg) * (Math.PI / 2); pts.push([cx + s * Math.cos(a) * ro, cz + Math.sin(a) * ro]); }
  pts.push([s * (gh + inset), hl + RAIL_W - inset]);
  if (s < 0) pts.reverse();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  return shape;
}

// inner rail edge as 3D points at height y (for bumper + LED tubes)
function innerEdge(s, y, off) {
  const { hw, hl, rc, gh } = T;
  const pts = [];
  const r = rc + off, cx = s * (hw - rc), cz = hl - rc;
  pts.push(new THREE.Vector3(s * gh, y, hl + off));
  for (let i = 0; i <= 12; i++) { const a = Math.PI / 2 - (i / 12) * (Math.PI / 2); pts.push(new THREE.Vector3(cx + s * Math.cos(a) * r, y, cz + Math.sin(a) * r)); }
  for (let i = 0; i <= 12; i++) { const a = (i / 12) * (Math.PI / 2); pts.push(new THREE.Vector3(cx + s * Math.cos(a) * r, y, -cz - Math.sin(a) * r)); }
  pts.push(new THREE.Vector3(s * gh, y, -(hl + off)));
  return pts;
}

function polyTube(pts, radius, radial = 8) {
  // even sampling along a polyline (CatmullRom with low tension keeps straight runs straight)
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.1);
  return new THREE.TubeGeometry(curve, pts.length * 4, radius, radial, false);
}

// ---------------------------------------------------------------------------

export function buildTable() {
  const group = new THREE.Group();
  const { hw, hl, gh } = T;

  // Playfield
  const pf = playfieldTextures();
  const pts = roundRectPoints(hw, hl, T.rc, 12);
  const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const pfGeo = new THREE.ShapeGeometry(shape, 12);
  const pos = pfGeo.attributes.position, uv = pfGeo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i); // y = -z
    uv.setXY(i, (x + hw) / (2 * hw), (y + hl) / (2 * hl));
  }
  pfGeo.rotateX(-Math.PI / 2);
  const pfMat = new THREE.MeshPhysicalMaterial({
    map: pf.map, emissiveMap: pf.emissiveMap, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.42,
    roughness: 0.55, roughnessMap: pf.roughnessMap, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.08, specularIntensity: 0.6,
  });
  const playfield = new THREE.Mesh(pfGeo, pfMat);
  playfield.receiveShadow = true;
  group.add(playfield);
  // field underlay (hides gaps when looking under the rail bevel)
  const under = new THREE.Mesh(new THREE.BoxGeometry(2 * hw + 0.02, 0.02, 2 * hl + 0.02), new THREE.MeshStandardMaterial({ color: '#05060c' }));
  under.position.y = -0.0105; group.add(under);

  // Rails (two C-shaped extrusions)
  const railMat = new THREE.MeshPhysicalMaterial({ color: '#1b1f33', metalness: 0.5, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.3 });
  const bevel = 0.012;
  for (const s of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(railShape(s, bevel), {
      depth: RAIL_TOP - DECK - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 8,
    });
    // shape (x, z) in XY plane: rotate so extrusion goes up (+y). Rx(+90°): (x,y,z) -> (x,-z,y)
    g.rotateX(Math.PI / 2);
    g.translate(0, RAIL_TOP - bevel, 0);
    const m = new THREE.Mesh(g, railMat);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
  }

  // rubber bumper strip + LED light strips (split by half → player colours)
  const rubber = new THREE.MeshStandardMaterial({ color: '#0d0d12', roughness: 0.75, metalness: 0 });
  const led = [
    new THREE.MeshStandardMaterial({ color: '#000', emissive: COLORS.p0.clone(), emissiveIntensity: 2.2, toneMapped: false }),
    new THREE.MeshStandardMaterial({ color: '#000', emissive: COLORS.p1.clone(), emissiveIntensity: 2.2, toneMapped: false }),
  ];
  for (const s of [-1, 1]) {
    const bump = new THREE.Mesh(polyTube(innerEdge(s, 0.022, 0.006), 0.0135, 10), rubber);
    bump.receiveShadow = true; group.add(bump);
    const edge = innerEdge(s, RAIL_TOP + 0.002, 0.018);
    const half0 = edge.filter((p) => p.z >= -0.001), half1 = edge.filter((p) => p.z <= 0.001);
    half0.push(new THREE.Vector3(s * (hw + 0.018), RAIL_TOP + 0.002, 0));
    half1.unshift(new THREE.Vector3(s * (hw + 0.018), RAIL_TOP + 0.002, 0));
    group.add(new THREE.Mesh(polyTube(half0, 0.0045, 6), led[0]));
    group.add(new THREE.Mesh(polyTube(half1, 0.0045, 6), led[1]));
  }

  // Goal slots: a bridge carries the rail across each goal; the puck slides under it into a
  // recessed pocket (an open box rendered from inside). A light strip on the bridge flashes on goals.
  const pocketMat = new THREE.MeshStandardMaterial({ color: '#040408', roughness: 0.95, side: THREE.BackSide });
  const goalLights = [];
  const SLOT_H = 0.03;
  for (const [s, col] of [[1, COLORS.p0], [-1, COLORS.p1]]) {
    const depth = RAIL_W - 0.004;
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(2 * gh + 0.004, 0.14, depth), pocketMat);
    pocket.position.set(0, -0.07 + 0.0005, s * (hl + depth / 2));
    group.add(pocket);
    // ramp inside the pocket
    const ramp = new THREE.Mesh(new THREE.PlaneGeometry(2 * gh, depth * 1.2), new THREE.MeshStandardMaterial({ color: '#0d0f1c', roughness: 0.5, metalness: 0.5 }));
    ramp.rotation.x = -Math.PI / 2 - s * 0.55; ramp.position.set(0, -0.045, s * (hl + depth / 2));
    group.add(ramp);
    // bridge over the slot
    const bridge = new THREE.Mesh(new RoundedBoxGeometry(2 * gh + 0.03, RAIL_TOP - SLOT_H + 0.012, RAIL_W - 0.004, 3, 0.01), railMat);
    bridge.position.set(0, (RAIL_TOP + SLOT_H) / 2 - 0.002, s * (hl + RAIL_W / 2 + 0.002));
    bridge.castShadow = true;
    group.add(bridge);
    // outer face plate below the bridge (closes the pocket from outside)
    const plate = new THREE.Mesh(new THREE.BoxGeometry(2 * gh + 0.02, SLOT_H - DECK, 0.01), railMat);
    plate.position.set(0, (SLOT_H + DECK) / 2, s * (hl + RAIL_W - 0.004));
    group.add(plate);
    // goal light strip on the bridge's face toward the playfield + on top
    const lm = new THREE.MeshStandardMaterial({ color: '#000', emissive: col.clone(), emissiveIntensity: 0.7, toneMapped: false });
    const bar = new THREE.Mesh(new RoundedBoxGeometry(2 * gh - 0.03, 0.01, 0.006, 2, 0.003), lm);
    bar.position.set(0, SLOT_H + 0.012, s * (hl - 0.0005));
    group.add(bar);
    const topBar = new THREE.Mesh(new RoundedBoxGeometry(2 * gh - 0.05, 0.004, 0.02, 2, 0.002), lm);
    topBar.position.set(0, RAIL_TOP + 0.005, s * (hl + RAIL_W / 2));
    group.add(topBar);
    goalLights.push(lm);
  }

  // Corner caps (chrome domes with a lit ring)
  const capGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0, 0.024), new THREE.Vector2(0.02, 0.023), new THREE.Vector2(0.036, 0.018), new THREE.Vector2(0.046, 0.008),
    new THREE.Vector2(0.05, 0.0), new THREE.Vector2(0.05, -0.004),
  ], 32);
  const capMat = chrome();
  const ringGeo = new THREE.TorusGeometry(0.05, 0.003, 8, 40);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const a = Math.atan2(sz, sx);
    const rr = T.rc + RAIL_W / 2;
    const x = sx * (hw - T.rc) + Math.cos(a) * rr * 0.98, z = sz * (hl - T.rc) + Math.sin(a) * rr * 0.98;
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.set(x, RAIL_TOP + 0.004, z); cap.castShadow = true;
    group.add(cap);
    const ring = new THREE.Mesh(ringGeo, led[sz > 0 ? 0 : 1]);
    ring.rotation.x = Math.PI / 2; ring.position.set(x, RAIL_TOP + 0.003, z);
    group.add(ring);
  }
  // centre-line studs on the side rails
  for (const s of [-1, 1]) {
    const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.008, 20), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ff4466', emissiveIntensity: 2, toneMapped: false }));
    stud.position.set(s * (hw + RAIL_W / 2), RAIL_TOP + 0.003, 0);
    group.add(stud);
  }

  // Cabinet body
  const cabW = 2 * (hw + RAIL_W) + 0.03, cabD = 2 * (hl + RAIL_W) + 0.03, cabH = 0.3;
  const cabMat = new THREE.MeshPhysicalMaterial({ color: '#0c0e1a', roughness: 0.55, metalness: 0.3, clearcoat: 0.25, clearcoatRoughness: 0.35 });
  const cab = new THREE.Mesh(new RoundedBoxGeometry(cabW, cabH, cabD, 4, 0.035), cabMat);
  cab.position.y = DECK - cabH / 2 + 0.005; cab.castShadow = true; cab.receiveShadow = true;
  group.add(cab);
  // side decals
  const decal = sideDecal();
  const decMat = new THREE.MeshStandardMaterial({ map: decal.map, emissiveMap: decal.emap, emissive: '#ffffff', emissiveIntensity: 1.2, roughness: 0.4, transparent: true });
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(cabD - 0.12, cabH - 0.06), decMat);
    p.position.set(s * (cabW / 2 + 0.002), cab.position.y, 0);
    p.rotation.y = s * Math.PI / 2;
    group.add(p);
  }
  // end panels: puck-return trays + coin door
  for (const s of [-1, 1]) {
    const tray = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.06, 0.08, 3, 0.02), chrome());
    tray.position.set(0, DECK - 0.17, s * (cabD / 2 + 0.03));
    group.add(tray);
    const trayIn = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.06), new THREE.MeshStandardMaterial({ color: '#030306' }));
    trayIn.position.set(0, DECK - 0.152, s * (cabD / 2 + 0.035));
    group.add(trayIn);
    const coin = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.1, 0.012, 2, 0.01), new THREE.MeshStandardMaterial({ color: '#2a2a33', metalness: 0.8, roughness: 0.35 }));
    coin.position.set(s * 0.32 * (s > 0 ? 1 : -1), DECK - 0.15, s * (cabD / 2 + 0.006));
    group.add(coin);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.04, 0.004), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffb020', emissiveIntensity: 2.5, toneMapped: false }));
    slot.position.copy(coin.position); slot.position.z += s * 0.008;
    group.add(slot);
  }
  // Legs, feet, braces
  const legMat = chrome();
  const legGeo = new THREE.CylinderGeometry(0.035, 0.028, 0.5, 20);
  const footGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.025, 24);
  const legY = DECK - cabH;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(sx * (cabW / 2 - 0.1), legY - 0.25, sz * (cabD / 2 - 0.14));
    leg.castShadow = true; group.add(leg);
    const foot = new THREE.Mesh(footGeo, new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.8 }));
    foot.position.set(leg.position.x, legY - 0.5 - 0.0125, leg.position.z);
    group.add(foot);
  }
  for (const sx of [-1, 1]) {
    const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, cabD - 0.28, 12), legMat);
    brace.rotation.x = Math.PI / 2; brace.position.set(sx * (cabW / 2 - 0.1), legY - 0.36, 0);
    group.add(brace);
  }
  const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, cabW - 0.2, 12), legMat);
  cross.rotation.z = Math.PI / 2; cross.position.set(0, legY - 0.36, 0);
  group.add(cross);
  // under-glow strip
  const glow = new THREE.Mesh(new THREE.BoxGeometry(cabW - 0.06, 0.008, cabD - 0.06), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#7a3cff', emissiveIntensity: 1.6, toneMapped: false }));
  glow.position.y = legY - 0.004; group.add(glow);

  const floorY = legY - 0.525;
  playfield.userData.keep = true;
  mergeStatic(group);
  return { group, goalLights, led, floorY, playfield };
}

function chrome() {
  return new THREE.MeshStandardMaterial({ color: '#a4aab6', metalness: 1.0, roughness: 0.26 });
}

function sideDecal() {
  const [c, g] = canvas(1024, 128);
  const [e, ge] = canvas(1024, 128);
  g.clearRect(0, 0, 1024, 128); ge.fillStyle = '#000'; ge.fillRect(0, 0, 1024, 128);
  for (const [ctx, k] of [[g, 1], [ge, 1]]) {
    ctx.save(); ctx.globalAlpha = k;
    // racing stripes
    const grad = ctx.createLinearGradient(0, 0, 1024, 0);
    grad.addColorStop(0, '#22d3ff'); grad.addColorStop(0.5, '#7a3cff'); grad.addColorStop(1, '#ff2e88');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 18, 1024, 6); ctx.fillRect(0, 104, 1024, 6);
    ctx.font = 'italic 900 64px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#d8ff3c'; ctx.shadowColor = '#d8ff3c'; ctx.shadowBlur = 10;
    ctx.fillText('GLOW PUCK', 512, 66);
    ctx.font = '700 20px system-ui, sans-serif'; ctx.fillStyle = '#9fb3ff'; ctx.shadowBlur = 0;
    ctx.fillText('★ AIR HOCKEY ★', 180, 66); ctx.fillText('★ AIR HOCKEY ★', 844, 66);
    ctx.restore();
  }
  return { map: tex(c), emap: tex(e) };
}

// ---------------------------------------------------------------------------
// Mallets & puck

export function makeMallet(color, bodyColor) {
  const g = new THREE.Group();
  const R = T.mr;
  const body = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(bodyColor || color), roughness: 0.38, metalness: 0.0, clearcoat: 0.6, clearcoatRoughness: 0.12, specularIntensity: 0.45 });
  const skirtPts = [
    [0.0, 0.003], [R - 0.004, 0.003], [R - 0.0005, 0.006], [R, 0.011], [R - 0.001, 0.016], [R - 0.005, 0.0195],
    [R * 0.82, 0.022], [R * 0.66, 0.027], [R * 0.5, 0.034], [R * 0.36, 0.041], [R * 0.26, 0.047], [0.017, 0.052], [0.0, 0.053],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const skirt = new THREE.Mesh(new THREE.LatheGeometry(skirtPts, 48), body);
  skirt.castShadow = true; skirt.receiveShadow = true;
  g.add(skirt);
  // handle: stem + knob
  const handlePts = [
    [0.0, 0.05], [0.015, 0.05], [0.013, 0.058], [0.0125, 0.07], [0.015, 0.076], [0.022, 0.081], [0.027, 0.089],
    [0.028, 0.096], [0.026, 0.103], [0.02, 0.109], [0.011, 0.113], [0.0, 0.114],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const handle = new THREE.Mesh(new THREE.LatheGeometry(handlePts, 40), body);
  handle.castShadow = true;
  g.add(handle);
  // white cap on top of the knob
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.0145, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: '#f4f6ff', roughness: 0.15, clearcoat: 1 }));
  cap.position.y = 0.106; cap.scale.y = 0.55; g.add(cap);
  // felt base
  const felt = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.003, R - 0.003, 0.003, 40), new THREE.MeshStandardMaterial({ color: '#1a1a1f', roughness: 1 }));
  felt.position.y = 0.0015; g.add(felt);
  // emissive rim ring on the skirt
  const glowMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: color, emissiveIntensity: 1.3, toneMapped: false });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(R + 0.0005, 0.0022, 8, 56), glowMat);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.011; g.add(ring);
  // highlight band at the collar
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.0155, 0.0018, 8, 32), glowMat);
  collar.rotation.x = Math.PI / 2; collar.position.y = 0.0765; g.add(collar);
  g.userData.glow = glowMat;
  return g;
}

export function makePuck() {
  const g = new THREE.Group();
  const r = T.pr, h = 0.017;
  const pts = [[0, 0.0005], [r - 0.003, 0.0005], [r - 0.0005, 0.0025], [r, 0.005], [r, h - 0.005], [r - 0.0005, h - 0.0025], [r - 0.003, h], [0, h]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 48), new THREE.MeshPhysicalMaterial({ color: '#16181f', roughness: 0.35, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.2 }));
  body.castShadow = true; g.add(body);
  // emissive rim band
  const rimMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: COLORS.puck.clone(), emissiveIntensity: 2.0, toneMapped: false });
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.0008, r + 0.0008, 0.0055, 48, 1, true), rimMat);
  rim.position.y = h / 2; g.add(rim);
  // printed top decal
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = '#16181f'; ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#d8ff3c'; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(128, 128, 104, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(128, 128, 84, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#d8ff3c';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? 26 : 60; ctx.lineTo(128 + Math.cos(a) * rr, 128 + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
  const t = tex(c);
  const top = new THREE.Mesh(new THREE.CircleGeometry(r - 0.003, 40), new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.35, roughness: 0.3 }));
  top.rotation.x = -Math.PI / 2; top.position.y = h + 0.0003; g.add(top);
  g.userData.rim = rimMat;
  g.userData.height = h;
  return g;
}

// ---------------------------------------------------------------------------
// Overhead scoreboard (double sided)

export function buildScoreboard() {
  const group = new THREE.Group();
  const W = 0.9, H = 0.24, D = 0.1;
  const box = new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 4, 0.025), new THREE.MeshPhysicalMaterial({ color: '#10121f', metalness: 0.6, roughness: 0.3, clearcoat: 0.5 }));
  group.add(box);
  const [c, ctx] = canvas(768, 192);
  const t = tex(c);
  const scrMat = new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
  const scrGeo = new THREE.PlaneGeometry(W - 0.05, H - 0.05);
  for (const s of [1, -1]) {
    const scr = new THREE.Mesh(scrGeo, scrMat);
    scr.position.z = s * (D / 2 + 0.001); if (s < 0) scr.rotation.y = Math.PI;
    group.add(scr);
  }
  // trim
  const trimMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#7a3cff', emissiveIntensity: 2, toneMapped: false });
  const trim = new THREE.Mesh(new THREE.BoxGeometry(W + 0.01, 0.008, D + 0.01), trimMat);
  trim.position.y = -H / 2 - 0.004; group.add(trim);
  const trim2 = trim.clone(); trim2.position.y = H / 2 + 0.004; group.add(trim2);
  // hanging cables
  for (const s of [-1, 1]) {
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.6, 6), new THREE.MeshStandardMaterial({ color: '#333', metalness: 0.8, roughness: 0.4 }));
    cable.position.set(s * (W / 2 - 0.08), H / 2 + 0.8, 0); group.add(cable);
  }
  let last = '';
  function draw(names, score, colors, flash = '') {
    const key = names.join() + score.join() + flash;
    if (key === last) return; last = key;
    ctx.fillStyle = '#05060c'; ctx.fillRect(0, 0, 768, 192);
    // LED dot texture
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let y = 2; y < 192; y += 6) for (let x = 2; x < 768; x += 6) ctx.fillRect(x, y, 2, 2);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '800 30px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    for (let i = 0; i < 2; i++) {
      const x = i === 0 ? 192 : 576;
      ctx.fillStyle = colors[i]; ctx.shadowColor = colors[i]; ctx.shadowBlur = 14;
      ctx.fillText(names[i], x, 36);
      ctx.font = '900 112px ui-monospace, Menlo, Consolas, monospace';
      ctx.fillText(String(score[i]), x, 118);
      ctx.font = '800 30px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    }
    ctx.shadowBlur = 0; ctx.fillStyle = '#ffffff55'; ctx.fillRect(382, 50, 4, 110);
    if (flash) {
      ctx.fillStyle = '#d8ff3c'; ctx.shadowColor = '#d8ff3c'; ctx.shadowBlur = 16;
      ctx.font = '900 26px system-ui, sans-serif'; ctx.fillText(flash, 384, 176);
      ctx.shadowBlur = 0;
    }
    t.needsUpdate = true;
  }
  return { group, draw };
}

// ---------------------------------------------------------------------------
// Arcade room

function carpetTexture() {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#0b0716'; g.fillRect(0, 0, 512, 512);
  const cols = ['#22d3ff', '#ff2e88', '#d8ff3c', '#7a3cff', '#ff8a00'];
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 90; i++) {
    const x = rnd() * 512, y = rnd() * 512, s = 8 + rnd() * 16, col = cols[(rnd() * cols.length) | 0];
    g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 3; g.globalAlpha = 0.32;
    const k = (rnd() * 4) | 0;
    g.save(); g.translate(x, y); g.rotate(rnd() * 6.28);
    if (k === 0) { g.beginPath(); g.arc(0, 0, s * 0.6, 0, Math.PI * 2); g.stroke(); }
    else if (k === 1) { g.beginPath(); g.moveTo(-s, 0); g.quadraticCurveTo(-s / 2, -s, 0, 0); g.quadraticCurveTo(s / 2, s, s, 0); g.stroke(); }
    else if (k === 2) { g.beginPath(); g.moveTo(0, -s * 0.7); g.lineTo(s * 0.6, s * 0.5); g.lineTo(-s * 0.6, s * 0.5); g.closePath(); g.stroke(); }
    else { g.fillRect(-s * 0.15, -s * 0.6, s * 0.3, s * 1.2); g.fillRect(-s * 0.6, -s * 0.15, s * 1.2, s * 0.3); }
    g.restore();
  }
  g.globalAlpha = 1;
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 10);
  return t;
}

function neonSign(text, color, w = 1024, h = 256, font = 'italic 900 150px') {
  const [c, g] = canvas(w, h);
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.font = `${font} system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = color; g.shadowBlur = 30; g.strokeStyle = color; g.lineWidth = 9;
  g.strokeText(text, w / 2, h / 2);
  g.shadowBlur = 6; g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.strokeText(text, w / 2, h / 2);
  const t = tex(c);
  return new THREE.MeshBasicMaterial({ map: t, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6) });
}

function screenTexture(seed) {
  const [c, g] = canvas(128, 160);
  let s = seed * 9301 + 49297; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.fillStyle = ['#081a3a', '#1a0830', '#03201a', '#2a1404'][seed % 4]; g.fillRect(0, 0, 128, 160);
  // fake pixel-art game: rows of invaders / platforms / maze
  const pal = ['#22d3ff', '#ff2e88', '#d8ff3c', '#ff8a00', '#ffffff'];
  const kind = seed % 3;
  if (kind === 0) {
    for (let r = 0; r < 5; r++) for (let k = 0; k < 7; k++) { g.fillStyle = pal[r % 4]; g.fillRect(10 + k * 16, 20 + r * 14, 10, 8); }
    g.fillStyle = '#d8ff3c'; g.fillRect(56, 140, 16, 8);
  } else if (kind === 1) {
    g.strokeStyle = '#2244ff'; g.lineWidth = 3;
    for (let i = 0; i < 12; i++) { g.strokeRect(8 + rnd() * 90, 8 + rnd() * 120, 10 + rnd() * 30, 6 + rnd() * 30); }
    for (let i = 0; i < 40; i++) { g.fillStyle = '#ffe9a0'; g.fillRect(6 + rnd() * 116, 6 + rnd() * 148, 2, 2); }
    g.fillStyle = '#ffd400'; g.beginPath(); g.arc(64, 80, 7, 0.4, Math.PI * 2 - 0.4); g.lineTo(64, 80); g.fill();
  } else {
    for (let i = 0; i < 6; i++) { g.fillStyle = pal[i % 4]; g.fillRect(rnd() * 90, 30 + i * 22, 30 + rnd() * 30, 5); }
    g.fillStyle = '#fff'; g.fillRect(40, 120, 8, 12);
  }
  g.fillStyle = '#fff'; g.font = 'bold 10px monospace'; g.fillText('HI 0' + ((seed * 7919) % 90000 + 10000), 8, 12);
  // scanlines
  g.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = 0; y < 160; y += 3) g.fillRect(0, y, 128, 1);
  return tex(c);
}

const CAB_MATS = {};
function cabMat(key, make) { return CAB_MATS[key] || (CAB_MATS[key] = make()); }
function makeCabinet(seed, bodyMat, panelMat) {
  // local frame: the cabinet faces +z, its back is at z = 0
  const g = new THREE.Group();
  const prof = new THREE.Shape();
  const P = [[0, 0], [0.62, 0], [0.62, 0.84], [0.8, 0.92], [0.8, 0.97], [0.55, 1.06], [0.45, 1.6], [0.56, 1.62], [0.56, 1.86], [0, 1.86]];
  prof.moveTo(...P[0]); for (let i = 1; i < P.length; i++) prof.lineTo(...P[i]); prof.closePath();
  const sideGeo = new THREE.ExtrudeGeometry(prof, { depth: 0.035, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 });
  sideGeo.rotateY(-Math.PI / 2); // shape x -> +z (depth), thickness -> -x
  const w = 0.72;
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(sideGeo, panelMat);
    side.position.x = s > 0 ? w / 2 + 0.035 : -w / 2;
    g.add(side);
  }
  const lower = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, 0.6), bodyMat);
  lower.position.set(0, 0.45, 0.3); g.add(lower);
  const upper = new THREE.Mesh(new THREE.BoxGeometry(w, 1.86, 0.42), bodyMat);
  upper.position.set(0, 0.93, 0.21); g.add(upper);
  // control panel
  const panel = new THREE.Group();
  panel.position.set(0, 1.005, 0.675); panel.rotation.x = 0.346;
  g.add(panel);
  const cp = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.27), bodyMat);
  panel.add(cp);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 8), cabMat('stick', () => new THREE.MeshStandardMaterial({ color: '#222' })));
  stick.position.set(-0.16, 0.06, 0); panel.add(stick);
  const bc = ['#ff2e44', '#22d3ff', '#d8ff3c'][seed % 3];
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.025, 16, 12), cabMat('ball' + bc, () => new THREE.MeshStandardMaterial({ color: bc, roughness: 0.3 })));
  ball.position.set(-0.16, 0.1, 0); panel.add(ball);
  for (let i = 0; i < 3; i++) {
    const ec = ['#ff2e88', '#22d3ff', '#d8ff3c'][(i + seed) % 3];
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.015, 16), cabMat('btn' + ec, () => new THREE.MeshStandardMaterial({ color: '#000', emissive: ec, emissiveIntensity: 1.5 })));
    b.position.set(0.03 + i * 0.07, 0.03, 0.01); panel.add(b);
  }
  // screen + marquee
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.46), new THREE.MeshBasicMaterial({ map: screenTexture(seed), toneMapped: false, color: new THREE.Color(1.3, 1.3, 1.3) }));
  scr.position.set(0, 1.33, 0.505); scr.rotation.x = -0.183;
  g.add(scr);
  const names = ['STAR BLASTER', 'MAZE MUNCH', 'TURBO RUN', 'NEON KONG', 'ROBO RALLY', 'PIXEL PILOT'];
  const mq = neonSign(names[seed % names.length], ['#ff2e88', '#22d3ff', '#d8ff3c', '#ff8a00'][seed % 4], 512, 128, 'italic 900 64px');
  const marquee = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.2), mq);
  marquee.position.set(0, 1.74, 0.566);
  g.add(marquee);
  return g;
}

export function buildRoom(floorY) {
  const group = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshStandardMaterial({ map: carpetTexture(), color: '#8a8a8a', roughness: 0.95, metalness: 0 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = floorY; floor.receiveShadow = true;
  group.add(floor);
  const wallMat = new THREE.MeshStandardMaterial({ color: '#120c22', roughness: 0.9 });
  const H = 4;
  const walls = [[0, -6, 0], [0, 6, Math.PI], [-5, 0, Math.PI / 2], [5, 0, -Math.PI / 2]];
  for (const [x, z, ry] of walls) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(12, H), wallMat);
    w.position.set(x, floorY + H / 2, z); w.rotation.y = ry; group.add(w);
  }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshStandardMaterial({ color: '#07050d', roughness: 1 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = floorY + H; group.add(ceil);

  // neon signs
  const signs = [
    ['ARCADE', '#ff2e88', [-1.6, floorY + 2.6, -5.95], 0, 2.2],
    ['GAME ON', '#22d3ff', [1.9, floorY + 2.3, -5.95], 0, 1.9],
    ['HIGH SCORE', '#d8ff3c', [-4.95, floorY + 2.4, -1.5], Math.PI / 2, 2.2],
    ['PLAY', '#ff8a00', [4.95, floorY + 2.5, -1.2], -Math.PI / 2, 1.5],
    ['INSERT COIN', '#7a3cff', [0.6, floorY + 2.5, 5.95], Math.PI, 2.4],
  ];
  for (const [txt, col, p, ry, w] of signs) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), neonSign(txt, col));
    m.position.set(...p); m.rotation.y = ry; group.add(m);
  }
  // neon wall tubes
  const tubeCols = ['#22d3ff', '#ff2e88', '#7a3cff'];
  for (let i = 0; i < 3; i++) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 11.5, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(tubeCols[i]).multiplyScalar(2.2), toneMapped: false }));
    tube.rotation.z = Math.PI / 2; tube.position.set(0, floorY + 3.4 + i * 0.12, -5.93); group.add(tube);
  }
  // arcade cabinets along the walls
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#1a1530', roughness: 0.6, metalness: 0.2 });
  const panelMats = ['#ff2e88', '#22d3ff', '#7a3cff', '#ff8a00'].map((c) => new THREE.MeshStandardMaterial({ color: new THREE.Color(c).multiplyScalar(0.55), roughness: 0.45, metalness: 0.2 }));
  const spots = [
    [-3.4, -5.5, 0], [-2.5, -5.5, 0], [2.2, -5.5, 0], [3.1, -5.5, 0], [4.0, -5.5, 0],
    [-4.5, -3.6, Math.PI / 2], [-4.5, -2.7, Math.PI / 2], [-4.5, 1.6, Math.PI / 2], [-4.5, 2.5, Math.PI / 2],
    [4.5, -3.2, -Math.PI / 2], [4.5, 1.8, -Math.PI / 2], [4.5, 2.7, -Math.PI / 2],
    [-2.6, 5.5, Math.PI], [2.4, 5.5, Math.PI], [3.3, 5.5, Math.PI],
  ];
  spots.forEach(([x, z, ry], i) => {
    const cab = makeCabinet(i, bodyMat, panelMats[i % panelMats.length]);
    cab.position.set(x, floorY, z);
    cab.rotation.y = ry;
    group.add(cab);
  });
  // light pools on the floor near cabinets (cheap fake bounce)
  const poolTex = (() => {
    const [c, g] = canvas(128, 128);
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return tex(c);
  })();
  const poolMats = ['#ff2e88', '#22d3ff', '#7a3cff', '#ff8a00'].map((c) => new THREE.MeshBasicMaterial({ map: poolTex, color: c, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  spots.forEach(([x, z], i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), poolMats[i % 4]);
    m.rotation.x = -Math.PI / 2; m.position.set(x * 0.92, floorY + 0.004, z * 0.92); group.add(m);
  });
  return mergeStatic(group);
}
