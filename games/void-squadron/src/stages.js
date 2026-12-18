// Authored stage scripts and the endless wave generator.
import * as THREE from 'three';
import { Interceptor, Bomber, MineLayer, Turret, CapitalShip } from './enemies.js';
import { rand, pick, randi } from './util.js';

// ---------- wave builders ----------
const W = {
  vDive(g, n = 5, cx = rand(-6, 6), cy = rand(-2, 4)) {
    for (let i = 0; i < n; i++) {
      const k = i - (n - 1) / 2;
      const hx = cx + k * 3.6, hy = cy - Math.abs(k) * 1.2;
      g.addEnemy(new Interceptor(g, {
        path: [[hx * 2.5, hy + 25, -430], [hx * 1.4, hy + 6, -200], [hx, hy, -70 - Math.abs(k) * 6]],
        dur: 3.4 + Math.abs(k) * 0.15, holdTime: rand(5, 7), drop: i === 0 && Math.random() < 0.5 ? 'auto' : null, group: 'v' + g.time,
      }));
    }
  },
  fromBehind(g, n = 4) {
    const gid = 'b' + g.time;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 6, y = rand(-2, 5);
      g.schedule(i * 0.25, () => g.addEnemy(new Interceptor(g, {
        path: [[x * 0.6, y - 8, 35], [x * 1.2, y + 2, -40], [x * 1.6, y + 10, -170], [x * 0.9, y + 2, -110], [x * 0.8, y, -65]],
        dur: 4.2, holdTime: 6, group: gid, drop: i === n - 1 ? 'auto' : null,
      })));
    }
    g.radio('ROOK', pick(['Bandits on our six!', 'Behind us — they\'re overtaking!', 'Check six! Check six!']));
  },
  crossLine(g, n = 6, dir = pick([-1, 1]), y = rand(-4, 6)) {
    const gid = 'c' + g.time;
    for (let i = 0; i < n; i++) {
      g.schedule(i * 0.35, () => g.addEnemy(new Interceptor(g, {
        path: [[-dir * 80, y + 10, -170], [-dir * 20, y, -110], [dir * 10, y - 2, -80], [dir * 80, y + 6, -60]],
        dur: 4.5, after: 'exit', fire: 0.7, group: gid, drop: i === n - 1 ? 'auto' : null,
      })));
    }
  },
  snake(g, n = 7) {
    const gid = 's' + g.time;
    const a = rand(0, 6);
    for (let i = 0; i < n; i++) {
      const path = [];
      for (let k = 0; k <= 6; k++) path.push([Math.sin(a + k * 1.1) * 12, Math.cos(a + k * 0.9) * 6 + 1, -430 + k * 60]);
      path.push([Math.sin(a + 7.7) * 30, 20, -20]);
      g.schedule(i * 0.3, () => g.addEnemy(new Interceptor(g, { path, dur: 6, after: 'exit', fire: 0.6, group: gid, drop: i === n - 1 ? 'auto' : null })));
    }
  },
  bombers(g, n = 2) {
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 14;
      g.addEnemy(new Bomber(g, { path: [[x * 2, 30, -450], [x * 1.3, 12, -250], [x, 5, -100]], dur: 6, holdTime: 9, drop: 'auto' }));
    }
    g.radio('VEGA', pick(['Bombers inbound — shoot down their missiles!', 'Heavy bombers. Hit them before they unload!']));
  },
  mineLayer(g, side = pick([-1, 1])) {
    const y = rand(-2, 6);
    g.addEnemy(new MineLayer(g, { path: [[side * 70, y + 6, -200], [side * 20, y, -170], [-side * 20, y, -150], [-side * 80, y + 8, -140]], dur: 8, after: 'exit', drop: 'auto' }));
  },
  turretsGround(g, n = 3) {
    for (let i = 0; i < n; i++) {
      const x = rand(-12, 12);
      g.schedule(i * 0.6, () => g.addEnemy(new Turret(g, new THREE.Vector3(x, -9.6, -430))));
    }
  },
  turretsWall(g, n = 4) {
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? 1 : -1;
      g.schedule(i * 0.5, () => g.addEnemy(new Turret(g, new THREE.Vector3(s * 15.6, rand(-6, 6), -430), { rotZ: s * Math.PI / 2 })));
    }
  },
  turretsSpace(g, n = 3) {
    for (let i = 0; i < n; i++) {
      g.schedule(i * 0.7, () => {
        g.addEnemy(new Turret(g, new THREE.Vector3(rand(-12, 12), rand(-7, 4), -430)));
      });
    }
  },
  capital(g, side = pick([-1, 1])) {
    g.addEnemy(new CapitalShip(g, side));
    g.radio('COMMAND', 'Raider frigate inbound. Knock out its shield generators!');
  },
};
export const Waves = W;

