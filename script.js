/**
 * DefNotGames — script.js
 * Home page (featured showcase, library, recently played) + six built-in
 * 2D games that open in a modal. Best scores persist in localStorage.
 * No dependencies, no network requests.
 */

'use strict';

/* ═══════════════════ Helpers & storage ═══════════════════ */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const store = {
  key: 'dng-best-v1',
  all() {
    try { return JSON.parse(localStorage.getItem(this.key)) || {}; }
    catch { return {}; }
  },
  get(id) { return this.all()[id]; },
  set(id, v) {
    const a = this.all();
    a[id] = v;
    localStorage.setItem(this.key, JSON.stringify(a));
  },
};

/* "Recently played": { id: timestamp } under its own key. */
const recent = {
  key: 'dng-recent-v1',
  all() {
    try { return JSON.parse(localStorage.getItem(this.key)) || {}; }
    catch { return {}; }
  },
  touch(id) {
    try {
      const a = this.all();
      a[id] = Date.now();
      localStorage.setItem(this.key, JSON.stringify(a));
    } catch { /* storage unavailable — ignore */ }
  },
};

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ═══════════════════════════════════════════════════════════════════
   NEW 3D GAMES — edit names, taglines and player info HERE.
   Each game lives at games/<slug>/ and ships thumb.jpg + meta.json.
   fmt:  'lap'  best lap in ms, shown m:ss.mmm
         'ai'   AI level beaten (1–4)
         'int'  plain number followed by `unit`
   lower: true when a smaller number is a better score.
   local / online: multiplayer modes (drives badges + the Multiplayer filter).
   ═══════════════════════════════════════════════════════════════════ */
const NEW_GAMES = [
  { slug: 'neon-drift',    name: 'Neon Drift',      genre: 'Racing',   players: '1–2 split-screen',    local: true,  online: false,
    tagline: 'Drift a synthwave circuit and outrun five rivals',
    fmt: 'lap', unit: 'best lap', lower: true,  accent: '#ff4f9a', glyph: 'drift' },
  { slug: 'chess-3d',      name: 'Grandmaster 3D',  genre: 'Strategy', players: '1–2, online',         local: true,  online: true,
    tagline: 'Hand-turned pieces, a real engine, and online play',
    fmt: 'ai', unit: 'AI level', lower: false, accent: '#e8c36a', glyph: 'chess' },
  { slug: 'tank-arena',    name: 'Tank Arena',      genre: 'Action',   players: '1–2 co-op / versus',  local: true,  online: false,
    tagline: 'Ricochet shells through three destructible arenas',
    fmt: 'int', unit: 'pts', lower: false, accent: '#9bd44a', glyph: 'tank' },
  { slug: 'mini-golf',     name: 'Putt Planet',     genre: 'Sports',   players: '1–4 hot-seat',        local: true,  online: false,
    tagline: 'Nine floating holes, windmills, and water hazards',
    fmt: 'int', unit: 'strokes', lower: true,  accent: '#3fe0a2', glyph: 'golf' },
  { slug: 'bowling-3d',    name: 'Strike Zone',     genre: 'Sports',   players: '1–4 hot-seat',        local: true,  online: false,
    tagline: 'Real pin physics in a retro-neon alley',
    fmt: 'int', unit: 'pts', lower: false, accent: '#ff8a3d', glyph: 'bowling' },
  { slug: 'void-squadron', name: 'Void Squadron',   genre: 'Shooter',  players: '1–2 co-op',           local: true,  online: false,
    tagline: 'Barrel-roll through asteroid belts and boss fights',
    fmt: 'int', unit: 'pts', lower: false, accent: '#4de1ff', glyph: 'ship' },
  { slug: 'air-hockey',    name: 'Glow Puck',       genre: 'Arcade',   players: '1–2, online',         local: true,  online: true,
    tagline: 'Lightning-fast air hockey against friends or AI',
    fmt: 'ai', unit: 'AI level', lower: false, accent: '#ff5a4d', glyph: 'puck' },
  { slug: 'rooftop-rush',  name: 'Rooftop Rush',    genre: 'Runner',   players: '1–2 split-screen',    local: true,  online: false,
    tagline: 'Sprint, slide and leap across an endless skyline',
    fmt: 'int', unit: 'm', lower: false, accent: '#ffd23f', glyph: 'roof' },
  { slug: 'pool-8ball',    name: 'Corner Pocket',   genre: 'Sports',   players: '1–2, online',         local: true,  online: true,
    tagline: 'Full 8-ball rules with spin, banks and a sharp AI',
    fmt: 'int', unit: 'shots', lower: true,  accent: '#3fb8a8', glyph: 'pool' },
  { slug: 'buzzer-beater', name: 'Buzzer Beater',   genre: 'Sports',   players: '1–4 hot-seat',        local: true,  online: false,
    tagline: 'Beat the shot clock in a three-point shootout',
    fmt: 'int', unit: 'pts', lower: false, accent: '#ff7a1a', glyph: 'hoop' },
];

/* Slugs shown in the featured showcase, in order. */
const FEATURED = ['neon-drift', 'void-squadron', 'chess-3d', 'tank-arena', 'pool-8ball'];

/* Inline SVG glyphs (64×64, stroke only) used as the fallback art
   when a game's thumb.jpg is missing. */
const GLYPHS = {
  drift:   '<path d="M6 50C20 50 22 32 34 32S48 16 58 16"/><path d="M6 60C22 60 30 44 40 44S52 30 58 28" opacity=".5"/><path d="M50 8l8 8-9 4"/>',
  chess:   '<circle cx="32" cy="17" r="7"/><path d="M26 27h12l5 15H21z"/><path d="M16 50h32v8H16z"/><path d="M20 42h24v8H20z"/>',
  tank:    '<path d="M6 46h52v10H6z"/><path d="M16 34h28v12H16z"/><path d="M44 38h16" stroke-width="5"/><path d="M12 51h40" opacity=".5"/>',
  golf:    '<ellipse cx="32" cy="54" rx="22" ry="6"/><path d="M32 54V8"/><path d="M32 8l18 8-18 8"/><circle cx="14" cy="46" r="4"/>',
  bowling: '<circle cx="22" cy="42" r="14"/><circle cx="17" cy="37" r="1.6"/><circle cx="23" cy="35" r="1.6"/><circle cx="20" cy="42" r="1.6"/><path d="M47 8c-4 4-3 10-1 13-5 6-5 18-1 26h12c4-8 4-20-1-26 2-3 3-9-1-13z"/>',
  ship:    '<path d="M32 6l9 26 15 14-15-4-9 12-9-12-15 4 15-14z"/><path d="M32 22v14"/>',
  puck:    '<circle cx="32" cy="32" r="26"/><path d="M6 32h52" opacity=".5"/><circle cx="22" cy="42" r="10"/><circle cx="44" cy="22" r="5"/>',
  roof:    '<path d="M4 58V38h14v20M18 58V28h12v30M30 58V40h14v18M44 58V32h16v26"/><circle cx="36" cy="12" r="4"/><path d="M36 17l-5 9m5-9l7 7m-7-7l-2 10"/>',
  pool:    '<circle cx="32" cy="32" r="26"/><circle cx="32" cy="32" r="12"/><circle cx="32" cy="28" r="3.5"/><circle cx="32" cy="36" r="4.5"/>',
  hoop:    '<circle cx="32" cy="32" r="26"/><path d="M6 32h52M32 6v52M14 13c9 9 9 29 0 38M50 13c-9 9-9 29 0 38"/>',
};

