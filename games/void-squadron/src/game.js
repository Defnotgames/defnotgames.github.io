// Core gameplay: ships, weapons, projectiles, collisions, scoring, stage flow.
import * as THREE from 'three';
import { buildPlayerShip, collectThrusters, animateThrusters, glowMat, glowSprite, buildPowerUp } from './models.js';
import { reticleTexture, glowTexture } from './textures.js';
import { BOSSES } from './enemies.js';
import { STAGES, endlessWave, BIOME_ORDER, BIOME_NAMES } from './stages.js';
import { clamp, lerp, damp, rand, pick } from './util.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q = new THREE.Quaternion();
const FWD = new THREE.Vector3(0, 0, -1), YAX = new THREE.Vector3(0, 1, 0);
const BASE_SPEED = 72;
const CHARGE_COL = new THREE.Color(0xff5030);
const DIFF = {
  easy: { fire: 0.65, dmg: 0.6, hp: 0.8, speed: 0.85, lives: 4 },
  normal: { fire: 1, dmg: 1, hp: 1, speed: 1, lives: 3 },
  hard: { fire: 1.4, dmg: 1.35, hp: 1.3, speed: 1.15, lives: 2 },
};

function segSphere(a, b, c, r) {
  // distance from sphere centre c to segment ab < r ?
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const acx = c.x - a.x, acy = c.y - a.y, acz = c.z - a.z;
  const ab2 = abx * abx + aby * aby + abz * abz;
  let t = ab2 > 0 ? (acx * abx + acy * aby + acz * abz) / ab2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = a.x + abx * t - c.x, dy = a.y + aby * t - c.y, dz = a.z + abz * t - c.z;
  return dx * dx + dy * dy + dz * dz < r * r ? t : -1;
}

class Ship {
  constructor(g, idx, control) {
    this.g = g; this.idx = idx; this.control = control;
    this.model = buildPlayerShip(idx);
    this.model.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.thrusters = collectThrusters(this.model);
    g.root.add(this.model);
    this.pos = new THREE.Vector3(idx === 0 ? (g.players2 ? -5 : 0) : 5, -1, 0);
    this.vel = new THREE.Vector3();
    this.bank = 0; this.pitch = 0; this.yaw = 0;
    this.rollT = 0; this.rollDir = 1; this.rollCd = 0; this.rollAngle = 0;
    this.shield = 100; this.alive = true; this.respawnT = 0; this.invuln = 2;
    this.laserLevel = 0; this.laserCd = 0; this.holdT = 0; this.charge = 0; this.lock = null; this.lockPart = null;
    this.boost = 1; this.boostLock = false; this.speedMul = 1;
    this.bombs = 3; this.scrapeCd = 0; this.beamCd = 0; this.autoT = 0;
    this.lowWarned = false;
    this.aim = new THREE.Vector3(0, 0, -1);
    const col = idx === 0 ? 0x60ff90 : 0xffb040;
    const mk = (tex, s) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(col).multiplyScalar(1.6), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0.9 }));
      sp.scale.setScalar(s); sp.renderOrder = 20; g.root.add(sp); return sp;
    };
    this.retNear = mk(reticleTexture('box'), 2.4);
    this.retFar = mk(reticleTexture('box'), 3.6);
    this.color = col;
    // shield bubble for roll / invuln
    this.bubble = new THREE.Mesh(new THREE.SphereGeometry(3, 32, 20), new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(idx ? 0xffb060 : 0x60c0ff).multiplyScalar(2) }, opacity: { value: 0 }, uTime: { value: 0 } },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float opacity; uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main(){ float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); float hex = 0.75 + 0.25*sin(vP.x*6.0+uTime*8.0)*sin(vP.y*6.0-uTime*5.0);
          gl_FragColor = vec4(uColor * rim * hex * opacity, rim * opacity); }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    this.bubble.scale.set(1.3, 0.6, 1);
    g.root.add(this.bubble);
  }
  get rolling() { return this.rollT > 0; }
  remove() { for (const o of [this.model, this.retNear, this.retFar, this.bubble]) this.g.root.remove(o); }
}

export class Game {
  constructor(app) {
    this.app = app;
    this.scene = app.scene; this.camera = app.camera; this.world = app.world; this.fx = app.fx; this.audio = app.audio; this.hud = app.hud; this.input = app.input;
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.enemies = []; this.shots = []; this.eshots = []; this.powerups = []; this.beams = []; this.timers = [];
    this.players = [];
    this.time = 0; this.scroll = BASE_SPEED;
    this.trauma = 0;
    this.running = false;
    this._initPools();
  }

