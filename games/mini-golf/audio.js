// Putt Planet — procedural Web Audio sound effects.
let ctx = null, master = null, sfx = null, amb = null;
let muted = false;
try { muted = localStorage.getItem('pp-muted') === '1'; } catch {}
const last = {};

export function isMuted() { return muted; }
export function setMuted(m) {
  muted = m;
  try { localStorage.setItem('pp-muted', m ? '1' : '0'); } catch {}
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.05);
}

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9; master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(master);
  sfx = ctx.createGain(); sfx.gain.value = 0.8; sfx.connect(comp);
  amb = ctx.createGain(); amb.gain.value = 0.0; amb.connect(master);
  startAmbience();
}

let noiseBuf = null;
function noise() {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; return s;
}
function env(g, t, a, peak, d) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function tone(freq, type, t, a, peak, d, dest = sfx, freqEnd) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + a + d);
  env(g, t, a, peak, d);
  o.connect(g).connect(dest); o.start(t); o.stop(t + a + d + 0.05);
}
function burst(t, dur, peak, filterType, f0, f1, q = 1, dest = sfx) {
  const n = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = filterType; f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur); f.Q.value = q;
  env(g, t, 0.004, peak, dur);
  n.connect(f).connect(g).connect(dest); n.start(t, Math.random() * 1.5); n.stop(t + dur + 0.05);
}
function throttle(k, ms) { const n = performance.now(); if (last[k] && n - last[k] < ms) return false; last[k] = n; return true; }