/* ═══════════════════ Classic game registry (modal games) ═══════════════════ */

/* Little illustrations for the six classics: 320×200 SVG scenes. */
const CLASSIC_ART = {
  snake: `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><pattern id="gs" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#fff" stroke-opacity=".07"/></pattern></defs>
    <rect width="320" height="200" fill="#0f1a12"/><rect width="320" height="200" fill="url(#gs)"/>
    <g fill="#7bdc5a"><rect x="60" y="100" width="20" height="20"/><rect x="80" y="100" width="20" height="20"/><rect x="100" y="100" width="20" height="20"/><rect x="100" y="80" width="20" height="20"/><rect x="100" y="60" width="20" height="20"/><rect x="120" y="60" width="20" height="20"/><rect x="140" y="60" width="20" height="20"/><rect x="160" y="60" width="20" height="20"/></g>
    <rect x="160" y="60" width="20" height="20" fill="#d6ffc7"/><rect x="170" y="66" width="4" height="4" fill="#0f1a12"/>
    <rect x="220" y="120" width="20" height="20" fill="#ff4a3d"/></svg>`,
  '2048': `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="320" height="200" fill="#1b1608"/>
    <g font-family="Impact,'Arial Narrow',sans-serif" font-weight="900" font-size="26" text-anchor="middle" fill="#14110a">
    <rect x="70" y="20" width="76" height="76" fill="#5a4a22"/><rect x="154" y="20" width="76" height="76" fill="#f2b13a"/>
    <text x="192" y="68">128</text>
    <rect x="70" y="104" width="76" height="76" fill="#e7d8a8"/><text x="108" y="152">8</text>
    <rect x="154" y="104" width="76" height="76" fill="#ff7a3a"/><text x="192" y="152">512</text>
    <rect x="238" y="104" width="30" height="76" fill="#3a2f14"/><rect x="238" y="20" width="30" height="76" fill="#3a2f14"/></g></svg>`,
  breakout: `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="320" height="200" fill="#1a0e0d"/>
    <g>${['#ff4a3d', '#ff8a3d', '#ffc400', '#7bdc5a', '#4de1ff'].map((c, r) =>
      Array.from({ length: 7 }, (_, i) => `<rect x="${24 + i * 38}" y="${22 + r * 16}" width="34" height="12" fill="${c}"${r === 1 && i === 3 || r === 2 && i === 4 ? ' opacity="0"' : ''}/>`).join('')).join('')}</g>
    <path d="M150 150L190 112" stroke="#fff" stroke-opacity=".35" stroke-dasharray="3 5"/>
    <circle cx="150" cy="150" r="6" fill="#f2ecd8"/><rect x="108" y="176" width="84" height="10" fill="#f2ecd8"/></svg>`,
  flappy: `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="320" height="200" fill="#08171d"/>
    <g fill="#4de1ff"><rect x="56" y="0" width="44" height="64"/><rect x="50" y="56" width="56" height="10"/><rect x="56" y="124" width="44" height="76"/><rect x="50" y="118" width="56" height="10"/>
    <rect x="206" y="0" width="44" height="100"/><rect x="200" y="92" width="56" height="10"/><rect x="206" y="160" width="44" height="40"/><rect x="200" y="154" width="56" height="10"/></g>
    <g fill="#08171d" opacity=".45"><rect x="68" y="0" width="8" height="64"/><rect x="68" y="124" width="8" height="76"/><rect x="218" y="0" width="8" height="100"/><rect x="218" y="160" width="8" height="40"/></g>
    <rect x="132" y="86" width="26" height="20" fill="#ffc400"/><rect x="148" y="90" width="5" height="5" fill="#08171d"/><rect x="156" y="95" width="10" height="6" fill="#ff4a3d"/></svg>`,
  memory: `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="320" height="200" fill="#16130a"/>
    ${[0, 1, 2, 3].map(c => [0, 1].map(r => {
      const x = 44 + c * 62, y = 26 + r * 78, up = (c + r * 4) % 3 === 0;
      return up
        ? `<rect x="${x}" y="${y}" width="54" height="68" fill="#e8c36a"/><circle cx="${x + 27}" cy="${y + 34}" r="${12 + c * 2}" fill="#16130a"/>`
        : `<rect x="${x}" y="${y}" width="54" height="68" fill="#262113" stroke="#e8c36a" stroke-opacity=".5"/><path d="M${x + 12} ${y + 12}l30 44M${x + 42} ${y + 12}l-30 44" stroke="#e8c36a" stroke-opacity=".18"/>`;
    }).join('')).join('')}</svg>`,
  ttt: `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="320" height="200" fill="#0d1519"/>
    <g stroke="#f2ecd8" stroke-opacity=".45" stroke-width="3"><path d="M133 24v152M187 24v152M80 76h160M80 124h160"/></g>
    <g stroke="#4de1ff" stroke-width="7" fill="none" stroke-linecap="square"><path d="M92 36l30 30M122 36L92 66"/><path d="M146 88l30 30M176 88l-30 30"/><path d="M200 136l30 30M230 136l-30 30"/></g>
    <g stroke="#ff4a3d" stroke-width="7" fill="none"><circle cx="160" cy="50" r="14"/><circle cx="214" cy="102" r="14"/><circle cx="106" cy="152" r="14"/></g></svg>`,
};

