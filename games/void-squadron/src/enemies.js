// Enemy types, capital ships and stage bosses.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  spawnModel, setFlash, collectThrusters, animateThrusters, mineBlinkMat, glowMat, glowSprite, lathe, wingGeo, finGeo,
  mesh, hullMat, stdMat, thruster, instantiate, optimizeModel,
} from './models.js';
import { rand, clamp, lerp, easeInOut, pick } from './util.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

export class Enemy {
  constructor(g, model, o = {}) {
    this.g = g; this.model = model; this.pos = model.position;
    this.radius = o.radius ?? 2; this.hp = (o.hp ?? 3) * (o.noScale ? 1 : g.diff.hp); this.maxHp = this.hp;
    this.score = o.score ?? 100; this.t = 0; this.alive = true; this.flash = 0;
    this.anchored = !!o.anchored; this.scrollK = o.scrollK ?? (this.anchored ? 1 : 0);
    this.thrusters = collectThrusters(model);
    this.drop = o.drop || null; this.group = o.group || null;
    this.collideDamage = o.collideDamage ?? 15;
    this.lockable = o.lockable ?? true;
    this.isMissile = false;
    g.root.add(model);
  }
  parts() { return null; }
  update(dt) {
    this.t += dt;
    this.pos.z += this.g.scroll * this.scrollK * dt;
    if (this.flash > 0) { this.flash = Math.max(0, this.flash - dt * 6); setFlash(this.model, this.flash); }
    if (this.thrusters.length) animateThrusters(this.thrusters, this.g.time, 1);
    if (this.pos.z > 60 || this.pos.z < -700) this.remove();
  }
  hit(dmg, point, part) {
    if (!this.alive) return false;
    this.hp -= dmg; this.flash = 1;
    if (this.hp <= 0) { this.die(); return true; }
    return false;
  }
  die(silent = false) {
    if (!this.alive) return;
    this.alive = false;
    if (!silent) {
      this.g.fx.explosion(this.pos, this.explodeSize ?? 1, { scroll: this.scrollK > 0.5 ? 1 : 0.6 });
      this.g.audio.play('explode', { size: this.explodeSize ?? 1 });
      this.g.onEnemyKilled(this);
    }
    this.remove();
  }
  remove() { this.alive = false; this.removed = true; this.g.root.remove(this.model); }
  // shooting helper
  fireAt(from, speed = 70, kind = 'orb', spread = 0) {
    const p = this.g.nearestPlayer(from);
    if (!p) return;
    _v.copy(p.pos);
    // lead the target slightly
    _v.x += p.vel.x * 0.25; _v.y += p.vel.y * 0.25;
    _v.sub(from).normalize();
    if (spread) { _v.x += rand(-spread, spread); _v.y += rand(-spread, spread); _v.normalize(); }
    this.g.shoot(from, _v, speed, kind);
  }
  inRange() { return this.pos.z < -18 && this.pos.z > -260; }
}

