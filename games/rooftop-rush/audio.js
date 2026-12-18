// Procedural Web Audio SFX + a light synth music loop
export class Sfx {
  constructor() { this.ctx = null; this.muted = false; this.musicOn = false; this.nextBeat = 0; this.step = 0; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.6; this.master.connect(this.ctx.destination);
      this.music = this.ctx.createGain(); this.music.gain.value = 0.22; this.music.connect(this.master);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch { this.ctx = null; }
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.02); }
  tone(f, dur, { type = 'sine', vol = 0.3, f2 = null, delay = 0, attack = 0.005, dest = null } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  noiseHit(dur, { vol = 0.3, freq = 1200, q = 1, type = 'bandpass', f2 = null, delay = 0, dest = null } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest || this.master);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  play(name, arg) {
    if (!this.ctx || this.muted) return;
    switch (name) {
      case 'coin': { const p = 1 + ((arg || 0) % 5) * 0.06; this.tone(1320 * p, 0.09, { type: 'square', vol: 0.06 }); this.tone(1980 * p, 0.16, { type: 'sine', vol: 0.1, delay: 0.05 }); break; }
      case 'jump': this.noiseHit(0.18, { vol: 0.18, freq: 600, f2: 2400, q: 2 }); this.tone(300, 0.15, { type: 'triangle', vol: 0.12, f2: 600 }); break;
      case 'djump': this.noiseHit(0.25, { vol: 0.2, freq: 900, f2: 3500, q: 3 }); this.tone(500, 0.2, { type: 'triangle', vol: 0.12, f2: 1100 }); break;
      case 'land': this.noiseHit(0.12, { vol: 0.25 * Math.min(1, (arg || 10) / 18), freq: 220, type: 'lowpass' }); this.tone(90, 0.12, { vol: 0.2, f2: 50 }); break;
      case 'slide': this.noiseHit(0.45, { vol: 0.16, freq: 1800, f2: 500, q: 0.7 }); break;
      case 'lane': this.noiseHit(0.1, { vol: 0.07, freq: 2600, q: 1.5 }); break;
      case 'fastfall': this.noiseHit(0.2, { vol: 0.15, freq: 2500, f2: 300, q: 2 }); break;
      case 'stumble': this.tone(160, 0.25, { type: 'sawtooth', vol: 0.15, f2: 70 }); this.noiseHit(0.2, { vol: 0.3, freq: 400, type: 'lowpass' }); break;
      case 'crash': this.noiseHit(0.6, { vol: 0.5, freq: 600, f2: 80, type: 'lowpass' }); this.tone(110, 0.5, { type: 'sawtooth', vol: 0.2, f2: 40 }); break;
      case 'fall': this.tone(700, 1.2, { type: 'triangle', vol: 0.15, f2: 120 }); this.noiseHit(1.2, { vol: 0.12, freq: 1500, f2: 300 }); break;
      case 'near': this.tone(880, 0.08, { type: 'square', vol: 0.05 }); this.tone(1320, 0.12, { type: 'square', vol: 0.05, delay: 0.06 }); this.noiseHit(0.25, { vol: 0.15, freq: 3000, f2: 800, q: 4 }); break;
      case 'power': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.18, { type: 'triangle', vol: 0.12, delay: i * 0.06 })); break;
      case 'shield': this.tone(300, 0.5, { type: 'sine', vol: 0.2, f2: 900 }); this.noiseHit(0.4, { vol: 0.25, freq: 3000, q: 1 }); break;
      case 'zip': this.noiseHit(1.2, { vol: 0.12, freq: 1600, f2: 3000, q: 8 }); break;
      case 'jet': this.noiseHit(1.0, { vol: 0.25, freq: 300, q: 0.6, type: 'lowpass' }); break;
      case 'bump': this.tone(140, 0.08, { type: 'square', vol: 0.06 }); break;
      case 'mission': [659, 784, 988, 1318].forEach((f, i) => this.tone(f, 0.3, { type: 'square', vol: 0.07, delay: i * 0.1 })); break;
      case 'click': this.tone(900, 0.05, { type: 'square', vol: 0.05 }); break;
      case 'go': this.tone(440, 0.12, { type: 'square', vol: 0.08 }); this.tone(880, 0.3, { type: 'square', vol: 0.08, delay: 0.12 }); break;
      case 'tick': this.tone(440, 0.1, { type: 'square', vol: 0.07 }); break;
      case 'drone': this.tone(220, 0.4, { type: 'sawtooth', vol: 0.06, f2: 330 }); break;
    }
  }
  // simple 16-step synth groove; call every frame while running
  tickMusic(intensity = 0.5) {
    if (!this.ctx || !this.musicOn || this.muted) return;
    const t = this.ctx.currentTime;
    const bpm = 118 + intensity * 24, sp = 60 / bpm / 4;
    if (this.nextBeat < t - 0.2) this.nextBeat = t + 0.05;
    const bass = [45, 45, 57, 45, 43, 43, 55, 43, 41, 41, 53, 41, 43, 43, 55, 47];
    while (this.nextBeat < t + 0.15) {
      const s = this.step % 16, bar = Math.floor(this.step / 16) % 4, d = this.nextBeat - t;
      const m = this.music;
      if (s % 4 === 0) { this.tone(110, 0.14, { vol: 0.5, f2: 40, delay: d, dest: m }); }
      if (s % 4 === 2) this.noiseHit(0.04, { vol: 0.12, freq: 8000, type: 'highpass', delay: d, dest: m });
      if (s === 4 || s === 12) this.noiseHit(0.14, { vol: 0.22, freq: 1800, q: 0.8, delay: d, dest: m });
      if (s % 2 === 0) { const n = bass[(s / 2 + bar * 2) % 16]; this.tone(440 * Math.pow(2, (n - 69) / 12), sp * 1.8, { type: 'sawtooth', vol: 0.12, delay: d, dest: m }); }
      if (intensity > 0.3 && (s === 3 || s === 7 || s === 11 || s === 14)) {
        const arp = [69, 72, 76, 79][(s + bar) % 4];
        this.tone(440 * Math.pow(2, (arp - 69) / 12), 0.12, { type: 'triangle', vol: 0.08, delay: d, dest: m });
      }
      this.nextBeat += sp; this.step++;
    }
  }
}
