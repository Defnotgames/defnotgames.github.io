// Procedural Web Audio: sfx + a light synth soundtrack. Starts only after a user gesture.
export class Audio {
  constructor() {
    this.ctx = null; this.muted = false; this.musicOn = true;
    this.noiseBuf = null; this.musicTimer = null; this.step = 0; this.intensity = 0;
    this.lastPlay = {};
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.7;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(this.ctx.destination);
    this.sfx = this.ctx.createGain(); this.sfx.gain.value = 0.8; this.sfx.connect(this.master);
    this.mus = this.ctx.createGain(); this.mus.gain.value = 0.32; this.mus.connect(this.master);
    const len = this.ctx.sampleRate * 1.5;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.05);
  }
  throttle(name, ms) {
    const now = performance.now();
    if (this.lastPlay[name] && now - this.lastPlay[name] < ms) return false;
    this.lastPlay[name] = now; return true;
  }
  _osc(type, f0, f1, dur, vol, dest = this.sfx, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  _noise(dur, vol, type = 'lowpass', f0 = 2000, f1 = 200, q = 1, dest = this.sfx, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  play(name, opt = {}) {
    if (!this.ctx || this.muted) return;
    const v = opt.vol ?? 1;
    switch (name) {
      case 'laser':
        if (!this.throttle('laser', 40)) return;
        this._osc('square', 1500 + Math.random() * 200, 260, 0.11, 0.06 * v);
        this._osc('sawtooth', 900, 200, 0.09, 0.03 * v);
        break;
      case 'laser2':
        if (!this.throttle('laser', 40)) return;
        this._osc('sawtooth', 2100, 400, 0.13, 0.05 * v);
        this._osc('square', 1050, 180, 0.12, 0.04 * v);
        break;
      case 'charge': this._osc('sine', 300, 1200, 0.6, 0.06); break;
      case 'lock': this._osc('square', 1800, 1800, 0.06, 0.05); this._osc('square', 2400, 2400, 0.06, 0.05, this.sfx, 0.07); break;
      case 'chargeShot': this._osc('sawtooth', 600, 80, 0.5, 0.12); this._noise(0.4, 0.2, 'bandpass', 3000, 400, 2); break;
      case 'hit':
        if (!this.throttle('hit', 30)) return;
        this._noise(0.08, 0.18 * v, 'highpass', 3000, 1200, 1); this._osc('square', 400, 150, 0.06, 0.04 * v); break;
      case 'ping':
        if (!this.throttle('ping', 60)) return;
        this._osc('triangle', 2400, 2000, 0.12, 0.06); break;
      case 'explode': {
        if (!this.throttle('explode', 35)) return;
        const s = opt.size ?? 1;
        this._noise(0.5 + s * 0.3, 0.45 * Math.min(1.5, s) * v, 'lowpass', 2200, 60, 1);
        this._osc('sine', 120 * (1.5 - Math.min(1, s * 0.4)), 30, 0.5 + s * 0.2, 0.3 * v);
        break;
      }
      case 'bigExplode':
        this._noise(2.2, 0.8, 'lowpass', 1600, 30, 1);
        this._osc('sine', 80, 20, 1.8, 0.6);
        this._noise(0.6, 0.4, 'highpass', 5000, 800, 1, this.sfx, 0.05);
        break;
      case 'bomb':
        this._osc('sawtooth', 200, 40, 1.0, 0.3);
        this._noise(1.6, 0.7, 'lowpass', 3000, 40, 1);
        break;
      case 'roll': this._noise(0.45, 0.25, 'bandpass', 400, 3000, 3); break;
      case 'deflect': this._osc('triangle', 3000, 1800, 0.1, 0.08); this._noise(0.08, 0.1, 'highpass', 6000, 3000); break;
      case 'damage':
        this._noise(0.35, 0.5, 'lowpass', 3000, 200, 1); this._osc('square', 160, 60, 0.3, 0.12); break;
      case 'power':
        [0, 0.07, 0.14, 0.21].forEach((d, i) => this._osc('square', [523, 659, 784, 1046][i], [523, 659, 784, 1046][i], 0.12, 0.06, this.sfx, d));
        break;
      case 'radio': this._noise(0.12, 0.08, 'bandpass', 2500, 1800, 4); this._osc('square', 1200, 1200, 0.04, 0.03); break;
      case 'warning':
        for (let i = 0; i < 3; i++) { this._osc('square', 880, 880, 0.25, 0.08, this.sfx, i * 0.5); this._osc('square', 660, 660, 0.2, 0.08, this.sfx, i * 0.5 + 0.25); }
        break;
      case 'boost': this._noise(0.6, 0.2, 'bandpass', 300, 1500, 2); break;
      case 'brake': this._noise(0.5, 0.15, 'bandpass', 1500, 300, 2); break;
      case 'enemyShot':
        if (!this.throttle('eshot', 70)) return;
        this._osc('sawtooth', 500, 180, 0.12, 0.03 * v); break;
      case 'gate': this._osc('sine', 600, 900, 0.15, 0.05); break;
      case 'ui': this._osc('triangle', 880, 1320, 0.08, 0.06); break;
      case 'clear':
        [0, 0.12, 0.24, 0.36, 0.6].forEach((d, i) => this._osc('square', [392, 523, 659, 784, 1046][i], [392, 523, 659, 784, 1046][i], 0.25, 0.06, this.sfx, d));
        break;
      case 'death': this._osc('sawtooth', 800, 40, 1.2, 0.15); this._noise(1.2, 0.5, 'lowpass', 2000, 50); break;
    }
  }
  // --- music: simple synthwave-ish sequencer ---
  startMusic(kind = 0) {
    if (!this.ctx) return;
    this.stopMusic();
    this.kind = kind; this.step = 0;
    const bpm = 124, stepDur = 60 / bpm / 4;
    let next = this.ctx.currentTime + 0.1;
    const roots = [[45, 45, 41, 43], [40, 40, 36, 38], [38, 41, 36, 43], [47, 43, 45, 40]][kind % 4];
    this.musicTimer = setInterval(() => {
      if (!this.ctx) return;
      while (next < this.ctx.currentTime + 0.2) {
        this._musicStep(this.step, next, stepDur, roots);
        this.step++; next += stepDur;
      }
    }, 50);
  }
  stopMusic() { if (this.musicTimer) clearInterval(this.musicTimer); this.musicTimer = null; }
  _note(midi, t, dur, type, vol, cutoff = 2000) {
    const c = this.ctx;
    const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = type; o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff, t); f.frequency.exponentialRampToValueAtTime(cutoff * 0.3, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(this.mus); o.start(t); o.stop(t + dur + 0.05);
  }
  _musicStep(s, t, d, roots) {
    if (this.muted || !this.musicOn) return;
    const bar = Math.floor(s / 16) % 4, st = s % 16;
    const root = roots[bar];
    // bass: driving 8ths
    if (st % 2 === 0) this._note(root - 12 + (st % 8 === 6 ? 12 : 0), t, d * 1.8, 'sawtooth', 0.16, 600);
    // kick + hat
    if (st % 4 === 0) { this._kick(t); }
    if (st % 4 === 2) this._hat(t, 0.05);
    if (st === 4 || st === 12) this._snare(t);
    // arp when intense
    if (this.intensity > 0.3) {
      const arp = [0, 7, 12, 15, 12, 7, 3, 7];
      if (st % 2 === 1) this._note(root + 12 + arp[(st >> 1) % 8], t, d * 1.5, 'square', 0.035 * this.intensity, 3000);
    }
    // pad on bar start
    if (st === 0) for (const iv of [0, 3, 7]) this._note(root + 12 + iv, t, d * 15, 'triangle', 0.03, 1500);
  }
  _kick(t) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g); g.connect(this.mus); o.start(t); o.stop(t + 0.3);
  }
  _hat(t, v) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
    const g = c.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    s.connect(f); f.connect(g); g.connect(this.mus); s.start(t, Math.random()); s.stop(t + 0.06);
  }
  _snare(t) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800;
    const g = c.createGain(); g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    s.connect(f); f.connect(g); g.connect(this.mus); s.start(t, Math.random()); s.stop(t + 0.2);
  }
}
