// Strike Zone — lane physics (cannon-es). No three.js here so it can be tuned headless in Node.
// Units: metres, kg, seconds. Foul line at z = 0, lane runs toward -z, lane surface at y = 0.
import { PIN_LAYOUT, PIN_SPACING, PIN_ROW_DEPTH } from './scoring.js';

export const LANE = {
  halfWidth: 0.527,          // 41.5" lane
  headPinZ: -18.288,         // 60 ft
  deckEndZ: -19.18,          // tail plank / pit edge
  gutterWidth: 0.24,
  gutterDepth: 0.09,
  ballRadius: 0.1085,        // 8.5" ball
  ballMass: 6.8,             // 15 lb
  pinMass: 1.55,             // 3 lb 6 oz
  pinHeight: 0.381,          // 15"
  pinCOM: 0.146,             // centre of gravity height above base
  oilEndZ: -11.6,            // ~38 ft oil pattern; ball hooks in the dry back end
  approachStart: 4.6,
};

export function pinSpot(i) {
  const [col, row] = PIN_LAYOUT[i];
  return { x: col * PIN_SPACING, z: LANE.headPinZ - row * PIN_ROW_DEPTH };
}

export function createLanePhysics(CANNON) {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.81, 0) });
  world.allowSleep = true;
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.solver.iterations = 14;
  world.solver.tolerance = 1e-4;
  world.defaultContactMaterial.friction = 0.01;

  const mLane = new CANNON.Material('lane');
  const mBall = new CANNON.Material('ball');
  const mPin = new CANNON.Material('pin');
  const mWall = new CANNON.Material('wall');
  const mCushion = new CANNON.Material('cushion');
  const cm = (a, b, friction, restitution) =>
    world.addContactMaterial(new CANNON.ContactMaterial(a, b, {
      friction, restitution, contactEquationStiffness: 1e8, contactEquationRelaxation: 3,
      frictionEquationStiffness: 1e8, frictionEquationRelaxation: 3,
    }));
  // NB: cannon clamps the friction impulse *per step* to mu*g*m, so at our 240 Hz step these
  // coefficients are much smaller than real-world mu to give realistic sliding.
  cm(mBall, mLane, 0.0, 0.05);
  cm(mPin, mLane, 0.006, 0.25);
  cm(mBall, mPin, 0.06, 0.62);
  cm(mPin, mPin, 0.06, 0.55);
  cm(mPin, mWall, 0.02, 0.5);
  cm(mBall, mWall, 0.01, 0.25);
  cm(mPin, mCushion, 0.05, 0.05);
  cm(mBall, mCushion, 0.05, 0.02);

  const hw = LANE.halfWidth;
  const addBox = (cx, cy, cz, hx, hy, hz, mat) => {
    const b = new CANNON.Body({ mass: 0, material: mat, type: CANNON.Body.STATIC });
    b.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)));
    b.position.set(cx, cy, cz);
    world.addBody(b);
    return b;
  };
  // Lane bed from the approach to the pit edge.
  const z0 = LANE.approachStart, z1 = LANE.deckEndZ;
  addBox(0, -0.15, (z0 + z1) / 2, hw, 0.15, (z0 - z1) / 2, mLane);
  // Gutters: floor plus an outer lip; beside the pin deck the kickbacks rise as tall side walls.
  const gw = LANE.gutterWidth;
  for (const s of [-1, 1]) {
    addBox(s * (hw + gw / 2), -LANE.gutterDepth - 0.1, (0 + z1) / 2, gw / 2, 0.1, (0 - z1) / 2, mLane);
    addBox(s * (hw + gw + 0.02), 0.0, -8.5, 0.02, 0.09, 8.5, mWall);           // gutter cap
    addBox(s * (hw + gw + 0.02), 0.35, -18.9, 0.02, 0.45, 2.0, mWall);        // kickback
  }
  // Pit: floor, cushion (curtain) at the back.
  addBox(0, -0.42, -20.2, 1.0, 0.1, 1.0, mCushion);
  addBox(0, 0.4, -21.0, 1.0, 0.8, 0.05, mCushion);

  // Optional bumpers.
  const bumpers = [-1, 1].map(s => {
    const b = new CANNON.Body({ mass: 0, material: mWall, type: CANNON.Body.STATIC });
    b.addShape(new CANNON.Box(new CANNON.Vec3(0.03, 0.08, 8.9)));
    b.position.set(s * (hw + 0.05), 0.06, -9.0);
    return b;
  });
  let bumpersOn = false;
  function setBumpers(on) {
    if (on === bumpersOn) return;
    bumpersOn = on;
    for (const b of bumpers) on ? world.addBody(b) : world.removeBody(b);
  }

  // Ball.
  const ball = new CANNON.Body({ mass: LANE.ballMass, material: mBall, linearDamping: 0.01, angularDamping: 0.01 });
  ball.addShape(new CANNON.Sphere(LANE.ballRadius));
  ball.allowSleep = false;
  ball.ccdHint = true;
  world.addBody(ball);

  // Pins: compound of frustums + head sphere, positioned relative to the centre of mass.
  const c = LANE.pinCOM;
  const pins = [];
  for (let i = 0; i < 10; i++) {
    const p = new CANNON.Body({ mass: LANE.pinMass, material: mPin, linearDamping: 0.02, angularDamping: 0.06 });
    p.addShape(new CANNON.Cylinder(0.0605, 0.0258, 0.114, 12), new CANNON.Vec3(0, 0.057 - c, 0));
    p.addShape(new CANNON.Cylinder(0.024, 0.0605, 0.138, 12), new CANNON.Vec3(0, 0.183 - c, 0));
    p.addShape(new CANNON.Cylinder(0.031, 0.024, 0.07, 10), new CANNON.Vec3(0, 0.287 - c, 0));
    p.addShape(new CANNON.Sphere(0.032), new CANNON.Vec3(0, 0.343 - c, 0));
    p.sleepSpeedLimit = 0.08;
    p.sleepTimeLimit = 0.4;
    p.pinIndex = i;
    p.isPin = true;
    p.inPlay = true;
    pins.push(p);
    world.addBody(p);
  }

  // ---------- state ----------
  const st = {
    rolling: false, touchedPin: false, inGutter: false, spin: 0, impactT: -1, t: 0,
    quietT: 0, standingAtStart: [], firstHitPin: -1,
  };
  const listeners = { pinHit: null, ballPin: null, gutter: null };

  function parkBall() {
    ball.type = CANNON.Body.KINEMATIC;
    ball.position.set(0, -5, 8);
    ball.velocity.setZero(); ball.angularVelocity.setZero();
    st.rolling = false;
  }
  parkBall();

  const tmpQ = new CANNON.Quaternion();
  /** Place pins. standing: array of 10 booleans (or indices list) — pins not standing are removed. */
  function setPins(standing, positions) {
    const set = Array.isArray(standing) && typeof standing[0] === 'boolean'
      ? standing : PIN_LAYOUT.map((_, i) => standing.includes(i));
    for (let i = 0; i < 10; i++) {
      const p = pins[i];
      p.velocity.setZero(); p.angularVelocity.setZero();
      p.quaternion.set(0, 0, 0, 1);
      if (set[i]) {
        const sp = positions && positions[i] ? positions[i] : pinSpot(i);
        p.position.set(sp.x, c + 0.0005, sp.z);
        p.type = CANNON.Body.DYNAMIC;
        p.inPlay = true;
        if (!p.world) world.addBody(p);
        p.wakeUp(); p.sleep();
      } else {
        p.inPlay = false;
        if (p.world) world.removeBody(p);
        p.position.set(0, -10, -25 - i);
      }
    }
    st.standingAtStart = set.map((v, i) => v ? i : -1).filter(i => i >= 0);
  }

  /** Launch. x: lateral start at foul line, angle: radians (+ = toward right), speed m/s, spin -1..1 (- hooks left). */
  function throwBall({ x, angle, speed, spin }) {
    ball.type = CANNON.Body.DYNAMIC;
    ball.position.set(x, LANE.ballRadius + 0.002, -0.2);
    ball.velocity.set(speed * Math.sin(angle), 0, -speed * Math.cos(angle));
    ball.quaternion.setFromEuler(0.3, 1.1, 0.2);
    ball.angularVelocity.setZero();
    ball.wakeUp();
    st.rolling = true; st.touchedPin = false; st.inGutter = false; st.spin = spin;
    st.impactT = -1; st.t = 0; st.quietT = 0; st.firstHitPin = -1;
    for (const p of pins) if (p.inPlay) p.wakeUp();
  }

  ball.addEventListener('collide', e => {
    const other = e.body;
    if (other && other.isPin) {
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (!st.touchedPin) { st.touchedPin = true; st.firstHitPin = other.pinIndex; if (st.impactT < 0) st.impactT = st.t; }
      listeners.ballPin && listeners.ballPin(v, other.pinIndex);
    }
  });
  for (const p of pins) {
    p.addEventListener('collide', e => {
      const other = e.body;
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (other && other.isPin && p.pinIndex < other.pinIndex && v > 0.25) listeners.pinHit && listeners.pinHit(v, 'pin');
      else if (other && !other.isPin && other !== ball && v > 0.6) listeners.pinHit && listeners.pinHit(v * 0.6, 'deck');
    });
  }

  const hookForce = new CANNON.Vec3();
  function preStep(h) {
    st.t += h;
    if (!st.rolling) return;
    const b = ball;
    const onLane = Math.abs(b.position.x) < hw && b.position.y > LANE.ballRadius - 0.03;
    if (!st.inGutter && !onLane && b.position.z > LANE.headPinZ + 0.3 && b.position.y < LANE.ballRadius - 0.02) {
      st.inGutter = true;
      listeners.gutter && listeners.gutter();
    }
    if (st.inGutter) {
      // Gutters are concave: steer the ball to the channel centre so it cannot clip edge pins.
      const s = Math.sign(b.position.x) || 1;
      const target = s * (hw + LANE.gutterWidth / 2);
      b.velocity.x += ((target - b.position.x) * 40 - b.velocity.x * 8) * h;
      b.velocity.z = Math.min(b.velocity.z, -2.5);
    }
    if (!st.touchedPin && !st.inGutter && onLane) {
      // Hook: low friction in the oil, then the ball grabs and curves in the dry back end.
      const z = b.position.z;
      const dry = Math.min(1, Math.max(0, (LANE.oilEndZ - z) / 2.2));
      const a = st.spin * (0.04 + 0.8 * dry);
      hookForce.set(a * LANE.ballMass, 0, 0);
      b.applyForce(hookForce, b.position);
      // Slow very slightly from lane friction.
      b.velocity.z *= 1 - 0.012 * h;
      // Visual / contact spin: forward roll plus axis rotation from the hook spin.
      const vx = b.velocity.x, vz = b.velocity.z, r = LANE.ballRadius;
      const sp = Math.hypot(vx, vz) || 1;
      const roll = 0.55 + 0.45 * dry;
      b.angularVelocity.set(vz / r * roll, -st.spin * 18, -vx / r * roll);
      b.angularVelocity.x += (-vz / sp) * st.spin * 0; // keep axis simple
    }
    if (b.position.y < -2 || b.position.z < -21.5) { st.rolling = false; parkBall(); }
  }
  world.addEventListener('preStep', () => preStep(world.dt));

  const FIXED = 1 / 240;
  let acc = 0;
  function step(dt) {
    acc += Math.min(dt, 0.1);
    let n = 0;
    while (acc >= FIXED && n < 30) { world.step(FIXED); acc -= FIXED; n++; }
    if (n >= 30) acc = 0;
    // Pins that fall off the deck into the pit: count as gone, stop simulating once they rest.
    for (const p of pins) if (p.inPlay && p.position.y < -0.55) { p.velocity.setZero(); p.angularVelocity.setZero(); p.sleep(); }
  }

  const up = new CANNON.Vec3();
  const yAxis = new CANNON.Vec3(0, 1, 0);
  function pinIsStanding(p) {
    if (!p.inPlay) return false;
    p.quaternion.vmult(yAxis, up);
    if (up.y < 0.94) return false;                       // tilted > ~20°
    const baseY = p.position.y - c * up.y;
    if (baseY < -0.03) return false;                     // in gutter or pit
    if (Math.abs(p.position.x) > hw + 0.01) return false;
    if (p.position.z < LANE.deckEndZ) return false;
    return true;
  }
  function standingPins() { return pins.filter(pinIsStanding).map(p => p.pinIndex); }

  function motion() {
    let m = 0;
    for (const p of pins) {
      if (!p.inPlay || p.sleepState === CANNON.Body.SLEEPING || p.position.y < -0.5) continue;
      m = Math.max(m, p.velocity.length(), p.angularVelocity.length() * 0.15);
    }
    return m;
  }

  /** Call every frame after step(). Returns true once the throw is finished and pins are settled. */
  function isSettled(dt) {
    if (st.t > 14) return true;
    const ballDone = !st.rolling || ball.position.z < LANE.deckEndZ - 0.3 || ball.position.y < -0.2;
    const impactAge = st.impactT >= 0 ? st.t - st.impactT : -1;
    if (!ballDone && impactAge < 0) return false;
    if (impactAge >= 0 && impactAge < 1.4) return false;
    if (impactAge >= 0 && impactAge > 7) return true;
    if (motion() < 0.06) st.quietT += dt; else st.quietT = 0;
    if (impactAge < 0) return ballDone && st.quietT > 0.3; // gutter or clean miss
    return st.quietT > 0.45;
  }

  function pinState() {
    return pins.map(p => ({ inPlay: p.inPlay, standing: pinIsStanding(p), x: p.position.x, z: p.position.z }));
  }

  function anyPinMoving(th = 0.3) {
    let n = 0;
    for (const p of pins) {
      if (!p.inPlay) continue;
      p.quaternion.vmult(yAxis, up);
      if (p.velocity.length() > th || up.y < 0.97) n++;
    }
    return n;
  }

  return {
    world, ball, pins, LANE, st, listeners, setPins, throwBall, step, isSettled, standingPins,
    pinState, setBumpers, parkBall, anyPinMoving, pinIsStanding,
    noteImpact() { if (st.impactT < 0) st.impactT = st.t; },
  };
}

/** Predict the ball path (before pin contact) for the aim guide — same hook model, no collisions. */
export function predictPath({ x, angle, speed, spin }, steps = 80) {
  const pts = [];
  let px = x, pz = -0.2, vx = speed * Math.sin(angle), vz = -speed * Math.cos(angle);
  const h = 1 / 120;
  let i = 0;
  while (pz > LANE.headPinZ && i++ < 2000) {
    const dry = Math.min(1, Math.max(0, (LANE.oilEndZ - pz) / 2.2));
    vx += spin * (0.04 + 0.8 * dry) * h;
    vz *= 1 - 0.012 * h;
    px += vx * h; pz += vz * h;
    if (i % 6 === 0) pts.push([px, pz]);
    if (Math.abs(px) > LANE.halfWidth) break;
  }
  pts.push([px, pz]);
  return pts;
}
