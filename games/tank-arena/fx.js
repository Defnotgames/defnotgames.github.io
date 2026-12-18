// Particles, debris, decals, shockwaves and flash lights.
import * as THREE from 'three';
import * as TX from './textures.js';

const PVERT = `
attribute vec3 aColor; attribute float aAlpha; attribute float aSize; attribute float aRot;
uniform float uScale;
varying vec3 vColor; varying float vAlpha; varying float vRot;
void main(){
  vColor = aColor; vAlpha = aAlpha; vRot = aRot;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = min(aSize * uScale / max(0.1, -mv.z), 512.0);
  gl_Position = projectionMatrix * mv;
}`;
const PFRAG = `
uniform sampler2D map;
varying vec3 vColor; varying float vAlpha; varying float vRot;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float s = sin(vRot), co = cos(vRot);
  c = vec2(c.x*co - c.y*s, c.x*s + c.y*co) + 0.5;
  vec4 t = texture2D(map, c);
  gl_FragColor = vec4(vColor * t.rgb, t.a * vAlpha);
  if (gl_FragColor.a < 0.003) discard;
}`;

export class Particles {
  constructor(scene, max, { additive = false, tex }) {
    this.max = max; this.n = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.alp = new Float32Array(max); this.siz = new Float32Array(max); this.rot = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alp, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.siz, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, uScale: { value: 400 } },
      vertexShader: PVERT, fragmentShader: PFRAG, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    scene.add(this.points);
    this.geo = g;
    // particle state (struct of arrays)
    const F = () => new Float32Array(max);
    Object.assign(this, { x: F(), y: F(), z: F(), vx: F(), vy: F(), vz: F(), life: F(), max0: F(), s0: F(), s1: F(),
      r0: F(), g0: F(), b0: F(), r1: F(), g1: F(), b1: F(), a0: F(), drag: F(), grav: F(), rv: F(), ro: F(), fadeIn: F() });
  }
  spawn(o) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.x[i] = o.x; this.y[i] = o.y; this.z[i] = o.z;
    this.vx[i] = o.vx || 0; this.vy[i] = o.vy || 0; this.vz[i] = o.vz || 0;
    this.life[i] = this.max0[i] = o.life || 1;
    this.s0[i] = o.size ?? 1; this.s1[i] = o.size1 ?? this.s0[i];
    const c0 = o.color || [1, 1, 1], c1 = o.color1 || c0;
    this.r0[i] = c0[0]; this.g0[i] = c0[1]; this.b0[i] = c0[2];
    this.r1[i] = c1[0]; this.g1[i] = c1[1]; this.b1[i] = c1[2];
    this.a0[i] = o.alpha ?? 1; this.drag[i] = o.drag ?? 1; this.grav[i] = o.grav || 0;
    this.ro[i] = Math.random() * 6.28; this.rv[i] = o.spin ?? (Math.random() - 0.5) * 2;
    this.fadeIn[i] = o.fadeIn || 0;
  }
  setScale(s) { this.mat.uniforms.uScale.value = s; }
  clear() { this.n = 0; this.geo.setDrawRange(0, 0); }
  update(dt) {
    let n = this.n;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { // swap remove
        n--; this.copy(n, i); i--; continue;
      }
      const d = Math.pow(this.drag[i], dt);
      this.vx[i] *= d; this.vy[i] = this.vy[i] * d - this.grav[i] * dt; this.vz[i] *= d;
      this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.z[i] += this.vz[i] * dt;
      if (this.grav[i] > 0 && this.y[i] < 0.05) { this.y[i] = 0.05; this.vy[i] *= -0.4; this.vx[i] *= 0.6; this.vz[i] *= 0.6; }
      this.ro[i] += this.rv[i] * dt;
    }
    this.n = n;
    const P = this.pos, C = this.col, A = this.alp, S = this.siz, RO = this.rot;
    for (let i = 0; i < n; i++) {
      const t = 1 - this.life[i] / this.max0[i];
      P[i * 3] = this.x[i]; P[i * 3 + 1] = this.y[i]; P[i * 3 + 2] = this.z[i];
      C[i * 3] = this.r0[i] + (this.r1[i] - this.r0[i]) * t; C[i * 3 + 1] = this.g0[i] + (this.g1[i] - this.g0[i]) * t; C[i * 3 + 2] = this.b0[i] + (this.b1[i] - this.b0[i]) * t;
      let a = this.a0[i] * (1 - t);
      if (this.fadeIn[i] > 0) a *= Math.min(1, t / this.fadeIn[i]);
      A[i] = a;
      S[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      RO[i] = this.ro[i];
    }
    for (const k of ['position', 'aColor', 'aAlpha', 'aSize', 'aRot']) this.geo.attributes[k].needsUpdate = true;
    this.geo.setDrawRange(0, n);
  }
  copy(from, to) {
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'life', 'max0', 's0', 's1', 'r0', 'g0', 'b0', 'r1', 'g1', 'b1', 'a0', 'drag', 'grav', 'rv', 'ro', 'fadeIn']) this[k][to] = this[k][from];
  }
}

