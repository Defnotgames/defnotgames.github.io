// Corner Pocket — additive particle puffs (chalk dust, impacts, pocket drops).
import * as THREE from 'three';

const PCOUNT = 320;
export class Particles {
  constructor(scene) {
    this.pos = new Float32Array(PCOUNT * 3); this.col = new Float32Array(PCOUNT * 3);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.data = Array.from({ length: PCOUNT }, () => ({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1 }));
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d'); const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32);
    this.points = new THREE.Points(this.geo, new THREE.PointsMaterial({ size: 0.012, map: new THREE.CanvasTexture(c), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.next = 0;
    this.tmp = new THREE.Color();
  }

  emit(x, y, z, n, color, speed = 0.3, life = 0.6) {
    const c = this.tmp.set(color);
    for (let i = 0; i < n; i++) {
      const p = this.data[this.next]; const k = this.next * 3; this.next = (this.next + 1) % PCOUNT;
      this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z;
      const a = Math.random() * Math.PI * 2, u = Math.random();
      p.vx = Math.cos(a) * speed * u; p.vz = Math.sin(a) * speed * u; p.vy = Math.random() * speed * 0.7;
      p.life = p.max = life * (0.6 + Math.random() * 0.6);
      p.r = c.r; p.g = c.g; p.b = c.b;
    }
  }

  update(dt) {
    const { pos, col, data } = this;
    for (let i = 0; i < PCOUNT; i++) {
      const p = data[i], k = i * 3;
      if (p.life <= 0) { col[k] = col[k + 1] = col[k + 2] = 0; continue; }
      p.life -= dt;
      p.vy -= 0.6 * dt; p.vx *= 0.96; p.vz *= 0.96;
      pos[k] += p.vx * dt; pos[k + 1] += p.vy * dt; pos[k + 2] += p.vz * dt;
      const f = Math.max(0, p.life / p.max);
      col[k] = p.r * f; col[k + 1] = p.g * f; col[k + 2] = p.b * f;
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true;
  }
}
