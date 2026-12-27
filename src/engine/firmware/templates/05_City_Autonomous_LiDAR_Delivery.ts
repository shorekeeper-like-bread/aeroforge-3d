/**
 * 05 · CITY DELIVERY WITH LIDAR
 *
 * Arm it and watch: the drone takes off, flies to a rooftop, finds its own way around every tower that is taller than its
 * route, lowers the parcel onto the pad, lets go and comes home.
 *
 *   LiDAR ─► clearance in every direction ─► best heading ─► velocity ─► built-in stabilizer
 *
 * How it steers: the scan becomes a ring of 72 directions with the free distance in each. Of the free ones it takes the
 * one closest to the target, with a preference for the way it is already going, so it does not dither in front of a wall.
 * A second rule keeps it honest: never move towards anything faster than the drone can brake, whatever the plan says.
 *
 * AUX1 aborts: straight back home with the parcel.
 */

const DEG = Math.PI / 180;

// ── Settings ──────────────────────────────────────────────────────────────────────────────────

/** Zone to deliver to: 0 to 4, or 'nearest'. */
const TARGET: number | 'nearest' = 'nearest';

const CRUISE_SPEED = 11;
/** Fly this far above the roof we are going to. */
const ROOF_MARGIN = 14;
/** Never closer to anything than this. */
const KEEP_AWAY = 4.5;
/** Things further below than this are roofs to fly over, not obstacles. */
const FLOOR = -5;
/** Braking the drone counts on, m/s². Far less than it can do. */
const BRAKING = 2.2;
/** Height above the roof at which the parcel is dropped. */
const DROP_HEIGHT = 0.9;

// ── Memory ────────────────────────────────────────────────────────────────────────────────────

type Phase = 'ready' | 'climb' | 'cruise' | 'lower' | 'drop' | 'leave' | 'home' | 'land' | 'done';

const RING = 72;
/** Free distance in 72 directions, clockwise from north, metres. */
const clearance = new Float64Array(RING);
/** How long ago each direction was last seen blocked. Remembers a wall between two scans. */
const seen = new Float64Array(RING);

let phase: Phase = 'ready';
let zone: Place = { name: 'home', north: 0, east: 0, altM: 0, radiusM: 3 };
let zones: readonly Place[] = [];
let elevations: readonly number[] = [];
let cruiseAlt = 20;
/** Direction of flight chosen last, radians clockwise from north. */
let course = 0;
let timer = 0;
let clock = 0;
let best = Infinity;
let stuck = 0;

export function init(hw: Hardware): void {
  zones = hw.mission.zones;
  elevations = hw.lidar?.elevationsDeg ?? [];
  hw.config.maxSpeed = CRUISE_SPEED;
  hw.config.maxClimb = 4;
  hw.config.maxTiltDeg = 30;
}

const wrap = (a: number): number => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

function enter(next: Phase, message: string, api: FcApi): void {
  phase = next;
  timer = 0;
  best = Infinity;
  stuck = 0;
  api.log(message);
}

// ── Seeing ────────────────────────────────────────────────────────────────────────────────────

/** Turns one scan into free distances around the drone, level with the horizon however the drone leans. */
function look(sensors: Sensors, nav: Autopilot, dt: number): void {
  for (let i = 0; i < RING; i++) {
    seen[i]! += dt;
    if (seen[i]! > 0.6) clearance[i] = Infinity;
  }
  const { lidar } = sensors;
  if (!lidar.ok || !lidar.fresh) return;
  const cr = Math.cos(nav.roll);
  const sr = Math.sin(nav.roll);
  const cp = Math.cos(nav.pitch);
  const sp = Math.sin(nav.pitch);
  for (let a = 0; a < lidar.azimuths; a++) {
    const bearing = (a / lidar.azimuths) * 2 * Math.PI;
    for (let e = 0; e < lidar.elevations; e++) {
      const range = lidar.at(a, e);
      if (range === Infinity) continue;
      // The ray in the drone's axes: forward, right, down.
      const flat = Math.cos(elevations[e]! * DEG) * range;
      const x = Math.cos(bearing) * flat;
      const y = Math.sin(bearing) * flat;
      const z = -Math.sin(elevations[e]! * DEG) * range;
      // Undo roll, then pitch.
      const y1 = y * cr - z * sr;
      const z1 = y * sr + z * cr;
      const ahead = x * cp + z1 * sp;
      const down = -x * sp + z1 * cp;
      if (-down < FLOOR) continue;
      const far = Math.hypot(ahead, y1);
      const i = Math.floor((wrap(nav.yaw + Math.atan2(y1, ahead)) / (2 * Math.PI) + 1) * RING) % RING;
      if (seen[i]! > 0.03 || far < clearance[i]!) clearance[i] = far;
      seen[i] = 0;
    }
  }
}

