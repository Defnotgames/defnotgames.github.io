// Procedural audio: engines, skids, impacts, UI blips and a small synthwave loop.
export class Audio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    try { this.muted = localStorage.getItem('neon-drift-mute') === '1'; } catch {}
    this.engines = [];
    this.musicOn = true;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master);
    this.musicGain = ctx.createGain(); this.musicGain.gain.value = 0.32; this.musicGain.connect(this.master);
    // white noise buffer
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._startMusic();
  }

  setMuted(m) {
    this.muted = m;
    try { localStorage.setItem('neon-drift-mute', m ? '1' : '0'); } catch {}
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  // ---------- engines
  makeEngine(pan = 0) {
    if (!this.ctx) return null;
    const ctx = this.ctx;
    const out = ctx.createGain(); out.gain.value = 0;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (p) { p.pan.value = pan; out.connect(p).connect(this.sfx); } else out.connect(this.sfx);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 3; lp.frequency.value = 800;
    lp.connect(out);
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
    const o2 = ctx.createOscillator(); o2.type = 'square';
    const o3 = ctx.createOscillator(); o3.type = 'sawtooth';
    const g1 = ctx.createGain(); g1.gain.value = 0.35;
    const g2 = ctx.createGain(); g2.gain.value = 0.22;
    const g3 = ctx.createGain(); g3.gain.value = 0.12;
    o1.connect(g1).connect(lp); o2.connect(g2).connect(lp); o3.connect(g3).connect(lp);
    o1.start(); o2.start(); o3.start();
    // tyre squeal
    const sk = ctx.createBufferSource(); sk.buffer = this.noise; sk.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 6;
    const skg = ctx.createGain(); skg.gain.value = 0;
    sk.connect(bp).connect(skg).connect(p || this.sfx);
    sk.start();
    // wind / boost rush
    const wn = ctx.createBufferSource(); wn.buffer = this.noise; wn.loop = true;
    const wlp = ctx.createBiquadFilter(); wlp.type = 'lowpass'; wlp.frequency.value = 900;
    const wg = ctx.createGain(); wg.gain.value = 0;
    wn.connect(wlp).connect(wg).connect(p || this.sfx);
    wn.start();
    const e = { out, lp, o1, o2, o3, skg, bp, wg, wlp, nodes: [o1, o2, o3, sk, wn], rpm: 0.2 };
    this.engines.push(e);
    return e;
  }

  updateEngine(e, car, active) {
    if (!e || !this.ctx) return;
    const t = this.ctx.currentTime;
    const v = Math.max(0, car.vF);
    const gears = [0, 15, 28, 41, 54, 66, 200];
    let g = 0;
    while (g < gears.length - 2 && v > gears[g + 1]) g++;
    const lo = gears[g], hi = gears[g + 1];
    let rpm = 0.28 + 0.72 * Math.min(1, (v - lo) / (hi - lo));
    if (car.throttle > 0 && v < 3) rpm = 0.45 + Math.random() * 0.03;
    if (!active) rpm = 0.25 + (car.throttle || 0) * 0.5;
    e.rpm += (rpm - e.rpm) * 0.25;
    const f = 42 + e.rpm * 120 + (car.boosting ? 14 : 0);
    e.o1.frequency.setTargetAtTime(f, t, 0.03);
    e.o2.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    e.o3.frequency.setTargetAtTime(f * 1.505, t, 0.03);
    e.lp.frequency.setTargetAtTime(500 + e.rpm * 1800 + car.throttle * 700, t, 0.05);
    e.out.gain.setTargetAtTime(0.13 + car.throttle * 0.1 + e.rpm * 0.05, t, 0.05);
    const slip = Math.abs(car.slip);
    const sq = car.offroad ? 0 : Math.min(1, Math.max(0, (slip - 2.5) / 6)) * (v > 6 ? 1 : 0);
    e.skg.gain.setTargetAtTime(sq * 0.22, t, 0.05);
    e.bp.frequency.setTargetAtTime(1900 + slip * 30, t, 0.1);
    const wind = Math.min(1, v / 75) * 0.06 + (car.boosting ? 0.12 : 0) + (car.offroad ? Math.min(1, v / 20) * 0.12 : 0);
    e.wg.gain.setTargetAtTime(wind, t, 0.1);
    e.wlp.frequency.setTargetAtTime(car.offroad ? 400 : 700 + v * 12, t, 0.1);
  }

  stopEngines() {
    for (const e of this.engines) {
      try { e.out.gain.value = 0; e.skg.gain.value = 0; e.wg.gain.value = 0; } catch {}
      for (const n of e.nodes) { try { n.stop(); } catch {} }
      try { e.out.disconnect(); e.skg.disconnect(); e.wg.disconnect(); } catch {}
    }
    this.engines = [];
  }

  // ---------- one-shots
  tone(freq, dur, type = 'square', vol = 0.2, slideTo = null, when = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfx);
    o.start(t); o.stop(t + dur + 0.05);
  }
  noiseHit(dur, freq, vol, type = 'lowpass') {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfx);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  click() { this.tone(880, 0.06, 'square', 0.08); }
  select() { this.tone(660, 0.08, 'square', 0.1); this.tone(990, 0.1, 'square', 0.08, null, 0.06); }
  countBeep(go) { go ? this.tone(880, 0.6, 'square', 0.22) : this.tone(440, 0.25, 'square', 0.2); }
  impact(k) { this.noiseHit(0.25 + k * 0.2, 500, Math.min(0.9, 0.2 + k * 0.6)); this.tone(70, 0.2, 'sine', Math.min(0.5, 0.15 + k * 0.4), 40); }
  scrape() { this.noiseHit(0.12, 3000, 0.12, 'bandpass'); }
  boost(tier) {
    this.noiseHit(0.6, 1200 + tier * 400, 0.35, 'bandpass');
    this.tone(220 + tier * 80, 0.45, 'sawtooth', 0.12, 660 + tier * 200);
  }
  lap(best) {
    const notes = best ? [523, 659, 784, 1046] : [659, 880];
    notes.forEach((n, i) => this.tone(n, 0.18, 'square', 0.12, null, i * 0.09));
  }
  finish() { [392, 523, 659, 784, 1046].forEach((n, i) => this.tone(n, 0.3, 'square', 0.13, null, i * 0.12)); }

  // ---------- music (lookahead scheduler)
  _startMusic() {
    const ctx = this.ctx;
    const bpm = 104, step = 60 / bpm / 4;
    // Am - F - C - G
    const roots = [45, 41, 48, 43];
    const chords = [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]];
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    let next = ctx.currentTime + 0.2, n = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.Q.value = 2;
    lp.connect(this.musicGain);
    const sched = () => {
      if (!this.musicOn) { next = ctx.currentTime + 0.1; return; }
      while (next < ctx.currentTime + 0.25) {
        const bar = Math.floor(n / 16) % 4, s16 = n % 16;
        const root = roots[bar];
        // bass: driving eighths with octave bounce
        if (s16 % 2 === 0) {
          const m = root - 12 + (s16 % 4 === 2 ? 12 : 0);
          this._note(mtof(m), next, step * 1.8, 'sawtooth', 0.16, lp);
        }
        // arp
        const ch = chords[bar];
        const arpN = ch[[0, 1, 2, 1][s16 % 4]] + (s16 >= 8 ? 12 : 0);
        this._note(mtof(arpN), next, step * 0.9, 'square', 0.035, lp);
        // drums
        if (s16 % 4 === 0) this._kick(next);
        if (s16 === 4 || s16 === 12) this._snare(next);
        if (s16 % 2 === 1) this._hat(next);
        // pad at bar start
        if (s16 === 0) for (const m of ch) this._note(mtof(m), next, step * 16, 'triangle', 0.035, this.musicGain, 0.4);
        next += step; n++;
      }
    };
    this.musicTimer = setInterval(sched, 60);
  }
  _note(f, t, d, type, v, dest, att = 0.005) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(dest);
    o.start(t); o.stop(t + d + 0.02);
  }
  _kick(t) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(this.musicGain); o.start(t); o.stop(t + 0.32);
  }
  _snare(t) {
    const ctx = this.ctx;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1200;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    s.connect(f).connect(g).connect(this.musicGain); s.start(t, Math.random()); s.stop(t + 0.22);
  }
  _hat(t) {
    const ctx = this.ctx;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    s.connect(f).connect(g).connect(this.musicGain); s.start(t, Math.random()); s.stop(t + 0.06);
  }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
}
