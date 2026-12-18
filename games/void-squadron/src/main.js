// Boot: renderer, post-processing, screens, loop.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { World } from './world.js';
import { FX } from './fx.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { HUD } from './hud.js';
import { Game } from './game.js';
import { buildPlayerShip, collectThrusters, animateThrusters } from './models.js';
import { saveBest, loadBest, loadPref, savePref, clamp, damp } from './util.js';

const $ = (id) => document.getElementById(id);
const GAME_ID = 'void-squadron';

function webglOK() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

class App {
  constructor() {
    this.isTouch = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
    document.body.classList.toggle('touch', this.isTouch);
    this.mobile = this.isTouch || Math.min(innerWidth, innerHeight) < 600;
    const canvas = $('game');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.mobile, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.mobile ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.75;
    pm.dispose();
    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.5, 2000);
    this.camera.position.set(0, 3, 22);

    // post
    const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: this.mobile ? 0 : 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.7, 0.45, 0.88);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.audio = new Audio();
    this.audio.setMuted(loadPref('muted', false));
    this.input = new Input();
    this.input.invertY = loadPref('invertY', false);
    this.world = new World(this.scene, this.renderer, { mobile: this.mobile });
    this.fx = new FX(this.scene, this.camera);
    this.hud = new HUD(this.camera);
    this.game = new Game(this);
    this.playX = 15; this.camDist = 21;
    this.simSteps = 1; // >1 only used by automated tests to fast-forward

    this.state = 'menu';
    this.opts = { mode: 'campaign', players: 1, difficulty: loadPref('difficulty', 'normal') };
    this._setupMenu();
    this._setupTouch();
    this.onResize();
    addEventListener('resize', () => this.onResize());
    addEventListener('orientationchange', () => setTimeout(() => this.onResize(), 150));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.state === 'playing') this.pause();
        this.renderer.setAnimationLoop(null);
      } else {
        this.last = performance.now();
        this.renderer.setAnimationLoop((t) => this.frame(t));
      }
    });
    this.input.onKey = (e) => this.onKey(e);

    this.enterMenu();
    this.last = performance.now();
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  onResize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloom.setSize(Math.floor(w / 2), Math.floor(h / 2));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const a = w / h;
    this.playX = a >= 1.25 ? 15 : clamp(7 + (a - 0.45) * 10, 7.5, 15);
    const tanH = Math.tan(THREE.MathUtils.degToRad(31));
    this.camDist = Math.max(21, (this.playX + 3.5) / (tanH * a));
    const pr = this.renderer.getPixelRatio();
    this.fx.mat.uniforms.uScale.value = (h * pr) / (2 * tanH);
    this.w = w; this.h = h;
  }

  // ---------------- menu ----------------
  _setupMenu() {
    const sel = (group, key) => {
      document.querySelectorAll(`[data-${group}]`).forEach((b) => {
        b.classList.toggle('sel', String(this.opts[key]) === b.dataset[group]);
        b.onclick = () => {
          this.audio.init(); this.audio.play('ui');
          this.opts[key] = key === 'players' ? Number(b.dataset[group]) : b.dataset[group];
          if (key === 'difficulty') savePref('difficulty', this.opts.difficulty);
          sel(group, key);
          this._updateMenuInfo();
        };
      });
    };
    sel('diff', 'difficulty'); sel('players', 'players');
    $('btnCampaign').onclick = () => this.startGame('campaign');
    $('btnEndless').onclick = () => this.startGame('endless');
    $('btnInvert').onclick = () => { this.input.invertY = !this.input.invertY; savePref('invertY', this.input.invertY); this._updateMenuInfo(); };
    const muteBtns = document.querySelectorAll('.mute');
    const updMute = () => muteBtns.forEach((b) => { b.textContent = this.audio.muted ? '🔇' : '🔊'; b.setAttribute('aria-label', this.audio.muted ? 'Unmute' : 'Mute'); });
    muteBtns.forEach((b) => (b.onclick = (e) => { e.stopPropagation(); this.audio.init(); this.audio.setMuted(!this.audio.muted); savePref('muted', this.audio.muted); updMute(); }));
    updMute();
    $('btnPause').onclick = () => this.pause();
    $('btnResume').onclick = () => this.resume();
    $('btnRestart').onclick = () => this.startGame(this.opts.mode);
    $('btnQuit').onclick = () => { this.finishRun(); this.enterMenu(); };
    $('btnContinue').onclick = () => this.continueStage();
    $('btnAgain').onclick = () => this.startGame(this.opts.mode);
    $('btnMenu').onclick = () => this.enterMenu();
    this._updateMenuInfo();
  }
  _updateMenuInfo() {
    const b = loadBest(GAME_ID);
    $('menuBest').textContent = b !== undefined ? `BEST ${Number(b).toLocaleString()} pts` : 'No best score yet';
    $('btnInvert').textContent = `Invert Y: ${this.input.invertY ? 'ON' : 'OFF'}`;
    const two = this.opts.players === 2 && !this.isTouch;
    $('ctrl1').style.display = two ? 'none' : '';
    $('ctrl2').style.display = two ? '' : 'none';
  }
  _setupTouch() {
    const btns = { roll: $('tRoll'), bomb: $('tBomb'), boost: $('tBoost'), charge: $('tCharge') };
    this.input.bindTouch($('game'), btns, () => {
      const s = this.game.players[0];
      return s && s.alive ? s.pos : { x: 0, y: 0 };
    }, () => {
      const hWorld = 2 * this.camera.position.z * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      return hWorld / this.h;
    });
  }

  show(id) {
    for (const s of ['menu', 'pauseScreen', 'clearScreen', 'resultScreen']) $(s).classList.toggle('hidden', s !== id);
  }

  enterMenu() {
    this.game.stop();
    this.state = 'menu';
    this.show('menu');
    this.hud.show(false); this.hud.reset();
    document.body.classList.remove('playing');
    this.world.setBiome('menu', 0.25);
    if (!this.menuShip) {
      this.menuShip = buildPlayerShip(0);
      this.menuShip.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.menuThr = collectThrusters(this.menuShip);
      this.scene.add(this.menuShip);
    }
    this.menuShip.visible = true;
    this.menuT = 0;
    this._updateMenuInfo();
    this.audio.stopMusic();
  }

  startGame(mode) {
    this.audio.init();
    this.audio.play('ui');
    this.opts.mode = mode;
    const opts = { ...this.opts };
    if (this.isTouch) opts.players = 1;
    if (this.menuShip) this.menuShip.visible = false;
    this.show(null);
    this.hud.reset(); this.hud.show(true);
    document.body.classList.add('playing');
    this.camera.position.set(0, 6, this.camDist + 10);
    this.camera.fov = 62;
    this.game.start(opts);
    this.runSaved = false;
    this.state = 'playing';
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.show('pauseScreen');
    this.audio.stopMusic();
  }
  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.show(null);
    this.audio.init();
    this.audio.startMusic(this.game.mode === 'campaign' ? this.game.stage.music : this.game.sector % 4);
    this.last = performance.now();
  }

  stageClear(r) {
    this.state = 'clear';
    this.clearData = r;
    const last = r.stage >= 2;
    $('clearTitle').textContent = last ? 'CAMPAIGN COMPLETE' : 'MISSION COMPLETE';
    $('clearName').textContent = r.name;
    $('clearStats').innerHTML = `
      <div><span>Enemies destroyed</span><b>${r.kills}</b></div>
      <div><span>Accuracy</span><b>${Math.round(r.accuracy * 100)}%</b></div>
      <div><span>Shield remaining</span><b>${Math.round(r.shield)}%</b></div>
      <div><span>Stage score</span><b>${r.stageScore.toLocaleString()}</b></div>
      <div class="bonus"><span>Clear bonus</span><b>+${r.bonus.toLocaleString()}</b></div>`;
    $('btnContinue').textContent = last ? 'See results' : 'Next stage →';
    this.game.applyBonus(r.bonus);
    this.show('clearScreen');
    this.clearReadyAt = performance.now() + 900;
  }
  continueStage() {
    if (this.state !== 'clear') return;
    this.audio.play('ui');
    if (this.game.nextStage()) { this.state = 'playing'; this.show(null); }
    else this.gameOver(true);
  }

  finishRun() {
    if (this.runSaved || !this.game.players.length) return false;
    this.runSaved = true;
    if (this.game.players2) return false;
    return saveBest(GAME_ID, this.game.score, true);
  }
  gameOver(victory) {
    if (this.state === 'results') return;
    const newBest = this.finishRun();
    this.state = 'results';
    const g = this.game;
    $('resTitle').textContent = victory ? 'VICTORY' : 'GAME OVER';
    $('resTitle').className = victory ? 'win' : 'lose';
    $('resScore').textContent = g.score.toLocaleString();
    const best = loadBest(GAME_ID);
    $('resBest').textContent = g.players2 ? 'Co-op runs are not ranked' : newBest ? '★ NEW BEST SCORE ★' : `Best: ${best !== undefined ? Number(best).toLocaleString() : '—'}`;
    $('resBest').classList.toggle('new', !!newBest);
    const acc = g.shotsFired ? Math.round((g.shotsHit / g.shotsFired) * 100) : 0;
    $('resStats').innerHTML = `
      <div><span>Mode</span><b>${g.mode === 'campaign' ? 'Campaign' : 'Endless'}${g.players2 ? ' · Co-op' : ''}</b></div>
      <div><span>${g.mode === 'campaign' ? 'Reached' : 'Sector'}</span><b>${g.mode === 'campaign' ? 'Stage ' + (g.stageIdx + 1) : g.sector + 1}</b></div>
      <div><span>Hits</span><b>${g.hits}</b></div>
      <div><span>Best chain</span><b>${g.maxCombo}</b></div>
      <div><span>Accuracy</span><b>${acc}%</b></div>`;
    this.show('resultScreen');
    this.audio.stopMusic();
    this.resultsReadyAt = performance.now() + 900;
  }

  onKey(e) {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.state === 'playing') this.pause();
      else if (this.state === 'paused') this.resume();
    }
    if (e.code === 'KeyM') { this.audio.init(); this.audio.setMuted(!this.audio.muted); savePref('muted', this.audio.muted); document.querySelectorAll('.mute').forEach((b) => (b.textContent = this.audio.muted ? '🔇' : '🔊')); }
    if ((e.code === 'Enter' || e.code === 'Space')) {
      if (this.state === 'clear' && performance.now() > this.clearReadyAt) this.continueStage();
      else if (this.state === 'results' && performance.now() > this.resultsReadyAt) this.startGame(this.opts.mode);
      else if (this.state === 'menu' && e.code === 'Enter') this.startGame(this.opts.mode);
    }
  }

  frame(now) {
    let dt = (now - this.last) / 1000; this.last = now;
    if (!(dt > 0)) dt = 0.016;
    dt = Math.min(dt, 0.05);
    const cam = this.camera;
    if (this.state === 'playing' || this.state === 'clear') {
      for (let i = 0; i < this.simSteps; i++) this.game.update(dt);
      this.game.updateCamera(dt, cam, this.camDist);
      this.hud.update(dt, this.game, this.w, this.h);
    } else if (this.state === 'menu') {
      this.menuT += dt;
      const t = this.menuT;
      this.world.update(dt, 45, cam);
      this.fx.update(dt, 45);
      const s = this.menuShip;
      s.position.set(Math.sin(t * 0.5) * 1.2, Math.sin(t * 0.8) * 0.6, 0);
      s.rotation.set(Math.sin(t * 0.8) * 0.08, Math.sin(t * 0.5) * 0.1, -Math.cos(t * 0.5) * 0.35, 'YXZ');
      animateThrusters(this.menuThr, t, 1.1);
      const narrow = this.w / this.h < 1;
      const r = narrow ? 13 : 9.5;
      cam.fov = damp(cam.fov, narrow ? 70 : 50, 3, dt); cam.updateProjectionMatrix();
      cam.position.set(Math.sin(t * 0.12) * r * 0.6 + (narrow ? 0 : -3.5), (narrow ? 1 : 2.2) + Math.sin(t * 0.2) * 0.8, r);
      cam.lookAt(narrow ? 0 : -3.2, narrow ? -5.5 : 0, -2);
    } else if (this.state === 'results') {
      this.world.update(dt, 30, cam);
      this.fx.update(dt, 30);
      this.hud.update(dt, this.game, this.w, this.h);
    }
    this.input.endFrame();
    this.composer.render();
  }
}

if (!webglOK()) {
  document.getElementById('nogl').classList.remove('hidden');
  document.getElementById('menu').classList.add('hidden');
} else {
  try { window.__vs = new App(); }
  catch (err) {
    console.warn(err);
    document.getElementById('nogl').classList.remove('hidden');
    document.getElementById('menu').classList.add('hidden');
  }
}