// Path-following craft (interceptors, bombers, mine layers)
class PathCraft extends Enemy {
  constructor(g, model, o) {
    super(g, model, o);
    this.curve = new THREE.CatmullRomCurve3(o.path.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
    this.dur = o.dur ?? 4;
    this.after = o.after ?? 'hold';
    this.holdTime = o.holdTime ?? 6;
    this.fireRate = (o.fire ?? 0.5) * g.diff.fire;
    this.fireT = rand(0.8, 2.0);
    this.prev = new THREE.Vector3().copy(this.curve.getPoint(0));
    this.pos.copy(this.prev);
    this.vel = new THREE.Vector3(0, 0, -1);
    this.bank = 0;
    this.holdC = null; this.phase = rand(0, 6);
  }
  move(dt) {
    if (this.t < this.dur) {
      const u = easeInOut(clamp(this.t / this.dur, 0, 1)) * 0.6 + clamp(this.t / this.dur, 0, 1) * 0.4;
      this.curve.getPoint(u, this.pos);
    } else if (this.after === 'hold' && this.t < this.dur + this.holdTime) {
      if (!this.holdC) this.holdC = this.pos.clone();
      const h = this.t - this.dur;
      this.pos.x = this.holdC.x + Math.sin(h * 1.3 + this.phase) * 4;
      this.pos.y = this.holdC.y + Math.sin(h * 1.9 + this.phase) * 2;
      this.pos.z = this.holdC.z + Math.sin(h * 0.7) * 6;
    } else {
      // exit: peel away
      if (!this.exitV) this.exitV = new THREE.Vector3(Math.sign(this.pos.x || 1) * rand(15, 30), rand(8, 20), rand(-60, -30));
      this.exitV.multiplyScalar(1 + dt * 0.8);
      this.pos.addScaledVector(this.exitV, dt);
      if (this.pos.z < -500 || Math.abs(this.pos.x) > 140 || Math.abs(this.pos.y) > 100) this.remove();
    }
    // orient along velocity with banking
    this.vel.subVectors(this.pos, this.prev);
    const sp = this.vel.length();
    if (sp > 1e-4) {
      this.vel.divideScalar(sp);
      _v.copy(this.vel);
      // blend facing toward player while holding so they look aggressive
      if (this.t >= this.dur && this.after === 'hold' && !this.exitV) _v.set(this.vel.x * 0.6, this.vel.y * 0.6, 1).normalize();
      _v2.copy(this.pos).sub(_v);
      this.model.lookAt(_v2);
      const lat = (this.pos.x - this.prev.x) / Math.max(dt, 1e-3);
      this.bank = lerp(this.bank, clamp(-lat * 0.06, -1.2, 1.2), 1 - Math.exp(-6 * dt));
      this.model.rotateZ(this.bank);
    }
    this.prev.copy(this.pos);
  }
}

export class Interceptor extends PathCraft {
  constructor(g, o) {
    super(g, spawnModel('interceptor'), { radius: 2.2, hp: 2, score: 100, ...o });
    this.explodeSize = 1;
  }
  update(dt) {
    this.move(dt);
    this.fireT -= dt;
    if (this.fireT <= 0 && this.inRange() && !this.exitV) {
      this.fireT = (1.6 + rand(0, 1.5)) / Math.max(0.1, this.fireRate);
      this.fireAt(this.pos, 75, 'orb', 0.02);
    }
    super.update(dt);
  }
}

export class Bomber extends PathCraft {
  constructor(g, o) {
    super(g, spawnModel('bomber'), { radius: 4.2, hp: 14, score: 400, holdTime: 10, ...o });
    this.explodeSize = 2;
  }
  update(dt) {
    this.move(dt);
    this.fireT -= dt;
    if (this.fireT <= 0 && this.inRange() && !this.exitV) {
      this.fireT = 3.2 / Math.max(0.1, this.fireRate);
      for (const s of [-1, 1]) {
        _v.set(s * 2.6, -0.8, 0).applyQuaternion(this.model.quaternion).add(this.pos);
        this.g.addEnemy(new Missile(this.g, _v.clone(), new THREE.Vector3(s * 10, -4, 20)));
      }
      this.g.audio.play('enemyShot');
    }
    super.update(dt);
  }
}

export class MineLayer extends PathCraft {
  constructor(g, o) {
    super(g, spawnModel('minelayer'), { radius: 3, hp: 8, score: 250, after: 'exit', ...o });
    this.ring = this.model.getObjectByName('ring');
    this.dropT = 0.6;
    this.explodeSize = 1.4;
  }
  move(dt) {
    super.move(dt);
    // saucers stay level and spin instead of banking
    this.model.rotation.set(0, this.t * 0.6, 0);
  }
  update(dt) {
    this.move(dt);
    if (this.ring) this.ring.rotation.y = -this.t * 3;
    this.dropT -= dt;
    if (this.dropT <= 0 && this.pos.z < -40 && !this.exitV) {
      this.dropT = 0.55 / Math.max(0.3, this.g.diff.fire);
      this.g.addEnemy(new Mine(this.g, this.pos.clone().add(_v.set(0, -1.5, 0))));
    }
    super.update(dt);
  }
}

export class Mine extends Enemy {
  constructor(g, p) {
    super(g, spawnModel('mine'), { radius: 1.6, hp: 1, noScale: true, score: 20, anchored: true, collideDamage: 18, lockable: false });
    this.pos.copy(p);
    this.spin = new THREE.Vector3(rand(-2, 2), rand(-2, 2), 0);
    this.armed = 0;
  }
  update(dt) {
    this.model.rotation.x += this.spin.x * dt; this.model.rotation.y += this.spin.y * dt;
    // proximity detonation
    const p = this.g.nearestPlayer(this.pos);
    if (p && this.pos.distanceToSquared(p.pos) < 16) { this.g.damagePlayer(p, 12, this.pos); this.die(); return; }
    super.update(dt);
  }
}

export class Missile extends Enemy {
  constructor(g, p, v) {
    super(g, spawnModel('missile'), { radius: 1.0, hp: 1, noScale: true, score: 30, collideDamage: 14, lockable: false });
    this.pos.copy(p); this.v = v.clone(); this.isMissile = true; this.explodeSize = 0.6;
    this.trailT = 0;
  }
  update(dt) {
    const p = this.g.nearestPlayer(this.pos);
    if (p && this.t < 2.6) {
      _v.subVectors(p.pos, this.pos).normalize().multiplyScalar(42 * this.g.diff.speed);
      this.v.lerp(_v, 1 - Math.exp(-1.6 * dt));
    }
    this.pos.addScaledVector(this.v, dt);
    _v2.copy(this.pos).sub(this.v);
    this.model.lookAt(_v2);
    this.trailT -= dt;
    if (this.trailT <= 0) {
      this.trailT = 0.02;
      this.g.fx.emit(this.pos.x, this.pos.y, this.pos.z, 0, 0, 0, 0.5, 0.6, 1.4, 1.2, 1.1, 1.0, 0.2, 0.2, 0.2, 1, 0.8);
    }
    if (p && this.pos.distanceToSquared(p.pos) < 3.2) { this.g.damagePlayer(p, 14, this.pos); this.die(); return; }
    if (this.t > 7) { this.die(); return; }
    super.update(dt);
  }
}

export class Turret extends Enemy {
  constructor(g, p, o = {}) {
    super(g, spawnModel('turret'), { radius: 2.6, hp: 5, score: 150, anchored: true, ...o });
    this.pos.copy(p);
    if (o.rotZ) this.model.rotation.z = o.rotZ;
    this.yaw = this.model.getObjectByName('yaw'); this.pitch = this.model.getObjectByName('pitch');
    this.fireT = rand(1, 2.5); this.fireRate = (o.fire ?? 0.6) * g.diff.fire;
    this.explodeSize = 1.3;
  }
  update(dt) {
    const p = this.g.nearestPlayer(this.pos);
    if (p) {
      // aim in local space
      _v.copy(p.pos); this.model.worldToLocal(_v);
      _v.y -= 1.35;
      const yaw = Math.atan2(-_v.x, -_v.z);
      this.yaw.rotation.y = lerp(this.yaw.rotation.y, yaw, 1 - Math.exp(-5 * dt));
      const pitch = Math.atan2(_v.y, Math.hypot(_v.x, _v.z));
      this.pitch.rotation.x = clamp(pitch, -0.3, 1.2);
    }
    this.fireT -= dt;
    if (this.fireT <= 0 && this.inRange()) {
      this.fireT = 2.2 / Math.max(0.1, this.fireRate);
      this.pitch.getWorldPosition(_v2);
      this.fireAt(_v2, 65, 'orb');
      this.burstT = 0.18;
    }
    if (this.burstT > 0) {
      this.burstT -= dt;
      if (this.burstT <= 0) { this.pitch.getWorldPosition(_v2); this.fireAt(_v2, 65, 'orb'); }
    }
    super.update(dt);
  }
}

// Capital ship: cruises past slowly; turrets and shield generators are destructible.
export class CapitalShip extends Enemy {
  constructor(g, side = 1, o = {}) {
    const model = spawnModel('capital');
    super(g, model, { radius: 0, hp: 9999, noScale: true, score: 3000, anchored: true, scrollK: 0.35, lockable: false });
    this.side = side;
    this.pos.set(side * 34, o.y ?? -7, -480);
    this.model.rotation.y = 0;
    this.model.rotation.z = -side * 0.12;
    this.subs = [];
    const m = model.userData.mounts;
    for (const t of m.turrets) {
      const tm = spawnModel('turret'); tm.scale.setScalar(0.9);
      tm.position.set(t[0], t[1], t[2]);
      model.add(tm);
      this.subs.push({ obj: tm, r: 2.4, hp: 6 * g.diff.hp, score: 300, kind: 'turret', fireT: rand(1, 3), yaw: tm.getObjectByName('yaw'), pitch: tm.getObjectByName('pitch'), alive: true });
    }
    for (const gp of m.gens) {
      const gm = spawnModel('gen');
      gm.position.set(-side * Math.abs(gp[0]), gp[1], gp[2]);
      model.add(gm);
      this.subs.push({ obj: gm, r: 2.2, hp: 14 * g.diff.hp, score: 500, kind: 'gen', alive: true, spin: gm.getObjectByName('spin') });
    }
    this.explodeSize = 4;
    this.dying = -1;
  }
  parts() { return this.subs; }
  update(dt) {
    this.t += dt;
    this.pos.z += this.g.scroll * this.scrollK * dt;
    if (this.pos.z > -90 && this.pos.z < 0) this.pos.z += 6 * dt; // keep moving even when braking
    if (this.flash > 0) { this.flash = Math.max(0, this.flash - dt * 6); setFlash(this.model, this.flash * 0.4); }
    animateThrusters(this.thrusters, this.g.time, 1.2);
    for (const s of this.subs) {
      if (!s.alive) continue;
      s.flash = Math.max(0, (s.flash || 0) - dt * 6); setFlash(s.obj, s.flash);
      if (s.spin) s.spin.rotation.z += dt * 2;
      if (s.kind === 'turret' && this.dying < 0) {
        const p = this.g.nearestPlayer(this.pos);
        if (p) {
          _v.copy(p.pos); s.obj.worldToLocal(_v);
          s.yaw.rotation.y = Math.atan2(-_v.x, -_v.z);
          s.pitch.rotation.x = clamp(Math.atan2(_v.y - 1.3, Math.hypot(_v.x, _v.z)), -0.3, 1.2);
        }
        s.fireT -= dt;
        s.obj.getWorldPosition(_v2);
        if (s.fireT <= 0 && _v2.z < -20 && _v2.z > -250) {
          s.fireT = rand(1.6, 2.8) / this.g.diff.fire;
          _v2.y += 1.5;
          this.fireAt(_v2, 60, 'orb');
        }
      }
    }
    if (this.dying >= 0) {
      this.dying += dt;
      if (Math.random() < dt * 14) {
        _v.set(rand(-5, 5), rand(-3, 5), rand(-30, 30)); this.model.localToWorld(_v);
        this.g.fx.explosion(_v, rand(1.2, 2.5), { scroll: 0.35, debris: 2 });
        this.g.audio.play('explode', { size: 1.5, vol: 0.7 });
      }
      this.model.rotation.z -= this.side * dt * 0.15;
      this.pos.y -= dt * 3 * this.dying;
      if (this.dying > 3) { this.g.fx.explosion(this.pos, 5, { scroll: 0.35, debris: 14 }); this.g.audio.play('bigExplode'); this.g.shake(0.8); this.remove(); }
    }
    if (this.pos.z > 90) this.remove();
  }
  hit(dmg, point, part) {
    if (!part || !part.alive || this.dying >= 0) return false;
    part.hp -= dmg; part.flash = 1;
    if (part.hp <= 0) {
      part.alive = false;
      part.obj.getWorldPosition(_v);
      this.g.fx.explosion(_v, 1.8, { scroll: 0.35 });
      this.g.audio.play('explode', { size: 1.5 });
      part.obj.visible = false;
      this.g.addScore(part.score, _v);
      if (part.kind === 'gen' && this.subs.filter((s) => s.kind === 'gen' && s.alive).length === 0) {
        this.dying = 0;
        this.g.onEnemyKilled(this);
        this.g.radio('PIP', 'Shield generators down — she\'s breaking apart!');
      }
      if (Math.random() < 0.3) this.g.spawnPowerUp(_v, pick(['shield', 'laser', 'bomb']));
      return true;
    }
    return false;
  }
}

// ===================== BOSSES =====================
class Boss extends Enemy {
  constructor(g, model, o) {
    super(g, model, { radius: 0, hp: 1, noScale: true, score: o.score ?? 10000, lockable: false });
    this.name = o.name; this.partsList = []; this.phase = 0; this.phases = o.phases ?? 3;
    this.bodyR = o.bodyR ?? 6; this.holdZ = o.holdZ ?? -80;
    this.pos.set(0, 30, -460);
    this.state = 'enter'; this.dying = -1;
    this.atk = 0; this.explodeSize = 5;
    this.base = new THREE.Vector3(0, 2, this.holdZ);
    this.isBoss = true;
  }
  addPart(obj, phase, hp, r, name) {
    const p = { obj, phase, hp: hp * this.g.diff.hp, maxHp: hp * this.g.diff.hp, r, name, alive: true, flash: 0, armored: false };
    this.partsList.push(p); return p;
  }
  parts() { return this.partsList.filter((p) => p.alive); }
  totalHp() {
    let a = 0, m = 0;
    for (const p of this.partsList) { m += p.maxHp; a += Math.max(0, p.alive ? p.hp : 0); }
    return a / m;
  }
  update(dt) {
    this.t += dt;
    this.thrusters.length && animateThrusters(this.thrusters, this.g.time, 1);
    let fl = 0;
    for (const p of this.partsList) {
      if (p.flash > 0) { p.flash = Math.max(0, p.flash - dt * 6); fl = Math.max(fl, p.flash); }
      p.armored = p.phase !== this.phase;
    }
    setFlash(this.model, fl * 0.5);
    if (this.state === 'enter') {
      this.pos.lerp(this.base, 1 - Math.exp(-1.2 * dt));
      if (this.pos.distanceTo(this.base) < 3) { this.state = 'fight'; this.t = 0; }
    } else if (this.state === 'fight') {
      this.fight(dt);
    } else if (this.state === 'dying') {
      this.dying += dt;
      if (Math.random() < dt * 18) {
        _v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(this.bodyR * 1.4).add(this.pos);
        this.g.fx.explosion(_v, rand(1.2, 2.6), { scroll: 0.1, debris: 2 });
        this.g.audio.play('explode', { size: 1.4, vol: 0.8 });
        this.g.shake(0.25);
      }
      this.model.rotation.z += dt * 0.4; this.pos.y -= dt * this.dying * 2;
      if (this.dying > 3.2) {
        this.g.fx.explosion(this.pos, 7, { scroll: 0.1, debris: 20 });
        this.g.fx.ring(this.pos, 0xffffff, 60, 1.2, 0.1, false);
        this.g.audio.play('bigExplode'); this.g.shake(1.2);
        this.remove();
        this.g.onBossDefeated(this);
      }
    }
  }
  hit(dmg, point, part) {
    if (this.state !== 'fight' || !part || !part.alive) return false;
    if (part.armored) { this.g.fx.sparks(point, 0xa0c8ff, 6, 25, 0.1); this.g.audio.play('ping'); return false; }
    part.hp -= dmg; part.flash = 1;
    if (part.hp <= 0) {
      part.alive = false;
      part.obj.getWorldPosition(_v);
      this.g.fx.explosion(_v, 2.4, { scroll: 0.1, debris: 8 });
      this.g.audio.play('explode', { size: 2 });
      this.g.shake(0.5);
      this.g.addScore(1000, _v);
      this.onPartDestroyed(part);
      if (!this.partsList.some((p) => p.alive && p.phase === this.phase)) {
        this.phase++;
        if (this.phase >= this.phases) {
          this.state = 'dying'; this.dying = 0;
          this.g.clearEnemyShots();
          this.g.beams.length = 0;
        } else this.onPhase(this.phase);
      }
      return true;
    }
    return false;
  }
  onPartDestroyed(p) { p.obj.visible = false; }
  onPhase() {}
  fight() {}
  // patterns
  ring(from, n, speed, kind = 'orb', off = 0) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + off;
      _v.set(Math.cos(a) * 0.55, Math.sin(a) * 0.55, 1).normalize();
      this.g.shoot(from, _v, speed, kind);
    }
  }
  fan(from, n, spreadRad, speed, kind = 'orb') {
    const p = this.g.nearestPlayer(from);
    if (!p) return;
    const base = _v2.subVectors(p.pos, from).normalize().clone();
    for (let i = 0; i < n; i++) {
      const a = (i / Math.max(1, n - 1) - 0.5) * spreadRad;
      _v.copy(base).applyAxisAngle(UP, a);
      this.g.shoot(from, _v, speed, kind);
    }
  }
}

