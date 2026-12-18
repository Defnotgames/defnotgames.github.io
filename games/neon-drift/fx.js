// Particles (sparks, smoke, boost embers) and skid marks.
import * as THREE from 'three';
import * as TX from './textures.js';

class ParticlePool {
  constructor(cap, texture, blending, depthWrite = false) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 3);
    this.alpha = new Float32Array(cap);
    this.size = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.maxLife = new Float32Array(cap);
    this.grow = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    this.a0 = new Float32Array(cap);
    this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: texture }, scale: { value: 600 } },
      vertexShader: `attribute float alpha; attribute float size; varying float vA; varying vec3 vC; uniform float scale;
        void main(){ vA = alpha; vC = color; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = size*scale/max(0.1,-mv.z); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D map; varying float vA; varying vec3 vC;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC*t.rgb, t.a*vA); if (gl_FragColor.a < 0.01) discard; }`,
      vertexColors: true,
      transparent: true,
      depthWrite,
      blending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
  }
  emit(x, y, z, vx, vy, vz, r, g, b, alpha, size, life, grow = 0, grav = 0) {
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.alpha[i] = alpha; this.a0[i] = alpha;
    this.size[i] = size;
    this.life[i] = life; this.maxLife[i] = life;
    this.grow[i] = grow; this.grav[i] = grav;
  }
  update(dt) {
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      const drag = Math.exp(-dt * 1.5);
      this.vel[i * 3] *= drag; this.vel[i * 3 + 2] *= drag;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] += this.grow[i] * dt;
      this.alpha[i] = this.a0[i] * t;
    }
    const a = this.geo.attributes;
    a.position.needsUpdate = a.alpha.needsUpdate = a.size.needsUpdate = a.color.needsUpdate = true;
  }
  clear() { this.life.fill(0); this.alpha.fill(0); }
}

export class FX {
  constructor(scene) {
    this.sparks = new ParticlePool(700, TX.sparkTexture(), THREE.AdditiveBlending);
    this.smoke = new ParticlePool(500, TX.smokeTexture(), THREE.NormalBlending);
    this.smoke.points.renderOrder = 2;
    this.sparks.points.renderOrder = 3;
    scene.add(this.sparks.points, this.smoke.points);
    // skid marks
    this.skidCap = 1800;
    const sg = new THREE.PlaneGeometry(0.26, 1).rotateX(-Math.PI / 2);
    this.skidMat = new THREE.MeshBasicMaterial({ color: 0x050507, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    this.skids = new THREE.InstancedMesh(sg, this.skidMat, this.skidCap);
    this.skids.count = 0;
    this.skids.frustumCulled = false;
    this.skids.renderOrder = 1;
    scene.add(this.skids);
    this.skidNext = 0;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.e = new THREE.Euler();
  }
  setScale(h, fov) {
    const sc = h / (2 * Math.tan((fov * Math.PI) / 360));
    this.sparks.mat.uniforms.scale.value = sc;
    this.smoke.mat.uniforms.scale.value = sc;
  }
  burstSparks(x, y, z, n, speed, color = [1, 0.7, 0.3]) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * 0.9;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.sparks.emit(x, y, z, Math.cos(a) * s * Math.cos(e), Math.sin(e) * s + 2, Math.sin(a) * s * Math.cos(e),
        color[0] * 3, color[1] * 3, color[2] * 3, 1, 0.12 + Math.random() * 0.12, 0.3 + Math.random() * 0.5, 0, 14);
    }
  }
  puff(x, y, z, vx, vz, shade = 0.75, alpha = 0.35, size = 1.2) {
    this.smoke.emit(x, y, z, vx + (Math.random() - 0.5) * 2, 0.6 + Math.random() * 0.8, vz + (Math.random() - 0.5) * 2,
      shade, shade, shade * 1.05, alpha, size, 0.9 + Math.random() * 0.8, 2.6, -0.3);
  }
  skid(x, y, z, h, len) {
    const i = this.skidNext;
    this.skidNext = (this.skidNext + 1) % this.skidCap;
    this.e.set(0, h, 0);
    this.q.setFromEuler(this.e);
    this.v.set(x, y + 0.025, z);
    this.s.set(1, 1, Math.max(0.3, len));
    this.m.compose(this.v, this.q, this.s);
    this.skids.setMatrixAt(i, this.m);
    this.skids.count = Math.max(this.skids.count, i + 1);
    this.skids.instanceMatrix.needsUpdate = true;
  }
  update(dt) {
    this.sparks.update(dt);
    this.smoke.update(dt);
  }
  clear() {
    this.sparks.clear(); this.smoke.clear();
    this.skids.count = 0; this.skidNext = 0;
  }
}
