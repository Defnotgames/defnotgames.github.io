// Glow Puck — procedural sound (Web Audio). Starts only after a user gesture.
const MUTE_KEY = 'dng-air-hockey-muted';

export class Sound {
  constructor() {
    this.ctx = null;
    try { this.muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { this.muted = false; }
    this.lastHit = 0;
    this.lastWall = 0;
  }
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch { return; }
      const c = this.ctx;
      this.master = c.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4;
      this.master.connect(comp); comp.connect(c.destination);
      // shared noise buffer
      const len = c.sampleRate * 2;
      this.noise = c.createBuffer(1, len, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // table air hum
      this.hum = c.createBufferSource(); this.hum.buffer = this.noise; this.hum.loop = true;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
      this.humGain = c.createGain(); this.humGain.gain.value = 0;
      this.hum.connect(lp); lp.connect(this.humGain); this.humGain.connect(this.master);
      this.hum.start();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  setMuted(m) {
    this.muted = m;
    try { localStorage.setItem(MUTE_KEY, m ? '1' : '0'); } catch {}
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.02);
  }
  setHum(on) {
    if (!this.humGain) return;
    this.humGain.gain.setTargetAtTime(on ? 0.035 : 0, this.ctx.currentTime, 0.3);
  }
  get ok() { return this.ctx && this.ctx.state === 'running' && !this.muted; }

  _noise(t, dur, type, freq, q, gain, dest = this.master) {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.noise;
    src.playbackRate.value = 1;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.02);
  }
  _tone(t, dur, type, f0, f1, gain, attack = 0.002) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  hit(strength) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    if (t - this.lastHit < 0.03) return; this.lastHit = t;
    const k = Math.min(1, strength / 9);
    this._noise(t, 0.05 + k * 0.03, 'bandpass', 1500 + k * 1500, 1.4, 0.35 + k * 0.6);
    this._tone(t, 0.09, 'sine', 240 + k * 120, 90, 0.35 + k * 0.4);
    this._tone(t, 0.04, 'triangle', 1100 + k * 600, 700, 0.12 * (0.4 + k));
  }
  wall(strength) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    if (t - this.lastWall < 0.025) return; this.lastWall = t;
    const k = Math.min(1, strength / 9);
    this._noise(t, 0.04 + k * 0.02, 'bandpass', 2600 + k * 1200, 2.2, 0.18 + k * 0.45);
    this._tone(t, 0.05, 'square', 520 + k * 300, 300, 0.05 + k * 0.08);
  }
  goal(mine) {
    if (!this.ok) return;
    const c = this.ctx, t = c.currentTime;
    // klaxon horn: detuned saws through a lowpass with vibrato
    const out = c.createGain(); out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.32, t + 0.05);
    out.gain.setValueAtTime(0.32, t + 1.05); out.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.Q.value = 3;
    lp.connect(out); out.connect(this.master);
    const lfo = c.createOscillator(); lfo.frequency.value = 6.5;
    const lfoG = c.createGain(); lfoG.gain.value = 4; lfo.connect(lfoG);
    const base = mine ? 220 : 174.6;
    for (const r of [1, 1.26, 1.5, 2.0]) {
      for (const det of [-6, 6]) {
        const o = c.createOscillator(); o.type = 'sawtooth';
        o.frequency.value = base * r; o.detune.value = det;
        lfoG.connect(o.detune);
        o.connect(lp); o.start(t); o.stop(t + 1.55);
      }
    }
    lfo.start(t); lfo.stop(t + 1.55);
    // crowd swell
    this._noise(t + 0.05, 1.6, 'bandpass', 900, 0.6, mine ? 0.25 : 0.12);
    // puck clunk dropping in the pocket
    this._tone(t, 0.25, 'sine', 160, 50, 0.5);
    this._noise(t, 0.12, 'lowpass', 600, 1, 0.5);
  }
  beep(hi = false) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this._tone(t, hi ? 0.35 : 0.14, 'square', hi ? 1320 : 660, hi ? 1320 : 660, 0.12, 0.004);
  }
  matchPoint() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    [523, 659, 784, 1046].forEach((f, i) => this._tone(t + i * 0.09, 0.22, 'square', f, f, 0.09, 0.004));
  }
  stall() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this._tone(t, 0.25, 'sine', 300, 600, 0.12, 0.02);
  }
  ui() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this._tone(t, 0.06, 'triangle', 880, 1200, 0.08);
  }
  win() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => this._tone(t + i * 0.11, i === 6 ? 0.7 : 0.2, 'square', f, f, 0.1, 0.004));
  }
  lose() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    [392, 349, 311, 262].forEach((f, i) => this._tone(t + i * 0.2, 0.3, 'triangle', f, f * 0.97, 0.16, 0.01));
  }
}
