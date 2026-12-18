// Look-ahead planner used only by the headless test mode (?test&auto): a "perfect player"
// that searches jump/slide/lane decisions every 0.05 s using the real simulation.
import { clonePlayer, stepPlayer, DT } from './sim.js';

const ACTS = [null, { jump: true }, { slide: true }, { left: true }, { right: true }];
const K = 6;
function canAct(p, a) {
  if (!a) return true;
  if (a.left) return p.lane > -1;
  if (a.right) return p.lane < 1;
  if (a.jump) return !p.zip && (p.grounded || p.coyote > 0 || p.jumps < 2);
  return !p.zip && ((p.grounded && p.slide < 0.25) || (!p.grounded && !p.fastFall));
}
export function planAction(p0, track, horizon = 2.4, budget = 6000) {
  const goal = p0.z + Math.max(18, p0.speed * horizon);
  const memo = new Set();
  let nodes = 0;
  const xh = p0.xHist;
  const dfs = (p) => {
    if (p.z >= goal || p.jet > 0) return true;
    if (++nodes > budget) return true; // out of budget: optimistic
    const key = `${Math.round(p.z * 2)}|${p.lane}|${Math.round(p.x * 4)}|${Math.round(p.y * 6)}|${Math.round(p.vy / 1.5)}|${p.grounded ? 1 : 0}|${p.jumps}|${p.slide > 0 ? Math.ceil(p.slide * 8) : 0}|${p.fastFall ? 1 : 0}`;
    if (memo.has(key)) return false;
    memo.add(key);
    for (const a of ACTS) {
      if (!canAct(p, a)) continue;
      const c = clonePlayer(p); c.bot = true; c.xHist = xh;
      for (let i = 0; i < K; i++) { stepPlayer(c, track, i === 0 ? a : null, DT); if (c.dead) break; }
      if (!c.dead && dfs(c)) return true;
    }
    return false;
  };
  for (const a of ACTS) {
    if (!canAct(p0, a)) continue;
    const c = clonePlayer(p0); c.bot = true; c.xHist = new Float32Array(xh);
    for (let i = 0; i < K; i++) { stepPlayer(c, track, i === 0 ? a : null, DT); if (c.dead) break; }
    if (!c.dead && dfs(c)) return a;
  }
  return null;
}