const GAMES = [
  {
    id: 'snake', name: 'Snake', tag: 'arcade', genre: 'Arcade', accent: '#7bdc5a',
    desc: 'The timeless classic. Eat, grow, and try not to bite yourself.',
    controls: 'Arrow keys / WASD to steer · swipe on mobile',
    unit: 'pts', better: 'high', factory: (s, a) => snakeGame(s, a),
  },
  {
    id: '2048', name: '2048', tag: 'puzzle', genre: 'Puzzle', accent: '#f2b13a',
    desc: 'Slide tiles, merge numbers, chase the mythical 2048 tile.',
    controls: 'Arrow keys to slide · swipe on mobile',
    unit: 'pts', better: 'high', factory: (s, a) => game2048(s, a),
  },
  {
    id: 'breakout', name: 'Breakout', tag: 'arcade', genre: 'Arcade', accent: '#ff4a3d',
    desc: 'Smash every brick. Three balls, rising speed, no mercy.',
    controls: 'Move mouse / drag to steer · click or Space to launch',
    unit: 'pts', better: 'high', factory: (s, a) => breakoutGame(s, a),
  },
  {
    id: 'flappy', name: 'Flappy Byte', tag: 'arcade', genre: 'Arcade', accent: '#4de1ff',
    desc: 'One button. Infinite pipes. How far can you flap?',
    controls: 'Click, tap or Space to flap',
    unit: 'pipes', better: 'high', factory: (s, a) => flappyGame(s, a),
  },
  {
    id: 'memory', name: 'Memory Match', tag: 'puzzle', genre: 'Puzzle', accent: '#e8c36a',
    desc: 'Flip the cards, find the pairs, train that beautiful brain.',
    controls: 'Click or tap cards to flip them',
    unit: 'moves', better: 'low', factory: (s, a) => memoryGame(s, a),
  },
  {
    id: 'ttt', name: 'Tic-Tac-Toe', tag: 'classic', genre: 'Strategy', accent: '#4de1ff',
    desc: 'Three difficulties. Impossible mode is exactly that.',
    controls: 'Click or tap a square · you are X · pick a difficulty up top',
    unit: 'wins', better: 'high', factory: (s, a) => tttGame(s, a),
  },
];

/* ═══════════════════ Unified library ═══════════════════ */

const LIBRARY = [
  ...NEW_GAMES.map((g, i) => ({
    id: g.slug, kind: '3d', name: g.name, genre: g.genre, tagline: g.tagline,
    players: g.players, local: g.local, online: g.online, multi: g.local || g.online,
    fmt: g.fmt, unit: g.unit, lower: g.lower, accent: g.accent, glyph: g.glyph,
    href: `games/${g.slug}/`, thumb: `games/${g.slug}/thumb.jpg`, order: i,
  })),
  ...GAMES.map((g, i) => ({
    id: g.id, kind: 'classic', name: g.name, genre: g.genre, tagline: g.desc,
    players: '1 player', local: false, online: false, multi: false,
    fmt: 'int', unit: g.unit, lower: g.better === 'low', accent: g.accent,
    href: `#play-${g.id}`, order: NEW_GAMES.length + i,
  })),
];
const byId = id => LIBRARY.find(g => g.id === id);

const pad2 = n => String(n).padStart(2, '0');

function fmtBest(g) {
  const raw = store.get(g.id);
  const v = Number(raw);
  if (raw === undefined || raw === null || raw === '' || !Number.isFinite(v)) return null;
  if (g.fmt === 'lap') {
    const m = Math.floor(v / 60000);
    const s = Math.floor((v % 60000) / 1000);
    const ms = Math.round(v % 1000);
    return `${m}:${pad2(s)}.${String(ms).padStart(3, '0')}`;
  }
  if (g.fmt === 'ai') return `AI level ${v} beaten`;
  return `${v.toLocaleString('en-US')} ${g.unit}`;
}

/* ═══════════════════ Card art ═══════════════════ */

function artHTML(g, withImg = true) {
  if (g.kind === 'classic') {
    return `<div class="art art-classic" style="--c:${g.accent}">${CLASSIC_ART[g.id]}</div>`;
  }
  return `<div class="art" style="--c:${g.accent}">
      <svg class="art-glyph" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${GLYPHS[g.glyph]}</svg>
      <span class="art-name" aria-hidden="true">${g.name}</span>
      ${withImg ? `<img class="art-img" data-thumb src="${g.thumb}" alt="" loading="lazy" decoding="async" draggable="false">` : ''}
    </div>`;
}

const ICON_PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.5l11 6.5-11 6.5z" fill="currentColor"/></svg>';

function badgesHTML(g) {
  const b = [];
  if (g.kind === '3d') b.push('<span class="tag tag-3d">3D</span>');
  if (g.local) b.push('<span class="tag">Local</span>');
  if (g.online) b.push('<span class="tag tag-online">Online</span>');
  return b.join('');
}

function cardHTML(g) {
  const best = fmtBest(g);
  return `<a class="card" href="${g.href}" data-id="${g.id}" data-kind="${g.kind}" aria-label="Play ${g.name}">
      <div class="card-art">${artHTML(g)}<span class="card-badges">${badgesHTML(g)}</span></div>
      <div class="card-body">
        <div class="card-top"><h3 class="card-name">${g.name}</h3><span class="card-genre">${g.genre}</span></div>
        <p class="card-tag">${g.tagline}</p>
        <div class="card-foot">
          <span class="card-players">${g.players}</span>
          <span class="card-best${best ? '' : ' none'}">${best ? `<i>Best</i> ${best}` : 'No score yet'}</span>
        </div>
      </div>
    </a>`;
}

function miniHTML(g) {
  const best = fmtBest(g);
  return `<a class="mini" href="${g.href}" data-id="${g.id}" data-kind="${g.kind}" aria-label="Play ${g.name}">
      <div class="mini-art">${artHTML(g)}</div>
      <div class="mini-body"><strong>${g.name}</strong><span>${best || g.genre}</span></div>
      <span class="mini-go">${ICON_PLAY}</span>
    </a>`;
}

/* Any thumbnail that fails to load is removed so the fallback art shows. */
document.addEventListener('error', e => {
  if (e.target && e.target.matches && e.target.matches('img[data-thumb]')) e.target.remove();
}, true);

/* Activating a card: record it, then either open the modal (classic) or
   let the normal link navigation happen (3D). */
function activate(e) {
  const a = e.target.closest('a[data-id]');
  if (!a) return;
  recent.touch(a.dataset.id);
  if (a.dataset.kind === 'classic') {
    e.preventDefault();
    openGame(a.dataset.id, a);
  }
}
document.addEventListener('click', e => {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  activate(e);
});
document.addEventListener('auxclick', e => {
  const a = e.target.closest && e.target.closest('a[data-id]');
  if (a) recent.touch(a.dataset.id);
});

/* ═══════════════════ Library: filters, search, sort ═══════════════════ */

const state = { type: 'all', genre: 'all', multi: false, q: '', sort: 'default' };

function visibleGames() {
  const q = state.q.trim().toLowerCase();
  let list = LIBRARY.filter(g =>
    (state.type === 'all' || g.kind === state.type) &&
    (state.genre === 'all' || g.genre === state.genre) &&
    (!state.multi || g.multi) &&
    (!q || `${g.name} ${g.id} ${g.genre} ${g.tagline}`.toLowerCase().includes(q)));
  if (state.sort === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name));
  else if (state.sort === 'recent') {
    const r = recent.all();
    list = [...list].sort((a, b) => (r[b.id] || 0) - (r[a.id] || 0) || a.order - b.order);
  }
  return list;
}

function renderGrid() {
  const list = visibleGames();
  $('#gamesGrid').innerHTML = list.map(cardHTML).join('');
  $('#emptyState').hidden = list.length > 0;
  $('#resultCount').textContent = `${list.length} of ${LIBRARY.length} games`;
}

