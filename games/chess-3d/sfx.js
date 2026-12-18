// Grandmaster 3D — procedural sound (Web Audio). Starts only after a user gesture.
export class Sfx {
  constructor() {
    this.ctx = null; this.muted = false;
    try { this.muted = localStorage.getItem('chess3d-muted') === '1'; } catch {}
  }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.6;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 0.4;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  setMuted(m) { this.muted = m; try { localStorage.setItem('chess3d-muted', m ? '1' : '0'); } catch {} }
  ok() { return this.ctx && !this.muted; }

  knock(t0, freq = 1700, gain = 0.7, decay = 0.06, thump = 170) {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.noise;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = 2.2;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + decay);
    src.connect(bp).connect(g).connect(this.master);
    src.start(t0); src.stop(t0 + decay + 0.02);
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(thump, t0); o.frequency.exponentialRampToValueAtTime(thump * 0.55, t0 + 0.08);
    const og = c.createGain();
    og.gain.setValueAtTime(gain * 0.8, t0); og.gain.exponentialRampToValueAtTime(0.001, t0 + 0.1);
    o.connect(og).connect(this.master); o.start(t0); o.stop(t0 + 0.12);
  }
  tone(t0, f, dur, gain = 0.2, type = 'sine') {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  move() { if (!this.ok()) return; const t = this.ctx.currentTime; this.knock(t, 1500 + Math.random() * 400, 0.55); }
  capture() { if (!this.ok()) return; const t = this.ctx.currentTime; this.knock(t, 1300, 0.7, 0.08, 140); this.knock(t + 0.07, 2100, 0.45, 0.05, 220); }
  castle() { if (!this.ok()) return; const t = this.ctx.currentTime; this.knock(t, 1600, 0.5); this.knock(t + 0.12, 1800, 0.45); }
  check() { if (!this.ok()) return; const t = this.ctx.currentTime; this.knock(t, 1700, 0.5); this.tone(t + 0.02, 880, 0.25, 0.12, 'triangle'); this.tone(t + 0.1, 1175, 0.3, 0.1, 'triangle'); }
  select() { if (!this.ok()) return; this.tone(this.ctx.currentTime, 660, 0.06, 0.05, 'sine'); }
  illegal() { if (!this.ok()) return; const t = this.ctx.currentTime; this.tone(t, 160, 0.15, 0.15, 'square'); }
  promote() { if (!this.ok()) return; const t = this.ctx.currentTime; [523, 659, 784, 1047].forEach((f, i) => this.tone(t + i * 0.06, f, 0.25, 0.08, 'triangle')); }
  badge(cls) {
    if (!this.ok()) return;
    const t = this.ctx.currentTime + 0.05;
    if (cls === 'brilliant' || cls === 'great') [784, 988, 1319].forEach((f, i) => this.tone(t + i * 0.07, f, 0.3, 0.07, 'sine'));
    else if (cls === 'blunder' || cls === 'miss') { this.tone(t, 330, 0.25, 0.07, 'sawtooth'); this.tone(t + 0.12, 247, 0.35, 0.07, 'sawtooth'); }
  }
  end(win) {
    if (!this.ok()) return;
    const t = this.ctx.currentTime;
    const notes = win === true ? [523, 659, 784, 1047, 1319] : win === false ? [440, 392, 330, 262] : [440, 554, 440];
    notes.forEach((f, i) => this.tone(t + i * 0.13, f, 0.45, 0.12, 'triangle'));
  }
  tick() { if (!this.ok()) return; this.tone(this.ctx.currentTime, 1200, 0.03, 0.04, 'square'); }
}
