// Buzzer Beater — every sound is synthesised with the Web Audio API.
export class Sfx {
  constructor() {
    this.ctx = null; this.muted = false; this.excite = 0; this.vol = 1;
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC(); } catch { this.ctx = null; return; }
    const ctx = this.ctx;
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(ctx.destination);
    // shared noise buffers
    const len = ctx.sampleRate * 2;
    this.white = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.white.getChannelData(0); for (let i = 0; i < len; i++) w[i] = Math.random() * 2 - 1;
    this.pink = ctx.createBuffer(1, len, ctx.sampleRate);
    const p = this.pink.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) { const x = Math.random() * 2 - 1; b0 = 0.997 * b0 + x * 0.029; b1 = 0.985 * b1 + x * 0.032; b2 = 0.95 * b2 + x * 0.048; p[i] = (b0 + b1 + b2) * 2.2; }
    // crowd ambience bed
    const src = ctx.createBufferSource(); src.buffer = this.pink; src.loop = true;
    this.crowdF = ctx.createBiquadFilter(); this.crowdF.type = 'bandpass'; this.crowdF.frequency.value = 700; this.crowdF.Q.value = 0.6;
    this.crowdG = ctx.createGain(); this.crowdG.gain.value = 0.05;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.23; const lfoG = ctx.createGain(); lfoG.gain.value = 0.012;
    lfo.connect(lfoG); lfoG.connect(this.crowdG.gain); lfo.start();
    src.connect(this.crowdF); this.crowdF.connect(this.crowdG); this.crowdG.connect(this.master); src.start();
  }
  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.03);
  }
  setExcite(x) {
    if (!this.ctx) return;
    x = Math.max(0, Math.min(1, x));
    if (Math.abs(x - this.excite) < 0.02) return;
    this.excite = x;
    const t = this.ctx.currentTime;
    this.crowdG.gain.setTargetAtTime(0.05 + x * 0.16, t, 0.4);
    this.crowdF.frequency.setTargetAtTime(700 + x * 600, t, 0.4);
  }
  get ok() { return this.ctx && !this.muted; }
  _noise(buf, t, dur, type, freq, q, peak, attack, decay, dest) {
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = buf || this.white;
    s.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * this.vol), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    s.connect(f); f.connect(g); g.connect(dest || this.master);
    if (dur > 1.7) s.loop = true;
    s.start(t, Math.random() * Math.max(0, 1.9 - dur)); s.stop(t + dur + 0.05);
    return f;
  }
  _tone(t, type, f0, f1, peak, attack, decay, dest) {
    const ctx = this.ctx, o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + attack + decay);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * this.vol), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    o.connect(g); g.connect(dest || this.master); o.start(t); o.stop(t + attack + decay + 0.05);
  }
  swish(strength = 1) {
    if (!this.ok) return; const t = this.ctx.currentTime;
    const f = this._noise(null, t, 0.5, 'bandpass', 3800, 0.8, 0.5 * strength, 0.015, 0.32);
    f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(1800, t + 0.33);
    this._noise(null, t + 0.03, 0.3, 'highpass', 6000, 0.5, 0.18 * strength, 0.01, 0.2);
  }
  rim(speed = 2) {
    if (!this.ok) return; const t = this.ctx.currentTime;
    const a = Math.min(1, speed / 5) * 0.55 + 0.05;
    const d = 1 + (Math.random() - 0.5) * 0.06;
    const parts = [[612, 0.5, 0.55], [1490, 0.35, 0.35], [2380, 0.22, 0.22], [3310, 0.12, 0.15], [4620, 0.06, 0.1]];
    for (const [f, amp, dec] of parts) this._tone(t, 'sine', f * d, f * d * 0.995, a * amp, 0.002, dec);
    this._noise(null, t, 0.06, 'bandpass', 2500, 1.2, a * 0.6, 0.002, 0.05);
    if (speed > 3.5) this._tone(t, 'triangle', 190, 150, a * 0.3, 0.003, 0.12);
  }
  board(speed = 2) {
    if (!this.ok) return; const t = this.ctx.currentTime;
    const a = Math.min(1, speed / 6) * 0.7 + 0.08;
    this._tone(t, 'sine', 140, 62, a * 0.8, 0.003, 0.16);
    this._noise(null, t, 0.12, 'lowpass', 900, 0.7, a * 0.6, 0.002, 0.08);
    this._noise(null, t + 0.005, 0.15, 'bandpass', 2700, 9, a * 0.35, 0.003, 0.12);
  }
  pad(speed = 2) {
    if (!this.ok) return; const t = this.ctx.currentTime;
    const a = Math.min(1, speed / 6) * 0.5 + 0.05;
    this._tone(t, 'sine', 110, 55, a * 0.7, 0.004, 0.12);
    this._noise(null, t, 0.08, 'lowpass', 500, 0.7, a * 0.4, 0.003, 0.06);
  }
  floor(speed = 2) {
    if (!this.ok) return; const t = this.ctx.currentTime;
    const a = Math.min(1, speed / 7) * 0.75 + 0.03;
    this._tone(t, 'sine', 175, 68, a * 0.9, 0.002, 0.14);
    this._tone(t, 'triangle', 340, 140, a * 0.18, 0.002, 0.06);
    this._noise(null, t, 0.05, 'lowpass', 3000, 0.7, a * 0.35, 0.001, 0.03);
  }
  ballball(speed) {
    if (!this.ok) return; const t = this.ctx.currentTime; const a = Math.min(1, speed / 5) * 0.4;
    this._tone(t, 'sine', 230, 120, a, 0.002, 0.08);
  }
  buzzer() {
    if (!this.ok) return; const t = this.ctx.currentTime, ctx = this.ctx;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
    g.gain.setValueAtTime(0.35, t + 1.0); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.25);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200;
    g.connect(f); f.connect(this.master);
    for (const [type, fr] of [['sawtooth', 196], ['square', 197.5], ['sawtooth', 392.5]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = fr; o.connect(g); o.start(t); o.stop(t + 1.3);
    }
  }
  beep(high = false) {
    if (!this.ok) return; const t = this.ctx.currentTime;
    this._tone(t, 'square', high ? 1320 : 880, null, 0.12, 0.005, high ? 0.35 : 0.12);
  }
  click() { if (!this.ok) return; const t = this.ctx.currentTime; this._tone(t, 'triangle', 900, 600, 0.12, 0.002, 0.05); }
  cheer(level = 0.5) {
    if (!this.ok) return; const t = this.ctx.currentTime;
    const dur = 1.2 + level * 1.6;
    const f = this._noise(this.pink, t, dur + 0.2, 'bandpass', 900, 0.5, 0.18 + level * 0.35, 0.18, dur);
    f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(1300 + level * 500, t + 0.3); f.frequency.linearRampToValueAtTime(800, t + dur);
    this._noise(null, t + 0.05, dur, 'bandpass', 2600, 1.5, 0.05 + level * 0.08, 0.2, dur * 0.8);
    // a few "woo" whistles on big moments
    if (level > 0.6) for (let i = 0; i < 3; i++) {
      const tt = t + 0.1 + Math.random() * 0.5, f0 = 1400 + Math.random() * 900;
      this._tone(tt, 'sine', f0, f0 * 1.5, 0.035, 0.08, 0.5);
    }
  }
  groan() {
    if (!this.ok) return; const t = this.ctx.currentTime;
    const f = this._noise(this.pink, t, 1.2, 'bandpass', 600, 0.8, 0.16, 0.12, 0.9);
    f.frequency.setValueAtTime(650, t); f.frequency.exponentialRampToValueAtTime(260, t + 1.0);
  }
  money() {
    if (!this.ok) return; const t = this.ctx.currentTime;
    [1046, 1318, 1568, 2093].forEach((f, i) => this._tone(t + i * 0.06, 'triangle', f, null, 0.12, 0.005, 0.3));
  }
  fireOn() {
    if (!this.ok) return; const t = this.ctx.currentTime;
    const f = this._noise(null, t, 1.0, 'lowpass', 400, 0.8, 0.4, 0.1, 0.8);
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(3000, t + 0.6);
    this._tone(t, 'sawtooth', 80, 160, 0.08, 0.2, 0.6);
  }
  whoosh() {
    if (!this.ok) return; const t = this.ctx.currentTime;
    const f = this._noise(null, t, 0.4, 'bandpass', 600, 1.2, 0.12, 0.08, 0.25);
    f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(1600, t + 0.3);
  }
  letter() {
    if (!this.ok) return; const t = this.ctx.currentTime;
    this._tone(t, 'square', 220, 150, 0.12, 0.005, 0.35);
  }
}