function renderRecent() {
  const r = recent.all();
  const items = Object.entries(r)
    .filter(([id]) => byId(id))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([id]) => byId(id));
  const sec = $('#recentSection');
  sec.hidden = items.length === 0;
  $('#recentRow').innerHTML = items.map(miniHTML).join('');
}

function renderAll() {
  renderGrid();
  renderRecent();
  renderFeaturedBest();
}

function setSeg(group, attr, value) {
  $$(`#${group} button`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset[attr] === value)));
}

function initLibrary() {
  // genre options
  const genres = [...new Set(LIBRARY.map(g => g.genre))].sort();
  $('#genreSel').innerHTML = '<option value="all">All genres</option>' +
    genres.map(x => `<option>${x}</option>`).join('');

  $('#typeSeg').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    state.type = b.dataset.type; setSeg('typeSeg', 'type', state.type); renderGrid();
  });
  $('#genreSel').addEventListener('change', e => { state.genre = e.target.value; renderGrid(); });
  $('#multiBtn').addEventListener('click', e => {
    state.multi = !state.multi;
    e.currentTarget.setAttribute('aria-pressed', String(state.multi));
    renderGrid();
  });
  $('#searchInput').addEventListener('input', e => { state.q = e.target.value; renderGrid(); });
  $('#sortSel').addEventListener('change', e => { state.sort = e.target.value; renderGrid(); });
  $('#resetBtn').addEventListener('click', () => {
    Object.assign(state, { type: 'all', genre: 'all', multi: false, q: '', sort: 'default' });
    setSeg('typeSeg', 'type', 'all');
    $('#genreSel').value = 'all'; $('#sortSel').value = 'default'; $('#searchInput').value = '';
    $('#multiBtn').setAttribute('aria-pressed', 'false');
    renderGrid();
  });
  $('#randomBtn').addEventListener('click', () => {
    const g = LIBRARY[Math.floor(Math.random() * LIBRARY.length)];
    recent.touch(g.id);
    if (g.kind === 'classic') openGame(g.id, $('#randomBtn'));
    else location.href = g.href;
  });
}

/* "/" focuses search (unless you're already typing somewhere). */
window.addEventListener('keydown', e => {
  if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
  if (modal.classList.contains('open')) return;
  e.preventDefault();
  const s = $('#searchInput');
  s.focus(); s.select();
});

/* ═══════════════════ Featured showcase ═══════════════════ */

const featured = { i: 0, timer: null, paused: false, list: FEATURED.map(byId).filter(Boolean) };
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const FEATURE_MS = 7000;

function featuredInfoHTML(g, i) {
  const best = fmtBest(g);
  return `<div class="fi-meta"><span>No. ${pad2(i + 1)}/${pad2(featured.list.length)}</span><span>${g.genre}</span></div>
    <h2 class="fi-name">${g.name}</h2>
    <p class="fi-tag">${g.tagline}</p>
    <div class="fi-badges">${badgesHTML(g)}<span class="fi-players">${g.players}</span></div>
    <div class="fi-best${best ? '' : ' none'}"><i>Your best</i><b>${best || '—'}</b></div>
    <a class="btn-play" href="${g.href}" data-id="${g.id}" data-kind="${g.kind}">${ICON_PLAY}<span>Play ${g.name}</span></a>`;
}

function renderFeaturedBest() {
  const g = featured.list[featured.i];
  if (g) $('#fInfo').innerHTML = featuredInfoHTML(g, featured.i);
}

function initFeatured() {
  const L = featured.list;
  $('#fStage').insertAdjacentHTML('afterbegin', L.map((g, i) =>
    `<a class="slide${i === 0 ? ' is-active' : ''}" href="${g.href}" data-id="${g.id}" data-kind="${g.kind}" tabindex="-1" aria-hidden="${i !== 0}" aria-label="Play ${g.name}">${artHTML(g)}</a>`).join(''));
  $('#fTabs').innerHTML = L.map((g, i) =>
    `<button type="button" class="ftab" data-i="${i}" style="--c:${g.accent}" aria-current="${i === 0}">
       <b>${pad2(i + 1)}</b><span class="ftab-name">${g.name}</span><em>${g.genre}</em><i class="ftab-bar"></i></button>`).join('');
  renderFeaturedBest();

  $('#fTabs').addEventListener('click', e => {
    const b = e.target.closest('.ftab'); if (b) goFeatured(+b.dataset.i, true);
  });
  $('#fPrev').addEventListener('click', () => goFeatured(featured.i - 1, true));
  $('#fNext').addEventListener('click', () => goFeatured(featured.i + 1, true));
  $('#fPause').addEventListener('click', () => {
    featured.paused = !featured.paused;
    syncPause();
    featured.paused ? stopFeatured() : startFeatured();
  });
  const showcase = $('#showcase');
  ['pointerenter', 'focusin'].forEach(ev => showcase.addEventListener(ev, stopFeatured));
  showcase.addEventListener('pointerleave', () => { if (!showcase.matches(':focus-within')) startFeatured(); });
  showcase.addEventListener('focusout', () => { if (!showcase.matches(':hover')) startFeatured(); });
  showcase.addEventListener('keydown', e => {
    if (e.target.closest('.ftab') || e.target.closest('.fctl')) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown' && e.target.closest('.ftab')) { e.preventDefault(); goFeatured(featured.i + 1, true); focusTab(); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' && e.target.closest('.ftab')) { e.preventDefault(); goFeatured(featured.i - 1, true); focusTab(); }
    }
  });
  if (reduceMotion.matches) featured.paused = true;
  syncPause();
  startFeatured();
}

function focusTab() { $$('#fTabs .ftab')[featured.i]?.focus(); }

function syncPause() {
  const b = $('#fPause');
  b.setAttribute('aria-pressed', String(featured.paused));
  b.setAttribute('aria-label', featured.paused ? 'Resume auto-advance' : 'Pause auto-advance');
  $('#showcase').classList.toggle('autoplay', !featured.paused);
}

function stopFeatured() {
  clearTimeout(featured.timer);
  $('#showcase').classList.remove('running');
}
function startFeatured() {
  stopFeatured();
  if (featured.paused || reduceMotion.matches || document.hidden) return;
  const sc = $('#showcase');
  void sc.offsetWidth;            // restart the progress-bar animation
  sc.classList.add('running');
  featured.timer = setTimeout(() => goFeatured(featured.i + 1, false), FEATURE_MS);
}
document.addEventListener('visibilitychange', () => document.hidden ? stopFeatured() : startFeatured());

