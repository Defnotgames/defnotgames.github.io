// Corner Pocket — procedural sound with the Web Audio API.
export class Sound {
  constructor() {
    this.ctx = null; this.muted = false; this.master = null; this.lastClick = 0;
    try { this.muted = localStorage.getItem('pool8-muted') === '1'; } catch {}
  }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(this.ctx.destination);
    // a short room reverb
    this.verb = this.ctx.createConvolver();
    const len = this.ctx.sampleRate * 0.9, buf = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    this.verb.buffer = buf;
    this.verbGain = this.ctx.createGain(); this.verbGain.gain.value = 0.16;
    this.verb.connect(this.verbGain); this.verbGain.connect(this.master);
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const nd = this.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  }

  setMuted(m) {
    this.muted = m;
    try { localStorage.setItem('pool8-muted', m ? '1' : '0'); } catch {}
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.02);
  }

  out(gain) {
    const g = this.ctx.createGain(); g.gain.value = gain;
    g.connect(this.master); g.connect(this.verb);
    return g;
  }

  tone(freq, dur, vol, type = 'sine', t0 = 0, dest = null, glide = 0) {
    const c = this.ctx, t = c.currentTime + t0;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(freq * glide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.out(1)); o.start(t); o.stop(t + dur + 0.02);
  }

  burst(dur, vol, filterType, freq, q = 1, t0 = 0) {
    const c = this.ctx, t = c.currentTime + t0;
    const s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.out(1)); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }

  ballClick(speed) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastClick < 0.012) return; this.lastClick = now;
    const v = Math.min(1, speed / 4);
    if (v < 0.015) return;
    const vol = 0.06 + v * 0.7;
    this.tone(3800 + Math.random() * 900, 0.045, vol * 0.5, 'sine');
    this.tone(2300 + Math.random() * 300, 0.03, vol * 0.35, 'triangle');
    this.burst(0.02, vol * 0.6, 'highpass', 3000, 0.7);
  }

  cushion(speed) {
    if (!this.ctx || this.muted) return;
    const v = Math.min(1, speed / 3); if (v < 0.03) return;
    this.tone(110 + Math.random() * 20, 0.12, 0.1 + v * 0.45, 'sine', 0, null, 0.6);
    this.burst(0.06, 0.05 + v * 0.2, 'lowpass', 700, 0.8);
  }

  pocket(speed) {
    if (!this.ctx || this.muted) return;
    const v = Math.min(1, 0.3 + speed / 3);
    this.tone(160, 0.18, 0.35 * v, 'sine', 0, null, 0.55);
    this.burst(0.09, 0.22 * v, 'bandpass', 900, 1.5);
    // ball rattling down into the leather
    for (let i = 1; i < 4; i++) this.tone(260 - i * 40, 0.07, 0.12 * v / i, 'triangle', 0.08 + i * 0.07, null, 0.7);
  }

  cue(power) {
    if (!this.ctx || this.muted) return;
    const v = 0.2 + power * 0.8;
    this.tone(1500, 0.04, 0.3 * v, 'triangle', 0, null, 0.5);
    this.tone(420, 0.06, 0.25 * v, 'sine', 0, null, 0.6);
    this.burst(0.035, 0.3 * v, 'bandpass', 2200, 1.2);
  }

  breakRack() { if (!this.ctx || this.muted) return; this.burst(0.25, 0.35, 'bandpass', 2600, 0.6); }

  ui() { if (!this.ctx || this.muted) return; this.tone(880, 0.05, 0.08, 'sine'); }

  foul() { if (!this.ctx || this.muted) return; this.tone(220, 0.25, 0.18, 'sawtooth', 0, null, 0.7); this.tone(180, 0.3, 0.12, 'square', 0.12, null, 0.7); }

  good() { if (!this.ctx || this.muted) return; [660, 880].forEach((f, i) => this.tone(f, 0.18, 0.12, 'sine', i * 0.08)); }

  win() { if (!this.ctx || this.muted) return; [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.4, 0.16, 'triangle', i * 0.12)); }

  lose() { if (!this.ctx || this.muted) return; [392, 330, 262].forEach((f, i) => this.tone(f, 0.45, 0.14, 'triangle', i * 0.16)); }
}
