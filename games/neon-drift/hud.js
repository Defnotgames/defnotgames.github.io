// Per-player heads-up display (DOM + small canvases).
export function fmtTime(ms) {
  if (!isFinite(ms) || ms <= 0) return '--:--.---';
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000), r = Math.floor(ms % 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}
const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] || 'th');

export class HUD {
  constructor(root, idx, label, accent) {
    this.idx = idx;
    const el = (this.el = document.createElement('div'));
    el.className = 'hud p' + idx;
    el.innerHTML = `
      <div class="hud-tl">
        <div class="hud-pos"><span class="pn">-</span><span class="po">/6</span></div>
        <div class="hud-lap">LAP <b class="ln">1</b><span class="lt">/3</span></div>
        <div class="hud-tag" style="--acc:${accent}">${label}</div>
      </div>
      <div class="hud-tr">
        <div class="hud-cur">0:00.000</div>
        <div class="hud-row"><span>LAST</span><b class="hl">--:--.---</b></div>
        <div class="hud-row"><span>BEST</span><b class="hb">--:--.---</b></div>
        <div class="hud-delta"></div>
      </div>
      <canvas class="hud-map" width="340" height="340"></canvas>
      <canvas class="hud-speedo" width="360" height="360"></canvas>
      <div class="hud-msg"></div>
      <div class="hud-sub"></div>
      <div class="hud-wrong">WRONG WAY</div>
      <div class="hud-lights"><i></i><i></i><i></i><i></i><i></i></div>`;
    root.appendChild(el);
    this.q = (s) => el.querySelector(s);
    this.pn = this.q('.pn'); this.po = this.q('.po'); this.ln = this.q('.ln'); this.lt = this.q('.lt');
    this.cur = this.q('.hud-cur'); this.hl = this.q('.hl'); this.hb = this.q('.hb'); this.delta = this.q('.hud-delta');
    this.map = this.q('.hud-map'); this.mctx = this.map.getContext('2d');
    this.speedo = this.q('.hud-speedo'); this.sctx = this.speedo.getContext('2d');
    this.msg = this.q('.hud-msg'); this.sub = this.q('.hud-sub');
    this.wrong = this.q('.hud-wrong');
    this.lights = [...el.querySelectorAll('.hud-lights i')];
    this.lightsBox = this.q('.hud-lights');
    this.msgT = 0; this.subT = 0;
    this._last = {};
  }

