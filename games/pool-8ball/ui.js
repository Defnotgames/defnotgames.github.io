// Corner Pocket — small DOM helpers for the HUD: banners, toast, action bar, mini balls.
const $ = (id) => document.getElementById(id);

const BALL_COLORS = ['#f6f1e2', '#f4bf14', '#1d3fae', '#cf2219', '#4d2a8c', '#ef6511', '#11743c', '#7d1a13', '#111111'];
export function miniBall(id, gone) {
  const col = BALL_COLORS[id <= 8 ? id : id - 8];
  const bg = id >= 9 ? `linear-gradient(180deg, #f6f1e2 28%, ${col} 28%, ${col} 72%, #f6f1e2 72%)` : col;
  return `<div class="mini${gone ? ' gone' : ''}" style="background:${bg}"><i>${id}</i></div>`;
}


export function banner(html, kind = 'info', ms = 2500) {
  const box = $('banners');
  while (box.children.length > 2) box.firstChild.remove();
  const d = document.createElement('div');
  d.className = 'banner ' + kind; d.innerHTML = html;
  box.appendChild(d);
  setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 400); }, ms);
}
export function clearBanners() { $('banners').innerHTML = ''; }
export function toast(text, ms = 2600) {
  const t = $('toast'); t.textContent = text; t.classList.remove('hidden');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.add('hidden'), ms);
}

let actionCb = null;
export function setActionBar(text, btn, cb) {
  const bar = $('actionBar');
  if (!text) { bar.classList.add('hidden'); actionCb = null; $('actionBtn').disabled = false; return; }
  bar.classList.remove('hidden');
  $('actionText').textContent = text;
  $('actionBtn').classList.toggle('hidden', !btn);
  if (btn) $('actionBtn').textContent = btn;
  actionCb = cb || null;
}

$('actionBtn').addEventListener('click', () => { actionCb && actionCb(); });