// Boss models are authored facing -Z like everything else; bosses face the player (+Z).
function wrapBoss(g) {
  const o = new THREE.Group();
  optimizeModel(g);
  g.rotation.y = Math.PI;
  o.add(g); o.userData = g.userData;
  return o;
}
function scaleUV(geo, k) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k, uv.getY(i) * k);
  return geo;
}

// ---- Stage 1 boss: Quarry Maw (mining rig) ----
function buildMaw() {
  const g = new THREE.Group();
  const hull = hullMat('boss1', { base: '#6e665c', accent: '#d8a020', dark: '#1a1612', seed: 61, text: 'QM-1', metal: 0.6, rough: 0.5, grime: 0.9 });
  const trim = stdMat('eTrim', 0x1a1820, 0.8, 0.3);
  const core = mesh(new THREE.SphereGeometry(6, 40, 28), hull); g.add(core);
  // armour plates
  for (let i = 0; i < 8; i++) {
    const pg = new THREE.SphereGeometry(6.6, 16, 10, (i / 8) * Math.PI * 2 + 0.06, Math.PI * 2 / 8 - 0.12, 0.35, 2.4);
    const pl = mesh(pg, trim); g.add(pl);
  }
  // maw ring + teeth
  const maw = new THREE.Group(); maw.position.z = -5.5; g.add(maw);
  maw.add(mesh(new THREE.TorusGeometry(4.4, 1.0, 16, 48), hull));
  for (let i = 0; i < 20; i++) {
    const a = i / 20 * Math.PI * 2;
    const tooth = mesh(new THREE.ConeGeometry(0.45, 1.8, 6), stdMat('tooth', 0xc8c0b0, 0.9, 0.25));
    tooth.position.set(Math.cos(a) * 3.6, Math.sin(a) * 3.6, -0.4);
    tooth.rotation.z = a + Math.PI / 2; maw.add(tooth);
  }
  maw.name = 'maw';
  const eye = new THREE.Mesh(new THREE.SphereGeometry(2.2, 24, 16), glowMat(0xff3010, 3));
  eye.position.z = -4.2; eye.name = 'eye'; g.add(eye);
  const shutter = new THREE.Group(); shutter.position.z = -5.2; shutter.name = 'shutter';
  for (let i = 0; i < 4; i++) {
    const s = mesh(new THREE.CircleGeometry(3.2, 12, (i / 4) * Math.PI * 2, Math.PI / 2), trim);
    s.material = stdMat('shutterMat', 0x3a3530, 0.85, 0.35, { side: THREE.DoubleSide });
    shutter.add(s);
  }
  g.add(shutter);
  // drill arms
  const drills = [];
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const arm = new THREE.Group();
    const a = new THREE.Vector3(sx * 5, sy * 4, 0), b = new THREE.Vector3(sx * 10, sy * 7, -4);
    const curve = new THREE.LineCurve3(a, b);
    arm.add(mesh(new THREE.TubeGeometry(curve, 2, 0.9, 10), trim));
    const joint = mesh(new THREE.SphereGeometry(1.4, 16, 12), hull); joint.position.copy(b); arm.add(joint);
    const drill = new THREE.Group(); drill.position.copy(b);
    const prof = [];
    for (let i = 0; i <= 12; i++) { const y = -i * 0.5; prof.push([Math.max(0.05, 1.6 * (1 - i / 12)) + (i % 2 ? 0.25 : 0), y]); }
    const dg = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, -y)), 10);
    dg.rotateX(-Math.PI / 2);
    const dm = mesh(dg, stdMat('drill', 0xb8b0a0, 0.95, 0.2));
    drill.add(dm);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 8), glowMat(0xffa020, 4)); tip.position.z = -6; drill.add(tip);
    drill.name = 'drill';
    arm.add(drill);
    g.add(arm);
    drills.push({ arm, drill });
  }
  // side cannons
  const cannons = [];
  for (const s of [1, -1]) {
    const c = new THREE.Group(); c.position.set(s * 7.4, 0, -1);
    c.add(mesh(new RoundedBoxGeometry(2.4, 2.4, 4, 2, 0.4), hull));
    const barrel = mesh(new THREE.CylinderGeometry(0.5, 0.6, 3, 12).rotateX(Math.PI / 2), trim); barrel.position.z = -3; c.add(barrel);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.4, 12), glowMat(0xff5020, 4)); glow.position.z = -4.55; glow.rotation.y = Math.PI; c.add(glow);
    g.add(c); cannons.push(c);
  }
  for (const s of [1, -1]) {
    const th = thruster(0xffa040, 1.2, 5); th.position.set(s * 3, 0, 6.2); g.add(th);
  }
  g.userData.parts = { drills, cannons };
  return wrapBoss(g);
}
export class QuarryMaw extends Boss {
  constructor(g) {
    const model = buildMaw();
    const parts = model.userData.parts; model.userData.parts = null;
    super(g, instantiateLite(model), { name: 'QUARRY MAW', bodyR: 7, holdZ: -66, score: 15000 });
    this.drills = parts.drills; this.cannons = parts.cannons;
    for (const d of this.drills) this.addPart(d.drill, 0, 22, 2.2, 'drill');
    for (const c of this.cannons) this.addPart(c, 1, 40, 2.4, 'cannon');
    this.eye = this.model.getObjectByName('eye'); this.shutter = this.model.getObjectByName('shutter'); this.maw = this.model.getObjectByName('maw');
    this.addPart(this.eye, 2, 80, 2.6, 'eye');
    this.lunge = 0;
  }
  onPartDestroyed(p) {
    if (p.name === 'drill') { const d = this.drills.find((d) => d.drill === p.obj); if (d) d.arm.visible = false; }
    else if (p.name === 'eye') { p.obj.visible = false; }
    else p.obj.visible = false;
  }
  onPhase(ph) {
    if (ph === 1) this.g.radio('VEGA', 'Drills are down! Hit those side cannons!');
    if (ph === 2) this.g.radio('PIP', 'The maw is opening — that core is exposed!');
  }
  fight(dt) {
    const t = this.t;
    this.base.set(Math.sin(t * 0.5) * 8, Math.sin(t * 0.8) * 3 + 1, this.holdZ);
    if (this.lunge > 0) {
      this.lunge -= dt;
      const k = Math.sin((1 - this.lunge / 2.2) * Math.PI);
      this.base.z = this.holdZ + k * 45;
    }
    this.pos.lerp(this.base, 1 - Math.exp(-3 * dt));
    this.maw.rotation.z += dt * (1 + this.phase);
    for (const d of this.drills) d.drill.rotation.z += dt * 12;
    if (this.phase === 2) { this.shutter.scale.setScalar(Math.max(0.01, this.shutter.scale.x - dt)); }
    this.model.rotation.y = Math.sin(t * 0.7) * 0.15;
    this.atk -= dt;
    if (this.atk > 0) return;
    const f = this.g.diff.fire;
    if (this.phase === 0) {
      const alive = this.partsList.filter((p) => p.alive && p.name === 'drill');
      for (const p of alive) { p.obj.getWorldPosition(_v); _v.z += 6; this.fireAt(_v.clone(), 70, 'orb', 0.04); }
      this.atk = 1.4 / f;
      if (Math.random() < 0.18 && this.lunge <= 0) { this.lunge = 2.2; this.g.radio('ROOK', 'It\'s charging! Get clear!'); }
    } else if (this.phase === 1) {
      for (const c of this.cannons) if (c.visible) { c.getWorldPosition(_v); _v.z += 4.6; this.fan(_v.clone(), 5, 0.5, 65); }
      if (Math.random() < 0.5) { _v.copy(this.pos); _v.z += 6; this.ring(_v.clone(), 12, 45, 'orb', t); }
      this.atk = 1.8 / f;
    } else {
      _v.copy(this.pos); _v.z += 6;
      const r = Math.random();
      if (r < 0.4) this.ring(_v.clone(), 16, 50, 'orb', t * 2);
      else if (r < 0.7) this.g.addBeam({ from: () => this.eye.getWorldPosition(new THREE.Vector3()), sweep: [-0.5, 0.5], tilt: rand(-0.25, 0.25), warn: 0.9, dur: 2.2 });
      else this.fan(_v.clone(), 7, 0.7, 70);
      this.atk = 1.6 / f;
    }
  }
}

