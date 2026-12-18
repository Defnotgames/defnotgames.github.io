// Strike Zone — all sound is synthesised with Web Audio (no files).
let ctx = null, master = null, sfx = null, amb = null, noiseBuf = null;
let muted = false;
let rollNodes = null;
let lastPinSound = 0, pinSoundsThisWindow = 0, windowStart = 0;

try { muted = localStorage.getItem('sz-muted') === '1'; } catch {}

export function isMuted() { return muted; }
export function setMuted(m) {
  muted = m;
  try { localStorage.setItem('sz-muted', m ? '1' : '0'); } catch {}
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.05);
}

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp); comp.connect(ctx.destination);
  sfx = ctx.createGain(); sfx.gain.value = 1; sfx.connect(master);
  amb = ctx.createGain(); amb.gain.value = 0.5; amb.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  startAmbience();
}

export function suspendAudio(s) {
  if (!ctx) return;
  if (s) ctx.suspend(); else ctx.resume();
}

function noise(loop = false) {
  const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = loop;
  n.playbackRate.value = 0.8 + Math.random() * 0.4;
  return n;
}
function env(g, t, a, peak, dec) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
}

function startAmbience() {
  // Low crowd murmur of a busy alley.
  const n = noise(true);
  const lp = ctx.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 420; lp.Q.value = 0.6;
  const g = ctx.createGain(); g.gain.value = 0.035;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
  const lg = ctx.createGain(); lg.gain.value = 0.015;
  lfo.connect(lg); lg.connect(g.gain);
  n.connect(lp); lp.connect(g); g.connect(amb);
  n.start(); lfo.start();
  // Distant crashes from other lanes.
  const distant = () => {
    if (!ctx) return;
    if (ctx.state === 'running' && !muted) pinCrash(0.12 + Math.random() * 0.12, true);
    setTimeout(distant, 5000 + Math.random() * 9000);
  };
  setTimeout(distant, 4000);
}

export function uiBlip(hi = false) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'triangle';
  o.frequency.setValueAtTime(hi ? 880 : 520, t);
  o.frequency.exponentialRampToValueAtTime(hi ? 1320 : 700, t + 0.06);
  const g = ctx.createGain(); env(g, t, 0.005, 0.12, 0.09);
  o.connect(g); g.connect(sfx); o.start(t); o.stop(t + 0.15);
}

/** Continuous rolling rumble; call updateRoll(speed, onLane) each frame while rolling. */
export function startRoll() {
  if (!ctx || rollNodes) return;
  const n = noise(true);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 1.2;
  const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 600;
  const g = ctx.createGain(); g.gain.value = 0;
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 48;
  const og = ctx.createGain(); og.gain.value = 0;
  n.connect(lp); lp.connect(lp2); lp2.connect(g); g.connect(sfx);
  o.connect(og); og.connect(sfx);
  n.start(); o.start();
  rollNodes = { n, lp, g, o, og };
}
export function updateRoll(speed, mode) {
  if (!rollNodes) return;
  const t = ctx.currentTime;
  const v = Math.min(1, speed / 9);
  const gain = mode === 'lane' ? 0.55 * v : mode === 'gutter' ? 0.35 * v : 0;
  rollNodes.g.gain.setTargetAtTime(gain, t, 0.05);
  rollNodes.og.gain.setTargetAtTime(gain * 0.5, t, 0.05);
  rollNodes.lp.frequency.setTargetAtTime(mode === 'gutter' ? 520 : 180 + v * 160, t, 0.1);
  rollNodes.o.frequency.setTargetAtTime(mode === 'gutter' ? 70 : 40 + v * 20, t, 0.1);
}
export function stopRoll() {
  if (!rollNodes) return;
  const r = rollNodes; rollNodes = null;
  const t = ctx.currentTime;
  r.g.gain.setTargetAtTime(0, t, 0.08); r.og.gain.setTargetAtTime(0, t, 0.08);
  setTimeout(() => { try { r.n.stop(); r.o.stop(); } catch {} }, 600);
}

export function ballDrop() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.25);
  const g = ctx.createGain(); env(g, t, 0.004, 0.7, 0.3);
  o.connect(g); g.connect(sfx); o.start(t); o.stop(t + 0.4);
  const n = noise(); const bp = ctx.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 900;
  const ng = ctx.createGain(); env(ng, t, 0.002, 0.25, 0.08);
  n.connect(bp); bp.connect(ng); ng.connect(sfx); n.start(t); n.stop(t + 0.15);
}

/** One wooden "clack" — pins hitting pins or the deck. */
export function pinClack(intensity, kind = 'pin') {
  if (!ctx) return;
  const now = ctx.currentTime;
  if (now - windowStart > 0.05) { windowStart = now; pinSoundsThisWindow = 0; }
  if (pinSoundsThisWindow++ > 4) return;
  lastPinSound = now;
  const t = now + Math.random() * 0.006;
  const v = Math.min(1, intensity / 5);
  const f = kind === 'ball' ? 520 + Math.random() * 120 : kind === 'deck' ? 380 + Math.random() * 150 : 900 + Math.random() * 900;
  const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.08);
  const g = ctx.createGain(); env(g, t, 0.002, 0.22 * v + 0.02, kind === 'deck' ? 0.12 : 0.07);
  o.connect(g); g.connect(sfx); o.start(t); o.stop(t + 0.2);
  const n = noise(); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
  bp.frequency.value = kind === 'ball' ? 1400 : 2600 + Math.random() * 1800; bp.Q.value = 2.5;
  const ng = ctx.createGain(); env(ng, t, 0.001, 0.5 * v + 0.03, 0.05);
  n.connect(bp); bp.connect(ng); ng.connect(sfx); n.start(t); n.stop(t + 0.1);
}

