// Strike Zone — ten-pin scoring (pure functions, no DOM; unit-tested in Node).

/**
 * Score a (possibly incomplete) game.
 * @param {number[]} rolls pins knocked down by each ball, in order.
 * @returns {{frames: {rolls:number[], marks:string[], score:number|null}[], total:number}}
 *   `score` is the running total for that frame once it can be known, otherwise null.
 *   `total` is the best-known running total (sum of resolved frames).
 */
export function scoreGame(rolls) {
  const frames = [];
  let i = 0;
  let running = 0;
  let total = 0;
  let resolved = true;
  for (let f = 0; f < 10; f++) {
    const fr = { rolls: [], marks: [], score: null };
    frames.push(fr);
    if (i >= rolls.length) { resolved = false; continue; }
    if (f < 9) {
      const a = rolls[i];
      if (a === 10) {
        fr.rolls = [10];
        fr.marks = ['', 'X'];
        const b1 = rolls[i + 1], b2 = rolls[i + 2];
        if (resolved && b1 !== undefined && b2 !== undefined) {
          running += 10 + b1 + b2; fr.score = running; total = running;
        } else resolved = false;
        i += 1;
      } else {
        const b = rolls[i + 1];
        fr.rolls = b === undefined ? [a] : [a, b];
        fr.marks = [a === 0 ? '-' : String(a)];
        if (b === undefined) { resolved = false; i += 1; continue; }
        if (a + b === 10) {
          fr.marks.push('/');
          const n = rolls[i + 2];
          if (resolved && n !== undefined) { running += 10 + n; fr.score = running; total = running; }
          else resolved = false;
        } else {
          fr.marks.push(b === 0 ? '-' : String(b));
          if (resolved) { running += a + b; fr.score = running; total = running; }
        }
        i += 2;
      }
    } else {
      const t = rolls.slice(i, i + 3);
      fr.rolls = t;
      fr.marks = tenthMarks(t);
      const done = isTenthComplete(t);
      if (done && resolved) { running += t.reduce((s, v) => s + v, 0); fr.score = running; total = running; }
      i += t.length;
    }
  }
  return { frames, total };
}

function mark(v) { return v === 10 ? 'X' : v === 0 ? '-' : String(v); }

function tenthMarks(t) {
  const m = [];
  const [a, b, c] = t;
  if (a === undefined) return m;
  m.push(mark(a));
  if (b === undefined) return m;
  if (a === 10) m.push(mark(b));
  else m.push(a + b === 10 ? '/' : mark(b));
  if (c === undefined) return m;
  if (a === 10 && b === 10) m.push(mark(c));
  else if (a === 10) m.push(b + c === 10 ? '/' : mark(c));
  else m.push(mark(c)); // after a spare: fresh rack
  return m;
}

function isTenthComplete(t) {
  const [a, b, c] = t;
  if (b === undefined) return false;
  if (a === 10 || a + b === 10) return c !== undefined;
  return true;
}

/**
 * Where is this bowler in their game?
 * @returns {{done:boolean, frame:number, ball:number, freshRack:boolean, pinsUp:number}}
 *  frame 0..9, ball index within the frame, whether a full new rack is needed, and how many
 *  pins should be standing (for validation).
 */
export function turnState(rolls) {
  let i = 0;
  for (let f = 0; f < 9; f++) {
    const a = rolls[i];
    if (a === undefined) return { done: false, frame: f, ball: 0, freshRack: true, pinsUp: 10 };
    if (a === 10) { i += 1; continue; }
    if (rolls[i + 1] === undefined) return { done: false, frame: f, ball: 1, freshRack: false, pinsUp: 10 - a };
    i += 2;
  }
  const [a, b, c] = rolls.slice(i, i + 3);
  if (a === undefined) return { done: false, frame: 9, ball: 0, freshRack: true, pinsUp: 10 };
  if (b === undefined) {
    return a === 10
      ? { done: false, frame: 9, ball: 1, freshRack: true, pinsUp: 10 }
      : { done: false, frame: 9, ball: 1, freshRack: false, pinsUp: 10 - a };
  }
  if (a !== 10 && a + b < 10) return { done: true, frame: 10, ball: 0, freshRack: false, pinsUp: 0 };
  if (c === undefined) {
    if (a === 10 && b === 10) return { done: false, frame: 9, ball: 2, freshRack: true, pinsUp: 10 };
    if (a === 10) return { done: false, frame: 9, ball: 2, freshRack: false, pinsUp: 10 - b };
    return { done: false, frame: 9, ball: 2, freshRack: true, pinsUp: 10 }; // spare
  }
  return { done: true, frame: 10, ball: 0, freshRack: false, pinsUp: 0 };
}

/** Highest total still reachable from here (for the HUD "max possible"). */
export function maxPossible(rolls) {
  const r = rolls.slice();
  for (let guard = 0; guard < 30; guard++) {
    const s = turnState(r);
    if (s.done) break;
    r.push(s.pinsUp);
  }
  return scoreGame(r).total;
}

// Pin spot layout (pin 1 = head pin). Row-major from front; x positive = right from bowler's view.
export const PIN_SPACING = 0.3048; // 12 inches centre-to-centre
export const PIN_ROW_DEPTH = 0.3048 * Math.sqrt(3) / 2;
export const PIN_LAYOUT = [
  [0, 0],                                    // 1
  [-0.5, 1], [0.5, 1],                       // 2 3
  [-1, 2], [0, 2], [1, 2],                   // 4 5 6
  [-1.5, 3], [-0.5, 3], [0.5, 3], [1.5, 3],  // 7 8 9 10
];

/**
 * Is the leave a split? Head pin down, at least two pins standing, and the standing pins
 * fall into more than one group of touching (12" apart) spots.
 * @param {number[]} standing 0-based indices of pins left standing on the full rack's first ball.
 */
export function isSplit(standing) {
  if (standing.includes(0) || standing.length < 2) return false;
  const adj = (a, b) => {
    const [ax, ar] = PIN_LAYOUT[a], [bx, br] = PIN_LAYOUT[b];
    const dx = (ax - bx), dr = (ar - br) * Math.sqrt(3) / 2;
    return Math.hypot(dx, dr) < 1.05;
  };
  const seen = new Set([standing[0]]);
  const stack = [standing[0]];
  while (stack.length) {
    const p = stack.pop();
    for (const q of standing) if (!seen.has(q) && adj(p, q)) { seen.add(q); stack.push(q); }
  }
  return seen.size < standing.length;
}
