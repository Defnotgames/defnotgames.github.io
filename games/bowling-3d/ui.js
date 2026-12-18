// Strike Zone — scoresheet rendering (DOM + overhead monitor canvas) and practice setups.
import { scoreGame, turnState, PIN_LAYOUT } from './scoring.js';

export const SETUPS = [
  { name: 'Full rack', pins: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  { name: '7-10 split', pins: [7, 10] },
  { name: '10 pin', pins: [10] },
  { name: '7 pin', pins: [7] },
  { name: '4-6 split', pins: [4, 6] },
  { name: 'Big Four', pins: [4, 6, 7, 10] },
  { name: 'Greek Church', pins: [4, 6, 7, 9, 10] },
  { name: 'Bucket', pins: [2, 4, 5, 8] },
  { name: '3-10 baby split', pins: [3, 10] },
  { name: '2-7 baby split', pins: [2, 7] },
  { name: 'Washout', pins: [1, 2, 4, 10] },
  { name: 'Lily (5-7-10)', pins: [5, 7, 10] },
];

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function setupSVG(pins) {
  // Bowler's view from above: back row (7-10) at top.
  let s = '<svg width="74" height="52" viewBox="-2.2 -0.6 4.4 3.9" aria-hidden="true">';
  PIN_LAYOUT.forEach(([x, r], i) => {
    const on = pins.includes(i + 1);
    s += `<circle cx="${x}" cy="${3 - r * 0.87}" r="0.33" fill="${on ? '#ffffff' : 'none'}" stroke="${on ? '#ff3fb4' : 'rgba(255,255,255,0.25)'}" stroke-width="0.09"/>`;
  });
  return s + '</svg>';
}

export function sheetHTML(p, isCur, curFrame) {
  const s = scoreGame(p.rolls);
  let h = `<div class="srow ${isCur ? 'cur' : ''}"><div class="nm">${esc(p.name)}</div>`;
  s.frames.forEach((f, i) => {
    const ten = i === 9;
    h += `<div class="fr ${ten ? 'ten' : ''} ${i === curFrame ? 'now' : ''}"><div class="fn">${i + 1}</div><div class="bx">`;
    const n = ten ? 3 : 2;
    for (let k = 0; k < n; k++) {
      const m = f.marks[k] ?? '';
      const cls = (m === 'X' ? 'x' : m === '/' ? 'sp' : '') + (p.splits && p.splits[`${i}-${k}`] ? ' split' : '');
      h += `<b class="${cls}">${m}</b>`;
    }
    h += `</div><div class="tot">${f.score ?? ''}</div></div>`;
  });
  return h + `<div class="total">${s.total}</div></div>`;
}

/** Overhead monitor: a retro CRT-style scoreboard. */
export function drawMonitor(c, players, cur, mode) {
  const x = c.getContext('2d');
  const W = c.width, H = c.height;
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0b1446'); g.addColorStop(1, '#050a26');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = '#ff3fb4'; x.fillRect(0, 0, W, 64);
  x.font = 'italic 900 42px system-ui, sans-serif'; x.textBaseline = 'middle'; x.textAlign = 'left';
  x.fillStyle = '#fff'; x.fillText('LANE 12', 24, 34);
  x.textAlign = 'right'; x.fillStyle = '#ffde59';
  x.fillText(mode === 'practice' ? 'PRACTICE' : 'STRIKE ZONE', W - 24, 34);
  if (mode === 'practice' || !players.length) {
    x.textAlign = 'center'; x.fillStyle = '#3fe6ff'; x.font = 'italic 900 90px system-ui, sans-serif';
    x.fillText('PRACTICE', W / 2, H / 2 + 20);
  } else {
    const rows = players.length;
    const rh = Math.min(140, (H - 90) / rows);
    const fw = (W - 210 - 90) / 10.5;
    players.forEach((p, ri) => {
      const y0 = 78 + ri * rh;
      const s = scoreGame(p.rolls);
      const ts = turnState(p.rolls);
      if (ri === cur) { x.fillStyle = 'rgba(63,230,255,0.18)'; x.fillRect(6, y0, W - 12, rh - 6); }
      x.fillStyle = ri === cur ? '#ffde59' : '#ffffff';
      x.textAlign = 'left'; x.font = `bold ${Math.round(rh * 0.32)}px system-ui, sans-serif`;
      x.fillText(p.name.slice(0, 9).toUpperCase(), 16, y0 + rh * 0.45);
      s.frames.forEach((f, i) => {
        const fx = 200 + i * fw, w = i === 9 ? fw * 1.5 : fw;
        x.strokeStyle = 'rgba(255,255,255,0.35)'; x.lineWidth = 2; x.strokeRect(fx, y0 + 4, w, rh - 14);
        if (ri === cur && i === ts.frame) { x.strokeStyle = '#3fe6ff'; x.lineWidth = 4; x.strokeRect(fx, y0 + 4, w, rh - 14); }
        x.font = `bold ${Math.round(rh * 0.24)}px system-ui, sans-serif`; x.textAlign = 'center';
        const n = i === 9 ? 3 : 2, bw = w / (i === 9 ? 3 : 2.4);
        for (let k = 0; k < n; k++) {
          const m = f.marks[k] ?? '';
          x.fillStyle = m === 'X' ? '#ffde59' : m === '/' ? '#3fe6ff' : '#fff';
          x.fillText(m, fx + w - bw * (n - k) + bw / 2, y0 + rh * 0.25);
        }
        x.fillStyle = '#fff'; x.font = `bold ${Math.round(rh * 0.28)}px system-ui, sans-serif`;
        if (f.score !== null) x.fillText(String(f.score), fx + w / 2, y0 + rh * 0.62);
      });
      x.textAlign = 'right'; x.fillStyle = '#ffde59'; x.font = `900 ${Math.round(rh * 0.42)}px system-ui, sans-serif`;
      x.fillText(String(s.total), W - 16, y0 + rh * 0.45);
    });
  }
  // scanlines
  x.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 0; y < H; y += 4) x.fillRect(0, y, W, 1);
}
