// Particles (single draw call) and camera speed lines
import * as THREE from 'three';
import { softDot } from './textures.js';

export class Particles {
  constructor(scene, max = 1400) {
    this.max = max;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.size = new Float32Array(max); this.alpha = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    const mk = (blending) => new THREE.ShaderMaterial({
      uniforms: { map: { value: softDot() }, scale: { value: 600 } },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float scale;
        void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vC; varying float vA; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC, t.a * vA); if (gl_FragColor.a < 0.01) discard; }`,
      transparent: true, depthWrite: false, blending,
    });
    this.matAdd = mk(THREE.AdditiveBlending);
    this.points = new THREE.Points(g, this.matAdd);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.ps = [];
    for (let i = 0; i < max; i++) this.ps.push({ life: 0 });
    this.next = 0;
  }
  setScale(h) { this.matAdd.uniforms.scale.value = h * 0.9; }
  emit(x, y, z, o = {}) {
    const p = this.ps[this.next]; this.next = (this.next + 1) % this.max;
    const sp = o.speed ?? 3, spread = o.spread ?? 1;
    p.x = x + (Math.random() - 0.5) * (o.jitter ?? 0.2); p.y = y + (Math.random() - 0.5) * (o.jitter ?? 0.2); p.z = z + (Math.random() - 0.5) * (o.jitter ?? 0.2);
    const a = Math.random() * Math.PI * 2, u = (Math.random() * 2 - 1);
    const r = Math.sqrt(1 - u * u);
    p.vx = (o.vx ?? 0) + Math.cos(a) * r * sp * spread; p.vy = (o.vy ?? 0) + Math.abs(u) * sp * (o.up ?? 1); p.vz = (o.vz ?? 0) + Math.sin(a) * r * sp * spread;
    p.life = p.max = (o.life ?? 0.6) * (0.7 + Math.random() * 0.6);
    p.g = o.gravity ?? 0; p.drag = o.drag ?? 2;
    p.s0 = o.size ?? 0.3; p.s1 = o.sizeEnd ?? p.s0 * 1.8;
    const c = o.color || [1, 1, 1];
    p.r = c[0]; p.gg = c[1]; p.b = c[2];
    p.a0 = o.alpha ?? 0.9;
  }
  burst(x, y, z, n, o) { for (let i = 0; i < n; i++) this.emit(x, y, z, o); }
  update(dt) {
    const P = this.pos, Cc = this.col, S = this.size, A = this.alpha;
    for (let i = 0; i < this.max; i++) {
      const p = this.ps[i];
      if (p.life <= 0) { A[i] = 0; S[i] = 0; continue; }
      p.life -= dt;
      const k = Math.max(0, p.life / p.max);
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy = p.vy * d - p.g * dt; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z;
      Cc[i * 3] = p.r; Cc[i * 3 + 1] = p.gg; Cc[i * 3 + 2] = p.b;
      S[i] = p.s0 + (p.s1 - p.s0) * (1 - k);
      A[i] = p.a0 * Math.min(1, k * 2.5);
    }
    for (const k of ['position', 'color', 'size', 'alpha']) this.geo.attributes[k].needsUpdate = true;
  }
}

export class SpeedLines {
  constructor(camera) {
    const n = 70;
    this.n = n;
    const pos = new Float32Array(n * 6);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false, blending: THREE.AdditiveBlending });
    this.lines = new THREE.LineSegments(g, this.mat);
    this.lines.frustumCulled = false; this.lines.renderOrder = 50;
    camera.add(this.lines);
    this.items = [];
    for (let i = 0; i < n; i++) this.items.push(this.spawn({}, true));
    this.pos = pos; this.geo = g;
  }
  spawn(it, init) {
    const a = Math.random() * Math.PI * 2, r = 1.6 + Math.random() * 2.6;
    it.x = Math.cos(a) * r; it.y = Math.sin(a) * r * 0.65; it.z = init ? -Math.random() * 30 : -30 - Math.random() * 5;
    it.len = 1.5 + Math.random() * 3;
    return it;
  }
  update(dt, speed, strength) {
    this.mat.opacity = strength * 0.35;
    this.lines.visible = strength > 0.02;
    if (!this.lines.visible) return;
    const P = this.pos;
    for (let i = 0; i < this.n; i++) {
      const it = this.items[i];
      it.z += speed * 2.2 * dt;
      if (it.z > 0) this.spawn(it, false);
      P[i * 6] = it.x; P[i * 6 + 1] = it.y; P[i * 6 + 2] = it.z;
      P[i * 6 + 3] = it.x * 1.02; P[i * 6 + 4] = it.y * 1.02; P[i * 6 + 5] = it.z - it.len;
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}