/** Big crash — a burst of overlapping clacks. */
export function pinCrash(strength = 1, distant = false) {
  if (!ctx) return;
  const t0 = ctx.currentTime;
  const out = ctx.createGain(); out.gain.value = distant ? 0.25 : 1;
  let dest = out;
  if (distant) {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    out.connect(lp); lp.connect(amb); dest = out;
  } else out.connect(sfx);
  const count = Math.round(8 + strength * 18);
  for (let i = 0; i < count; i++) {
    const t = t0 + Math.pow(Math.random(), 1.8) * (0.5 + strength * 0.4);
    const f = 700 + Math.random() * 1600;
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const g = ctx.createGain(); env(g, t, 0.002, (0.06 + Math.random() * 0.12) * strength, 0.06 + Math.random() * 0.05);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.2);
  }
  const n = noise(); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 0.7;
  const ng = ctx.createGain(); env(ng, t0, 0.004, 0.5 * strength, 0.5);
  n.connect(bp); bp.connect(ng); ng.connect(dest); n.start(t0); n.stop(t0 + 0.8);
}

export function gutterThunk() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.2);
  const g = ctx.createGain(); env(g, t, 0.003, 0.4, 0.25);
  o.connect(g); g.connect(sfx); o.start(t); o.stop(t + 0.35);
}

/** Crowd reaction: kind = 'cheer' | 'big' | 'aww' | 'clap'. */
export function crowd(kind = 'cheer') {
  if (!ctx) return;
  const t = ctx.currentTime;
  const dur = kind === 'big' ? 3.2 : kind === 'aww' ? 1.4 : kind === 'clap' ? 1.6 : 2.2;
  const out = ctx.createGain(); out.gain.value = kind === 'big' ? 0.55 : kind === 'aww' ? 0.4 : 0.38; out.connect(sfx);
  if (kind !== 'clap') {
    // Voices: noise through moving formant filters.
    const formants = kind === 'aww' ? [[700, 300], [1100, 600], [2400, 2000]] : [[800, 1000], [1250, 1600], [2600, 3000]];
    for (const [f0, f1] of formants) {
      const n = noise(true);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
      bp.frequency.setValueAtTime(f0, t); bp.frequency.linearRampToValueAtTime(f1, t + dur * 0.5);
      if (kind === 'aww') bp.frequency.linearRampToValueAtTime(f0 * 0.7, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5, t + 0.15);
      g.gain.setValueAtTime(0.5, t + dur * 0.45);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      n.connect(bp); bp.connect(g); g.connect(out); n.start(t); n.stop(t + dur + 0.1);
    }
  }
  if (kind !== 'aww') {
    // Applause: many tiny noise claps.
    const claps = kind === 'big' ? 160 : 90;
    for (let i = 0; i < claps; i++) {
      const ct = t + 0.1 + Math.random() * (dur - 0.2) * Math.pow(Math.random(), 0.6);
      const n = noise(); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
      bp.frequency.value = 1200 + Math.random() * 1800; bp.Q.value = 1.2;
      const g = ctx.createGain(); env(g, ct, 0.001, 0.12 + Math.random() * 0.12, 0.03);
      n.connect(bp); bp.connect(g); g.connect(out); n.start(ct); n.stop(ct + 0.06);
    }
  }
}

/** Pinsetter machinery: whirr + clunks over `dur` seconds. */
export function machine(dur = 3) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 52;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.3);
  g.gain.setValueAtTime(0.09, t + dur - 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(lp); lp.connect(g); g.connect(sfx); o.start(t); o.stop(t + dur + 0.1);
  for (const dt of [0.05, dur * 0.35, dur * 0.7, dur - 0.3]) {
    const ct = t + dt;
    const k = ctx.createOscillator(); k.type = 'square'; k.frequency.setValueAtTime(140, ct);
    k.frequency.exponentialRampToValueAtTime(60, ct + 0.08);
    const kl = ctx.createBiquadFilter(); kl.type = 'lowpass'; kl.frequency.value = 500;
    const kg = ctx.createGain(); env(kg, ct, 0.002, 0.16, 0.1);
    k.connect(kl); kl.connect(kg); kg.connect(sfx); k.start(ct); k.stop(ct + 0.2);
  }
}

export function fanfare(level = 1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const notes = level >= 3 ? [523, 659, 784, 1047, 1319] : level === 2 ? [523, 659, 784, 1047] : [659, 784, 1047];
  notes.forEach((f, i) => {
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
    const g = ctx.createGain(); env(g, t + i * 0.09, 0.01, 0.07, 0.25 + (i === notes.length - 1 ? 0.4 : 0));
    o.connect(lp); lp.connect(g); g.connect(sfx); o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.8);
  });
}