export const sfxPlay = {
  putt(v) {
    if (!ctx) return; const t = ctx.currentTime, k = Math.min(1, v / 12);
    tone(1500, 'triangle', t, 0.002, 0.25 + k * 0.3, 0.05);
    tone(420, 'sine', t, 0.002, 0.3 + k * 0.3, 0.09);
    burst(t, 0.04, 0.25 + k * 0.3, 'highpass', 2500);
  },
  wall(v) {
    if (!ctx || v < 0.25 || !throttle('wall', 45)) return; const t = ctx.currentTime, k = Math.min(1, v / 8);
    tone(210 + Math.random() * 30, 'sine', t, 0.002, 0.15 + k * 0.5, 0.11, sfx, 120);
    burst(t, 0.05, 0.1 + k * 0.35, 'bandpass', 900, 500, 2);
  },
  post(v) { this.wall(v); },
  block(v) { if (!ctx || !throttle('block', 60)) return; const t = ctx.currentTime; tone(160, 'square', t, 0.002, 0.12, 0.08, sfx, 90); burst(t, 0.06, 0.2, 'lowpass', 1200); },
  hammer(v) { if (!ctx || !throttle('ham', 80)) return; const t = ctx.currentTime; tone(110, 'sine', t, 0.002, 0.6, 0.18, sfx, 60); burst(t, 0.08, 0.35, 'lowpass', 900); },
  spinner(v) { this.block(v); },
  blade(v) { if (!ctx || !throttle('blade', 80)) return; const t = ctx.currentTime; burst(t, 0.09, 0.35, 'bandpass', 600, 300, 3); tone(140, 'sine', t, 0.002, 0.3, 0.1); },
  bumper(v) {
    if (!ctx || !throttle('bump', 60)) return; const t = ctx.currentTime;
    tone(520, 'square', t, 0.003, 0.15, 0.16, sfx, 880); tone(260, 'sine', t, 0.003, 0.35, 0.2, sfx, 520);
  },
  land(v) { if (!ctx || !throttle('land', 70)) return; const t = ctx.currentTime, k = Math.min(1, v / 6); tone(140, 'sine', t, 0.002, 0.2 + k * 0.4, 0.12, sfx, 70); },
  sandland(v) { this.sand(v); },
  sand() { if (!ctx || !throttle('sand', 150)) return; const t = ctx.currentTime; burst(t, 0.28, 0.35, 'bandpass', 2600, 900, 0.8); },
  lip() { if (!ctx) return; const t = ctx.currentTime; tone(900, 'triangle', t, 0.002, 0.2, 0.06); tone(700, 'triangle', t + 0.06, 0.002, 0.15, 0.06); },
  cup() {
    if (!ctx) return; const t = ctx.currentTime;
    // rattle + clunk
    for (let i = 0; i < 4; i++) tone(1100 - i * 120, 'triangle', t + i * 0.055, 0.002, 0.18 - i * 0.03, 0.05);
    tone(180, 'sine', t + 0.26, 0.002, 0.7, 0.2, sfx, 90);
    burst(t + 0.26, 0.08, 0.4, 'lowpass', 1400);
  },
  splash() {
    if (!ctx) return; const t = ctx.currentTime;
    burst(t, 0.6, 0.7, 'lowpass', 3500, 300, 0.7);
    burst(t + 0.05, 0.35, 0.3, 'bandpass', 1400, 600, 1.5);
    tone(500, 'sine', t, 0.002, 0.15, 0.2, sfx, 150);
  },
  pipe() { if (!ctx) return; const t = ctx.currentTime; burst(t, 0.9, 0.3, 'bandpass', 300, 1400, 6); tone(300, 'sine', t, 0.02, 0.15, 0.8, sfx, 700); },
  loop() { if (!ctx) return; const t = ctx.currentTime; burst(t, 0.6, 0.18, 'bandpass', 500, 2000, 4); },
  fall() {},
  pathexit() {},
  whoosh() { if (!ctx) return; const t = ctx.currentTime; burst(t, 0.5, 0.18, 'bandpass', 400, 1600, 2); },
  click() { if (!ctx) return; const t = ctx.currentTime; tone(1200, 'sine', t, 0.001, 0.12, 0.03); },
  tick(p) { if (!ctx || !throttle('tick', 40)) return; const t = ctx.currentTime; tone(500 + p * 900, 'sine', t, 0.001, 0.05, 0.02); },
  fanfare(big) {
    if (!ctx) return; const t = ctx.currentTime;
    const notes = big ? [523, 659, 784, 1047, 784, 1047, 1319] : [523, 659, 784, 1047];
    notes.forEach((f, i) => { tone(f, 'triangle', t + i * 0.11, 0.01, 0.22, 0.25); tone(f / 2, 'sine', t + i * 0.11, 0.01, 0.12, 0.3); });
    if (big) for (let i = 0; i < 10; i++) burst(t + 0.2 + Math.random() * 1.2, 0.08, 0.25, 'highpass', 3000);
  },
  sad() { if (!ctx) return; const t = ctx.currentTime; [392, 370, 349, 330].forEach((f, i) => tone(f, 'triangle', t + i * 0.18, 0.01, 0.15, 0.3)); },
};

function startAmbience() {
  // gentle surf: looping noise through a slowly modulated lowpass
  const n = noise(); n.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
  const g = ctx.createGain(); g.gain.value = 0.18;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.11;
  const lg = ctx.createGain(); lg.gain.value = 0.12; lfo.connect(lg).connect(g.gain);
  const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.07;
  const lg2 = ctx.createGain(); lg2.gain.value = 250; lfo2.connect(lg2).connect(f.frequency);
  n.connect(f).connect(g).connect(amb);
  n.start(); lfo.start(); lfo2.start();
  amb.gain.setTargetAtTime(0.35, ctx.currentTime, 2);
  // occasional seagull
  const gull = () => {
    if (!ctx) return;
    const t = ctx.currentTime;
    if (!muted) for (let i = 0; i < 2 + (Math.random() * 2 | 0); i++) {
      const o = ctx.createOscillator(), gg = ctx.createGain(); o.type = 'sawtooth';
      const s = t + i * 0.28;
      o.frequency.setValueAtTime(1500, s); o.frequency.exponentialRampToValueAtTime(900, s + 0.22);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 3;
      env(gg, s, 0.02, 0.03, 0.2);
      o.connect(bp).connect(gg).connect(amb); o.start(s); o.stop(s + 0.3);
    }
    setTimeout(gull, 9000 + Math.random() * 14000);
  };
  setTimeout(gull, 5000);
}