function goFeatured(n, user) {
  const L = featured.list;
  n = (n + L.length) % L.length;
  if (n === featured.i) { if (!user) startFeatured(); return; }
  const slides = $$('#fStage .slide');
  slides.forEach(s => s.classList.remove('was'));
  slides[featured.i].classList.remove('is-active');
  slides[featured.i].classList.add('was');
  slides[featured.i].setAttribute('aria-hidden', 'true');
  slides[n].classList.add('is-active');
  slides[n].setAttribute('aria-hidden', 'false');
  setTimeout(() => slides.forEach(s => s.classList.remove('was')), 800);
  featured.i = n;
  $$('#fTabs .ftab').forEach((t, i) => t.setAttribute('aria-current', String(i === n)));
  const info = $('#fInfo');
  info.classList.remove('enter'); void info.offsetWidth;
  renderFeaturedBest();
  info.classList.add('enter');
  startFeatured();
}

$('#year').textContent = new Date().getFullYear();

/* ═══════════════════ Game modal ═══════════════════ */

const modal = $('#gameModal');
const stage = $('#gmStage');
let current = null;   // { game, instance }

function updateBestChip(g) {
  const b = store.get(g.id);
  const chip = $('#gmBest');
  chip.textContent = b === undefined ? 'Best —' : `Best ${b}`;
  chip.classList.remove('hidden');
}

function makeApi(g) {
  return {
    setScore(v) { $('#gmScore').textContent = typeof v === 'number' ? `Score ${v}` : v; },
    gameOver(finalScore, opts = {}) {
      const prev = store.get(g.id);
      const isRecord = finalScore !== null && (
        prev === undefined ||
        (g.better === 'high' ? finalScore > prev : finalScore < prev)
      );
      if (isRecord && finalScore !== null) {
        store.set(g.id, finalScore);
        updateBestChip(g);
      }
      const over = document.createElement('div');
      over.className = 'gm-over';
      over.innerHTML = `
        <h4>${opts.title || 'Game over'}</h4>
        ${finalScore !== null ? `<p class="go-score">${opts.scoreText || `Score: ${finalScore} ${g.unit}`}</p>` : ''}
        ${isRecord ? '<span class="go-record">★ New best!</span>' : ''}
        <button class="btn btn-primary">Play again</button>`;
      over.querySelector('button').addEventListener('click', () => restartGame());
      stage.appendChild(over);
      if (isRecord) toast(`🏆 New ${g.name} record: ${finalScore} ${g.unit}`);
    },
  };
}

function mount(g) {
  stage.innerHTML = '';
  $('#gmScore').textContent = 'Score 0';
  current = { game: g, instance: g.factory(stage, makeApi(g)) };
}

let opener = null;
function openGame(id, from) {
  const g = GAMES.find(x => x.id === id);
  if (!g) return;
  opener = from || document.activeElement;
  recent.touch(id);
  $('#gmTitle').textContent = g.name;
  $('#gmControls').textContent = g.controls;
  updateBestChip(g);
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  mount(g);
  $('#gmBack').focus();
}

function restartGame() {
  if (current) mount(current.game);
}

function closeGame() {
  current?.instance?.destroy?.();
  current = null;
  stage.innerHTML = '';
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  renderAll();
  if (opener && opener.isConnected) opener.focus();
  opener = null;
}

$('#gmBack').addEventListener('click', closeGame);
$('#gmRestart').addEventListener('click', restartGame);
modal.addEventListener('click', e => { if (e.target === modal) closeGame(); });
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && modal.classList.contains('open')) closeGame();
});

/* Shared: swipe detection */
function onSwipe(el, cb) {
  let sx = 0, sy = 0;
  const start = e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; };
  const end = e => {
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    cb(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  };
  el.addEventListener('touchstart', start, { passive: true });
  el.addEventListener('touchend', end, { passive: true });
  return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchend', end); };
}

/* ═══════════════════ SNAKE ═══════════════════ */

function snakeGame(stage, api) {
  const N = 20, CELL = 20;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N * CELL;
  cv.style.maxWidth = '420px';
  cv.style.width = '100%';
  stage.appendChild(cv);
  const ctx = cv.getContext('2d');

  let snake = [{ x: 9, y: 10 }, { x: 8, y: 10 }, { x: 7, y: 10 }];
  let dir = { x: 1, y: 0 }, pending = dir;
  let food = spawnFood();
  let score = 0, dead = false, delay = 130, timer = null;

  function spawnFood() {
    let f;
    do { f = { x: (Math.random() * N) | 0, y: (Math.random() * N) | 0 }; }
    while (snake.some(s => s.x === f.x && s.y === f.y));
    return f;
  }

  function tick() {
    if (!(pending.x === -dir.x && pending.y === -dir.y)) dir = pending;
    const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
    if (head.x < 0 || head.y < 0 || head.x >= N || head.y >= N ||
        snake.some(s => s.x === head.x && s.y === head.y)) {
      dead = true;
      clearInterval(timer);
      api.gameOver(score);
      return;
    }
    snake.unshift(head);
    if (head.x === food.x && head.y === food.y) {
      score += 10;
      api.setScore(score);
      food = spawnFood();
      if (delay > 70) { delay -= 2; clearInterval(timer); timer = setInterval(tick, delay); }
    } else {
      snake.pop();
    }
    draw();
  }

  function draw() {
    ctx.fillStyle = '#090b16';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    for (let i = 1; i < N; i++) {
      ctx.beginPath(); ctx.moveTo(i * CELL, 0); ctx.lineTo(i * CELL, cv.height); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * CELL); ctx.lineTo(cv.width, i * CELL); ctx.stroke();
    }
    // food
    ctx.shadowColor = '#f472b6'; ctx.shadowBlur = 14;
    ctx.fillStyle = '#f472b6';
    ctx.beginPath();
    ctx.arc(food.x * CELL + CELL / 2, food.y * CELL + CELL / 2, CELL / 2 - 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    // snake
    snake.forEach((s, i) => {
      const t = i / snake.length;
      ctx.fillStyle = i === 0 ? '#a7f3d0' : `rgb(${52 - 20 * t | 0}, ${211 - 90 * t | 0}, ${153 - 60 * t | 0})`;
      const pad = i === 0 ? 1 : 2;
      roundRect(ctx, s.x * CELL + pad, s.y * CELL + pad, CELL - pad * 2, CELL - pad * 2, 5);
    });
  }

  function keys(e) {
    const map = {
      ArrowUp: [0, -1], KeyW: [0, -1],
      ArrowDown: [0, 1], KeyS: [0, 1],
      ArrowLeft: [-1, 0], KeyA: [-1, 0],
      ArrowRight: [1, 0], KeyD: [1, 0],
    };
    const m = map[e.code];
    if (m) { e.preventDefault(); pending = { x: m[0], y: m[1] }; }
  }
  window.addEventListener('keydown', keys);
  const offSwipe = onSwipe(cv, d => {
    pending = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }[d];
  });

  draw();
  timer = setInterval(tick, delay);

  return {
    destroy() {
      clearInterval(timer);
      window.removeEventListener('keydown', keys);
      offSwipe();
    },
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
  ctx.fill();
}

