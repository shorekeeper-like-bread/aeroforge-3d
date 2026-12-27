/**
 * 04 · ALTITUDE AND GPS HOLD, RETURN TO HOME
 *
 * Autonomy mode: the built-in stabilizer flies the drone, this program only tells it where to go, 50 times per second.
 *
 *   sticks moved       fly that way; the stick sets a speed, not an angle
 *   sticks centred     stop, then hold position and height, whatever the wind does
 *   link lost,
 *   battery low, or
 *   AUX1 switched on   return to home and land
 *
 * A straight line home may lead through a skyscraper. The way out was free, so the way home is the same way back: the
 * program drops a crumb every few metres and follows the trail in reverse. A reset in mid-air wipes the trail. Then the
 * drone climbs above the roofs first and comes home from there.
 *
 * Take-off: arm, then push the throttle above the middle. Landing: hold the throttle at the bottom.
 */

const DEG = Math.PI / 180;

// ── Settings ──────────────────────────────────────────────────────────────────────────────────

/** Speeds at full stick. */
const MAX_SPEED = 10;
const MAX_CLIMB = 3;
const MAX_SINK = 2;
const MAX_TURN = 100 * DEG;
/** Sticks this close to the middle count as centred. */
const DEADBAND = 0.07;

/** Seconds without a radio link before the drone turns back. */
const LINK_PATIENCE = 0.6;
/** Cell voltage under load that means "go home now", as a distance below nominal. */
const RESERVE_V = 0.35;

const CRUMB_SPACING = 7;
/** Last part of the way home: wait here above the pad until everything is calm. */
const FINAL_HEIGHT = 6;
/** Height for the way home when there is no trail to follow. Above every roof. */
const RETURN_HEIGHT = 150;
/** Within this distance of the pad there is nothing in the way. */
const HOME_RADIUS = 12;

// ── Memory ────────────────────────────────────────────────────────────────────────────────────

type Phase = 'ground' | 'flying' | 'returning' | 'landing' | 'landed';

interface Crumb {
  north: number;
  east: number;
  altM: number;
}

let phase: Phase = 'ground';
let trail: Crumb[] = [];
let overRoofs = false;
let holding = false;
let climbing = false;
let heading = 0;
let silence = 0;
let lowVolts = 0;
let stickDown = 0;
let clock = 0;
let nominalV = 0;
let warned = false;

export function init(hw: Hardware): void {
  nominalV = hw.airframe.nominalV;
  hw.config.maxSpeed = MAX_SPEED;
  hw.config.maxClimb = MAX_CLIMB;
}

// ── The trail ─────────────────────────────────────────────────────────────────────────────────

const distance = (a: Crumb, b: Crumb): number => Math.hypot(a.north - b.north, a.east - b.east, a.altM - b.altM);

function dropCrumb(here: Crumb): void {
  const last = trail[trail.length - 1];
  if (last && distance(last, here) < CRUMB_SPACING) return;
  // Back at a place we have been to: forget the loop in between.
  const seen = trail.findIndex((c) => distance(c, here) < CRUMB_SPACING);
  if (seen >= 0) trail.length = seen + 1;
  else trail.push({ ...here });
}

// ── Main loop ─────────────────────────────────────────────────────────────────────────────────

/** Stick with a dead middle. Beyond it the response starts gently. */
function stick(v: number): number {
  const x = Math.max(0, Math.abs(v) - DEADBAND) / (1 - DEADBAND);
  return Math.sign(v) * x * (0.4 + 0.6 * x);
}

function enter(next: Phase, why: string, api: FcApi): void {
  phase = next;
  api.log(why);
}

