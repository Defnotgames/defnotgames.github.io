// Procedural Web Audio sound effects. Audio context starts only after a user gesture.
let ctx = null, master = null, sfx = null, noiseBuf = null, muted = false;
try { muted = localStorage.getItem('tank-arena-muted') === '1'; } catch {}
const engines = new Map();

function noiseBuffer() {
  const len = ctx.sampleRate * 2, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function out(pan = 0, vol = 1) {
  const g = ctx.createGain(); g.gain.value = vol;
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(sfx); }
  else g.connect(sfx);
  return g;
}
function noise(dest, t0, dur, { type = 'lowpass', f0 = 2000, f1 = 200, q = 0.7, a = 0.002, v = 1 } = {}) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(dest);
  s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.05);
}
function tone(dest, t0, dur, { type = 'sine', f0 = 440, f1 = f0, v = 0.5, a = 0.005 } = {}) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(dest); o.start(t0); o.stop(t0 + dur + 0.05);
}

export const Sfx = {
  enabled: true, // game can silence while in attract mode
  init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.7;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
      master.connect(comp); comp.connect(ctx.destination);
      sfx = ctx.createGain(); sfx.connect(master);
      noiseBuf = noiseBuffer();
    } catch { ctx = null; }
  },
  get muted() { return muted; },
  setMuted(m) {
    muted = m;
    try { localStorage.setItem('tank-arena-muted', m ? '1' : '0'); } catch {}
    if (master) master.gain.setTargetAtTime(m ? 0 : 0.7, ctx.currentTime, 0.02);
  },
  ok() { return ctx && this.enabled && ctx.state === 'running'; },
  shot(pan = 0, vol = 1, heavy = 1) {
    if (!this.ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    noise(o, t, 0.35 * heavy, { f0: 3500, f1: 180, v: 0.9 });
    tone(o, t, 0.25 * heavy, { type: 'sine', f0: 150 / heavy, f1: 40, v: 0.9 });
    tone(o, t, 0.06, { type: 'square', f0: 900, f1: 200, v: 0.15 });
  },
  rapid(pan = 0, vol = 1) {
    if (!this.ok()) return; const t = ctx.currentTime, o = out(pan, vol * 0.6);
    noise(o, t, 0.12, { f0: 5000, f1: 600, v: 0.7, type: 'bandpass', q: 0.8 });
    tone(o, t, 0.08, { type: 'triangle', f0: 260, f1: 90, v: 0.5 });
  },
  boom(pan = 0, vol = 1, size = 1) {
    if (!this.ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    noise(o, t, 0.9 * size, { f0: 1800, f1: 60, v: 1, a: 0.004 });
    noise(o, t + 0.02, 1.4 * size, { f0: 400, f1: 40, v: 0.7, a: 0.02 });
    tone(o, t, 0.6 * size, { type: 'sine', f0: 90, f1: 28, v: 1 });
  },
  pop(pan = 0, vol = 1) {
    if (!this.ok()) return; const t = ctx.currentTime, o = out(pan, vol * 0.7);
    noise(o, t, 0.25, { f0: 2500, f1: 300, v: 0.6 });
  },
  ricochet(pan = 0, vol = 1) {
    if (!this.ok()) return; const t = ctx.currentTime, o = out(pan, vol * 0.5);
    tone(o, t, 0.35, { type: 'sine', f0: 2400 + Math.random() * 800, f1: 900, v: 0.35 });
    noise(o, t, 0.08, { type: 'highpass', f0: 4000, f1: 3000, v: 0.4 });
  },
  clang(pan = 0, vol = 1) {
    if (!this.ok()) return; const t = ctx.currentTime, o = out(pan, vol * 0.7);
    for (const f of [520, 1240, 1960]) tone(o, t, 0.4, { type: 'triangle', f0: f, f1: f * 0.92, v: 0.18 });
    noise(o, t, 0.15, { f0: 3000, f1: 500, v: 0.5 });
  },
  wood(pan = 0, vol = 1) {
    if (!this.ok()) return; const t = ctx.currentTime, o = out(pan, vol);
    noise(o, t, 0.4, { type: 'bandpass', f0: 900, f1: 300, q: 1.5, v: 0.9 });
    for (let i = 0; i < 4; i++) noise(o, t + Math.random() * 0.15, 0.06, { type: 'bandpass', f0: 1800, f1: 1200, q: 3, v: 0.5 });
  },
  pickup() {
    if (!this.ok()) return; const t = ctx.currentTime, o = out(0, 0.5);
    [523, 659, 784, 1046].forEach((f, i) => tone(o, t + i * 0.06, 0.18, { type: 'triangle', f0: f, v: 0.4 }));
  },
  shield() {
    if (!this.ok()) return; const t = ctx.currentTime, o = out(0, 0.5);
    tone(o, t, 0.6, { type: 'sawtooth', f0: 200, f1: 900, v: 0.15 });
    tone(o, t, 0.6, { type: 'sine', f0: 400, f1: 1600, v: 0.3 });
  },
  empty() {
    if (!this.ok()) return; const t = ctx.currentTime, o = out(0, 0.3);
    tone(o, t, 0.08, { type: 'square', f0: 180, f1: 150, v: 0.2 });
  },
  click() {
    if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime, o = out(0, 0.3);
    tone(o, t, 0.06, { type: 'triangle', f0: 1200, f1: 800, v: 0.3 });
  },
  horn() {
    if (!this.ok()) return; const t = ctx.currentTime, o = out(0, 0.35);
    for (const f of [220, 277, 330]) { tone(o, t, 0.5, { type: 'sawtooth', f0: f, v: 0.12, a: 0.05 }); tone(o, t + 0.55, 0.7, { type: 'sawtooth', f0: f * 1.5, v: 0.12, a: 0.05 }); }
  },
  fanfare(win = true) {
    if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime, o = out(0, 0.4);
    const seq = win ? [392, 523, 659, 784, 1046] : [392, 349, 311, 262];
    seq.forEach((f, i) => tone(o, t + i * 0.14, 0.35, { type: 'triangle', f0: f, v: 0.35 }));
  },
  // continuous engine rumble per player tank
  engine(id, speed01, pan = 0) {
    if (!ctx || ctx.state !== 'running') return;
    let e = engines.get(id);
    if (!e) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 40;
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 20;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
      const g = ctx.createGain(); g.gain.value = 0;
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      o.connect(f); o2.connect(f); f.connect(g);
      if (p) { g.connect(p); p.connect(sfx); } else g.connect(sfx);
      o.start(); o2.start();
      e = { o, o2, f, g, p }; engines.set(id, e);
    }
    const t = ctx.currentTime, on = this.enabled ? 1 : 0, dead = speed01 < 0;
    speed01 = Math.max(0, Math.min(1, speed01));
    e.o.frequency.setTargetAtTime(38 + speed01 * 40, t, 0.1);
    e.o2.frequency.setTargetAtTime(19 + speed01 * 20, t, 0.1);
    e.f.frequency.setTargetAtTime(200 + speed01 * 500, t, 0.1);
    e.g.gain.setTargetAtTime(dead ? 0 : on * (0.05 + speed01 * 0.09), t, 0.1);
    if (e.p) e.p.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.1);
  },
  stopEngines() {
    if (!ctx) return;
    for (const e of engines.values()) e.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
  },
};