// Flat ground decals with per-instance alpha (scorch marks, track prints).
export class Decals {
  constructor(scene, max, tex, { size = 1, color = 0xffffff, alpha = 1, additive = false } = {}) {
    this.max = max; this.i = 0;
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    this.alpha = new Float32Array(max);
    geo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAlpha; varying float vAlpha;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAlpha;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= vAlpha;');
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    this.base = alpha; this.size = size;
    this.life = new Float32Array(max); this.max0 = new Float32Array(max);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let k = 0; k < max; k++) this.mesh.setMatrixAt(k, zero);
    scene.add(this.mesh);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3(); this._up = new THREE.Vector3(0, 1, 0);
  }
  add(x, z, rot, sx, sz = sx, life = 20, y = 0.02) {
    const k = this.i; this.i = (this.i + 1) % this.max;
    this._q.setFromAxisAngle(this._up, rot);
    this._m.compose(this._p.set(x, y, z), this._q, this._s.set(sx, 1, sz));
    this.mesh.setMatrixAt(k, this._m); this.mesh.instanceMatrix.needsUpdate = true;
    this.life[k] = this.max0[k] = life; this.alpha[k] = this.base;
  }
  clear() { this.life.fill(0); this.alpha.fill(0); this.mesh.geometry.attributes.aAlpha.needsUpdate = true; }
  update(dt) {
    for (let k = 0; k < this.max; k++) {
      if (this.life[k] <= 0) continue;
      this.life[k] -= dt;
      this.alpha[k] = this.base * Math.min(1, Math.max(0, this.life[k]) / Math.min(4, this.max0[k] * 0.4));
    }
    this.mesh.geometry.attributes.aAlpha.needsUpdate = true;
  }
}

