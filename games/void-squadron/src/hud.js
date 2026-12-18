// DOM HUD: score, bars, radio call-outs, banners, popups, lock markers.
import * as THREE from 'three';
import { drawPortrait } from './textures.js';

const $ = (id) => document.getElementById(id);
const _v = new THREE.Vector3();
const NAMES = { VEGA: 'VEGA · Lead', ROOK: 'ROOK · Wing', PIP: 'PIP · Tech', COMMAND: 'COMMAND', WARLORD: '??? · Enemy' };

export class HUD {
  constructor(camera) {
    this.camera = camera;
    this.el = $('hud');
    this.score = $('hScore'); this.hits = $('hHits'); this.combo = $('hCombo'); this.comboBar = $('hComboBar');
    this.lives = $('hLives');
    this.p = [0, 1].map((i) => ({ box: $('p' + i), shield: $('p' + i + 'Shield'), boost: $('p' + i + 'Boost'), bombs: $('p' + i + 'Bombs'), laser: $('p' + i + 'Laser'), label: $('p' + i + 'Label') }));
    this.radioBox = $('radio'); this.radioName = $('radioName'); this.radioText = $('radioText'); this.portrait = $('portrait');
    this.bannerEl = $('banner'); this.bannerTitle = $('bannerTitle'); this.bannerSub = $('bannerSub');
    this.bossEl = $('boss'); this.bossName = $('bossName'); this.bossFill = $('bossFill');
    this.vign = $('vignette'); this.white = $('whiteFlash'); this.warn = $('warning');
    this.popLayer = $('popups');
    this.pops = [];
    for (let i = 0; i < 14; i++) { const d = document.createElement('div'); d.className = 'pop'; this.popLayer.appendChild(d); this.pops.push({ d, t: 1, life: 1, pos: new THREE.Vector3() }); }
    this.locks = [0, 1].map(() => { const d = document.createElement('div'); d.className = 'lock'; this.popLayer.appendChild(d); return d; });
    this.radioQ = []; this.radioT = 0; this.bannerT = 0; this.cache = {};
  }
  setCoop(on) {
    this.coop = on;
    this.p[1].box.style.display = on ? '' : 'none';
    this.p[0].label.textContent = on ? 'P1' : 'SHIELD';
  }
  show(on) { this.el.classList.toggle('hidden', !on); }
  set(key, el, val) { if (this.cache[key] !== val) { this.cache[key] = val; el.textContent = val; } }
  banner(title, sub, dur = 3) {
    this.bannerTitle.textContent = title; this.bannerSub.textContent = sub || '';
    this.bannerEl.classList.remove('show'); void this.bannerEl.offsetWidth; this.bannerEl.classList.add('show');
    this.bannerT = dur;
  }
  warning() { this.warn.classList.remove('show'); void this.warn.offsetWidth; this.warn.classList.add('show'); setTimeout(() => this.warn.classList.remove('show'), 2600); }
  radio(who, text) {
    this.radioQ.push([who, text]);
    if (this.radioQ.length > 3) this.radioQ.shift();
    if (this.radioT <= 0) this._nextRadio();
  }
  _nextRadio() {
    const r = this.radioQ.shift();
    if (!r) { this.radioBox.classList.remove('show'); return; }
    const [who, text] = r;
    drawPortrait(this.portrait, who);
    this.radioName.textContent = NAMES[who] || who;
    this.radioBox.classList.toggle('enemy', who === 'WARLORD');
    this.radioText.textContent = '';
    this.radioFull = text; this.radioChars = 0;
    this.radioBox.classList.add('show');
    this.radioT = 2.2 + text.length * 0.035;
  }
  popup(text, pos, color = '#fff') {
    const p = this.pops.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b));
    p.t = 0; p.life = 1.1; p.pos.copy(pos);
    p.d.textContent = text; p.d.style.color = color; p.d.style.display = 'block';
  }
  damage(idx) {
    this.vign.classList.remove('hit'); void this.vign.offsetWidth; this.vign.classList.add('hit');
    const b = this.p[idx]?.box; if (b) { b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); }
  }
  whiteFlash() { this.white.classList.remove('on'); void this.white.offsetWidth; this.white.classList.add('on'); }
  bossBar(name, frac) {
    if (!name) { this.bossEl.classList.remove('show'); return; }
    this.bossEl.classList.add('show');
    this.set('bossName', this.bossName, name);
    this.bossFill.style.transform = `scaleX(${Math.max(0, frac)})`;
  }
  project(p, w, h) {
    _v.copy(p).project(this.camera);
    if (_v.z > 1) return null;
    return [(_v.x * 0.5 + 0.5) * w, (-_v.y * 0.5 + 0.5) * h];
  }
  update(dt, g, w, h) {
    this.set('score', this.score, String(g.score).padStart(7, '0'));
    this.set('hits', this.hits, `HITS ${g.hits}`);
    const m = g.multiplier();
    this.set('combo', this.combo, g.combo > 1 ? `×${m}  CHAIN ${g.combo}` : '');
    this.comboBar.style.transform = `scaleX(${Math.max(0, g.comboT / 2.6)})`;
    this.set('lives', this.lives, '▲'.repeat(Math.max(0, Math.min(9, g.lives))) || '—');
    for (const s of g.players) {
      const P = this.p[s.idx];
      P.shield.style.transform = `scaleX(${Math.max(0, s.shield) / 100})`;
      P.shield.classList.toggle('low', s.shield < 30);
      P.boost.style.transform = `scaleX(${s.boost})`;
      P.boost.classList.toggle('locked', s.boostLock);
      this.set('bombs' + s.idx, P.bombs, '● '.repeat(Math.min(9, s.bombs)).trim() || '—');
      this.set('laser' + s.idx, P.laser, ['TWIN', 'HYPER', 'SPREAD'][s.laserLevel]);
    }
    // radio typing
    if (this.radioT > 0) {
      this.radioT -= dt;
      if (this.radioChars < this.radioFull.length) {
        this.radioChars = Math.min(this.radioFull.length, this.radioChars + dt * 60);
        this.radioText.textContent = this.radioFull.slice(0, Math.floor(this.radioChars));
      }
      if (this.radioT <= 0) this._nextRadio();
    }
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.bannerEl.classList.remove('show'); }
    // popups (follow world pos, scroll toward camera a bit)
    for (const p of this.pops) {
      if (p.t >= p.life) continue;
      p.t += dt;
      if (p.t >= p.life) { p.d.style.display = 'none'; continue; }
      const sc = this.project(p.pos, w, h);
      if (!sc) { p.d.style.display = 'none'; continue; }
      const k = p.t / p.life;
      p.d.style.transform = `translate(${sc[0]}px, ${sc[1] - 30 - k * 40}px) translate(-50%, -50%) scale(${1 + (1 - k) * 0.3})`;
      p.d.style.opacity = String(1 - k * k);
    }
    // lock markers
    for (let i = 0; i < 2; i++) {
      const s = g.players[i];
      const d = this.locks[i];
      if (s && s.lock && s.lock.alive) {
        if (s.lockPart) s.lockPart.obj.getWorldPosition(_v); else _v.copy(s.lock.pos);
        const sc = this.project(_v, w, h);
        if (sc) { d.style.display = 'block'; d.style.transform = `translate(${sc[0]}px, ${sc[1]}px) translate(-50%, -50%) rotate(${g.time * 180}deg)`; d.style.borderColor = i ? '#ffb040' : '#ff5040'; continue; }
      }
      d.style.display = 'none';
    }
  }
  reset() {
    this.radioQ.length = 0; this.radioT = 0; this.radioBox.classList.remove('show');
    this.bossEl.classList.remove('show'); this.bannerEl.classList.remove('show');
    for (const p of this.pops) { p.t = p.life; p.d.style.display = 'none'; }
    for (const d of this.locks) d.style.display = 'none';
  }
}
