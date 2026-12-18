// Glow Puck — visual effects: puck light trail, spark particles, ring pulses.
import * as THREE from 'three';

function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Trail {
  constructor(scene, color, n = 30) {
    this.n = n;
    this.pts = [];
    this.color = new THREE.Color(color);
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 2 * 3);
    this.col = new Float32Array(n * 2 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this.strength = 0;
    this.maxAge = 0.11;
  }
  reset() { this.pts.length = 0; }
  update(x, y, z, speed, now = performance.now() / 1000) {
    // time-based history so the streak length doesn't depend on frame rate
    const head = this.pts[0];
    if (head && Math.hypot(head.x - x, head.z - z) > 0.6) this.pts.length = 0; // teleport (serve/reset)
    this.pts.unshift({ x, z, t: now });
    while (this.pts.length > 2 && now - this.pts[this.pts.length - 1].t > this.maxAge) this.pts.pop();
    if (this.pts.length > this.n) this.pts.length = this.n;
    const target = Math.min(1, Math.max(0, (speed - 1.2) / 5));
    this.strength += (target - this.strength) * 0.15;
    const n = this.pts.length;
    for (let i = 0; i < this.n; i++) {
      const p = this.pts[Math.min(i, n - 1)];
      const q = this.pts[Math.min(i + 1, n - 1)];
      let dx = p.x - q.x, dz = p.z - q.z; const d = Math.hypot(dx, dz);
      if (d < 1e-6) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
      const f = Math.max(0, 1 - i / Math.max(1, n - 1));
      const w = 0.03 * (0.2 + 0.8 * f);
      const nx = -dz * w, nz = dx * w;
      const o = i * 6;
      this.pos[o] = p.x + nx; this.pos[o + 1] = y; this.pos[o + 2] = p.z + nz;
      this.pos[o + 3] = p.x - nx; this.pos[o + 4] = y; this.pos[o + 5] = p.z - nz;
      const k = f * f * this.strength * (i < n ? 1 : 0);
      const r = this.color.r * k, g = this.color.g * k, b = this.color.b * k;
      this.col[o] = r; this.col[o + 1] = g; this.col[o + 2] = b;
      this.col[o + 3] = r; this.col[o + 4] = g; this.col[o + 5] = b;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.color.needsUpdate = true;
  }
}

export class Sparks {
  constructor(scene, max = 400) {
    this.max = max;
    this.p = [];
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.028, map: dotTexture(), vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    scene.add(this.points);
  }
  burst(x, y, z, color, count, speed = 1.5, up = 0.6, nx = 0, nz = 0, life = 0.6) {
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      if (this.p.length >= this.max) this.p.shift();
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.9);
      this.p.push({
        x, y, z,
        vx: Math.cos(a) * s + nx * speed * 0.8, vy: up * (0.4 + Math.random()) * speed * 0.6, vz: Math.sin(a) * s + nz * speed * 0.8,
        life: life * (0.5 + Math.random() * 0.7), age: 0, c: c.clone().lerp(new THREE.Color('#ffffff'), Math.random() * 0.5),
      });
    }
  }
  update(dt) {
    const P = this.p;
    for (let i = P.length - 1; i >= 0; i--) {
      const q = P[i];
      q.age += dt;
      if (q.age >= q.life) { P.splice(i, 1); continue; }
      q.vy -= 3.2 * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < 0.004) { q.y = 0.004; q.vy = -q.vy * 0.35; q.vx *= 0.7; q.vz *= 0.7; }
      q.vx *= 0.985; q.vz *= 0.985;
    }
    for (let i = 0; i < this.max; i++) {
      const o = i * 3;
      if (i < P.length) {
        const q = P[i], k = 1 - q.age / q.life;
        this.pos[o] = q.x; this.pos[o + 1] = q.y; this.pos[o + 2] = q.z;
        this.col[o] = q.c.r * k * 1.6; this.col[o + 1] = q.c.g * k * 1.6; this.col[o + 2] = q.c.b * k * 1.6;
      } else {
        this.pos[o + 1] = -100; this.col[o] = this.col[o + 1] = this.col[o + 2] = 0;
      }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

export class Rings {
  constructor(scene, n = 8) {
    const geo = new THREE.RingGeometry(0.86, 1, 64);
    geo.rotateX(-Math.PI / 2);
    this.items = [];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.visible = false; m.renderOrder = 2;
      scene.add(m);
      this.items.push({ m, age: 0, life: 0, r0: 0, r1: 0 });
    }
    this.i = 0;
  }
  pulse(x, y, z, color, r0 = 0.05, r1 = 0.3, life = 0.35) {
    const it = this.items[this.i++ % this.items.length];
    it.m.position.set(x, y, z);
    it.m.material.color.set(color).multiplyScalar(1.5);
    it.age = 0; it.life = life; it.r0 = r0; it.r1 = r1;
    it.m.visible = true;
  }
  update(dt) {
    for (const it of this.items) {
      if (!it.m.visible) continue;
      it.age += dt;
      const t = it.age / it.life;
      if (t >= 1) { it.m.visible = false; continue; }
      const e = 1 - Math.pow(1 - t, 3);
      const r = it.r0 + (it.r1 - it.r0) * e;
      it.m.scale.setScalar(r);
      it.m.material.opacity = (1 - t) * 0.9;
    }
  }
}
