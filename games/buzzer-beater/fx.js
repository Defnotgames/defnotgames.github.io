// Buzzer Beater — lightweight GPU point-particle systems (fire, sparks, confetti).
import * as THREE from 'three';

const VERT = /* glsl */`
attribute float aSize; attribute float aAlpha; attribute vec3 aColor; attribute float aRot;
uniform float uScale;
varying float vAlpha; varying vec3 vColor; varying float vRot;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  vAlpha = aAlpha; vColor = aColor; vRot = aRot;
}`;
const FRAG = /* glsl */`
uniform sampler2D uMap; uniform float uShape;
varying float vAlpha; varying vec3 vColor; varying float vRot;
void main(){
  vec2 uv = gl_PointCoord - 0.5;
  float a;
  if (uShape > 0.5) {
    float c = cos(vRot), s = sin(vRot);
    vec2 r = vec2(c*uv.x - s*uv.y, s*uv.x + c*uv.y);
    a = step(abs(r.x), 0.42) * step(abs(r.y), 0.22 + 0.2*abs(sin(vRot*1.7)));
  } else {
    a = texture2D(uMap, gl_PointCoord).a;
  }
  if (a * vAlpha < 0.01) discard;
  gl_FragColor = vec4(vColor, a * vAlpha);
}`;

export class Particles {
  constructor(max, { additive = true, map = null, square = false } = {}) {
    this.max = max; this.n = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3); this.c0 = new Float32Array(max * 3); this.c1 = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
    this.alpha = new Float32Array(max); this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max); this.drag = new Float32Array(max); this.rot = new Float32Array(max); this.rotV = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    this.aRot = new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('aColor', this.aCol); g.setAttribute('aSize', this.aSize);
    g.setAttribute('aAlpha', this.aAlpha); g.setAttribute('aRot', this.aRot);
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 400 }, uMap: { value: map }, uShape: { value: square ? 1 : 0 } },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.geo = g;
  }
  emit(o) {
    if (this.n >= this.max) return;
    const i = this.n++, i3 = i * 3;
    this.pos[i3] = o.x; this.pos[i3 + 1] = o.y; this.pos[i3 + 2] = o.z;
    this.vel[i3] = o.vx || 0; this.vel[i3 + 1] = o.vy || 0; this.vel[i3 + 2] = o.vz || 0;
    const c0 = o.c0 || [1, 1, 1], c1 = o.c1 || c0;
    this.c0.set(c0, i3); this.c1.set(c1, i3); this.col.set(c0, i3);
    this.s0[i] = o.s0 ?? 0.2; this.s1[i] = o.s1 ?? this.s0[i]; this.size[i] = this.s0[i];
    this.life[i] = 0; this.maxLife[i] = o.life || 1; this.alpha[i] = 1;
    this.grav[i] = o.g ?? 0; this.drag[i] = o.drag ?? 0;
    this.rot[i] = Math.random() * 6.28; this.rotV[i] = o.spin ? (Math.random() - 0.5) * o.spin : 0;
  }
  update(dt) {
    let i = 0;
    while (i < this.n) {
      this.life[i] += dt;
      const t = this.life[i] / this.maxLife[i];
      if (t >= 1) { this._kill(i); continue; }
      const i3 = i * 3, dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= dr; this.vel[i3 + 1] = this.vel[i3 + 1] * dr - this.grav[i] * dt; this.vel[i3 + 2] *= dr;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      for (let c = 0; c < 3; c++) this.col[i3 + c] = this.c0[i3 + c] + (this.c1[i3 + c] - this.c0[i3 + c]) * t;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      this.alpha[i] = t < 0.1 ? t * 10 : 1 - (t - 0.1) / 0.9;
      this.rot[i] += this.rotV[i] * dt;
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = this.aAlpha.needsUpdate = this.aRot.needsUpdate = true;
  }
  _kill(i) {
    const j = --this.n; if (i === j) return;
    const cp3 = (arr) => { arr[i * 3] = arr[j * 3]; arr[i * 3 + 1] = arr[j * 3 + 1]; arr[i * 3 + 2] = arr[j * 3 + 2]; };
    cp3(this.pos); cp3(this.vel); cp3(this.col); cp3(this.c0); cp3(this.c1);
    for (const a of [this.size, this.s0, this.s1, this.alpha, this.life, this.maxLife, this.grav, this.drag, this.rot, this.rotV]) a[i] = a[j];
  }
  clear() { this.n = 0; this.geo.setDrawRange(0, 0); }
}
