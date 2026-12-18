// Buzzer Beater — renderer, scene, physics integration, camera rig, effects, replay.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as P from './physics.js';
import * as M from './models.js';
import { Particles } from './fx.js';
import { glowSprite } from './textures.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _t1 = V(), _t2 = V();
const deg = (d) => d * Math.PI / 180;
const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

export class Engine {
  constructor(canvas, sfx) {
    this.canvas = canvas; this.sfx = sfx;
    this.isMobile = matchMedia('(hover: none)').matches || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
    this.balls = []; this.events = []; this.onResult = null; this.onMade = null;
    this.hoop = P.makeHoopState();
    this.acc = 0; this.time = 0;
    this.hold = null; this.spot = null; this.ideal = null;
    this.camPos = V(0, 5, 16); this.camLook = V(0, 3, 0);
    this.camMode = 'attract'; this.shakeAmt = 0;
    this.follow = null;
    this.crowdExcite = 0.15; this.crowdTarget = 0.15;
    this.racks = [];
    this.replay = null;
    this.fire = false;
    this.holdPull = 0;
    this.attractT = 1.2;
    this.sfxScale = 1;
    this.buzzerFlash = 0;
  }

  init() {
    let r;
    try {
      r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' });
    } catch (e) { return false; }
    if (!r || !r.getContext()) return false;
    this.renderer = r;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.75 : 2));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;

    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05070d);
    scene.fog = new THREE.FogExp2(0x070a12, 0.018);
    const pmrem = new THREE.PMREMGenerator(r);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.42;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(52, 1, 0.05, 140);

    this.floor = M.buildCourt(scene);
    this.arena = M.buildArena(scene, this.isMobile);
    this.lights = M.buildLights(scene, this.isMobile);
    const hoop = this.hoopModel = M.buildHoop();
    scene.add(hoop.group);
    hoop.group.traverse(o => { if (o.isMesh && o.castShadow === undefined) o.castShadow = true; });

    this.net = new P.Net(12);
    this.netMesh = M.buildNetMesh(this.net);
    scene.add(this.netMesh.mesh);

    // effects
    const glow = glowSprite();
    this.fx = new Particles(900, { additive: true, map: glow });
    this.confetti = new Particles(600, { additive: false, square: true, map: glow });
    scene.add(this.fx.points, this.confetti.points);

    // arc guide
    const arcGeo = new THREE.SphereGeometry(0.028, 8, 6);
    this.arc = new THREE.InstancedMesh(arcGeo, new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false }), 22);
    this.arc.frustumCulled = false; this.arc.visible = false; this.arc.renderOrder = 7;
    scene.add(this.arc);
    this.arcPts = [];

    // hoop target marker for bank aim (small glowing reticle on the glass)
    // composer
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: this.isMobile ? 0 : 4 });
    this.composer = new EffectComposer(r, rt);
    this.composer.addPass(new RenderPass(scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.38, 0.5, 1.25);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
    this.net.reset(this.hoop.x, this.hoop.z, 0);
    return true;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.8 ? 56 : aspect < 1.2 ? 58 : 52;
    this.portrait = aspect < 0.8;
    if (this.spot) { this.spot = this.spotData(this.spot.pos); this.solve(!!(this.ideal && this.ideal.bank)); }
    this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    const scale = h * pr / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2));
    this.fx.mat.uniforms.uScale.value = scale; this.confetti.mat.uniforms.uScale.value = scale;
  }

  // ------------------------------------------------------------------ spots / camera
  spotData(pos) {
    const rim = V(this.hoop.x, 0, this.hoop.z + P.RIM_Z);
    const dir = rim.clone().sub(V(pos.x, 0, pos.z)); dir.y = 0; const dist = dir.length(); dir.normalize();
    const hold = V(pos.x, 1.95, pos.z).addScaledVector(dir, 0.42);
    const back = Math.min(2.4, 1.6 + dist * 0.12);
    const cam = V(pos.x, 2.5 + Math.min(0.35, dist * 0.04), pos.z).addScaledVector(dir, -back);
    const look = cam.clone().addScaledVector(dir, 8); look.y -= 8 * Math.tan(deg(this.portrait ? 9 : 7.5));
    const right = V(-dir.z, 0, dir.x);
    return { pos: pos.clone(), dir, hold, cam, look, right, dist };
  }
  setSpot(pos, { instant = false, solveBank = true } = {}) {
    this.spot = this.spotData(pos);
    if (instant) { this.camPos.copy(this.spot.cam); this.camLook.copy(this.spot.look); }
    this.solve(solveBank);
    return this.spot;
  }
  solve(withBank = true) {
    if (!this.spot) return;
    const direct = P.solveDirect(this.spot.hold, this.hoop);
    const bank = withBank ? P.solveBank(this.spot.hold, this.hoop) : null;
    this.ideal = { direct, bank };
  }

  // ------------------------------------------------------------------ racks
  setupRacks(spots) {
    this.clearRacks();
    for (const pos of spots) {
      const sd = this.spotData(pos);
      const rk = M.buildRack();
      const p = sd.pos.clone().addScaledVector(sd.right, 1.05).addScaledVector(sd.dir, 1.1);
      rk.group.position.copy(p);
      rk.group.rotation.y = Math.atan2(sd.right.z, -sd.right.x);
      const balls = rk.slots.map((s, i) => {
        const m = M.makeBallMesh(i === 4 ? 'money' : 'std');
        m.position.copy(s); m.rotation.set(Math.random() * 6, Math.random() * 6, 0);
        rk.group.add(m); return m;
      });
      this.scene.add(rk.group);
      this.racks.push({ group: rk.group, balls });
    }
  }
  clearRacks() { for (const r of this.racks) this.scene.remove(r.group); this.racks = []; }
  resetRacks() { for (const r of this.racks) for (const b of r.balls) b.visible = true; }
  takeFromRack(ri, si) {
    const r = this.racks[ri]; if (!r) return null;
    const b = r.balls[si]; b.visible = false;
    r.group.updateMatrixWorld(true);
    return b.getWorldPosition(V());
  }

  // ------------------------------------------------------------------ balls
  spawnHold(kind = 'std', from = null) {
    if (this.hold) { this.scene.remove(this.hold.mesh); }
    const m = M.makeBallMesh(kind === 'std' && this.fire ? 'fire' : kind);
    m.userData.kind = kind;
    this.scene.add(m);
    const to = this.spot.hold;
    this.hold = { mesh: m, kind, t: 0, dur: from ? 0.38 : 0.01, from: (from || to).clone() };
    m.position.copy(this.hold.from);
    if (from) this.sfx.whoosh();
    return this.hold;
  }
  dropHold() {
    if (!this.hold) return;
    // let the ball fall to the floor naturally
    const m = this.hold.mesh; this.hold = null;
    const b = P.makeBallBody(); b.p.copy(m.position); b.v.set(0, 0.5, 0); b.live = false; b.q.copy(m.quaternion);
    this.balls.push({ body: b, mesh: m, kind: m.userData.kind, age: 0, meta: {}, resolved: true, resolvedAt: 0, trail: [], dead: true });
  }
  holdReady() { return !!this.hold && this.hold.t >= this.hold.dur; }
  setFire(on) {
    if (this.fire === on) return;
    this.fire = on;
    if (this.hold && this.hold.kind === 'std') this.hold.mesh.material = M.ballMaterial(on ? 'fire' : 'std');
  }
  releasePoint() { return this.spot.hold; }

  shoot(v, yaw, pitch, meta = {}) {
    let mesh, kind = 'std';
    if (this.hold) { mesh = this.hold.mesh; kind = this.hold.kind; this.hold = null; }
    else { mesh = M.makeBallMesh('std'); this.scene.add(mesh); }
    const b = P.makeBallBody();
    b.p.copy(meta.from || this.spot.hold);
    P.launchVec(v, yaw, pitch, b.v); P.backspin(yaw, b.w);
    b.q.copy(mesh.quaternion);
    const ball = { body: b, mesh, kind, age: 0, meta, resolved: false, trail: [], fire: this.fire && !meta.attract, attract: !!meta.attract };
    this.balls.push(ball);
    if (!meta.attract) this.follow = ball;
    return ball;
  }
  liveCount() { let n = 0; for (const b of this.balls) if (!b.resolved) n++; return n; }
  clearBalls() {
    for (const b of this.balls) this.scene.remove(b.mesh);
    this.balls = []; this.follow = null;
    if (this.hold) { this.scene.remove(this.hold.mesh); this.hold = null; }
  }

  resolve(ball, made) {
    if (ball.resolved) return;
    const b = ball.body;
    ball.resolved = true; ball.made = made; ball.resolvedAt = ball.age;
    ball.swish = made && !b.touchedRim && !b.touchedBoard;
    ball.bank = made && b.touchedBoard;
    ball.rimIn = made && b.touchedRim && !b.touchedBoard;
    ball.airball = !made && !b.touchedRim && !b.touchedBoard;
    if (!ball.attract && this.onResult) this.onResult(ball);
  }

  // ------------------------------------------------------------------ effects
  shake(a) { this.shakeAmt = Math.min(0.25, this.shakeAmt + a); }
  burst(p, { n = 24, c0 = [1, 0.85, 0.4], c1 = [1, 0.3, 0.05], speed = 2.5, life = 0.7, size = 0.25, g = 3 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = speed * (0.4 + Math.random() * 0.6), r = Math.sqrt(1 - u * u);
      this.fx.emit({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * r * s, vy: u * s + speed * 0.3, vz: Math.sin(a) * r * s, c0, c1, life: life * (0.6 + Math.random() * 0.6), s0: size, s1: size * 0.2, g, drag: 1.5 });
    }
  }
  swishRing() {
    const c = V(this.hoop.x, P.RIM_Y - 0.25, this.hoop.z);
    for (let i = 0; i < 28; i++) {
      const a = i / 28 * Math.PI * 2;
      this.fx.emit({ x: c.x + Math.cos(a) * 0.18, y: c.y, z: c.z + Math.sin(a) * 0.18, vx: Math.cos(a) * 1.6, vy: -0.4, vz: Math.sin(a) * 1.6, c0: [0.6, 0.9, 1], c1: [0.2, 0.4, 1], life: 0.55, s0: 0.18, s1: 0.02, drag: 3 });
    }
  }
  confettiBurst(n = 160) {
    const cols = [[1, 0.42, 0.1], [1, 0.7, 0.18], [0.95, 0.95, 0.92], [0.12, 0.25, 0.65], [0.85, 0.15, 0.25], [0.3, 0.8, 1]];
    for (let i = 0; i < n; i++) {
      const c = cols[(Math.random() * cols.length) | 0];
      this.confetti.emit({ x: this.hoop.x + (Math.random() - 0.5) * 6, y: 7 + Math.random() * 3, z: this.hoop.z + 1 + Math.random() * 5,
        vx: (Math.random() - 0.5) * 1.5, vy: -Math.random() * 1.5, vz: (Math.random() - 0.5) * 1.5, c0: c, life: 3.5 + Math.random() * 2, s0: 0.11, g: 1.1, drag: 1.4, spin: 14 });
    }
  }
  emitFlames(p, v, dt, mult = 1) {
    this._flameAcc = (this._flameAcc || 0) + 70 * dt * mult;
    while (this._flameAcc >= 1) {
      this._flameAcc -= 1;
      const a = Math.random() * Math.PI * 2, r = 0.1 + Math.random() * 0.04;
      this.fx.emit({ x: p.x + Math.cos(a) * r, y: p.y + (Math.random() - 0.3) * 0.16, z: p.z + Math.sin(a) * r,
        vx: -v.x * 0.12 + Math.cos(a) * 0.3, vy: 0.9 + Math.random() * 0.7 - v.y * 0.08, vz: -v.z * 0.12 + Math.sin(a) * 0.3,
        c0: [0.95, 0.5, 0.1], c1: [0.5, 0.05, 0.0], life: 0.25 + Math.random() * 0.25, s0: 0.2, s1: 0.04, drag: 1.2 });
    }
  }
  setClock(text, sub, col) { this.hoopModel.clock.set(text, sub, col); }
  buzzerLights(on) { this.buzzerFlash = on ? 2.2 : 0; }

  setArc(params) {
    if (!params || !this.spot) { this.arc.visible = false; return; }
    P.predictPath(this.spot.hold, params.v, params.yaw, params.pitch, 0.62, this.arcPts);
    const m = new THREE.Matrix4(), n = this.arc.count;
    for (let i = 0; i < n; i++) {
      const p = this.arcPts[Math.min(this.arcPts.length - 1, 2 + i * 1)];
      const s = 1 - i / n * 0.7;
      m.makeScale(s, s, s).setPosition(p); this.arc.setMatrixAt(i, m);
    }
    this.arc.instanceMatrix.needsUpdate = true; this.arc.visible = true;
  }

  // ------------------------------------------------------------------ replay
  startReplay(ball, done) {
    const samples = ball.trail;
    if (!samples || samples.length < 6) { done(); return; }
    const mesh = M.makeBallMesh(ball.kind === 'money' ? 'money' : 'std');
    this.scene.add(mesh);
    for (const b of this.balls) b.mesh.visible = false;
    if (this.hold) this.hold.mesh.visible = false;
    const side = samples[0].p.x > this.hoop.x ? -1 : 1;
    this.replay = { samples, t: samples[0].t, end: samples[samples.length - 1].t, speed: 0.42, mesh, done, side, idx: 0, kin: { p: V(), v: null }, prevMode: this.camMode };
    this.net.reset(this.hoop.x, this.hoop.z, 0);
    this.camMode = 'replay';
    this.camPos.set(this.hoop.x + side * 4.2, 2.6, this.hoop.z + 3.6);
  }
  skipReplay() { if (this.replay) this.replay.t = this.replay.end + 1; }
  _updateReplay(dt) {
    const rp = this.replay;
    rp.t += dt * rp.speed;
    const s = rp.samples;
    while (rp.idx < s.length - 2 && s[rp.idx + 1].t < rp.t) rp.idx++;
    const a = s[rp.idx], b = s[Math.min(rp.idx + 1, s.length - 1)];
    const f = b.t > a.t ? Math.max(0, Math.min(1, (rp.t - a.t) / (b.t - a.t))) : 0;
    rp.mesh.position.lerpVectors(a.p, b.p, f);
    rp.mesh.quaternion.slerpQuaternions(a.q, b.q, f);
    rp.kin.p.copy(rp.mesh.position);
    let acc = dt * rp.speed; while (acc > 0) { this.net.step(P.STEP, this.hoop.x, this.hoop.z, 0, [rp.kin]); acc -= P.STEP; }
    const rim = V(this.hoop.x, P.RIM_Y, this.hoop.z);
    _t1.copy(rp.mesh.position).lerp(rim, 0.35);
    const dist = rp.mesh.position.distanceTo(rim);
    _t2.set(rim.x + rp.side * (2.2 + Math.min(dist * 0.5, 3)), 2.2 + Math.min(dist * 0.15, 1.2), rim.z + 1.8 + Math.min(dist * 0.4, 3));
    const k = 1 - Math.exp(-dt * 3);
    this.camPos.lerp(_t2, k); this.camLook.lerp(_t1, 1 - Math.exp(-dt * 6));
    if (rp.t > rp.end + 0.35) {
      this.scene.remove(rp.mesh);
      for (const b of this.balls) b.mesh.visible = true;
      if (this.hold) this.hold.mesh.visible = true;
      this.replay = null; this.camMode = rp.prevMode;
      rp.done();
    }
  }

  // ------------------------------------------------------------------ attract mode
  attract(dt, spots) {
    this.attractT -= dt;
    if (this.attractT > 0 || this.liveCount() > 1) return;
    this.attractT = 1.6 + Math.random() * 1.2;
    const pos = spots[(Math.random() * spots.length) | 0];
    const sd = this.spotData(pos);
    const sol = P.solveDirect(sd.hold, this.hoop);
    const v = sol.v * (1 + (Math.random() - 0.5) * 0.03), yaw = sol.yaw + (Math.random() - 0.5) * 0.03;
    this.shoot(v, yaw, sol.pitch, { attract: true, from: sd.hold });
  }

  // ------------------------------------------------------------------ main update
  update(dt, paused = false) {
    this.time += dt;
    const hm = this.hoopModel;
    if (this.replay) {
      this._updateReplay(dt);
    } else if (!paused) {
      hm.group.position.set(this.hoop.x, 0, this.hoop.z);
      this.acc += dt;
      let n = 0;
      const bodies = this._bodies || (this._bodies = []);
      bodies.length = 0;
      for (const b of this.balls) bodies.push(b.body);
      while (this.acc >= P.STEP && n < 16) {
        for (const b of bodies) P.stepBall(b, P.STEP, this.hoop, this.events);
        for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) P.collideBalls(bodies[i], bodies[j], this.events);
        this.net.step(P.STEP, this.hoop.x, this.hoop.z, this.hoop.wobble, bodies);
        P.stepHoopWobble(this.hoop, P.STEP);
        this.acc -= P.STEP; n++;
      }
      if (n >= 16) this.acc = 0;
      this._processEvents();
      this._updateBalls(dt);
    }
    hm.rimPivot.rotation.x = -this.hoop.wobble;
    this.netMesh.update();

    // hold ball
    if (this.hold && this.spot) {
      const h = this.hold; h.t += dt;
      const s = smooth(h.t / h.dur);
      const to = _t1.copy(this.spot.hold);
      to.y += Math.sin(this.time * 2.6) * 0.012 - this.holdPull * 0.12;
      to.addScaledVector(this.spot.dir, -this.holdPull * 0.08);
      h.mesh.position.lerpVectors(h.from, to, s);
      h.mesh.position.y += Math.sin(Math.PI * s) * 0.45 * (h.dur > 0.1 ? 1 : 0);
      if (s < 1) h.mesh.rotation.x += dt * 9; else h.mesh.rotation.y += dt * 0.6;
      if (this.fire && h.kind === 'std') this.emitFlames(h.mesh.position, V(), dt, 0.6);
    }

    // crowd + boards
    this.crowdExcite += (this.crowdTarget - this.crowdExcite) * (1 - Math.exp(-dt * 2.5));
    this.arena.crowd.uniforms.uTime.value = this.time;
    this.arena.crowd.uniforms.uExcite.value = this.crowdExcite;
    for (const t of this.arena.ribbons) t.offset.x = (t.offset.x + dt * 0.045) % 1;
    if (this.buzzerFlash > 0) {
      this.buzzerFlash -= dt;
      const on = this.buzzerFlash > 0 ? 2.5 + Math.sin(this.time * 30) * 1.0 : 0;
      hm.ledMat.emissiveIntensity = on; hm.hornMat.emissiveIntensity = on * 1.5;
    }
    this.fx.update(dt); this.confetti.update(dt);
    this._updateCamera(dt);
  }

  _processEvents() {
    const s = this.sfx;
    for (const ev of this.events) {
      const ball = this.balls.find(b => b.body === ev.ball);
      if (!ball) continue;
      const quiet = ball.attract ? 0.4 : 1;
      s.vol = quiet;
      switch (ev.type) {
        case 'rim':
          s.rim(ev.speed);
          if (!ball.attract && ev.speed > 2.5) { this.shake(0.02 * ev.speed); this.burst(ball.body.p, { n: 6, speed: 1.6, life: 0.25, size: 0.08, c0: [1, 0.9, 0.6], c1: [1, 0.4, 0.1] }); }
          break;
        case 'board': s.board(ev.speed); if (!ball.attract && ev.speed > 3) this.shake(0.015 * ev.speed); break;
        case 'pad': s.pad(ev.speed); break;
        case 'floor': s.floor(ev.speed * (ball.resolved ? 0.8 : 1)); break;
        case 'ballball': s.ballball(ev.speed); break;
        case 'made':
          ball.madeAt = ball.age;
          s.swish(ev.ball.touchedRim || ev.ball.touchedBoard ? 0.6 : 1);
          this.resolve(ball, true);
          break;
        case 'firstFloor':
          if (!ball.resolved) this.resolve(ball, false);
          break;
      }
      s.vol = 1;
    }
    this.events.length = 0;
  }

  _updateBalls(dt) {
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const ball = this.balls[i], b = ball.body;
      ball.age += dt;
      ball.mesh.position.copy(b.p); ball.mesh.quaternion.copy(b.q);
      if (!ball.attract && (ball.age < 4.5)) ball.trail.push({ t: ball.age, p: b.p.clone(), q: b.q.clone() });
      if (!ball.resolved && (ball.age > 6 || (b.p.y < P.RIM_Y - 0.6 && b.v.y < 0 && ball.age > 1.2 && Math.hypot(b.p.x - this.hoop.x, b.p.z - this.hoop.z) > 1.2 && b.p.y < 0.6))) this.resolve(ball, false);
      if (ball.fire && b.p.y > 0.3 && (!ball.resolved || ball.age - ball.resolvedAt < 0.6)) this.emitFlames(b.p, b.v, dt);
      const tooMany = this.balls.length > 12 && i < this.balls.length - 12;
      if ((ball.resolved && ball.age - ball.resolvedAt > 3.2) || tooMany) {
        ball.fade = (ball.fade || 0) + dt;
        const s = Math.max(0, 1 - ball.fade / 0.35); ball.mesh.scale.setScalar(s);
        if (s <= 0) { this.scene.remove(ball.mesh); this.balls.splice(i, 1); if (this.follow === ball) this.follow = null; }
      }
    }
  }

  _updateCamera(dt) {
    const cam = this.camera;
    let k = 3.2, kl = 4;
    if (this.camMode === 'play' && this.spot) {
      _t2.copy(this.spot.cam); _t1.copy(this.spot.look);
      const f = this.follow;
      if (f && f.age < 2.2) {
        const w = smooth(f.age / 0.8) * (1 - smooth((f.age - 1.4) / 0.8));
        _t1.lerp(f.body.p, 0.32 * w);
        _t2.addScaledVector(this.spot.dir, 0.55 * w); _t2.y += 0.18 * w;
      }
      k = 3.4; kl = 3.8;
    } else if (this.camMode === 'attract' || this.camMode === 'results') {
      const res = this.camMode === 'results';
      const a = Math.sin(this.time * (res ? 0.1 : 0.06)) * (res ? 1.0 : 1.15);
      const r = res ? 7.5 : 10;
      _t2.set(Math.sin(a) * r, 3.4 + Math.sin(this.time * 0.21) * 0.7, 1.5 + Math.cos(a) * r);
      _t1.set(0, 2.55, 0);
      k = 1.2; kl = 1.5;
    } else if (this.camMode === 'replay') {
      // set in _updateReplay
      _t2.copy(this.camPos); _t1.copy(this.camLook);
    } else if (this.camMode === 'preview' && this.spot) {
      _t2.copy(this.spot.cam); _t1.copy(this.spot.look); k = 2.5;
    }
    this.camPos.lerp(_t2, 1 - Math.exp(-dt * k));
    this.camLook.lerp(_t1, 1 - Math.exp(-dt * kl));
    this.shakeAmt *= Math.exp(-dt * 7);
    cam.position.copy(this.camPos);
    if (this.shakeAmt > 0.001) cam.position.add(_t2.set((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(this.shakeAmt));
    cam.lookAt(this.camLook);
  }

  render() { this.composer.render(); }
}