  _initPools() {
    this.laserGeo = new THREE.CylinderGeometry(0.1, 0.1, 5, 6).rotateX(Math.PI / 2);
    this.laserMats = [glowMat(0x50ff70, 5), glowMat(0x40a0ff, 6), glowMat(0xffc040, 5)];
    this.eshotGeo = new THREE.SphereGeometry(0.42, 10, 8);
    this.needleGeo = new THREE.CylinderGeometry(0.14, 0.14, 2.2, 6).rotateX(Math.PI / 2);
    this.eshotMat = glowMat(0xff6a30, 4);
    this.needleMat = glowMat(0xff40c0, 4);
    this.eshotSpriteMat = new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(0xff3a10).multiplyScalar(2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
    this.needleSpriteMat = new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(0xff20a0).multiplyScalar(2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
    this.beamGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
    this.puTemplates = {};
  }

  // ------------- setup -------------
  start(opts) {
    this.opts = opts;
    this.mode = opts.mode; this.players2 = opts.players === 2;
    this.diff = { ...DIFF[opts.difficulty || 'normal'] };
    this.baseDiff = { ...this.diff };
    this.score = 0; this.hits = 0; this.shotsFired = 0; this.shotsHit = 0;
    this.combo = 0; this.comboT = 0; this.maxCombo = 0;
    this.lives = this.players2 ? this.diff.lives + 2 : this.diff.lives;
    this.stageIdx = 0; this.level = 0; this.sector = 0;
    this.clearAll();
    for (const p of this.players) p.remove();
    this.players = [];
    if (this.players2) { this.players.push(new Ship(this, 0, 'p1')); this.players.push(new Ship(this, 1, 'p2')); }
    else this.players.push(new Ship(this, 0, 'single'));
    this.running = true; this.over = false; this.warpPending = false;
    this.hud.setCoop(this.players2);
    if (this.mode === 'campaign') this.loadStage(0);
    else this.loadSector(0);
  }

  clearAll() {
    for (const e of this.enemies) e.remove();
    this.enemies.length = 0;
    for (const s of this.shots) this.root.remove(s.mesh);
    for (const s of this.eshots) this.root.remove(s.mesh);
    for (const p of this.powerups) this.root.remove(p.mesh);
    for (const b of this.beams) this.root.remove(b.mesh);
    this.shots.length = 0; this.eshots.length = 0; this.powerups.length = 0; this.beams.length = 0; this.timers.length = 0;
    this.boss = null; this.groups = {};
    this.fx.clear();
  }

  _resetStageState() {
    this.clearAll();
    this.hud.reset();
    this.progress = 0; this.scriptIdx = 0; this.bossSpawned = false; this.stageDone = false; this.outro = -1;
    this.stageKills = 0; this.stageShots = 0; this.stageHits = 0; this.stageDamage = 0; this.stageStartScore = this.score;
    for (const p of this.players) {
      p.pos.set(p.idx === 0 ? (this.players2 ? -5 : 0) : 5, -1, 0); p.vel.set(0, 0, 0);
      p.invuln = Math.max(p.invuln, 2);
    }
  }

  loadStage(i) {
    this.stageIdx = i;
    const S = STAGES[i];
    this.stage = S;
    this.world.setBiome(S.biome, 0.3);
    this._resetStageState();
    this.script = S.script; this.bossAt = S.bossAt;
    this.hud.banner(S.name, S.sub, 3.2);
    this.audio.startMusic(S.music);
    this.audio.intensity = 0.4;
  }

  loadSector(n) {
    this.sector = n;
    const biome = BIOME_ORDER[n % 3];
    this.biome = biome;
    this.world.setBiome(biome, 0.4);
    this._resetStageState();
    this.script = null; this.warpPending = false;
    this.hud.whiteFlash();
    this.waveCount = 0; this.waveDist = 300; this.wavesPerSector = 5;
    this.level = n * 2;
    const k = 1 + n * 0.18;
    this.diff.hp = this.baseDiff.hp * k; this.diff.fire = this.baseDiff.fire * (1 + n * 0.12);
    this.hud.banner(`SECTOR ${n + 1}`, `Endless — ${BIOME_NAMES[biome]}`, 3);
    this.audio.startMusic(n % 4);
    if (n > 0) this.radio(pick(['VEGA', 'ROOK', 'PIP']), pick(['Jump complete. More company incoming.', 'New sector. They just keep coming!', 'Score\'s looking good — keep it up!']));
    else this.radio('COMMAND', 'Endless sortie. Survive as long as you can, Squadron.');
  }

  // ------------- API used by enemies/stages -------------
  addEnemy(e) { this.enemies.push(e); if (e.group) { const gr = this.groups[e.group] || (this.groups[e.group] = { n: 0, killed: 0 }); gr.n++; } return e; }
  schedule(delay, fn) { this.timers.push({ t: delay, fn }); }
  radio(who, text) { this.hud.radio(who, text); this.audio.play('radio'); }
  shake(a) { this.trauma = Math.min(1, this.trauma + a); }
  nearestPlayer(p) {
    let best = null, bd = 1e9;
    for (const s of this.players) {
      if (!s.alive) continue;
      const d = s.pos.distanceToSquared(p);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
  shoot(from, dir, speed, kind = 'orb') {
    if (this.eshots.length > 260) return;
    const needle = kind === 'needle';
    const g = new THREE.Group();
    const core = new THREE.Mesh(needle ? this.needleGeo : this.eshotGeo, needle ? this.needleMat : this.eshotMat);
    g.add(core);
    const sp = new THREE.Sprite(needle ? this.needleSpriteMat : this.eshotSpriteMat); sp.scale.setScalar(needle ? 2.4 : 2.8); g.add(sp);
    g.position.copy(from);
    if (needle) g.quaternion.setFromUnitVectors(FWD, _v3.copy(dir).negate());
    this.root.add(g);
    const sp2 = speed * this.diff.speed;
    this.eshots.push({ mesh: g, pos: g.position, vel: dir.clone().multiplyScalar(sp2), r: needle ? 0.45 : 0.6, life: 6, dmg: needle ? 7 : 9 });
    this.audio.play('enemyShot', { vol: 0.5 });
  }
  clearEnemyShots(fx = true) {
    for (const s of this.eshots) { if (fx) this.fx.sparks(s.pos, 0xffa060, 3, 10, 0.3); this.root.remove(s.mesh); }
    this.eshots.length = 0;
  }
  addBeam(o) {
    const g = new THREE.Group();
    const warnMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.2, 0.2), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3, 3), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const outerMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.4, 0.5), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const warn = new THREE.Mesh(this.beamGeo, warnMat); warn.scale.set(0.12, 300, 0.12);
    const core = new THREE.Mesh(this.beamGeo, coreMat); core.scale.set(0.5, 300, 0.5);
    const outer = new THREE.Mesh(this.beamGeo, outerMat); outer.scale.set(1.6, 300, 1.6);
    g.add(warn, core, outer);
    this.root.add(g);
    this.beams.push({ mesh: g, warn, core, outer, t: 0, ...o, dir: new THREE.Vector3(), origin: new THREE.Vector3() });
    this.audio.play('charge');
  }
  spawnPowerUp(p, kind) {
    if (!kind) {
      const low = this.players.some((s) => s.alive && s.shield < 55);
      const r = Math.random();
      kind = low && r < 0.5 ? 'shield' : r < 0.7 ? 'laser' : r < 0.85 ? 'bomb' : 'shield';
      if (kind === 'laser' && this.players.every((s) => s.laserLevel >= 2)) kind = Math.random() < 0.5 ? 'shield' : 'bomb';
    }
    if (!this.puTemplates[kind]) this.puTemplates[kind] = buildPowerUp(kind);
    const m = this.puTemplates[kind].clone();
    m.position.copy(p);
    this.root.add(m);
    this.powerups.push({ mesh: m, kind, t: 0, ring: m.getObjectByName('ring'), core: m.getObjectByName('core') });
  }
  addScore(base, p, label) {
    const mult = this.multiplier();
    const pts = Math.round(base * mult);
    this.score += pts;
    if (p) this.hud.popup(label ? `${label} +${pts}` : `+${pts}`, p, mult > 1 ? '#ffd24a' : '#ffffff');
  }
  multiplier() { return Math.min(8, 1 + Math.floor(this.combo / 4)); }

  onEnemyKilled(e) {
    this.hits++; this.stageKills++;
    this.combo = this.comboT > 0 ? this.combo + 1 : 1;
    this.comboT = 2.6;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.addScore(e.score, e.pos);
    if (this.combo > 0 && this.combo % 12 === 0) this.radio(pick(['VEGA', 'ROOK', 'PIP']), pick([`${this.combo} chain! Outstanding!`, 'Now THAT\'S flying!', 'Keep the chain going!']));
    if (e.group && this.groups[e.group]) {
      const gr = this.groups[e.group]; gr.killed++;
      if (gr.killed === gr.n && gr.n >= 3) {
        this.addScore(400, e.pos, 'SQUADRON DOWN');
        this.spawnPowerUp(e.pos);
      }
    } else if (e.drop === 'auto' && Math.random() < 0.45) this.spawnPowerUp(e.pos);
    if (this._chargeKills !== undefined) this._chargeKills++;
  }
  onBossDefeated(b) {
    this.addScore(b.score, b.pos, 'BOSS');
    this.boss = null;
    this.hud.bossBar(null);
    this.radio('VEGA', pick(['Target destroyed! Great work, Squadron!', 'That\'s a kill! Scratch one monster.', 'Boss down! Let\'s get out of here!']));
    this.audio.play('clear');
    this.audio.intensity = 0.3;
    if (this.mode === 'campaign') { this.outro = 0; }
    else { this.schedule(3.5, () => this.loadSector(this.sector + 1)); this.warpPending = true; }
  }

  damagePlayer(s, dmg, from) {
    if (!s.alive || s.invuln > 0) return;
    const d = dmg * this.diff.dmg;
    s.shield -= d; this.stageDamage += d;
    this.hud.damage(s.idx);
    this.audio.play('damage');
    this.shake(0.45);
    this.fx.sparks(s.pos, 0xffc080, 14, 25, 0);
    this.combo = 0; this.comboT = 0;
    s.invuln = 0.35;
    if (from) { _v.subVectors(s.pos, from).setZ(0).normalize().multiplyScalar(14); s.vel.add(_v); }
    if (s.shield <= 30 && !s.lowWarned && s.shield > 0) { s.lowWarned = true; this.radio('PIP', this.players2 ? `P${s.idx + 1}, your shield's failing! Grab an S!` : 'Your shield\'s failing! Grab a shield power-up!'); }
    if (s.shield <= 0) this.killPlayer(s);
  }
  killPlayer(s) {
    s.alive = false; s.shield = 0; s.model.visible = false; s.retNear.visible = s.retFar.visible = false; s.bubble.visible = false;
    this.fx.explosion(s.pos, 2.2, { scroll: 0.4, color: 0xff9040 });
    this.audio.play('death'); this.shake(1);
    s.laserLevel = 0; s.charge = 0; s.lock = null;
    if (this.lives > 0) { this.lives--; s.respawnT = 2; this.radio(pick(['ROOK', 'VEGA']), pick(['We lost one! Get back in there!', 'Eject, eject! ...Spare fighter launching.', 'Hang in there — reinforcements deploying!'])); }
    else {
      s.respawnT = -1;
      if (this.players.every((p) => !p.alive && p.respawnT < 0)) { this.over = true; this.schedule(2.4, () => this.app.gameOver(false)); }
    }
  }

  // ------------- per-frame -------------
  update(dt) {
    if (!this.running) return;
    this.time += dt;
    // timers
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const t = this.timers[i]; t.t -= dt;
      if (t.t <= 0) { this.timers.splice(i, 1); t.fn(); }
    }
    // speed from boost/brake
    let mul = 0, n = 0;
    for (const s of this.players) if (s.alive) { mul += s.speedMul; n++; }
    const target = BASE_SPEED * (n ? mul / n : 1) * (this.warpPending ? 3 : 1);
    this.scroll = damp(this.scroll, target, 3, dt);
    // stage flow
    this.progress += this.scroll * dt;
    if (this.script) {
      while (this.scriptIdx < this.script.length && this.progress >= this.script[this.scriptIdx][0]) { this.script[this.scriptIdx][1](this); this.scriptIdx++; }
      if (!this.bossSpawned && this.progress >= this.bossAt) this.spawnBoss(this.stage.biome);
    } else if (this.mode === 'endless' && !this.bossSpawned && !this.warpPending) {
      this.waveDist -= this.scroll * dt;
      const active = this.enemies.filter((e) => e.alive && !e.isMissile && e.lockable).length;
      if (this.waveDist <= 0 || (active === 0 && this.waveDist < 520)) {
        if (this.waveCount >= this.wavesPerSector) { if (active === 0) this.spawnBoss(this.biome); }
        else { endlessWave(this, this.biome, this.level + this.waveCount * 0.5); this.waveCount++; this.waveDist = 900; }
      }
    }
    if (this.outro >= 0) {
      this.outro += dt;
      if (this.outro > 3.5 && !this.stageDone) { this.stageDone = true; this.app.stageClear(this.stageResults()); }
    }
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }

