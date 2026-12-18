// Particles, explosions, shockwave rings, debris and light flashes.
import * as THREE from 'three';
import { glowTexture } from './textures.js';
import { debrisGeos, debrisMat } from './models.js';
import { rand } from './util.js';

const MAXP = 3500;

export class FX {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    // ---- particles ----
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAXP * 3);
    this.col = new Float32Array(MAXP * 3);
    this.size = new Float32Array(MAXP);
    this.alpha = new Float32Array(MAXP);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: glowTexture() }, uScale: { value: 400 } },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA;
        uniform float uScale;
        void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix*vec4(position,1.0);
          gl_PointSize = size * uScale / max(0.1, -mv.z); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D uMap; varying vec3 vC; varying float vA;
        void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vC * t.a * vA, t.a * vA); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    scene.add(this.points);
    this.vel = new Float32Array(MAXP * 3);
    this.life = new Float32Array(MAXP);
    this.maxLife = new Float32Array(MAXP);
    this.s0 = new Float32Array(MAXP); this.s1 = new Float32Array(MAXP);
    this.c0 = new Float32Array(MAXP * 3); this.c1 = new Float32Array(MAXP * 3);
    this.drag = new Float32Array(MAXP);
    this.scroll = new Float32Array(MAXP);
    this.cursor = 0; this.alive = 0;

    // ---- rings ----
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.82, 1, 64);
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      m.visible = false; m.renderOrder = 11; scene.add(m);
      this.rings.push({ m, t: 0, life: 1, size: 1, scroll: 0, base: new THREE.Color() });
    }
    // ---- flashes ----
    this.flashes = [];
    for (let i = 0; i < 16; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
      s.visible = false; s.renderOrder = 12; scene.add(s);
      this.flashes.push({ s, t: 0, life: 0.3, size: 1, scroll: 0, base: new THREE.Color() });
    }
    // ---- debris ----
    this.debris = [];
    const dg = debrisGeos(), dm = debrisMat();
    for (let i = 0; i < 70; i++) {
      const m = new THREE.Mesh(dg[i % dg.length], dm);
      m.visible = false; m.castShadow = false; scene.add(m);
      this.debris.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), t: 0, life: 1, scroll: 0, burn: false });
    }
    // ---- lights ----
    this.lights = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xff8030, 0, 60, 1.6);
      scene.add(l);
      this.lights.push({ l, t: 0, life: 0.4, peak: 0 });
    }
    this._v = new THREE.Vector3();
  }

  emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, r1 = r * 0.3, g1 = g * 0.1, b1 = b * 0.05, drag = 1.5, scroll = 1) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % MAXP;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life;
    this.s0[i] = s0; this.s1[i] = s1;
    this.c0[i3] = r; this.c0[i3 + 1] = g; this.c0[i3 + 2] = b;
    this.c1[i3] = r1; this.c1[i3 + 1] = g1; this.c1[i3 + 2] = b1;
    this.drag[i] = drag; this.scroll[i] = scroll;
  }

  // spherical burst
  burst(p, n, speed, life, size, color, opts = {}) {
    const c = new THREE.Color(color);
    const k = opts.intensity ?? 2;
    for (let i = 0; i < n; i++) {
      const u = rand(-1, 1), th = rand(0, Math.PI * 2), r = Math.sqrt(1 - u * u);
      const sp = speed * (0.3 + Math.random() * 0.7);
      this.emit(p.x, p.y, p.z, r * Math.cos(th) * sp, u * sp, r * Math.sin(th) * sp,
        life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.8), size * (opts.grow ?? 0.2),
        c.r * k, c.g * k, c.b * k, c.r * 0.6, c.g * 0.15, c.b * 0.05, opts.drag ?? 2.5, opts.scroll ?? 0.6);
    }
  }

  sparks(p, color = 0xffd080, n = 10, speed = 30, scroll = 0.6) {
    this.burst(p, n, speed, 0.35, 0.35, color, { intensity: 3, drag: 4, scroll, grow: 0.05 });
  }

  ring(p, color, size, life = 0.6, scroll = 0.6, faceCam = true, tilt = 0) {
    const r = this.rings.find((q) => !q.m.visible) || this.rings[0];
    r.m.visible = true; r.t = 0; r.life = life; r.size = size; r.scroll = scroll;
    r.base.set(color).multiplyScalar(3);
    r.m.position.copy(p);
    if (faceCam) { r.m.lookAt(this.camera.position); r.m.rotateX(tilt); }
    else r.m.rotation.set(Math.PI / 2 + tilt, 0, 0);
    r.m.scale.setScalar(0.01);
  }

  flash(p, color, size, life = 0.25, scroll = 0.6) {
    const f = this.flashes.find((q) => !q.s.visible) || this.flashes[0];
    f.s.visible = true; f.t = 0; f.life = life; f.size = size; f.scroll = scroll;
    f.base.set(color).multiplyScalar(1.8);
    f.s.position.copy(p);
  }

  light(p, color = 0xff8030, peak = 40, life = 0.4) {
    const L = this.lights.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b));
    L.l.position.copy(p); L.l.color.set(color); L.t = 0; L.life = life; L.peak = peak;
  }

  spawnDebris(p, n, speed, scroll = 0.6) {
    for (let i = 0; i < n; i++) {
      const d = this.debris.find((q) => !q.m.visible);
      if (!d) return;
      d.m.visible = true; d.m.position.copy(p);
      d.v.set(rand(-1, 1), rand(-0.6, 1), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.4, 1));
      d.w.set(rand(-8, 8), rand(-8, 8), rand(-8, 8));
      d.t = 0; d.life = rand(0.8, 1.6); d.scroll = scroll; d.burn = Math.random() < 0.6;
      d.m.scale.setScalar(rand(0.6, 1.6));
    }
  }

  explosion(p, size = 1, opts = {}) {
    const scroll = opts.scroll ?? 0.6;
    const color = opts.color ?? 0xff7a2a;
    this.flash(p, 0xffe0b0, 5 * size, 0.2 + size * 0.05, scroll);
    this.flash(p, color, 9 * size, 0.4, scroll);
    this.burst(p, Math.floor(28 * Math.min(3, size)), 14 * size, 0.7, 1.3 * size, color, { scroll, grow: 0.6, drag: 3 });
    this.burst(p, Math.floor(14 * Math.min(3, size)), 30 * size, 0.5, 0.35, 0xffe6a0, { scroll, intensity: 3, drag: 2, grow: 0.05 });
    this.burst(p, Math.floor(10 * Math.min(3, size)), 6 * size, 1.4, 1.6 * size, 0x553322, { scroll, intensity: 0.5, grow: 1.4, drag: 1 });
    if (opts.ring !== false) this.ring(p, opts.ringColor ?? 0xffb070, 7 * size, 0.55, scroll, true, rand(-0.6, 0.6));
    if (size >= 1.5) this.ring(p, 0x80c0ff, 11 * size, 0.8, scroll, false, rand(-0.3, 0.3));
    this.spawnDebris(p, opts.debris ?? Math.floor(3 + size * 3), 18 * Math.sqrt(size), scroll);
    this.light(p, color, 30 * size, 0.35 + size * 0.1);
  }

  clear() {
    this.life.fill(0); this.alpha.fill(0);
    for (const r of this.rings) r.m.visible = false;
    for (const f of this.flashes) f.s.visible = false;
    for (const d of this.debris) d.m.visible = false;
    for (const L of this.lights) { L.l.intensity = 0; L.t = L.life; }
  }

  update(dt, scrollSpeed) {
    const P = this.pos, Vv = this.vel;
    for (let i = 0; i < MAXP; i++) {
      if (this.life[i] <= 0) { if (this.alpha[i] !== 0) { this.alpha[i] = 0; this.size[i] = 0; } continue; }
      this.life[i] -= dt;
      const i3 = i * 3;
      const k = Math.max(0, 1 - this.drag[i] * dt);
      Vv[i3] *= k; Vv[i3 + 1] *= k; Vv[i3 + 2] *= k;
      P[i3] += Vv[i3] * dt; P[i3 + 1] += Vv[i3 + 1] * dt; P[i3 + 2] += (Vv[i3 + 2] + scrollSpeed * this.scroll[i]) * dt;
      const t = 1 - Math.max(0, this.life[i]) / this.maxLife[i];
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      this.alpha[i] = t < 0.1 ? t * 10 : 1 - (t - 0.1) / 0.9;
      const c = this.col;
      c[i3] = this.c0[i3] + (this.c1[i3] - this.c0[i3]) * t;
      c[i3 + 1] = this.c0[i3 + 1] + (this.c1[i3 + 1] - this.c0[i3 + 1]) * t;
      c[i3 + 2] = this.c0[i3 + 2] + (this.c1[i3 + 2] - this.c0[i3 + 2]) * t;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
    g.attributes.size.needsUpdate = true; g.attributes.alpha.needsUpdate = true;

    for (const r of this.rings) {
      if (!r.m.visible) continue;
      r.t += dt;
      const t = r.t / r.life;
      if (t >= 1) { r.m.visible = false; continue; }
      const e = 1 - Math.pow(1 - t, 3);
      r.m.scale.setScalar(0.2 + e * r.size);
      r.m.material.color.copy(r.base).multiplyScalar(1 - t);
      r.m.material.opacity = 1 - t;
      r.m.position.z += scrollSpeed * r.scroll * dt;
    }
    for (const f of this.flashes) {
      if (!f.s.visible) continue;
      f.t += dt;
      const t = f.t / f.life;
      if (t >= 1) { f.s.visible = false; continue; }
      f.s.scale.setScalar(f.size * (0.5 + t * 0.8));
      f.s.material.color.copy(f.base).multiplyScalar((1 - t) * (1 - t));
      f.s.position.z += scrollSpeed * f.scroll * dt;
    }
    for (const d of this.debris) {
      if (!d.m.visible) continue;
      d.t += dt;
      if (d.t >= d.life) { d.m.visible = false; continue; }
      d.m.position.addScaledVector(d.v, dt);
      d.m.position.z += scrollSpeed * d.scroll * dt;
      d.v.multiplyScalar(1 - 0.6 * dt);
      d.m.rotation.x += d.w.x * dt; d.m.rotation.y += d.w.y * dt; d.m.rotation.z += d.w.z * dt;
      if (d.burn && Math.random() < 0.7) {
        const p = d.m.position;
        this.emit(p.x, p.y, p.z, 0, 0, 0, 0.4, 0.7 * (1 - d.t / d.life) + 0.2, 0.1, 2.5, 1.2, 0.4, 0.4, 0.1, 0.05, 1, d.scroll);
      }
      const s = 1 - Math.max(0, d.t / d.life - 0.7) / 0.3;
      if (s < 1) d.m.scale.setScalar(Math.max(0.01, s));
    }
    for (const L of this.lights) {
      if (L.t >= L.life) { L.l.intensity = 0; continue; }
      L.t += dt;
      L.l.intensity = L.peak * Math.max(0, 1 - L.t / L.life);
      L.l.position.z += scrollSpeed * 0.6 * dt;
    }
  }
}