// ---------- campaign ----------
export const STAGES = [
  {
    name: 'KESSLER DRIFT', sub: 'Stage 1 — Asteroid Belt', biome: 'space', music: 0, bossAt: 7200,
    script: [
      [0, (g) => { g.world.hazard = 0.3; g.radio('VEGA', 'Squadron, form up. Kessler Drift is crawling with raiders.'); }],
      [260, (g) => W.vDive(g, 5, 0, 2)],
      [700, (g) => g.radio('PIP', g.app.isTouch ? 'Tip: hold LOCK to charge a homing shot!' : 'Tip: hold FIRE to charge a lock-on shot. ROLL deflects lasers!')],
      [900, (g) => W.fromBehind(g, 4)],
      [1550, (g) => W.crossLine(g, 6, 1)],
      [2000, (g) => { g.world.hazard = 0.7; g.radio('PIP', 'Dense rocks ahead. Small ones crack under fire.'); }],
      [2300, (g) => { W.vDive(g, 5); W.mineLayer(g, 1); }],
      [3000, (g) => W.capital(g, 1)],
      [3700, (g) => W.crossLine(g, 6, -1)],
      [4300, (g) => W.bombers(g, 2)],
      [4900, (g) => { g.world.hazard = 0.95; g.radio('ROOK', 'Rock storm! Roll and weave!'); }],
      [5100, (g) => W.fromBehind(g, 5)],
      [5800, (g) => { W.snake(g, 7); W.mineLayer(g, -1); }],
      [6500, (g) => { g.world.hazard = 0.25; W.vDive(g, 6); }],
      [7000, (g) => g.radio('COMMAND', 'Massive contact ahead... it\'s a mining rig. And it\'s hungry.')],
    ],
  },
  {
    name: 'CINDER CANYON', sub: 'Stage 2 — Surface Run', biome: 'canyon', music: 1, bossAt: 7000,
    script: [
      [0, (g) => { g.world.hazard = 0.4; g.radio('VEGA', 'Dropping into Cinder Canyon. Stay low, stay fast.'); }],
      [200, (g) => W.turretsGround(g, 3)],
      [600, (g) => W.vDive(g, 5, 0, 1)],
      [1200, (g) => { g.world.hazard = 0.75; g.radio('PIP', 'Rock arches ahead — fly under them!'); }],
      [1500, (g) => W.bombers(g, 2)],
      [2100, (g) => { g.world.special = ['city']; g.radio('ROOK', 'Raider outpost! Buildings everywhere — mind your altitude!'); W.turretsGround(g, 4); }],
      [2400, (g) => W.crossLine(g, 6)],
      [3000, (g) => W.fromBehind(g, 5)],
      [3500, (g) => { g.world.special = []; W.mineLayer(g, 1); W.turretsGround(g, 3); }],
      [4100, (g) => W.bombers(g, 3)],
      [4700, (g) => { W.vDive(g, 6); W.turretsGround(g, 3); }],
      [5400, (g) => { g.world.hazard = 0.9; W.snake(g, 8); }],
      [6100, (g) => { W.crossLine(g, 6); W.mineLayer(g, -1); }],
      [6600, (g) => { g.world.hazard = 0.3; g.radio('COMMAND', 'Heavy gunship rising from the canyon floor!'); }],
    ],
  },
  {
    name: 'BASTION TRENCH', sub: 'Stage 3 — Station Assault', biome: 'station', music: 2, bossAt: 7200,
    script: [
      [0, (g) => { g.world.hazard = 0.4; g.radio('VEGA', 'This is it. Down the trench, straight to the core.'); }],
      [200, (g) => W.turretsWall(g, 4)],
      [700, (g) => W.vDive(g, 5, 0, 0)],
      [1200, (g) => { g.world.special = ['gates']; g.radio('PIP', 'Blast gates closing! Thread the openings!'); }],
      [1900, (g) => W.fromBehind(g, 5)],
      [2400, (g) => { g.world.special = []; W.mineLayer(g, 1); W.turretsWall(g, 4); }],
      [3000, (g) => W.bombers(g, 2)],
      [3500, (g) => { g.world.hazard = 0.85; W.crossLine(g, 7); g.radio('ROOK', 'Laser grids! Watch the timing.'); }],
      [4200, (g) => { g.world.special = ['gates']; W.snake(g, 7); }],
      [5000, (g) => { g.world.special = []; W.turretsWall(g, 6); W.mineLayer(g, -1); }],
      [5600, (g) => W.bombers(g, 3)],
      [6200, (g) => { W.vDive(g, 7); W.fromBehind(g, 4); }],
      [6800, (g) => { g.world.hazard = 0.2; g.radio('COMMAND', 'Reactor chamber ahead. End this, Squadron.'); }],
    ],
  },
];

// ---------- endless ----------
const POOL = {
  space: [['vDive', 3], ['fromBehind', 2], ['crossLine', 2], ['snake', 2], ['bombers', 1], ['mineLayer', 1.5], ['capital', 0.6], ['turretsSpace', 0.8]],
  canyon: [['vDive', 3], ['fromBehind', 2], ['crossLine', 2], ['snake', 2], ['bombers', 1.5], ['mineLayer', 1], ['turretsGround', 2.5]],
  station: [['vDive', 3], ['fromBehind', 2], ['crossLine', 2], ['snake', 2], ['bombers', 1.2], ['mineLayer', 1.2], ['turretsWall', 2.5]],
};
export const BIOME_ORDER = ['space', 'canyon', 'station'];
export const BIOME_NAMES = { space: 'ASTEROID BELT', canyon: 'CANYON RUN', station: 'STATION TRENCH' };

export function endlessWave(g, biome, level) {
  const pool = POOL[biome];
  const total = pool.reduce((a, [, w]) => a + w, 0);
  const count = 1 + (level > 2 ? 1 : 0) + (level > 6 && Math.random() < 0.5 ? 1 : 0);
  for (let c = 0; c < count; c++) {
    let r = Math.random() * total, name = pool[0][0];
    for (const [n, w] of pool) { r -= w; if (r <= 0) { name = n; break; } }
    const extra = Math.min(4, Math.floor(level / 2));
    if (name === 'vDive') W.vDive(g, 4 + randi(0, extra));
    else if (name === 'fromBehind') W.fromBehind(g, 3 + randi(0, extra));
    else if (name === 'crossLine') W.crossLine(g, 5 + randi(0, extra));
    else if (name === 'snake') W.snake(g, 6 + randi(0, extra));
    else if (name === 'bombers') W.bombers(g, 1 + Math.min(3, Math.floor(level / 3)));
    else W[name](g);
  }
  g.world.hazard = Math.min(0.95, 0.35 + level * 0.05 + rand(-0.1, 0.15));
}