// Debris chunks with simple physics.
export class Debris {
  constructor(scene, max = 160) {
    this.max = max;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.2 });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.castShadow = true; this.mesh.frustumCulled = false;
    this.items = [];
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let k = 0; k < max; k++) { this.mesh.setMatrixAt(k, zero); this.mesh.setColorAt(k, new THREE.Color(1, 1, 1)); }
    scene.add(this.mesh);
    this.next = 0;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._c = new THREE.Color();
  }
  spawn(x, y, z, color, n, speed = 6, size = 0.18) {
    for (let k = 0; k < n; k++) {
      const idx = this.next; this.next = (this.next + 1) % this.max;
      const a = Math.random() * Math.PI * 2, sp = speed * (0.4 + Math.random() * 0.8);
      const it = { idx, x, y: y + Math.random() * 0.4, z, vx: Math.cos(a) * sp, vy: 3 + Math.random() * speed, vz: Math.sin(a) * sp,
        rx: Math.random() * 6, ry: Math.random() * 6, rz: 0, wx: (Math.random() - 0.5) * 14, wy: (Math.random() - 0.5) * 14,
        s: size * (0.5 + Math.random() * 0.9), sy: 0.5 + Math.random() * 0.7, life: 2.5 + Math.random() * 2 };
      this.items = this.items.filter(o => o.idx !== idx);
      this.items.push(it);
      this._c.set(color).multiplyScalar(0.7 + Math.random() * 0.5);
      this.mesh.setColorAt(idx, this._c);
    }
    this.mesh.instanceColor.needsUpdate = true;
  }
  clear() { const zero = new THREE.Matrix4().makeScale(0, 0, 0); for (const it of this.items) this.mesh.setMatrixAt(it.idx, zero); this.items = []; this.mesh.instanceMatrix.needsUpdate = true; }
  update(dt, solidAt) {
    const zero = this._m;
    for (let k = this.items.length - 1; k >= 0; k--) {
      const it = this.items[k];
      it.life -= dt;
      if (it.life <= 0) { zero.makeScale(0, 0, 0); this.mesh.setMatrixAt(it.idx, zero); this.items.splice(k, 1); continue; }
      it.vy -= 20 * dt;
      const nx = it.x + it.vx * dt, nz = it.z + it.vz * dt;
      if (solidAt && it.y < 2 && solidAt(nx, nz)) { it.vx *= -0.4; it.vz *= -0.4; } else { it.x = nx; it.z = nz; }
      it.y += it.vy * dt;
      const ground = it.s * it.sy * 0.5;
      if (it.y < ground) { it.y = ground; if (Math.abs(it.vy) > 1.5) { it.vy *= -0.35; it.wx *= 0.5; it.wy *= 0.5; } else { it.vy = 0; it.wx *= 0.9; it.wy *= 0.9; } it.vx *= 0.7; it.vz *= 0.7; }
      it.rx += it.wx * dt; it.ry += it.wy * dt;
      const shrink = Math.min(1, it.life / 0.6);
      this._q.setFromEuler(this._e.set(it.rx, it.ry, 0));
      this._m.compose(this._p.set(it.x, it.y, it.z), this._q, this._s.set(it.s * shrink, it.s * it.sy * shrink, it.s * shrink));
      this.mesh.setMatrixAt(it.idx, this._m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// Expanding ground shockwave rings.
export class Rings {
  constructor(scene, max = 10) {
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    this.items = [];
    for (let i = 0; i < max; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: TX.ringTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffc080 }));
      m.visible = false; m.renderOrder = 4; scene.add(m);
      this.items.push({ m, t: 0, d: 0, r: 0 });
    }
    this.k = 0;
  }
  add(x, z, radius, color = 0xffc080, dur = 0.5, y = 0.12) {
    const it = this.items[this.k]; this.k = (this.k + 1) % this.items.length;
    it.m.position.set(x, y, z); it.m.material.color.set(color); it.t = 0; it.d = dur; it.r = radius; it.m.visible = true;
  }
  clear() { for (const it of this.items) it.m.visible = false; }
  update(dt) {
    for (const it of this.items) {
      if (!it.m.visible) continue;
      it.t += dt; const p = it.t / it.d;
      if (p >= 1) { it.m.visible = false; continue; }
      const e = 1 - Math.pow(1 - p, 3);
      it.m.scale.setScalar(0.2 + it.r * 2 * e);
      it.m.material.opacity = (1 - p) * 0.9;
    }
  }
}

// A few pooled point lights for muzzle flashes and explosions (fixed count keeps shaders stable).
export class FlashLights {
  constructor(scene, n = 3) {
    this.l = [];
    for (let i = 0; i < n; i++) { const L = new THREE.PointLight(0xffaa55, 0, 9, 1.6); L.position.set(0, -50, 0); scene.add(L); this.l.push({ L, t: 0, d: 1, i0: 0 }); }
    this.k = 0;
  }
  flash(x, y, z, color, intensity, dur, dist = 9) {
    // reuse the weakest light
    let best = this.l[0];
    for (const o of this.l) if (o.L.intensity < best.L.intensity) best = o;
    best.L.position.set(x, y, z); best.L.color.set(color); best.L.distance = dist; best.i0 = intensity; best.t = 0; best.d = dur; best.L.intensity = intensity;
  }
  clear() { for (const o of this.l) o.L.intensity = 0; }
  update(dt) {
    for (const o of this.l) {
      if (o.L.intensity <= 0) continue;
      o.t += dt; const p = o.t / o.d;
      o.L.intensity = p >= 1 ? 0 : o.i0 * (1 - p) * (1 - p);
    }
  }
}
