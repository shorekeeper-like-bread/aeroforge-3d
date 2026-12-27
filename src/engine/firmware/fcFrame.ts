/**
 * The hardware exchange between simulation and firmware: one Float64Array with fixed slots. It lives in a
 * SharedArrayBuffer when the page is cross-origin isolated and is transferred back and forth otherwise.
 */
export const MAX_PINS = 8;
export const MAX_AZ = 72;
export const MAX_EL = 5;
export const MAX_PLOTS = 16;
export const BACKUP_SLOTS = 24;

let size = 0;
const slot = (n = 1): number => {
  const at = size;
  size += n;
  return at;
};

/** Written by the simulation. Vectors are FRD: x forward, y right, z down. */
export const IN = {
  time: slot(),
  dt: slot(),
  /** Flight-controller axes. */
  gyro: slot(3),
  accel: slot(3),
  imuTemp: slot(),
  baroOk: slot(), baroFresh: slot(), baroAlt: slot(), baroPressure: slot(), baroTemp: slot(),
  gpsOk: slot(), gpsFresh: slot(), gpsFix: slot(), gpsSats: slot(), gpsHdop: slot(),
  /** North, east, up. */
  gpsPos: slot(3),
  gpsVel: slot(3),
  compassOk: slot(), compassHeading: slot(),
  flowOk: slot(), flowVx: slot(), flowVy: slot(), flowQuality: slot(), flowRange: slot(), flowRangeOk: slot(),
  /** Front, right, back, left. */
  sonarOk: slot(), sonar: slot(4),
  batVolts: slot(), batAmps: slot(), batUsed: slot(), batCells: slot(),
  escOk: slot(), escRpm: slot(MAX_PINS), escTemp: slot(MAX_PINS),
  /** Throttle, roll, pitch, yaw. */
  rc: slot(4),
  rcAux: slot(4),
  rcArmed: slot(), rcLink: slot(), rcRssi: slot(),
  lidarOk: slot(), lidarFresh: slot(), lidarRanges: slot(MAX_AZ * MAX_EL),
} as const;

/** Written by the firmware. */
export const OUT = {
  motor: slot(MAX_PINS),
  gimbalPitch: slot(), gimbalRoll: slot(),
  release: slot(),
  /** 0xRRGGBB, or -1 when never set. */
  led: slot(),
  buzzer: slot(),
  attitude: slot(3),
  setpoint: slot(3),
  /** Position the firmware believes in: north, east, up. NaN when it has none. */
  estimate: slot(3),
  plots: slot(MAX_PLOTS),
  /** Backup registers of the firmware. They survive every reset except a power cycle. */
  backup: slot(BACKUP_SLOTS),
  /** Wall-clock milliseconds the last tick took. */
  loopMs: slot(),
} as const;

export const FRAME_SIZE = size;
export const FRAME_BYTES = size * Float64Array.BYTES_PER_ELEMENT;

/** Power-on state of the outputs. */
export const clearOutputs = (f: Float64Array): void => {
  f.fill(0, OUT.motor, FRAME_SIZE);
  f[OUT.led] = -1;
  f.fill(NaN, OUT.estimate, OUT.estimate + 3);
};

/** A reset drops every output pin but keeps the backup registers. */
export const resetPins = (f: Float64Array): void => {
  f.fill(0, OUT.motor, OUT.motor + MAX_PINS);
  f[OUT.release] = 0;
  f[OUT.buzzer] = 0;
};