export function missionLoop(dt: number, sensors: Sensors, rc: RcInput, nav: Autopilot, api: FcApi): void {
  clock += dt;
  silence = rc.linkOk ? 0 : silence + dt;
  const { battery } = sensors;
  const limitV = battery.cells > 0 ? nominalV / battery.cells - RESERVE_V : 0;
  lowVolts = battery.volts > 5 && battery.cellVolts < limitV ? lowVolts + dt : 0;

  if (!nav.armed) {
    phase = 'ground';
    trail = [];
    heading = nav.yaw;
    api.setLed(nav.positionOk ? 0x2060ff : 0xff8000);
    api.setBuzzer(false);
    return;
  }
  const here: Crumb = { north: nav.north, east: nav.east, altM: nav.altM };

  if (phase === 'ground') {
    // In the air right after a reset: carry on.
    if (nav.airborne) {
      heading = nav.yaw;
      enter('flying', 'Awake in mid-air: holding position.', api);
    } else if (rc.linkOk && rc.throttle > 0.5 + DEADBAND) {
      holding = climbing = warned = false;
      enter('flying', nav.positionOk ? 'Take-off. Position lock is active.' : 'Take-off WITHOUT position lock: the wind will carry the drone away.', api);
    }
  }

  if (phase === 'flying') {
    dropCrumb(here);
    const why = silence > LINK_PATIENCE ? 'Radio link lost' : lowVolts > 2 ? `Battery low (${battery.cellVolts.toFixed(2)} V per cell)` : rc.aux1 > 0.5 ? 'Return switch' : '';
    if (why) {
      const start = trail[0];
      overRoofs = !start || Math.hypot(start.north, start.east) > HOME_RADIUS;
      if (nav.positionOk) {
        nav.goTo(here.north, here.east);
        enter('returning', overRoofs ? `${why}: returning to home above the roofs.` : `${why}: returning to home along ${trail.length} waypoints.`, api);
      } else enter('landing', `${why}, and no position: landing right here.`, api);
    } else fly(dt, rc, nav, api);
  }

  if (phase === 'returning') {
    // The pilot is back and wants the drone: hand it over.
    const moved = Math.abs(rc.roll) + Math.abs(rc.pitch) > 0.3;
    if (rc.linkOk && moved && rc.aux1 < 0.5 && lowVolts === 0) {
      holding = climbing = false;
      heading = nav.yaw;
      enter('flying', 'The pilot has the sticks again.', api);
    } else goHome(here, nav, api);
  }

  if (phase === 'landing') {
    nav.land();
    if (!nav.airborne) enter('landed', 'Landed. Disarm to stop the motors.', api);
  }
  // On the ground again and the stick is up: another flight.
  if (phase === 'landed' && rc.linkOk && rc.aux1 < 0.5 && rc.throttle > 0.5 + DEADBAND) phase = 'ground';

  const blink = clock % 0.5 < 0.25;
  api.setLed(phase === 'returning' || phase === 'landing' ? (blink ? 0xff3000 : 0) : nav.positionOk ? 0x18ff70 : 0xff8000);
  api.setBuzzer((phase === 'returning' || phase === 'landing') && clock % 1.5 < 0.1);
  api.plot('altitude', nav.altM);
  api.plot('ground speed', Math.hypot(nav.velN, nav.velE));
  api.plot('distance to home', Math.hypot(nav.north, nav.east));
}

/** The pilot flies. Whatever they let go of is held. */
function fly(dt: number, rc: RcInput, nav: Autopilot, api: FcApi): void {
  // Nose down means forward.
  const forward = -stick(rc.pitch) * MAX_SPEED;
  const right = stick(rc.roll) * MAX_SPEED;
  if (forward !== 0 || right !== 0) {
    nav.setBodyVelocity(forward, right);
    holding = false;
  } else if (!holding && nav.positionOk) {
    // Aim for the point where the drone comes to rest, not for where the stick was released.
    nav.goTo(nav.north + nav.velN * 0.8, nav.east + nav.velE * 0.8);
    holding = true;
  }

  const up = stick(rc.throttle * 2 - 1);
  if (up !== 0) {
    // Without a rangefinder nobody knows how near the ground is: go easy below the height of a house.
    const slow = nav.aglM === Infinity && nav.altM < 4 ? 0.35 : 1;
    nav.setClimbRate(up > 0 ? up * MAX_CLIMB : up * MAX_SINK * slow);
    climbing = true;
  } else if (climbing) {
    nav.setAltitude(nav.altM + nav.velU * 0.4);
    climbing = false;
  }

  heading += stick(rc.yaw) * MAX_TURN * dt;
  nav.setYaw(heading);

  if (!nav.positionOk && nav.airborne && !warned) {
    warned = true;
    api.log('Position lost: only height and attitude are held.');
  } else if (nav.positionOk) warned = false;

  // Stick at the bottom and nothing moves any more: we are standing on something.
  stickDown = rc.throttle < 0.05 && nav.airborne && nav.velU > -0.3 ? stickDown + dt : 0;
  if (stickDown > 0.4 || (rc.throttle < 0.05 && nav.aglM < 1)) enter('landing', 'Landing.', api);
}

/** One step along the trail towards the pad. */
function goHome(here: Crumb, nav: Autopilot, api: FcApi): void {
  const off = Math.hypot(here.north, here.east);
  if (overRoofs) {
    nav.setAltitude(RETURN_HEIGHT);
    nav.faceTo(0, 0);
    if (here.altM > RETURN_HEIGHT - 4 || off < HOME_RADIUS) nav.goTo(0, 0);
    if (off < 2) {
      overRoofs = false;
      trail = [];
    }
    return;
  }
  // Skip the crumbs we have reached. Of the rest, the last one is next.
  while (trail.length > 1 && Math.hypot(trail[trail.length - 1]!.north - here.north, trail[trail.length - 1]!.east - here.east) < 4) {
    const crumb = trail[trail.length - 1]!;
    if (Math.abs(crumb.altM - here.altM) > 3) break;
    trail.pop();
  }
  if (trail.length > 1) {
    const next = trail[trail.length - 1]!;
    nav.goTo(next.north, next.east);
    nav.setAltitude(Math.max(next.altM, 3));
    nav.faceTo(next.north, next.east);
    return;
  }
  nav.goTo(0, 0);
  nav.setAltitude(FINAL_HEIGHT);
  if (off < 1.2 && Math.hypot(nav.velN, nav.velE) < 0.5 && Math.abs(here.altM - FINAL_HEIGHT) < 1.5) enter('landing', 'Above the pad: landing.', api);
}