// Clone helper for bosses that must keep direct references: we build fresh, so just give flash mats.
function instantiateLite(model) {
  const mats = new Map();
  model.traverse((o) => {
    if (o.isMesh && o.material && o.material.userData && o.material.userData.hull) {
      if (!mats.has(o.material)) { const m = o.material.clone(); m.userData = { hull: true }; mats.set(o.material, m); }
      o.material = mats.get(o.material);
    }
  });
  model.userData.flashMats = [...mats.values()];
  return model;
}

// ---- Stage 2 boss: Sirocco gunship ----
function buildSirocco() {
  const g = new THREE.Group();
  const hull = hullMat('boss2', { base: '#5a5048', accent: '#e04818', dark: '#18120e', seed: 71, text: 'SIROCCO', metal: 0.6, rough: 0.45 });
  const trim = stdMat('eTrim', 0x1a1820, 0.8, 0.3);
  const wing = mesh(scaleUV(wingGeo([[0, 6], [16, -4], [17, -7], [8, -6], [0, -9], [-8, -6], [-17, -7], [-16, -4]], 1.0, 0.3), 0.08), hull);
  g.add(wing);
  const fus = mesh(lathe([[0, 9], [1.2, 7.5], [2.6, 3], [3, -3], [2.4, -7], [0, -7.5]], 24), hull);
  fus.scale.set(1, 0.7, 1); g.add(fus);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(0xff6020, 1.5));
  canopy.scale.set(1, 0.6, 2); canopy.position.set(0, 1.4, -5); g.add(canopy);
  for (const s of [1, -1]) {
    const fin = mesh(finGeo([[0, 0], [4, 0], [5, 4], [3, 4]], 0.3), hull);
    fin.position.set(s * 12, 0.4, 2); fin.rotation.z = -s * 0.2; g.add(fin);
    for (const x of [3.5, 6.5]) {
      const th = thruster(0xff7030, 0.9, 5); th.position.set(s * x, 0, 4); g.add(th);
      const n = mesh(new THREE.CylinderGeometry(0.9, 1.1, 2, 14, 1, true).rotateX(Math.PI / 2), trim); n.position.set(s * x, 0, 3.2); g.add(n);
    }
  }
  const pods = [];
  for (const s of [1, -1]) {
    const pod = new THREE.Group(); pod.position.set(s * 10, -1.6, -2);
    pod.add(mesh(lathe([[0, 3], [0.9, 2.2], [1.2, 0], [1.0, -2.5], [0, -2.6]], 16), trim));
    for (const o of [-0.45, 0.45]) {
      const b = mesh(new THREE.CylinderGeometry(0.22, 0.22, 3, 8).rotateX(Math.PI / 2), hull); b.position.set(o, -0.2, -4); pod.add(b);
    }
    const gl = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), glowMat(0xffb020, 4)); gl.position.set(0, 0, -2.6); pod.add(gl);
    g.add(pod); pods.push(pod);
  }
  // tail stinger: segmented arc above the back
  const stinger = new THREE.Group();
  const pts = [];
  for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI * 0.9; pts.push(new THREE.Vector3(0, Math.sin(a) * 7 + 1, 5 - Math.cos(a) * 1 - i * 0.6 - (i > 3 ? (i - 3) * 2.4 : 0))); }
  const curve = new THREE.CatmullRomCurve3(pts);
  for (let i = 0; i < 9; i++) {
    const p = curve.getPoint(i / 8);
    const seg = mesh(new THREE.SphereGeometry(1.0 - i * 0.05, 12, 10), i % 2 ? trim : hull); seg.position.copy(p); stinger.add(seg);
  }
  const tipPos = curve.getPoint(1);
  const tip = new THREE.Group(); tip.position.copy(tipPos);
  tip.add(mesh(new THREE.ConeGeometry(0.7, 2.6, 10).rotateX(-Math.PI / 2), trim));
  const tg = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), glowMat(0xff2040, 4)); tg.position.z = -1.4; tip.add(tg);
  tip.name = 'stingerTip';
  stinger.add(tip);
  g.add(stinger);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6, 2), glowMat(0x40c0ff, 3));
  core.position.set(0, 1.8, 0.5); core.name = 'core'; g.add(core);
  const cage = mesh(new THREE.TorusGeometry(1.9, 0.25, 8, 20).rotateX(Math.PI / 2), trim); cage.position.copy(core.position); g.add(cage);
  g.userData.parts = { pods, stinger, tip };
  return wrapBoss(g);
}
export class Sirocco extends Boss {
  constructor(g) {
    const model = buildSirocco();
    const P = model.userData.parts; model.userData.parts = null;
    super(g, instantiateLite(model), { name: 'SIROCCO GUNSHIP', bodyR: 8, holdZ: -64, score: 20000 });
    this.pods = P.pods; this.stinger = P.stinger; this.tip = P.tip;
    for (const p of this.pods) this.addPart(p, 0, 34, 2.6, 'pod');
    this.addPart(this.tip, 1, 60, 2.2, 'stinger');
    this.core = this.model.getObjectByName('core');
    this.addPart(this.core, 2, 90, 2.4, 'core');
  }
  onPartDestroyed(p) {
    if (p.name === 'stinger') this.stinger.visible = false; else p.obj.visible = false;
  }
  onPhase(ph) {
    if (ph === 1) this.g.radio('ROOK', 'Gun pods gone. Watch that tail — it\'s a beam cannon!');
    if (ph === 2) this.g.radio('VEGA', 'Reactor\'s exposed on top. Light it up!');
  }
  fight(dt) {
    const t = this.t;
    this.base.set(Math.sin(t * 0.45) * 12, Math.sin(t * 0.9) * 3 + 2, this.holdZ + Math.sin(t * 0.3) * 15);
    this.pos.lerp(this.base, 1 - Math.exp(-2 * dt));
    this.model.rotation.z = -Math.cos(t * 0.45) * 0.3;
    this.model.rotation.x = 0.15;
    this.core.rotation.y += dt * 2;
    this.atk -= dt;
    if (this.atk > 0) return;
    const f = this.g.diff.fire;
    if (this.phase === 0) {
      for (const p of this.pods) if (p.visible) { p.getWorldPosition(_v); _v.z += 4; this.fireAt(_v.clone(), 80, 'needle'); this.fireAt(_v.clone(), 80, 'needle', 0.06); }
      if (Math.random() < 0.3) for (const s of [-1, 1]) { _v.set(s * 6, -1, -2); this.model.localToWorld(_v); this.g.addEnemy(new Missile(this.g, _v.clone(), new THREE.Vector3(s * 12, 6, 15))); }
      this.atk = 0.9 / f;
    } else if (this.phase === 1) {
      if (Math.random() < 0.55) this.g.addBeam({ from: () => this.tip.getWorldPosition(new THREE.Vector3()), sweep: Math.random() < 0.5 ? [-0.6, 0.6] : [0.6, -0.6], tilt: rand(-0.3, 0.1), warn: 0.9, dur: 2.0 });
      else { this.tip.getWorldPosition(_v); this.fan(_v.clone(), 7, 0.8, 60); }
      this.atk = 2.0 / f;
    } else {
      this.core.getWorldPosition(_v);
      this.ring(_v.clone(), 14, 50, 'orb', t);
      if (Math.random() < 0.4) for (const s of [-1, 1]) { _v.set(s * 6, -1, -2); this.model.localToWorld(_v); this.g.addEnemy(new Missile(this.g, _v.clone(), new THREE.Vector3(s * 12, 6, 15))); }
      this.atk = 1.3 / f;
    }
  }
}

