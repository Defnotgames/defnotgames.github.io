// Corner Pocket — 8-ball rules engine (WPA-flavoured, deterministic).
import { POCKET_NAMES } from './physics.js';

export const SOLIDS = [1, 2, 3, 4, 5, 6, 7];
export const STRIPES = [9, 10, 11, 12, 13, 14, 15];
export const groupOf = id => (id >= 1 && id <= 7 ? 'solids' : id >= 9 ? 'stripes' : id === 8 ? 'eight' : 'cue');
export const groupBalls = g => (g === 'solids' ? SOLIDS : STRIPES);

export function newMatch(mode, names) {
  return {
    mode,                 // 'ai' | 'local' | 'online' | 'solo'
    names,
    groups: [null, null],
    turn: 0,
    breaker: 0,
    breakShot: true,
    ballInHand: true,     // the break is taken from the kitchen
    kitchen: true,
    over: false,
    winner: -1,
    shots: [0, 0],
    fouls: [0, 0],
    potted: [0, 0],
    shotNo: 0,
    soloShots: 0,
    called: -1,
  };
}

export function remainingOf(world, group) {
  return groupBalls(group).filter(id => world.balls[id].on).length;
}

export function onEight(state, world, p = state.turn) {
  const g = state.groups[p];
  return !!g && remainingOf(world, g) === 0;
}

// Balls the shooter may legally contact first.
export function legalTargets(state, world, p = state.turn) {
  const on = world.balls.filter(b => b.on && b.id !== 0).map(b => b.id);
  if (state.mode === 'solo') return on;
  if (state.breakShot) return on;
  const g = state.groups[p];
  if (!g) return on.filter(id => id !== 8);
  if (onEight(state, world, p)) return [8];
  return on.filter(id => groupOf(id) === g);
}

const FOUL_TEXT = {
  scratch: 'Scratch — the cue ball went in a pocket.',
  noContact: 'No contact — the cue ball didn’t touch an object ball.',
  wrongFirst: 'Wrong ball first',
  noRail: 'No rail — after contact, no ball reached a cushion and nothing was potted.',
};