/** How far the drone can fly along `direction` before anything comes closer than KEEP_AWAY to its side. */
function freePath(direction: number): number {
  let free = 60;
  for (let i = 0; i < RING; i++) {
    const far = clearance[i]!;
    if (far === Infinity) continue;
    const off = wrap(((i + 0.5) / RING) * 2 * Math.PI - direction);
    if (Math.abs(off) > Math.PI / 2 - 0.01) continue;
    if (far * Math.sin(Math.abs(off)) < KEEP_AWAY) free = Math.min(free, far * Math.cos(off));
  }
  return free;
}

// ── Steering ──────────────────────────────────────────────────────────────────────────────────

let wantN = 0;
let wantE = 0;

/**
 * Takes away every part of the wanted velocity that would run into something. The drone is heavy and drifts on for
 * seconds after a turn, so what it really does counts as well: too fast towards a wall means steering away from it.
 */
function keepOff(nav: Autopilot): void {
  for (let i = 0; i < RING; i++) {
    const far = clearance[i]!;
    if (far > 45) continue;
    const bearing = ((i + 0.5) / RING) * 2 * Math.PI;
    const n = Math.cos(bearing);
    const e = Math.sin(bearing);
    const spare = far - KEEP_AWAY;
    const limit = spare > 0 ? Math.sqrt(2 * BRAKING * spare) : spare;
    const excess = Math.max(wantN * n + wantE * e - limit, nav.velN * n + nav.velE * e - limit);
    if (excess <= 0) continue;
    wantN -= excess * n;
    wantE -= excess * e;
  }
}

/** Flies towards a place at the cruise height, around whatever stands in the way. Returns the distance that is left. */
function cruiseTo(place: Place, nav: Autopilot, api: FcApi, dt: number): number {
  const north = place.north - nav.north;
  const east = place.east - nav.east;
  const left = Math.hypot(north, east);
  const straight = Math.atan2(east, north);
  const speed = Math.hypot(nav.velN, nav.velE);
  // Look as far ahead as it takes to stop, and some more. Not beyond the target.
  const needed = Math.min(left, KEEP_AWAY + 8 + (speed * speed) / (2 * BRAKING));

  let choice = straight;
  let free = freePath(straight);
  if (free < needed) {
    let lowest = Infinity;
    for (let i = 0; i < RING; i++) {
      const direction = (i / RING) * 2 * Math.PI;
      const path = freePath(direction);
      // A blocked direction is not forbidden, only expensive: in a dead end the longest way out wins.
      const blocked = Math.max(0, 1 - path / needed) * 6;
      const cost = Math.abs(wrap(direction - straight)) + 0.7 * Math.abs(wrap(direction - course)) + blocked;
      if (cost < lowest) {
        lowest = cost;
        choice = direction;
        free = path;
      }
    }
  }
  course = choice;
  const safe = Math.sqrt(2 * BRAKING * Math.max(0, free - KEEP_AWAY));
  const v = Math.min(CRUISE_SPEED, safe, Math.sqrt(2 * 1.6 * left) + 0.3);
  wantN = v * Math.cos(course);
  wantE = v * Math.sin(course);
  keepOff(nav);
  nav.setVelocity(wantN, wantE);
  nav.setYaw(course);
  nav.setAltitude(cruiseAlt);

  // No progress for a while: this route is walled off at this height. Go higher.
  if (left < best - 1) {
    best = left;
    stuck = 0;
  } else stuck += dt;
  if (stuck > 14) {
    cruiseAlt += 12;
    stuck = 0;
    best = left;
    api.log(`No way through at this height: climbing to ${cruiseAlt.toFixed(0)} m.`);
  }
  api.plot('clearance ahead', free);
  api.plot('distance left', left);
  return left;
}

// ── Mission ───────────────────────────────────────────────────────────────────────────────────