  setRect(left, top, width, height, compact) {
    Object.assign(this.el.style, { left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px' });
    this.el.classList.toggle('compact', !!compact);
  }

  setMinimap(mm, cars) {
    // pre-render the track outline
    const S = 340, pad = 26;
    const w = mm.maxx - mm.minx, h = mm.maxz - mm.minz;
    const sc = (S - pad * 2) / Math.max(w, h);
    const ox = (S - w * sc) / 2, oz = (S - h * sc) / 2;
    this.mapT = (x, z) => [ox + (x - mm.minx) * sc, oz + (z - mm.minz) * sc];
    const c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d');
    g.lineJoin = 'round'; g.lineCap = 'round';
    const path = () => { g.beginPath(); mm.pts.forEach(([x, z], i) => { const [a, b] = this.mapT(x, z); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.closePath(); };
    path(); g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 22; g.stroke();
    path(); g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 9; g.stroke();
    path(); g.strokeStyle = 'rgba(40,30,70,1)'; g.lineWidth = 5; g.stroke();
    const [sx, sz] = this.mapT(mm.pts[0][0], mm.pts[0][1]);
    g.fillStyle = '#fff'; g.fillRect(sx - 7, sz - 2, 14, 4);
    this.mapBg = c;
  }

  drawMinimap(cars, me) {
    const g = this.mctx;
    g.clearRect(0, 0, 340, 340);
    if (this.mapBg) g.drawImage(this.mapBg, 0, 0);
    for (const c of cars) {
      if (c === me) continue;
      const [x, y] = this.mapT(c.x, c.z);
      g.beginPath();
      if (c.ghost) { g.strokeStyle = '#7ff'; g.lineWidth = 3; g.arc(x, y, 7, 0, 7); g.stroke(); continue; }
      g.fillStyle = c.css || '#aaa';
      g.arc(x, y, c.human ? 9 : 7, 0, 7); g.fill();
      g.lineWidth = 2; g.strokeStyle = '#000'; g.stroke();
    }
    const [x, y] = this.mapT(me.x, me.z);
    g.save();
    g.translate(x, y); g.rotate(-me.h + Math.PI);
    g.beginPath(); g.moveTo(0, -15); g.lineTo(10, 11); g.lineTo(0, 6); g.lineTo(-10, 11); g.closePath();
    g.fillStyle = me.css || '#fff'; g.fill();
    g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke();
    g.restore();
  }

  drawSpeedo(car) {
    const g = this.sctx, S = 360, cx = S / 2, cy = S / 2, R = 150;
    g.clearRect(0, 0, S, S);
    const kmh = Math.max(0, car.vF) * 3.6;
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
    const frac = Math.min(1, kmh / 320);
    g.lineCap = 'round';
    // backing
    g.beginPath(); g.arc(cx, cy, R, a0, a1); g.lineWidth = 22; g.strokeStyle = 'rgba(10,6,24,0.65)'; g.stroke();
    // ticks
    for (let k = 0; k <= 16; k++) {
      const a = a0 + (a1 - a0) * (k / 16);
      const r0 = k % 2 ? R - 18 : R - 28;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * (R - 8), cy + Math.sin(a) * (R - 8));
      g.lineWidth = k % 2 ? 2 : 4; g.strokeStyle = 'rgba(255,255,255,0.55)'; g.stroke();
    }
    const grd = g.createLinearGradient(0, S, S, 0);
    grd.addColorStop(0, '#19e6ff'); grd.addColorStop(0.6, '#b84dff'); grd.addColorStop(1, '#ff2bd6');
    g.beginPath(); g.arc(cx, cy, R, a0, a0 + (a1 - a0) * frac); g.lineWidth = 16; g.strokeStyle = grd;
    g.shadowColor = '#ff2bd6'; g.shadowBlur = 18; g.stroke(); g.shadowBlur = 0;
    // boost meter ring
    const bm = car.boostMeter / 100;
    g.beginPath(); g.arc(cx, cy, R - 44, a0, a1); g.lineWidth = 10; g.strokeStyle = 'rgba(255,255,255,0.1)'; g.stroke();
    if (bm > 0.005) {
      g.beginPath(); g.arc(cx, cy, R - 44, a0, a0 + (a1 - a0) * bm); g.lineWidth = 10;
      g.strokeStyle = car.boosting ? '#fff' : '#ffb02b'; g.shadowColor = '#ffb02b'; g.shadowBlur = car.boosting ? 20 : 8; g.stroke(); g.shadowBlur = 0;
    }
    g.fillStyle = '#fff';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 92px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    g.fillText(String(Math.round(kmh)), cx, cy - 4);
    g.font = '700 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.fillText('KM/H', cx, cy + 50);
    // drift charge pips
    if (car.drifting) {
      const t = car.driftTime;
      const tier = t > 3.4 ? 3 : t > 2.0 ? 2 : t > 0.9 ? 1 : 0;
      const cols = ['#666', '#19e6ff', '#ffb02b', '#ff2bd6'];
      for (let k = 0; k < 3; k++) {
        g.beginPath(); g.arc(cx - 30 + k * 30, cy + 88, 9, 0, 7);
        g.fillStyle = k < tier ? cols[tier] : 'rgba(255,255,255,0.18)';
        g.fill();
      }
    } else {
      g.font = '700 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      g.fillStyle = 'rgba(255,180,43,0.85)';
      g.fillText('BOOST', cx, cy + 88);
    }
  }

  setText(node, key, val) {
    if (this._last[key] !== val) { this._last[key] = val; node.textContent = val; }
  }

  update(dt, car, info) {
    this.setText(this.pn, 'pn', info.pos ? String(info.pos) : '');
    if (!info.pos) this.pn.parentNode.style.display = 'none';
    this.setText(this.po, 'po', info.total ? `/${info.total}` : '');
    this.setText(this.ln, 'ln', String(Math.min(info.lap, info.laps)));
    this.setText(this.lt, 'lt', `/${info.laps}`);
    this.setText(this.cur, 'cur', fmtTime(info.lapTime));
    this.setText(this.hl, 'hl', fmtTime(info.last));
    this.setText(this.hb, 'hb', fmtTime(info.best));
    this.wrong.classList.toggle('on', info.wrongWay);
    if (this.msgT > 0) { this.msgT -= dt; if (this.msgT <= 0) this.msg.classList.remove('on'); }
    if (this.subT > 0) { this.subT -= dt; if (this.subT <= 0) this.sub.classList.remove('on'); }
  }

  message(text, dur = 1.6, cls = '') {
    this.msg.textContent = text;
    this.msg.className = 'hud-msg on ' + cls;
    void this.msg.offsetWidth;
    this.msgT = dur;
  }
  subMessage(text, dur = 1.4, cls = '') {
    this.sub.textContent = text;
    this.sub.className = 'hud-sub on ' + cls;
    this.subT = dur;
  }
  setDelta(ms) {
    if (ms === null) { this.delta.textContent = ''; return; }
    const s = (ms >= 0 ? '+' : '−') + (Math.abs(ms) / 1000).toFixed(2);
    this.delta.textContent = s;
    this.delta.className = 'hud-delta ' + (ms <= 0 ? 'good' : 'bad');
  }
  setLights(n, go) {
    this.lightsBox.classList.toggle('on', n > 0 || go);
    this.lights.forEach((l, i) => { l.className = go ? 'go' : i < n ? 'red' : ''; });
  }
  hideLights() { this.lightsBox.classList.remove('on'); }
  posLabel(n) { return ordinal(n); }
  destroy() { this.el.remove(); }
}
export { ordinal };