    this.updatePlayers(dt);
    this.world.update(dt, this.scroll, this.camera);
    // enemies
    for (const e of this.enemies) if (e.alive) e.update(dt);
    this.enemies = this.enemies.filter((e) => !e.removed);
    this.updateShots(dt);
    this.updateEnemyShots(dt);
    this.updateBeams(dt);
    this.updatePowerUps(dt);
    this.collidePlayers(dt);
    this.fx.update(dt, this.scroll);
    if (this.boss) this.hud.bossBar(this.boss.name, this.boss.totalHp());
    this.audio.intensity = this.boss ? 1 : Math.min(1, 0.3 + this.enemies.length * 0.06);
  }

  spawnBoss(biome) {
    this.bossSpawned = true;
    this.world.hazard = 0; this.world.special = [];
    this.hud.warning();
    this.audio.play('warning');
    this.schedule(2.2, () => {
      const B = BOSSES[biome];
      this.boss = this.addEnemy(new B(this));
      this.hud.bossBar(this.boss.name, 1);
      this.radio('WARLORD', pick(['You will go no further, pilots.', 'Your little squadron ends here.', 'Ha! Insects. Crush them!']));
    });
  }

  stageResults() {
    const acc = this.stageShots ? this.stageHits / this.stageShots : 0;
    const shieldAvg = this.players.reduce((a, s) => a + Math.max(0, s.shield), 0) / this.players.length;
    const bonus = Math.round(this.stageKills * 50 + acc * 5000 + shieldAvg * 30);
    return { stage: this.stageIdx, name: this.stage.name, kills: this.stageKills, accuracy: acc, shield: shieldAvg, bonus, stageScore: this.score - this.stageStartScore };
  }
  applyBonus(b) { this.score += b; }
  nextStage() {
    if (this.stageIdx + 1 < STAGES.length) { this.loadStage(this.stageIdx + 1); return true; }
    return false;
  }

  // ------------- players -------------
  updatePlayers(dt) {
    const B = this.world.bounds;
    const bx = Math.min(B.x, this.app.playX);
    for (const s of this.players) {
      if (!s.alive) {
        if (s.respawnT > 0) {
          s.respawnT -= dt;
          if (s.respawnT <= 0) {
            s.alive = true; s.shield = 100; s.invuln = 3; s.model.visible = true; s.retNear.visible = s.retFar.visible = true; s.bubble.visible = true;
            s.pos.set(this.players2 ? (s.idx ? 5 : -5) : 0, -1, 14); s.vel.set(0, 0, 0); s.lowWarned = false; s.bombs = Math.max(s.bombs, 2);
            if (s.control === 'single' && this.input.touch.active) this.input.reanchor(s.pos.x, s.pos.y);
          }
        }
        continue;
      }
      let st = s.control === 'single' ? this.input.state('single') : this.input.state(s.control);
      if (s.control === 'single' && this.app.isTouch) {
        const t = this.input.touchState();
        st = t;
      }
      // movement
      const maxSp = 26;
      let ax = st.x, ay = st.y;
      if (st.target) {
        ax = clamp((st.target.x - s.pos.x) / 2.5, -1, 1);
        ay = clamp((st.target.y - s.pos.y) / 2.5, -1, 1);
      }
      const k = 1 - Math.exp(-7 * dt);
      s.vel.x += (ax * maxSp - s.vel.x) * k;
      s.vel.y += (ay * maxSp * 0.85 - s.vel.y) * k;
      s.pos.x += s.vel.x * dt; s.pos.y += s.vel.y * dt;
      s.pos.z = damp(s.pos.z, 0, 3, dt);
      if (s.pos.x > bx) { s.pos.x = bx; s.vel.x = Math.min(0, s.vel.x); }
      if (s.pos.x < -bx) { s.pos.x = -bx; s.vel.x = Math.max(0, s.vel.x); }
      if (s.pos.y > B.yMax) { s.pos.y = B.yMax; s.vel.y = Math.min(0, s.vel.y); }
      if (s.pos.y < B.yMin) { s.pos.y = B.yMin; s.vel.y = Math.max(0, s.vel.y); }
      // co-op ships push apart a little
      if (this.players2) {
        const o = this.players[1 - s.idx];
        if (o.alive) {
          _v.subVectors(s.pos, o.pos); _v.z = 0;
          const d = _v.length();
          if (d < 4.5 && d > 0.001) s.pos.addScaledVector(_v.divideScalar(d), (4.5 - d) * 0.5 * Math.min(1, dt * 10));
        }
      }
      // roll
      s.rollCd -= dt;
      if (st.roll && s.rollCd <= 0) {
        s.rollT = 0.55; s.rollCd = 0.75; s.rollDir = ax !== 0 ? -Math.sign(ax) : (Math.random() < 0.5 ? 1 : -1);
        s.vel.x += -s.rollDir * 14;
        this.audio.play('roll');
      }
      if (s.rollT > 0) { s.rollT -= dt; s.rollAngle = s.rollDir * Math.PI * 2 * (1 - Math.pow(Math.max(0, s.rollT) / 0.55, 1.6)); }
      else s.rollAngle = 0;
      // boost / brake
      let want = 1;
      if (st.boost && !s.boostLock && s.boost > 0) { want = 1.75; s.boost -= dt * 0.55; if (!s.boosting) this.audio.play('boost'); s.boosting = true; }
      else if (st.brake && !s.boostLock && s.boost > 0) { want = 0.45; s.boost -= dt * 0.45; if (!s.braking) this.audio.play('brake'); s.braking = true; }
      else { s.boost = Math.min(1, s.boost + dt * 0.22); s.boosting = s.braking = false; }
      if (s.boost <= 0) { s.boost = 0; s.boostLock = true; }
      if (s.boostLock && s.boost >= 0.35) s.boostLock = false;
      if (!(st.boost || st.brake)) { s.boosting = false; s.braking = false; }
      s.speedMul = damp(s.speedMul, want, 4, dt);
      // orientation
      s.bank = damp(s.bank, -s.vel.x / maxSp * 0.75, 8, dt);
      s.pitch = damp(s.pitch, s.vel.y / maxSp * 0.38, 8, dt);
      s.yaw = damp(s.yaw, -s.vel.x / maxSp * 0.16, 8, dt);
      s.model.position.copy(s.pos);
      s.model.rotation.set(s.pitch, s.yaw, s.bank + s.rollAngle, 'YXZ');
      animateThrusters(s.thrusters, this.time, s.boosting ? 1.8 : s.braking ? 0.45 : 1);
      if (s.boosting && Math.random() < 0.6) {
        for (const sx of [-0.66, 0.66]) {
          _v.set(sx, -0.1, 1.9).applyQuaternion(s.model.quaternion).add(s.pos);
          this.fx.emit(_v.x, _v.y, _v.z, 0, 0, 0, 0.35, 0.6, 0.1, 0.8, 1.6, 3, 0.2, 0.2, 0.6, 1, 1);
        }
      }
      // aim
      s.aim.set(s.vel.x / maxSp * 0.2, s.vel.y / maxSp * 0.16 + 0.01, -1).normalize();
      s.retNear.position.copy(s.pos).addScaledVector(s.aim, 22);
      s.retFar.position.copy(s.pos).addScaledVector(s.aim, 48);
      // invuln blink / shield bubble
      s.invuln -= dt;
      const blink = s.invuln > 0.4 ? (Math.floor(this.time * 14) % 2 === 0) : true;
      s.model.visible = blink;
      s.bubble.position.copy(s.pos);
      s.bubble.material.uniforms.opacity.value = s.rolling ? 1.0 : s.invuln > 0.4 ? 0.35 : 0;
      s.bubble.material.uniforms.uTime.value = this.time;
      s.bubble.visible = s.bubble.material.uniforms.opacity.value > 0;
      s.bubble.rotation.z = s.bank + s.rollAngle;
      // weapons
      this.updateWeapons(s, st, dt);
      s.scrapeCd -= dt; s.beamCd -= dt;
    }
  }

  updateWeapons(s, st, dt) {
    s.laserCd -= dt;
    const auto = st.auto;
    if (st.firePressed && !auto) { this.fireLaser(s); s.holdT = 0; }
    if (st.fire) {
      s.holdT += dt;
      if (s.holdT > 0.3) {
        const prev = s.charge;
        s.charge = Math.min(1, (s.holdT - 0.3) / 0.55);
        if (prev < 1 && s.charge >= 1) this.audio.play('charge');
        if (s.charge > 0.25) this.acquireLock(s);
      }
    } else {
      if (s.charge >= 1) this.fireCharged(s);
      s.charge = 0; s.holdT = 0;
      if (s.lock) { s.lock = null; s.lockPart = null; }
    }
    if (auto && !st.fire) {
      s.autoT -= dt;
      if (s.autoT <= 0) { this.fireLaser(s); s.autoT = 0.16; }
    }
    if (st.bomb) this.fireBomb(s);
    // reticle colouring
    const c = s.retFar.material.color;
    if (s.charge >= 1) c.setRGB(3, 0.6, 0.4);
    else if (s.charge > 0) c.set(s.color).lerp(CHARGE_COL, s.charge).multiplyScalar(1.8);
    else c.set(s.color).multiplyScalar(1.6);
    s.retNear.material.color.copy(c);
    s.retFar.material.rotation = s.charge > 0 ? this.time * 4 : 0;
    s.retFar.scale.setScalar(3.6 + (s.charge >= 1 ? Math.sin(this.time * 20) * 0.3 : 0));
  }

  fireLaser(s) {
    if (s.laserCd > 0) return;
    s.laserCd = 0.085;
    const mat = this.laserMats[Math.min(1, s.laserLevel)];
    const dmg = s.laserLevel >= 1 ? 2 : 1;
    for (const m of [[2.48, 0.04, -0.3], [-2.48, 0.04, -0.3]]) {
      _v.set(...m).applyQuaternion(s.model.quaternion).add(s.pos);
      this._spawnLaser(_v, s.aim, mat, dmg, s);
      this.fx.flash(_v, s.laserLevel ? 0x60a0ff : 0x60ff80, 1.6, 0.08, 0);
    }
    if (s.laserLevel >= 2) {
      for (const a of [0.12, -0.12]) {
        _v2.copy(s.aim).applyAxisAngle(YAX, a);
        this._spawnLaser(s.pos, _v2, this.laserMats[2], 1, s);
      }
    }
    this.audio.play(s.laserLevel ? 'laser2' : 'laser', { vol: this.players2 ? 0.7 : 1 });
  }
  _spawnLaser(p, dir, mat, dmg, owner, kind = 'laser') {
    const m = new THREE.Mesh(this.laserGeo, mat);
    m.position.copy(p);
    m.quaternion.setFromUnitVectors(FWD, dir);
    this.root.add(m);
    this.shots.push({ mesh: m, pos: m.position, prev: p.clone(), vel: dir.clone().multiplyScalar(340), dmg, life: 1.1, owner, kind });
    this.shotsFired++; this.stageShots++;
  }
  fireCharged(s) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.7, 14, 10), glowMat(0xff6040, 4));
    g.add(core);
    g.add(glowSprite(0xff5020, 6, 2));
    g.position.copy(s.pos).addScaledVector(s.aim, 3);
    this.root.add(g);
    this.shots.push({ mesh: g, pos: g.position, prev: g.position.clone(), vel: s.aim.clone().multiplyScalar(150), dmg: 10, life: 1.6, owner: s, kind: 'charge', target: s.lock, part: s.lockPart });
    this.audio.play('chargeShot');
    s.lock = null; s.lockPart = null;
    this.shotsFired++; this.stageShots++;
  }
  fireBomb(s) {
    if (s.bombs <= 0) { this.audio.play('ping'); return; }
    if (this.shots.some((q) => q.kind === 'bomb' && q.owner === s)) return;
    s.bombs--;
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 10), glowMat(0xff3050, 4)));
    g.add(glowSprite(0xff2040, 5, 2));
    g.position.copy(s.pos);
    this.root.add(g);
    this.shots.push({ mesh: g, pos: g.position, prev: g.position.clone(), vel: s.aim.clone().multiplyScalar(110), dmg: 0, life: 0.8, owner: s, kind: 'bomb' });
    this.audio.play('roll');
  }
  detonateBomb(sh) {
    const p = sh.pos;
    this.fx.explosion(p, 4, { scroll: 0.2, color: 0xff4060, ringColor: 0xff80a0, debris: 0 });
    this.fx.ring(p, 0xffffff, 80, 1.0, 0.2, false);
    this.fx.ring(p, 0xff4060, 60, 1.2, 0.2, true);
    this.audio.play('bomb'); this.shake(0.9); this.hud.whiteFlash();
    this.clearEnemyShots();
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const parts = e.parts();
      if (parts) {
        for (const pt of parts) { pt.obj.getWorldPosition(_v); if (_v.distanceTo(p) < 70 && pt.alive) e.hit(e.isBoss ? 12 : 20, _v, pt); }
      } else if (e.pos.distanceTo(p) < 55) e.hit(20, e.pos);
    }
    for (const o of this.world.objs) if (o.shootable && o.obj.position.distanceTo(p) < 50) this.breakRock(o);
  }

  acquireLock(s) {
    if (s.lock && s.lock.alive && (!s.lockPart || s.lockPart.alive)) return;
    s.lock = null; s.lockPart = null;
    _v.copy(s.retFar.position).project(this.camera);
    const ax = _v.x, ay = _v.y, asp = this.camera.aspect;
    let best = null, bp = null, bd = 0.16;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const parts = e.parts();
      const cands = parts ? parts.filter((p) => p.alive && !p.armored) : (e.lockable ? [null] : []);
      for (const pt of cands) {
        if (pt) pt.obj.getWorldPosition(_v2); else _v2.copy(e.pos);
        if (_v2.z > -10 || _v2.z < -320) continue;
        _v2.project(this.camera);
        const d = Math.hypot((_v2.x - ax) * asp, _v2.y - ay);
        if (d < bd) { bd = d; best = e; bp = pt; }
      }
    }
    if (best) { s.lock = best; s.lockPart = bp; this.audio.play('lock'); }
  }

  breakRock(o) {
    o.dead = true;
    this.fx.explosion(o.obj.position, 1.3, { scroll: 1, color: 0xc09070, ringColor: 0xa08070, debris: 5 });
    this.audio.play('explode', { size: 0.8, vol: 0.7 });
    this.score += 50 * this.multiplier();
    this.hud.popup('+' + 50 * this.multiplier(), o.obj.position, '#d8c0a0');
  }

  updateShots(dt) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const sh = this.shots[i];
      sh.life -= dt;
      sh.prev.copy(sh.pos);
      if (sh.kind === 'charge' && sh.target && sh.target.alive) {
        if (sh.part) sh.part.obj.getWorldPosition(_v); else _v.copy(sh.target.pos);
        _v.sub(sh.pos).normalize().multiplyScalar(170);
        sh.vel.lerp(_v, 1 - Math.exp(-9 * dt));
        if (Math.random() < 0.9) this.fx.emit(sh.pos.x, sh.pos.y, sh.pos.z, 0, 0, 0, 0.3, 1.4, 0.2, 3, 1, 0.5, 0.6, 0.1, 0.05, 1, 0.2);
      }
      sh.pos.addScaledVector(sh.vel, dt);
      if (sh.kind === 'laser' || sh.kind === 'reflect') sh.mesh.quaternion.setFromUnitVectors(FWD, _v.copy(sh.vel).normalize());
      let hit = false, hitPoint = null;
      if (sh.kind === 'bomb') {
        if (sh.life <= 0 || sh.pos.z < -85) { this.detonateBomb(sh); hit = true; }
      } else {
        // world blockers
        const rc = this.world.raycast(sh.prev, sh.pos);
        // enemies
        let bestT = rc ? rc.t : 2, bestE = null, bestP = null;
        const rad = sh.kind === 'charge' ? 1.6 : 0.4;
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const parts = e.parts();
          if (parts) {
            let partHit = false;
            for (const pt of parts) {
              if (!pt.alive) continue;
              pt.obj.getWorldPosition(_v);
              const t = segSphere(sh.prev, sh.pos, _v, pt.r + rad);
              if (t >= 0 && t < bestT) { bestT = t; bestE = e; bestP = pt; partHit = true; }
            }
            if (e.isBoss && !partHit) {
              const t = segSphere(sh.prev, sh.pos, e.pos, e.bodyR);
              if (t >= 0 && t < bestT) { bestT = t; bestE = e; bestP = 'body'; }
            }
          } else {
            const t = segSphere(sh.prev, sh.pos, e.pos, e.radius + rad);
            if (t >= 0 && t < bestT) { bestT = t; bestE = e; bestP = null; }
          }
        }
        if (bestE || rc) {
          hitPoint = _v3.lerpVectors(sh.prev, sh.pos, Math.min(1, bestT)).clone();
          hit = true;
          if (bestE) {
            if (bestP === 'body') {
              this.fx.sparks(hitPoint, 0xa0c8ff, 5, 20, 0.1); this.audio.play('ping');
            } else {
              this.shotsHit++; this.stageHits++;
              if (sh.kind === 'charge') this.chargeBlast(hitPoint, sh, bestE, bestP);
              else {
                const wasAlive = bestE.alive;
                bestE.hit(sh.dmg, hitPoint, bestP);
                if (wasAlive) { this.fx.sparks(hitPoint, sh.kind === 'reflect' ? 0xff8040 : 0xa0ffb0, 6, 18, bestE.scrollK > 0.5 ? 1 : 0.2); this.audio.play('hit', { vol: 0.6 }); }
              }
            }
          } else if (rc) {
            if (sh.kind === 'charge') this.chargeBlast(hitPoint, sh, null, null);
            else if (rc.o.shootable) {
              rc.o.hp -= sh.dmg;
              this.fx.sparks(hitPoint, 0xd0b090, 5, 14, 1);
              if (rc.o.hp <= 0) this.breakRock(rc.o);
            } else this.fx.sparks(hitPoint, 0xffe0a0, 4, 12, 1);
          }
        } else if (sh.life <= 0 && sh.kind === 'charge') { this.chargeBlast(sh.pos.clone(), sh, null, null); hit = true; }
      }
      if (hit || sh.life <= 0) { this.root.remove(sh.mesh); this.shots.splice(i, 1); }
    }
  }
  chargeBlast(p, sh, e, part) {
    this._chargeKills = 0;
    this.fx.explosion(p, 2.2, { scroll: 0.3, color: 0xff6040, ringColor: 0xffa080, debris: 0 });
    this.audio.play('explode', { size: 2 }); this.shake(0.25);
    if (e) e.hit(sh.dmg, p, part);
    for (const o of this.enemies) {
      if (!o.alive || o === e) continue;
      const parts = o.parts();
      if (parts) { for (const pt of parts) { if (!pt.alive) continue; pt.obj.getWorldPosition(_v); if (_v.distanceTo(p) < 12) o.hit(4, _v, pt); } }
      else if (o.pos.distanceTo(p) < 14) o.hit(6, o.pos);
    }
    for (const o of this.world.objs) if (o.shootable && o.obj.position.distanceTo(p) < 12) this.breakRock(o);
    const k = this._chargeKills; this._chargeKills = undefined;
    if (k >= 2) { this.addScore(150 * k * k, p, `MULTI x${k}`); this.audio.play('power'); }
  }

  updateEnemyShots(dt) {
    for (let i = this.eshots.length - 1; i >= 0; i--) {
      const s = this.eshots[i];
      s.life -= dt;
      s.pos.addScaledVector(s.vel, dt);
      let dead = s.life <= 0 || s.pos.z > 40;
      if (!dead) {
        for (const p of this.players) {
          if (!p.alive) continue;
          const r = p.rolling ? 3.2 : 1.25 + s.r;
          if (s.pos.distanceToSquared(p.pos) < r * r) {
            if (p.rolling) {
              // deflect back toward enemies
              s.vel.multiplyScalar(-1.4).add(_v.set(rand(-8, 8), rand(-8, 8), 0));
              this.fx.sparks(s.pos, 0x80d0ff, 8, 20, 0);
              this.audio.play('deflect');
              this.root.remove(s.mesh);
              const dir = s.vel.clone().normalize();
              this._spawnLaser(s.pos, dir, this.laserMats[2], 3, p, 'reflect');
              this.shotsFired--; this.stageShots--;
              if (!this._deflectTip) { this._deflectTip = true; this.radio('ROOK', 'Nice roll! Sent that one right back at \'em.'); }
              dead = true;
            } else if (p.invuln <= 0) {
              this.damagePlayer(p, s.dmg, s.pos);
              dead = true;
            }
            break;
          }
        }
      }
      if (dead) { if (s.mesh.parent) this.root.remove(s.mesh); this.eshots.splice(i, 1); }
    }
  }

  updateBeams(dt) {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.t += dt;
      const total = b.warn + b.dur;
      if (b.t >= total) { this.root.remove(b.mesh); this.beams.splice(i, 1); continue; }
      b.origin.copy(b.from());
      const firing = b.t > b.warn;
      const u = firing ? (b.t - b.warn) / b.dur : 0;
      const yaw = lerp(b.sweep[0], b.sweep[1], u);
      // base direction: from origin toward the play plane centre
      _v.set(0, 0, 0).sub(b.origin).normalize();
      b.dir.copy(_v).applyAxisAngle(YAX, yaw);
      b.dir.y += b.tilt; b.dir.normalize();
      b.mesh.position.copy(b.origin).addScaledVector(b.dir, 150);
      b.mesh.quaternion.setFromUnitVectors(YAX, b.dir);
      b.mesh.children[0].material.opacity = firing ? 0 : 0.25 + 0.25 * Math.sin(b.t * 30);
      const fade = firing ? Math.min(1, (b.t - b.warn) * 8) * Math.min(1, (total - b.t) * 6) : 0;
      b.core.material.opacity = fade; b.outer.material.opacity = fade * 0.6;
      b.outer.scale.x = b.outer.scale.z = 1.6 + Math.sin(this.time * 50) * 0.2;
      if (firing && fade > 0.5) {
        if (Math.random() < 0.5) this.shake(0.05);
        for (const p of this.players) {
          if (!p.alive || p.beamCd > 0) continue;
          _v.subVectors(p.pos, b.origin);
          const t = _v.dot(b.dir);
          if (t < 0) continue;
          _v2.copy(b.dir).multiplyScalar(t).add(b.origin);
          if (_v2.distanceTo(p.pos) < 1.9) { p.beamCd = 0.5; this.damagePlayer(p, 16, _v2); }
        }
      }
    }
  }

  updatePowerUps(dt) {
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const u = this.powerups[i];
      u.t += dt;
      u.mesh.position.z += this.scroll * 0.35 * dt + 6 * dt;
      if (u.mesh.position.z < -20) {
        // drift toward the centre of the lane so it is collectable
        u.mesh.position.x = damp(u.mesh.position.x, clamp(u.mesh.position.x, -10, 10), 1, dt);
        u.mesh.position.y = damp(u.mesh.position.y, clamp(u.mesh.position.y, -6, 6), 1, dt);
      }
      if (u.ring) u.ring.rotation.y += dt * 2.5;
      if (u.core) u.core.rotation.x += dt * 3;
      let taken = false;
      for (const p of this.players) {
        if (!p.alive) continue;
        if (u.mesh.position.distanceToSquared(p.pos) < 3.4 * 3.4) {
          taken = true;
          this.collect(p, u.kind, u.mesh.position);
          break;
        }
      }
      if (taken || u.mesh.position.z > 30) { this.root.remove(u.mesh); this.powerups.splice(i, 1); }
    }
  }
  collect(p, kind, pos) {
    this.audio.play('power');
    this.fx.ring(pos, kind === 'shield' ? 0x40ff90 : kind === 'laser' ? 0x40a0ff : 0xff4050, 6, 0.4, 0);
    if (kind === 'shield') { p.shield = Math.min(100, p.shield + 45); p.lowWarned = false; this.hud.popup('SHIELD +45', pos, '#60ff9a'); }
    else if (kind === 'laser') {
      p.laserLevel = Math.min(2, p.laserLevel + 1);
      this.hud.popup(p.laserLevel === 1 ? 'HYPER LASER' : 'SPREAD LASER', pos, '#60b0ff');
      this.radio('PIP', p.laserLevel === 1 ? 'Hyper laser online — double damage!' : 'Spread laser! Light \'em all up!');
    } else { p.bombs = Math.min(9, p.bombs + 1); this.hud.popup('BOMB +1', pos, '#ff6070'); }
    this.score += 200;
  }

  collidePlayers(dt) {
    for (const p of this.players) {
      if (!p.alive) continue;
      // scenery
      if (p.scrapeCd <= 0) {
        const o = this.world.collide(p.pos, 1.1);
        if (o) {
          p.scrapeCd = 0.7;
          if (o.shootable && o.radius < 3) this.breakRock(o);
          if (p.invuln <= 0) this.damagePlayer(p, o.kind === 'fence' ? 12 : o.kind === 'asteroid' ? 14 : 18, o.obj.position);
          else { this.fx.sparks(p.pos, 0xffd080, 10, 20, 1); this.shake(0.3); }
          // knock away from obstacle
          _v.subVectors(p.pos, o.obj.position); _v.z = 0;
          if (o.kind === 'gate' && o.gate) _v.set(o.gate.hx - p.pos.x + o.obj.position.x, o.gate.hy - p.pos.y + o.obj.position.y, 0);
          if (_v.lengthSq() < 0.01) _v.set(0, 1, 0);
          _v.normalize().multiplyScalar(22);
          p.vel.add(_v);
        }
      }
      // enemies body contact
      for (const e of this.enemies) {
        if (!e.alive || !e.collideDamage || e.isBoss || e.radius <= 0) continue;
        const r = e.radius + 1.1;
        if (e.pos.distanceToSquared(p.pos) < r * r) {
          if (p.invuln <= 0 && !p.rolling) this.damagePlayer(p, e.collideDamage, e.pos);
          e.hit(p.rolling ? 10 : 6, e.pos);
        }
      }
    }
    // gate bonus
    for (const o of this.world.objs) {
      if (o.kind !== 'gate' || o.scored) continue;
      if (o.obj.position.z > 1.5) {
        o.scored = true;
        const ok = this.players.filter((p) => p.alive && p.scrapeCd < 0);
        if (ok.length) { this.addScore(150, ok[0].pos.clone().setZ(-4), 'GATE'); this.audio.play('gate'); }
      }
    }
  }

  // ------------- camera -------------
  updateCamera(dt, cam, dist) {
    let cx = 0, cy = 0, n = 0, bank = 0;
    for (const p of this.players) if (p.alive) { cx += p.pos.x; cy += p.pos.y; bank += p.bank; n++; }
    if (n) { cx /= n; cy /= n; bank /= n; }
    const fovT = 62 + (this.players.some((p) => p.boosting) ? 10 : 0) - (this.players.some((p) => p.braking) ? 6 : 0) + (this.warpPending ? 18 : 0);
    cam.fov = damp(cam.fov, fovT, 4, dt); cam.updateProjectionMatrix();
    const tx = cx * 0.55, ty = cy * 0.45 + 3.2;
    cam.position.x = damp(cam.position.x, tx, 4, dt);
    cam.position.y = damp(cam.position.y, ty, 4, dt);
    cam.position.z = damp(cam.position.z, dist, 2, dt);
    _v.set(cx * 0.75, cy * 0.6 + 0.3, -40);
    cam.lookAt(_v);
    cam.rotateZ(bank * 0.22);
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const s = this.trauma * this.trauma;
    if (s > 0) {
      const t = this.time * 40;
      cam.position.x += Math.sin(t * 1.1) * s * 1.2; cam.position.y += Math.sin(t * 1.3 + 2) * s * 1.0;
      cam.rotateZ(Math.sin(t * 0.9 + 4) * s * 0.05);
    }
  }

  stop() {
    this.running = false;
    this.clearAll();
    for (const p of this.players) p.remove();
    this.players = [];
    this.audio.stopMusic();
  }
}