/* ═══════════════════ 2048 ═══════════════════ */

function game2048(stage, api) {
  const board = document.createElement('div');
  board.className = 'board-2048';
  stage.appendChild(board);

  let grid = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  let score = 0, over = false, won = false;

  addTile(); addTile(); render();

  function addTile() {
    const empty = [];
    grid.forEach((row, r) => row.forEach((v, c) => { if (!v) empty.push([r, c]); }));
    if (!empty.length) return;
    const [r, c] = empty[(Math.random() * empty.length) | 0];
    grid[r][c] = Math.random() < 0.9 ? 2 : 4;
  }

  function render() {
    board.innerHTML = grid.flat()
      .map(v => `<div class="t2048" ${v ? `data-v="${v}"` : ''}>${v || ''}</div>`)
      .join('');
  }

  function slideRow(row) {
    const vals = row.filter(v => v);
    for (let i = 0; i < vals.length - 1; i++) {
      if (vals[i] === vals[i + 1]) {
        vals[i] *= 2;
        score += vals[i];
        if (vals[i] === 2048 && !won) { won = true; toast('🎉 You made 2048! Keep going…'); }
        vals.splice(i + 1, 1);
      }
    }
    while (vals.length < 4) vals.push(0);
    return vals;
  }

  function move(dirKey) {
    if (over) return;
    const before = JSON.stringify(grid);
    const rotate = g => g[0].map((_, c) => g.map(row => row[c]).reverse()); // CW
    let g = grid.map(r => [...r]);
    const rot = { left: 0, up: 3, right: 2, down: 1 }[dirKey];
    for (let i = 0; i < rot; i++) g = rotate(g);
    g = g.map(slideRow);
    for (let i = 0; i < (4 - rot) % 4; i++) g = rotate(g);
    if (JSON.stringify(g) === before) return;
    grid = g;
    addTile();
    api.setScore(score);
    render();
    if (!hasMoves()) { over = true; api.gameOver(score); }
  }

  function hasMoves() {
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 4; c++) {
        if (!grid[r][c]) return true;
        if (c < 3 && grid[r][c] === grid[r][c + 1]) return true;
        if (r < 3 && grid[r][c] === grid[r + 1][c]) return true;
      }
    return false;
  }

  function keys(e) {
    const map = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
    if (map[e.key]) { e.preventDefault(); move(map[e.key]); }
  }
  window.addEventListener('keydown', keys);
  const offSwipe = onSwipe(board, move);

  return {
    destroy() {
      window.removeEventListener('keydown', keys);
      offSwipe();
    },
  };
}

/* ═══════════════════ BREAKOUT ═══════════════════ */

function breakoutGame(stage, api) {
  const W = 480, H = 400;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  cv.style.maxWidth = '480px';
  cv.style.width = '100%';
  stage.appendChild(cv);
  const ctx = cv.getContext('2d');

  const COLS = 8, ROWS = 5, BW = 47, BH = 16, GAP = 8, TOP = 46, SIDE = 24;
  const COLORS = ['#f472b6', '#fb7185', '#fbbf24', '#34d399', '#22d3ee'];

  let paddle = { w: 84, h: 12, x: W / 2 - 42 };
  let ball, bricks, score = 0, lives = 3, level = 1, speed = 4;
  let launched = false, raf = null, dead = false;

  function resetBall() {
    ball = { x: W / 2, y: H - 60, r: 7, dx: 0, dy: 0 };
    launched = false;
  }
  function buildBricks() {
    bricks = [];
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++)
        bricks.push({ x: SIDE + c * (BW + GAP), y: TOP + r * (BH + GAP), alive: true, color: COLORS[r] });
  }

  function launch() {
    if (launched || dead) return;
    launched = true;
    const angle = -Math.PI / 4 - Math.random() * Math.PI / 2;
    ball.dx = Math.cos(angle) * speed;
    ball.dy = Math.sin(angle) * speed;
  }

  function step() {
    if (launched) {
      ball.x += ball.dx; ball.y += ball.dy;
      if (ball.x - ball.r < 0) { ball.x = ball.r; ball.dx *= -1; }
      if (ball.x + ball.r > W) { ball.x = W - ball.r; ball.dx *= -1; }
      if (ball.y - ball.r < 0) { ball.y = ball.r; ball.dy *= -1; }
      // paddle
      const py = H - 26;
      if (ball.dy > 0 && ball.y + ball.r >= py && ball.y + ball.r <= py + paddle.h + 6 &&
          ball.x >= paddle.x - ball.r && ball.x <= paddle.x + paddle.w + ball.r) {
        const hit = (ball.x - (paddle.x + paddle.w / 2)) / (paddle.w / 2);
        const ang = hit * (Math.PI / 3);
        const sp = Math.hypot(ball.dx, ball.dy);
        ball.dx = Math.sin(ang) * sp;
        ball.dy = -Math.abs(Math.cos(ang) * sp);
        ball.y = py - ball.r;
      }
      // bricks
      for (const b of bricks) {
        if (!b.alive) continue;
        if (ball.x + ball.r > b.x && ball.x - ball.r < b.x + BW &&
            ball.y + ball.r > b.y && ball.y - ball.r < b.y + BH) {
          b.alive = false;
          score += 10;
          api.setScore(score);
          const overlapX = Math.min(ball.x + ball.r - b.x, b.x + BW - (ball.x - ball.r));
          const overlapY = Math.min(ball.y + ball.r - b.y, b.y + BH - (ball.y - ball.r));
          if (overlapX < overlapY) ball.dx *= -1; else ball.dy *= -1;
          break;
        }
      }
      if (bricks.every(b => !b.alive)) {
        level++;
        speed += 0.6;
        buildBricks();
        resetBall();
        toast(`🧱 Level ${level}! Speed up.`);
      }
      if (ball.y - ball.r > H) {
        lives--;
        if (lives <= 0) {
          dead = true;
          api.gameOver(score);
          return;
        }
        resetBall();
      }
    } else if (!dead) {
      ball.x = paddle.x + paddle.w / 2;
      ball.y = H - 40;
    }
    draw();
    raf = requestAnimationFrame(step);
  }

  function draw() {
    ctx.fillStyle = '#090b16';
    ctx.fillRect(0, 0, W, H);
    for (const b of bricks) {
      if (!b.alive) continue;
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(b.x, b.y, BW, BH, 4) : ctx.rect(b.x, b.y, BW, BH);
      ctx.fill();
    }
    // paddle
    const g = ctx.createLinearGradient(paddle.x, 0, paddle.x + paddle.w, 0);
    g.addColorStop(0, '#8b5cf6'); g.addColorStop(1, '#22d3ee');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(paddle.x, H - 26, paddle.w, paddle.h, 6) : ctx.rect(paddle.x, H - 26, paddle.w, paddle.h);
    ctx.fill();
    // ball
    ctx.shadowColor = '#eef0ff'; ctx.shadowBlur = 12;
    ctx.fillStyle = '#eef0ff';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    // lives + level
    ctx.font = '14px "Space Grotesk", sans-serif';
    ctx.fillStyle = '#9aa1c0';
    ctx.textAlign = 'left';
    ctx.fillText('♥'.repeat(lives), 12, 24);
    ctx.textAlign = 'right';
    ctx.fillText(`LVL ${level}`, W - 12, 24);
    if (!launched && !dead) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#eef0ff';
      ctx.font = '16px "Space Grotesk", sans-serif';
      ctx.fillText('Click or press Space to launch', W / 2, H / 2 + 40);
    }
  }

  function setPaddle(clientX) {
    const rect = cv.getBoundingClientRect();
    const x = (clientX - rect.left) * (W / rect.width);
    paddle.x = Math.max(0, Math.min(W - paddle.w, x - paddle.w / 2));
  }
  const onMove = e => setPaddle(e.clientX);
  const onTouch = e => { setPaddle(e.touches[0].clientX); e.preventDefault(); };
  const onKey = e => { if (e.code === 'Space') { e.preventDefault(); launch(); } };
  cv.addEventListener('mousemove', onMove);
  cv.addEventListener('touchmove', onTouch, { passive: false });
  cv.addEventListener('touchstart', e => { onTouch(e); launch(); }, { passive: false });
  cv.addEventListener('click', launch);
  window.addEventListener('keydown', onKey);

  buildBricks();
  resetBall();
  raf = requestAnimationFrame(step);

  return {
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
    },
  };
}