// ---- Stage 3 boss: Bastion Core (reactor) ----
function buildBastion() {
  const g = new THREE.Group();
  const hull = hullMat('boss3', { base: '#4c5560', accent: '#30c0ff', dark: '#0e1218', seed: 81, text: 'BASTION', metal: 0.75, rough: 0.35 });
  const trim = stdMat('eTrim', 0x1a1820, 0.8, 0.3);
  const core = new THREE.Mesh(new THREE.SphereGeometry(3.6, 32, 20), glowMat(0xff3a60, 2.4)); core.name = 'core'; g.add(core);
  const cage = new THREE.Group();
  for (let i = 0; i < 6; i++) { const r = mesh(new THREE.TorusGeometry(4.4, 0.18, 8, 40), trim); r.rotation.y = i / 6 * Math.PI; cage.add(r); }
  cage.name = 'cage'; g.add(cage);
  const inner = new THREE.Group(); inner.name = 'inner';
  inner.add(mesh(new THREE.TorusGeometry(8, 0.8, 16, 64), hull));
  const pylons = [];
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    const py = new THREE.Group(); py.position.set(Math.cos(a) * 8, Math.sin(a) * 8, -0.5);
    py.add(mesh(new RoundedBoxGeometry(2.2, 2.2, 3, 2, 0.4), trim));
    const em = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.5, 12).rotateX(Math.PI / 2), glowMat(0xffd040, 4)); em.position.z = -1.6; py.add(em);
    inner.add(py); pylons.push(py);
  }
  g.add(inner);
  const outer = new THREE.Group(); outer.name = 'outer';
  outer.add(mesh(new THREE.TorusGeometry(13, 1.0, 16, 80), hull));
  const lightsRing = new THREE.Mesh(new THREE.TorusGeometry(13, 0.25, 6, 80), glowMat(0x30c0ff, 3)); lightsRing.position.z = -0.9; outer.add(lightsRing);
  const emitters = [];
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    const e = new THREE.Group(); e.position.set(Math.cos(a) * 13, Math.sin(a) * 13, -0.8);
    e.add(mesh(new THREE.SphereGeometry(1.6, 16, 12), hull));
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.8, 12, 10), glowMat(0x40e0ff, 4)); lens.position.z = -1.1; e.add(lens);
    outer.add(e); emitters.push(e);
  }
  g.add(outer);
  // frame struts back to the station
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2;
    const s = mesh(new THREE.BoxGeometry(1.4, 1.4, 30), trim); s.position.set(Math.cos(a) * 15, Math.sin(a) * 15, 15); g.add(s);
  }
  g.userData.parts = { pylons, emitters };
  return wrapBoss(g);
}
export class BastionCore extends Boss {
  constructor(g) {
    const model = buildBastion();
    const P = model.userData.parts; model.userData.parts = null;
    super(g, instantiateLite(model), { name: 'BASTION CORE', bodyR: 6, holdZ: -78, score: 30000 });
    this.inner = this.model.getObjectByName('inner'); this.outer = this.model.getObjectByName('outer');
    this.core = this.model.getObjectByName('core'); this.cage = this.model.getObjectByName('cage');
    for (const e of P.emitters) this.addPart(e, 0, 18, 2.0, 'emitter');
    for (const p of P.pylons) this.addPart(p, 1, 34, 2.0, 'pylon');
    this.addPart(this.core, 2, 120, 4, 'core');
    this.base.set(0, 0.5, this.holdZ);
    this.pos.set(0, 0, -480);
  }
  onPhase(ph) {
    if (ph === 1) this.g.radio('PIP', 'Outer ring offline! Now the shield pylons!');
    if (ph === 2) { this.g.radio('VEGA', 'The core is naked. Everything you\'ve got — NOW!'); this.cage.visible = false; }
  }
  fight(dt) {
    const t = this.t;
    this.base.set(Math.sin(t * 0.3) * 4, Math.sin(t * 0.5) * 2, this.holdZ);
    this.pos.lerp(this.base, 1 - Math.exp(-2 * dt));
    this.outer.rotation.z += dt * (0.35 + this.phase * 0.1);
    this.inner.rotation.z -= dt * 0.6;
    this.cage.rotation.y += dt; this.cage.rotation.x += dt * 0.4;
    const pulse = 2 + Math.sin(t * 6) * 0.6;
    this.core.material.color.setRGB(1 * pulse, 0.23 * pulse, 0.38 * pulse);
    this.atk -= dt;
    if (this.atk > 0) return;
    const f = this.g.diff.fire;
    if (this.phase === 0) {
      for (const p of this.partsList) if (p.alive && p.name === 'emitter') { p.obj.getWorldPosition(_v); _v.z += 1.5; this.fireAt(_v.clone(), 70, 'needle'); }
      if (Math.random() < 0.35) { _v.copy(this.pos); _v.z += 4; this.ring(_v.clone(), 18, 40, 'orb', t); }
      this.atk = 1.2 / f;
    } else if (this.phase === 1) {
      const alive = this.partsList.filter((p) => p.alive && p.name === 'pylon');
      if (Math.random() < 0.5 && alive.length) {
        const p = pick(alive);
        this.g.addBeam({ from: () => p.obj.getWorldPosition(new THREE.Vector3()), sweep: Math.random() < 0.5 ? [-0.5, 0.5] : [0.5, -0.5], tilt: rand(-0.3, 0.3), warn: 0.8, dur: 1.8 });
      } else for (const p of alive) { p.obj.getWorldPosition(_v); this.fan(_v.clone(), 5, 0.6, 60); }
      this.atk = 1.7 / f;
    } else {
      _v.copy(this.pos); _v.z += 4;
      this.ring(_v.clone(), 20, 45, 'orb', t * 1.7);
      if (Math.random() < 0.4) this.g.addBeam({ from: () => this.core.getWorldPosition(new THREE.Vector3()), sweep: [-0.7, 0.7], tilt: rand(-0.3, 0.3), warn: 0.8, dur: 2.2 });
      if (Math.random() < 0.3) for (let i = 0; i < 3; i++) this.g.addEnemy(new Missile(this.g, _v.clone(), new THREE.Vector3(rand(-20, 20), rand(-20, 20), 10)));
      this.atk = 1.4 / f;
    }
  }
}

export const BOSSES = { space: QuarryMaw, canyon: Sirocco, station: BastionCore };
