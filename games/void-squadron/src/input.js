// Keyboard + touch input. Produces per-player control states.
const MAPS = {
  single: {
    left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'],
    fire: ['Space', 'KeyJ', 'Enter', 'KeyZ'], roll: ['ShiftLeft', 'ShiftRight', 'KeyK', 'KeyX'],
    boost: ['KeyE', 'KeyL', 'Period'], brake: ['KeyQ', 'KeyH', 'Comma'], bomb: ['KeyB', 'KeyF', 'KeyC', 'Slash'],
  },
  p1: {
    left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'],
    fire: ['Space'], roll: ['ShiftLeft'], boost: ['KeyE'], brake: ['KeyQ'], bomb: ['KeyF'],
  },
  p2: {
    left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'],
    fire: ['Enter', 'NumpadEnter'], roll: ['ShiftRight'], boost: ['Period'], brake: ['Comma'], bomb: ['Slash', 'ControlRight'],
  },
};
const GAME_KEYS = new Set(Object.values(MAPS).flatMap((m) => Object.values(m).flat()));

export class Input {
  constructor() {
    this.down = new Set();
    this.pressed = new Set();
    this.invertY = false;
    this.touch = { active: false, id: null, sx: 0, sy: 0, shipX: 0, shipY: 0, tx: 0, ty: 0, buttons: { roll: false, bomb: false, boost: false, charge: false }, edges: new Set() };
    this.onKey = null;
    window.addEventListener('keydown', (e) => {
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
      if (this.onKey) this.onKey(e);
    });
    window.addEventListener('keyup', (e) => { this.down.delete(e.code); });
    window.addEventListener('blur', () => this.down.clear());
  }
  any(list) { for (const k of list) if (this.down.has(k)) return true; return false; }
  edge(list) { for (const k of list) if (this.pressed.has(k)) return true; return false; }
  state(mapName) {
    const m = MAPS[mapName];
    let x = (this.any(m.right) ? 1 : 0) - (this.any(m.left) ? 1 : 0);
    let y = (this.any(m.up) ? 1 : 0) - (this.any(m.down) ? 1 : 0);
    if (this.invertY) y = -y;
    return {
      x, y, fire: this.any(m.fire), firePressed: this.edge(m.fire), roll: this.edge(m.roll),
      boost: this.any(m.boost), brake: this.any(m.brake), bomb: this.edge(m.bomb), touch: false,
    };
  }
  touchState() {
    const t = this.touch;
    const s = {
      x: 0, y: 0, fire: t.buttons.charge, firePressed: t.edges.has('charge'), roll: t.edges.has('roll'),
      boost: t.buttons.boost, brake: false, bomb: t.edges.has('bomb'), touch: true, auto: true,
      target: t.active ? { x: t.tx, y: t.ty } : null, dragging: t.active,
    };
    return s;
  }
  endFrame() { this.pressed.clear(); this.touch.edges.clear(); }

  // --- touch wiring: drag anywhere (on the canvas layer) to steer; buttons for actions ---
  bindTouch(surface, buttons, getShip, worldPerPx) {
    const T = this.touch;
    surface.addEventListener('touchstart', (e) => {
      for (const ch of e.changedTouches) {
        if (T.id !== null) continue;
        T.id = ch.identifier; T.active = true; T.sx = T.cx = ch.clientX; T.sy = T.cy = ch.clientY;
        const s = getShip();
        T.shipX = s ? s.x : 0; T.shipY = s ? s.y : 0; T.tx = T.shipX; T.ty = T.shipY;
      }
      e.preventDefault();
    }, { passive: false });
    surface.addEventListener('touchmove', (e) => {
      for (const ch of e.changedTouches) {
        if (ch.identifier !== T.id) continue;
        const k = worldPerPx();
        T.cx = ch.clientX; T.cy = ch.clientY;
        T.tx = T.shipX + (ch.clientX - T.sx) * k * 1.25;
        T.ty = T.shipY - (ch.clientY - T.sy) * k * 1.25;
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const ch of e.changedTouches) if (ch.identifier === T.id) { T.id = null; T.active = false; }
    };
    surface.addEventListener('touchend', end); surface.addEventListener('touchcancel', end);
    for (const [name, el] of Object.entries(buttons)) {
      el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); T.buttons[name] = true; T.edges.add(name); el.classList.add('on'); }, { passive: false });
      const up = (e) => { e.preventDefault(); T.buttons[name] = false; el.classList.remove('on'); };
      el.addEventListener('touchend', up); el.addEventListener('touchcancel', up);
    }
  }
  // re-anchor the drag (after respawn) so the ship doesn't jump
  reanchor(x, y) {
    const T = this.touch;
    if (!T.active) return;
    T.sx = T.cx; T.sy = T.cy; T.shipX = T.tx = x; T.shipY = T.ty = y;
  }
}