/* ═══════════════════ FLAPPY ═══════════════════ */

function flappyGame(stage, api) {
  const W = 360, H = 500;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  cv.style.maxWidth = '360px';
  cv.style.width = '100%';
  stage.appendChild(cv);
  const ctx = cv.getContext('2d');

  const GRAV = 0.45, FLAP = -7.6, GAP = 150, PW = 58, SPEED = 2.6;
  let bird, pipes, score, started, dead, raf = null, wobble = 0;

  function reset() {
    bird = { x: 90, y: H / 2, vy: 0, r: 14 };
    pipes = [];
    score = 0; started = false; dead = false;
    api.setScore(0);
  }

  function flap() {
    if (dead) return;
    if (!started) started = true;
    bird.vy = FLAP;
  }

  function step() {
    wobble += 0.08;
    if (started && !dead) {
      bird.vy += GRAV;
      bird.y += bird.vy;
      if (!pipes.length || pipes[pipes.length - 1].x < W - 210) {
        const top = 60 + Math.random() * (H - GAP - 180);
        pipes.push({ x: W + 20, top, passed: false });
      }
      for (const p of pipes) {
        p.x -= SPEED + Math.min(1.4, score * 0.03);
        if (!p.passed && p.x + PW < bird.x - bird.r) {
          p.passed = true;
          score++;
          api.setScore(score);
        }
      }
      pipes = pipes.filter(p => p.x > -PW - 10);
      // collisions
      const hitPipe = pipes.some(p =>
        bird.x + bird.r > p.x && bird.x - bird.r < p.x + PW &&
        (bird.y - bird.r < p.top || bird.y + bird.r > p.top + GAP));
      if (hitPipe || bird.y + bird.r > H - 24 || bird.y - bird.r < 0) {
        dead = true;
        api.gameOver(score, { scoreText: `You cleared ${score} pipe${score === 1 ? '' : 's'}` });
        return;
      }
    }
    draw();
    raf = requestAnimationFrame(step);
  }

  function draw() {
    // sky
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0b1026'); sky.addColorStop(1, '#122447');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    // stars
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 24; i++) {
      const sx = (i * 97 + 31) % W, sy = (i * 53 + 17) % (H - 100);
      ctx.fillRect(sx, sy, 2, 2);
    }
    // pipes
    for (const p of pipes) {
      const pg = ctx.createLinearGradient(p.x, 0, p.x + PW, 0);
      pg.addColorStop(0, '#0e7490'); pg.addColorStop(0.5, '#22d3ee'); pg.addColorStop(1, '#0e7490');
      ctx.fillStyle = pg;
      ctx.fillRect(p.x, 0, PW, p.top);
      ctx.fillRect(p.x, p.top + GAP, PW, H - p.top - GAP - 24);
      ctx.fillStyle = '#67e8f9';
      ctx.fillRect(p.x - 3, p.top - 10, PW + 6, 10);
      ctx.fillRect(p.x - 3, p.top + GAP, PW + 6, 10);
    }
    // ground
    ctx.fillStyle = '#1a1e3e';
    ctx.fillRect(0, H - 24, W, 24);
    // bird
    const by = started ? bird.y : bird.y + Math.sin(wobble) * 6;
    ctx.save();
    ctx.translate(bird.x, by);
    ctx.rotate(Math.max(-0.5, Math.min(0.9, bird.vy * 0.06)));
    ctx.font = '26px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🐤', 0, 0);
    ctx.restore();
    // hint
    if (!started) {
      ctx.fillStyle = '#eef0ff';
      ctx.font = '17px "Space Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Tap / click / Space to flap', W / 2, H / 2 - 90);
    }
  }

  const onKey = e => { if (e.code === 'Space') { e.preventDefault(); flap(); } };
  const onDown = e => { e.preventDefault(); flap(); };
  window.addEventListener('keydown', onKey);
  cv.addEventListener('mousedown', onDown);
  cv.addEventListener('touchstart', onDown, { passive: false });

  reset();
  raf = requestAnimationFrame(step);

  return {
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
    },
  };
}

/* ═══════════════════ MEMORY MATCH ═══════════════════ */

function memoryGame(stage, api) {
  const EMOJI = ['🚀', '🌵', '🍕', '🎧', '🐙', '🌈', '⚡', '🎲'];
  const deck = [...EMOJI, ...EMOJI]
    .map(e => ({ e, r: Math.random() }))
    .sort((a, b) => a.r - b.r)
    .map(x => x.e);

  const board = document.createElement('div');
  board.className = 'board-mem';
  board.innerHTML = deck
    .map((e, i) => `
      <div class="mem-card" data-i="${i}" data-e="${e}">
        <div class="mem-inner">
          <div class="mem-face mem-front">?</div>
          <div class="mem-face mem-back">${e}</div>
        </div>
      </div>`)
    .join('');
  stage.appendChild(board);

  let flipped = [], moves = 0, matched = 0, lock = false;
  api.setScore('Moves 0');

  function onClick(e) {
    const card = e.target.closest('.mem-card');
    if (!card || lock || card.classList.contains('flipped') || card.classList.contains('matched')) return;
    card.classList.add('flipped');
    flipped.push(card);
    if (flipped.length < 2) return;
    moves++;
    api.setScore(`Moves ${moves}`);
    const [a, b] = flipped;
    flipped = [];
    if (a.dataset.e === b.dataset.e) {
      a.classList.add('matched'); b.classList.add('matched');
      a.classList.remove('flipped'); b.classList.remove('flipped');
      matched++;
      if (matched === EMOJI.length) {
        setTimeout(() => api.gameOver(moves, {
          title: 'You matched them all! 🎉',
          scoreText: `Finished in ${moves} moves`,
        }), 450);
      }
    } else {
      lock = true;
      setTimeout(() => {
        a.classList.remove('flipped');
        b.classList.remove('flipped');
        lock = false;
      }, 750);
    }
  }
  board.addEventListener('click', onClick);

  return { destroy() { board.removeEventListener('click', onClick); } };
}

