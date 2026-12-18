// Glow Puck — match rules (pure logic, no rendering). Host-authoritative in online play.
import { T, createWorld, step, goalScorer } from './physics.js';

export const SUBSTEP = 1 / 240;
export const WIN_SCORE = 7;
const READY_TIME = 0.9;
const GOAL_TIME = 2.1;
const STALL_TIME = 5.5;

export class Match {
  constructor(opts = {}) {
    this.target = opts.target || WIN_SCORE;
    this.world = createWorld();
    this.targets = [{ x: 0, y: T.hl - 0.22 }, { x: 0, y: -(T.hl - 0.22) }];
    this.speeds = [T.malletMax, T.malletMax];
    this.reset(opts.firstServer ?? 0);
  }

  reset(firstServer = 0) {
    this.score = [0, 0];
    this.phase = 'ready';
    this.phaseT = 0;
    this.server = firstServer;
    this.winner = -1;
    this.stallT = 0;
    this.lastScorer = -1;
    this.topShot = [0, 0];
    this.hits = [0, 0];
    this.time = 0;
    this.acc = 0;
    const w = this.world;
    w.mallets[0].x = 0; w.mallets[0].y = T.hl - 0.22;
    w.mallets[1].x = 0; w.mallets[1].y = -(T.hl - 0.22);
    this.placeServe(firstServer);
  }

  placeServe(side) {
    const p = this.world.puck;
    p.x = 0; p.y = side === 0 ? T.hl * 0.42 : -T.hl * 0.42;
    p.vx = 0; p.vy = 0;
    this.server = side;
    this.phase = 'ready';
    this.phaseT = 0;
    this.stallT = 0;
  }

  isMatchPoint(side) { return this.score[side] === this.target - 1; }

  /** Advance by a frame's dt using fixed substeps. Returns the list of events. */
  update(dt) {
    const events = [];
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= SUBSTEP) {
      this.acc -= SUBSTEP;
      this.tick(SUBSTEP, events);
    }
    return events;
  }

  tick(dt, events) {
    this.phaseT += dt;
    this.time += dt;
    const w = this.world;
    if (this.phase === 'over') {
      step(w, this.targets, this.speeds, dt, null, true);
      return;
    }
    if (this.phase === 'goal') {
      // puck is in the pocket; mallets still move freely
      step(w, this.targets, this.speeds, dt, null, true);
      if (this.phaseT >= GOAL_TIME) {
        if (this.score[0] >= this.target || this.score[1] >= this.target) {
          this.phase = 'over';
          this.phaseT = 0;
          this.winner = this.score[0] >= this.target ? 0 : 1;
          events.push({ type: 'over', winner: this.winner });
        } else {
          this.placeServe(1 - this.lastScorer);
          events.push({ type: 'serve', server: this.server });
          for (let s = 0; s < 2; s++) if (this.isMatchPoint(s)) events.push({ type: 'matchpoint', who: s });
        }
      }
      return;
    }
    const frozen = this.phase === 'ready';
    const before = events.length;
    step(w, this.targets, this.speeds, dt, events, frozen);
    for (let i = before; i < events.length; i++) {
      const e = events[i];
      if (e.type === 'hit') {
        this.hits[e.who]++;
        const s = Math.hypot(w.puck.vx, w.puck.vy);
        if (s > this.topShot[e.who]) this.topShot[e.who] = s;
      }
    }
    if (frozen) {
      if (this.phaseT >= READY_TIME) { this.phase = 'play'; this.phaseT = 0; events.push({ type: 'go' }); }
      return;
    }
    const p = w.puck;
    const sc = goalScorer(p);
    if (sc >= 0) {
      this.score[sc]++;
      this.lastScorer = sc;
      this.phase = 'goal';
      this.phaseT = 0;
      events.push({ type: 'goal', scorer: sc, x: p.x, y: p.y, speed: Math.hypot(p.vx, p.vy) });
      p.vx = 0; p.vy = 0;
      return;
    }
    // anti-stall: a puck that idles too long gets nudged back into play
    if (Math.hypot(p.vx, p.vy) < 0.25) this.stallT += dt; else this.stallT = 0;
    if (this.stallT > STALL_TIME) {
      this.stallT = 0;
      const side = p.y >= 0 ? 0 : 1;
      const tx = (Math.random() - 0.5) * 0.4, ty = side === 0 ? -0.2 : 0.2;
      let dx = tx - p.x, dy = ty - p.y; const d = Math.hypot(dx, dy) || 1;
      p.vx = (dx / d) * 1.6; p.vy = (dy / d) * 1.6;
      events.push({ type: 'stall', side });
    }
  }

  /** Compact snapshot for online play. */
  snapshot() {
    const w = this.world, p = w.puck, a = w.mallets[0], b = w.mallets[1];
    const r = (v) => Math.round(v * 10000) / 10000;
    return {
      p: [r(p.x), r(p.y), r(p.vx), r(p.vy)],
      m: [r(a.x), r(a.y), r(b.x), r(b.y)],
      s: [this.score[0], this.score[1]],
      ph: this.phase, pt: r(this.phaseT), sv: this.server, wn: this.winner,
      ts: [r(this.topShot[0]), r(this.topShot[1])],
    };
  }
}