const HOME: Place = { name: 'home', north: 0, east: 0, altM: 0, radiusM: 2 };

export function missionLoop(dt: number, sensors: Sensors, rc: RcInput, nav: Autopilot, api: FcApi): void {
  clock += dt;
  timer += dt;
  look(sensors, nav, dt);

  if (!nav.armed) {
    phase = 'ready';
    timer = 0;
    api.setLed(0x2060ff);
    api.setGimbal(0, 0);
    return;
  }
  if (rc.aux1 > 0.5 && (phase === 'climb' || phase === 'cruise' || phase === 'lower')) enter('leave', 'Aborted: coming home with the parcel.', api);

  const off = Math.hypot(zone.north - nav.north, zone.east - nav.east);
  const speed = Math.hypot(nav.velN, nav.velE);
  const above = nav.aglM < Infinity ? nav.aglM : nav.altM - zone.altM;

  switch (phase) {
    case 'ready': {
      if (timer < 1) break;
      if (!nav.positionOk || zones.length === 0) {
        if (timer < 1 + dt) api.log(zones.length === 0 ? 'No delivery zone in this world. Staying on the ground.' : 'Waiting for a position.');
        break;
      }
      const far = (z: Place): number => Math.hypot(z.north - nav.north, z.east - nav.east);
      zone = TARGET === 'nearest' ? zones.reduce((a, b) => (far(b) < far(a) ? b : a)) : zones[Math.min(TARGET, zones.length - 1)]!;
      cruiseAlt = Math.max(nav.altM + 12, zone.altM + ROOF_MARGIN);
      if (!sensors.lidar.ok) api.log('WARNING: no LiDAR. The drone is blind and will fly into towers.');
      enter('climb', `Parcel for ${zone.name}: ${far(zone).toFixed(0)} m away, roof at ${zone.altM.toFixed(0)} m. Cruising at ${cruiseAlt.toFixed(0)} m.`, api);
      nav.takeoff(cruiseAlt);
      break;
    }
    case 'climb':
      nav.setAltitude(cruiseAlt);
      if (nav.altM > cruiseAlt - 2) enter('cruise', 'At cruise height. On my way.', api);
      break;
    case 'cruise':
      if (cruiseTo(zone, nav, api, dt) < 4) enter('lower', `Above ${zone.name}. Lowering the parcel.`, api);
      break;
    case 'lower': {
      nav.goTo(zone.north, zone.east);
      api.setGimbal(-90 * DEG, 0);
      // The better the drone sits above the middle, the faster it sinks. Gusts push it about, so waiting for perfect
      // calm would mean waiting for ever. Outside the pad it stays at its height.
      const calm = Math.max(0, 1 - off / 2.5) * Math.max(0, 1 - speed / 3);
      nav.setClimbRate(-calm * Math.min(2, Math.max(0.5, (above - DROP_HEIGHT) * 0.6)));
      if (above < DROP_HEIGHT + 0.15 && off < 1.5) {
        api.releasePayload();
        enter('drop', `Parcel released ${off.toFixed(1)} m from the middle.`, api);
      }
      break;
    }
    case 'drop':
      nav.setClimbRate(0);
      if (timer > 1) enter('leave', 'Coming home.', api);
      break;
    case 'leave':
      api.setGimbal(0, 0);
      nav.setVelocity(0, 0);
      nav.setAltitude(cruiseAlt);
      if (nav.altM > cruiseAlt - 2) enter('home', 'At cruise height again.', api);
      break;
    case 'home':
      if (cruiseTo(HOME, nav, api, dt) < 3) {
        nav.goTo(0, 0);
        enter('land', 'Above the helipad. Landing.', api);
      }
      break;
    case 'land':
      nav.goTo(0, 0);
      if (timer > 2 && Math.hypot(nav.north, nav.east) < 1.5) nav.land();
      if (timer > 3 && !nav.airborne) enter('done', 'Mission complete. Disarm to stop the motors.', api);
      break;
    case 'done':
      break;
  }
  api.setLed(phase === 'drop' ? 0xffffff : phase === 'lower' ? 0xffb000 : phase === 'done' ? 0x18ff70 : clock % 1 < 0.15 ? 0xff2020 : 0x00a0ff);
  api.plot('altitude', nav.altM);
  api.plot('height above roof', Math.min(above, 60));
}