/* ═══════════════════ TIC-TAC-TOE ═══════════════════ */

function tttGame(stage, api) {
  const LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6],
  ];
  const HU = 'X', AI = 'O';
  let board, turn, done, mode = 'normal', wins = 0, losses = 0, draws = 0;

  const wrap = document.createElement('div');
  wrap.className = 'ttt-wrap';
  wrap.innerHTML = `
    <div class="ttt-modes" id="tttModes">
      <button class="ttt-mode" data-mode="easy">Easy</button>
      <button class="ttt-mode active" data-mode="normal">Normal</button>
      <button class="ttt-mode" data-mode="impossible">Impossible</button>
    </div>
    <div class="ttt-status" id="tttStatus">Your move — you're X</div>
    <div class="board-ttt" id="tttBoard">
      ${Array.from({ length: 9 }, (_, i) => `<button class="ttt-cell" data-i="${i}"></button>`).join('')}
    </div>
    <button class="btn btn-ghost" id="tttNext" style="visibility:hidden">Next round →</button>`;
  stage.appendChild(wrap);
  const cells = [...wrap.querySelectorAll('.ttt-cell')];
  const status = wrap.querySelector('#tttStatus');
  const nextBtn = wrap.querySelector('#tttNext');

  wrap.querySelector('#tttModes').addEventListener('click', e => {
    const chip = e.target.closest('.ttt-mode');
    if (!chip || chip.dataset.mode === mode) return;
    mode = chip.dataset.mode;
    wrap.querySelector('#tttModes .active')?.classList.remove('active');
    chip.classList.add('active');
    if (mode === 'impossible') toast('😈 Impossible mode: the AI never loses. Ever.');
    newRound();
  });

  function newRound() {
    board = Array(9).fill(null);
    turn = HU; done = false;
    cells.forEach(c => {
      c.textContent = '';
      c.disabled = false;
      c.className = 'ttt-cell';
    });
    status.textContent = mode === 'impossible'
      ? "Your move. It won't matter. 😈"
      : "Your move — you're X";
    nextBtn.style.visibility = 'hidden';
  }

  function winner(b) {
    for (const [a, m, z] of LINES)
      if (b[a] && b[a] === b[m] && b[a] === b[z]) return { p: b[a], line: [a, m, z] };
    return b.every(v => v) ? { p: 'draw' } : null;
  }

  function minimax(b, player, depth) {
    const w = winner(b);
    if (w) {
      if (w.p === AI) return { score: 10 - depth };
      if (w.p === HU) return { score: depth - 10 };
      return { score: 0 };
    }
    let best = null;
    for (let i = 0; i < 9; i++) {
      if (b[i]) continue;
      b[i] = player;
      const r = minimax(b, player === AI ? HU : AI, depth + 1);
      b[i] = null;
      if (!best ||
          (player === AI && r.score > best.score) ||
          (player === HU && r.score < best.score)) {
        best = { score: r.score, move: i };
      }
    }
    return best;
  }

  function endRound(w) {
    done = true;
    cells.forEach(c => (c.disabled = true));
    if (w.line) w.line.forEach(i => cells[i].classList.add('win'));
    if (w.p === HU) {
      wins++;
      status.textContent = mode === 'impossible' ? '🎉 You win?! Impossible…' : '🎉 You win!';
    } else if (w.p === AI) {
      losses++;
      status.textContent = mode === 'impossible' ? '😈 Told you.' : '🤖 The AI wins.';
    } else {
      draws++;
      status.textContent = mode === 'impossible' ? '🤝 A draw is the best anyone can do.' : '🤝 Draw.';
    }
    api.setScore(`W ${wins} · L ${losses} · D ${draws}`);
    if (w.p === HU && mode !== 'easy') {
      const prev = store.get('ttt');
      if (prev === undefined || wins > prev) {
        store.set('ttt', wins);
        updateBestChip(GAMES.find(g => g.id === 'ttt'));
      }
    }
    nextBtn.style.visibility = 'visible';
  }

  function place(i, p) {
    board[i] = p;
    cells[i].textContent = p;
    cells[i].classList.add(p === HU ? 'x' : 'o');
    cells[i].disabled = true;
  }

  function onCell(e) {
    const cell = e.target.closest('.ttt-cell');
    if (!cell || done || turn !== HU || board[cell.dataset.i]) return;
    place(+cell.dataset.i, HU);
    let w = winner(board);
    if (w) return endRound(w);
    turn = AI;
    status.textContent = 'AI is thinking…';
    setTimeout(() => {
      const empties = board
        .map((v, i) => (v ? -1 : i))
        .filter(i => i >= 0);
      let move;
      if (mode === 'easy' && Math.random() < 0.7) {
        // easy: mostly random moves with occasional flashes of competence
        move = empties[(Math.random() * empties.length) | 0];
      } else if (mode === 'normal' && empties.length === 8 && Math.random() < 0.5) {
        // normal: sometimes opens loosely, giving you a real shot at winning
        const options = [0, 2, 4, 6, 8].filter(i => !board[i]);
        move = options[(Math.random() * options.length) | 0];
      } else {
        // impossible (and everything else): flawless minimax
        move = minimax([...board], AI, 0).move;
      }
      place(move, AI);
      w = winner(board);
      if (w) return endRound(w);
      turn = HU;
      status.textContent = 'Your move';
    }, 420);
  }

  wrap.querySelector('#tttBoard').addEventListener('click', onCell);
  nextBtn.addEventListener('click', newRound);
  api.setScore(`W 0 · L 0 · D 0`);
  newRound();

  return { destroy() {} };
}

/* ═══════════════════ Init ═══════════════════ */

initLibrary();
initFeatured();
renderAll();

// Returning via the back button: refresh bests / recents.
window.addEventListener('pageshow', e => { if (e.persisted) renderAll(); });

// Deep links: #play-<id> opens a classic game directly (e.g. index.html#play-snake)
function openFromHash() {
  const m = location.hash.match(/^#play-(.+)$/);
  if (m && GAMES.some(g => g.id === m[1]) && !modal.classList.contains('open')) openGame(m[1]);
}
openFromHash();
window.addEventListener('hashchange', openFromHash);