// Evaluate a finished shot. `pre` is captured before the strike: { onEight, called }.
// Returns an outcome object and mutates `state` accordingly (also used by the AI on clones).
export function applyShot(state, world, pre) {
  const log = world.log;
  const p = state.turn, opp = 1 - p;
  const pocketed = log.pocketed.map(e => e.id);
  const scratch = pocketed.includes(0);
  const objs = pocketed.filter(id => id !== 0);
  const eight = log.pocketed.find(e => e.id === 8);
  const out = { foul: null, foulText: '', lines: [], continueTurn: false, winner: -1, loseReason: '', rerack: false, respot8: false, assigned: null, objs };

  state.shotNo++;
  state.shots[p]++;

  // ---------- solo: clear the table ----------
  if (state.mode === 'solo') {
    state.soloShots++;
    state.breakShot = false;
    state.kitchen = false;
    if (scratch) {
      state.soloShots++;
      out.foul = 'scratch'; out.foulText = FOUL_TEXT.scratch + ' +1 penalty shot.';
      state.ballInHand = true;
    } else state.ballInHand = false;
    if (objs.length) out.lines.push(objs.length === 1 ? `Potted the ${objs[0]}.` : `Potted ${objs.length} balls.`);
    if (world.balls.filter(b => b.on && b.id !== 0).length === 0) {
      state.over = true; state.winner = 0;
      out.winner = 0;
    }
    out.continueTurn = true;
    return out;
  }

  // ---------- the break ----------
  if (state.breakShot) {
    const legal = objs.length > 0 || log.railBalls.length >= 4;
    if (!legal) {
      out.rerack = true;
      out.foul = 'illegalBreak';
      out.foulText = `Illegal break — fewer than four balls reached a cushion and nothing dropped. ${state.names[opp]} re-breaks.`;
      state.turn = opp; state.breaker = opp;
      state.ballInHand = true; state.kitchen = true;
      state.fouls[p]++;
      return out;
    }
    state.breakShot = false;
    state.kitchen = false;
    if (eight) { out.respot8 = true; out.lines.push('8-ball on the break — it is re-spotted.'); }
    if (scratch) {
      out.foul = 'scratch'; out.foulText = FOUL_TEXT.scratch;
      state.fouls[p]++;
      state.turn = opp; state.ballInHand = true;
      return out;
    }
    state.ballInHand = false;
    const potted = objs.filter(id => id !== 8);
    state.potted[p] += potted.length;
    if (potted.length) { out.continueTurn = true; out.lines.push(`${potted.length} down on the break — the table is still open.`); }
    else state.turn = opp;
    return out;
  }

  // ---------- normal shot ----------
  const g = state.groups[p];
  let foul = null, foulText = '';
  if (log.first === -1) { foul = 'noContact'; foulText = FOUL_TEXT.noContact; }
  else if (!g && log.first === 8) { foul = 'wrongFirst'; foulText = 'Wrong ball first — the 8-ball can’t be hit first while the table is open.'; }
  else if (g && pre.onEight && log.first !== 8) { foul = 'wrongFirst'; foulText = `Wrong ball first — you’re on the 8, but hit the ${log.first} first.`; }
  else if (g && !pre.onEight && groupOf(log.first) !== g) {
    foul = 'wrongFirst';
    foulText = `Wrong ball first — you’re on ${g}, but hit the ${log.first === 8 ? '8-ball' : log.first} first.`;
  }
  else if (!log.railAfter && objs.length === 0) { foul = 'noRail'; foulText = FOUL_TEXT.noRail; }
  if (scratch) { foul = 'scratch'; foulText = FOUL_TEXT.scratch + (foulText && foulText !== FOUL_TEXT.scratch ? ' ' + foulText : ''); }

  if (eight) {
    let lose = '';
    if (!pre.onEight) lose = 'potted the 8-ball before clearing their group';
    else if (foul) lose = 'fouled while potting the 8-ball';
    else if (pre.called >= 0 && eight.pocket !== pre.called) lose = `potted the 8 in the ${POCKET_NAMES[eight.pocket]}, not the called ${POCKET_NAMES[pre.called]}`;
    state.over = true;
    if (lose) { state.winner = opp; out.loseReason = `${state.names[p]} ${lose}.`; }
    else { state.winner = p; out.lines.push(`${state.names[p]} sinks the 8 in the called pocket!`); }
    out.winner = state.winner;
    if (foul) { out.foul = foul; out.foulText = foulText; state.fouls[p]++; }
    return out;
  }

  // group assignment on the first legal pot from an open table
  if (!foul && !g) {
    const first = objs.find(id => id !== 8);
    if (first !== undefined) {
      const mine = groupOf(first);
      state.groups[p] = mine;
      state.groups[opp] = mine === 'solids' ? 'stripes' : 'solids';
      out.assigned = mine;
      out.lines.push(`${state.names[p]} takes ${mine} (${mine === 'solids' ? '1–7' : '9–15'}).`);
    }
  }
  const myGroup = state.groups[p];
  const own = myGroup ? objs.filter(id => groupOf(id) === myGroup) : [];
  state.potted[p] += own.length;
  const oppGroup = state.groups[opp];
  if (oppGroup) state.potted[opp] += objs.filter(id => groupOf(id) === oppGroup).length;

  if (foul) {
    out.foul = foul; out.foulText = foulText;
    state.fouls[p]++;
    state.turn = opp; state.ballInHand = true;
    return out;
  }
  state.ballInHand = false;
  if (own.length) {
    out.continueTurn = true;
    out.lines.push(own.length === 1 ? `Good pot — the ${own[0]}.` : `${own.length} balls down.`);
    if (onEight(state, world, p)) out.lines.push(`${state.names[p]} is on the 8 — call the pocket.`);
  } else {
    if (objs.length) out.lines.push('Only the opponent’s ball dropped — turn passes.');
    state.turn = opp;
  }
  return out;
}
