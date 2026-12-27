import { DEG, clamp } from '../math/index.ts';
import { BACKUP_SLOTS, IN, MAX_PINS, MAX_PLOTS, OUT, resetPins } from './fcFrame.ts';
import { StockStabilizer } from './stockStabilizer.ts';

/** The record holds 32-bit floats: anything larger would become infinite there and leave a chart without an axis. */
const RECORD_MAX = 3.4e38;
const recordable = (v: number): number => (Number.isFinite(v) ? clamp(v, -RECORD_MAX, RECORD_MAX) : 0);

/** What a compiled firmware file exports. */
export interface FirmwareModule {
  init?: (hw: Hardware) => void;
  loop?: (dt: number, sensors: Sensors, rc: RcInput, state: FcState, api: FcApi) => void;
  missionLoop?: (dt: number, sensors: Sensors, rc: RcInput, nav: Autopilot, api: FcApi) => void;
}

export type ResetReason = FcState['resetReason'];
export type FirmwareMode = 'lowlevel' | 'autonomy';

/** Where the firmware's words go. */
export interface FirmwareHost {
  log(text: string): void;
  warn(text: string): void;
  plotName(index: number, name: string): void;
}

const MISSION_PERIOD = 0.02;
const LOG_LINES_PER_S = 40;
const MAX_LINE = 400;

const show = (v: unknown): string => {
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(5)));
  if (typeof v === 'object' && v !== null) {
    try {
      return JSON.stringify(v, (_, x: unknown) => (typeof x === 'number' && !Number.isInteger(x) ? Number(x.toPrecision(5)) : x)) ?? '';
    } catch {
      return '[object]';
    }
  }
  return String(v);
};

/** Nothing on the flight controller waits for a promise or pulls on a generator: such a function would do nothing. */
const plain = (name: string, fn: unknown): void => {
  if (fn === undefined) return;
  if (typeof fn !== 'function') throw new TypeError(`${name} must be a function.`);
  const tag = Object.prototype.toString.call(fn);
  if (tag !== '[object Function]') throw new TypeError(`${name}() must be an ordinary function, not ${tag.includes('Async') ? 'async' : 'a generator'}. The flight controller calls it and expects it to return.`);
};

interface FreshFlags {
  baro: boolean;
  gps: boolean;
  lidar: boolean;
}

/** Live view of the frame. Getters read shared memory, so nothing is copied or allocated per tick. */
const makeSensors = (f: Float64Array, hw: Hardware, fresh: FreshFlags): Sensors => {
  const azimuths = hw.lidar?.azimuths ?? 0;
  const elevations = hw.lidar?.elevationsDeg.length ?? 0;
  const maxRangeM = hw.lidar?.maxRangeM ?? 0;
  const ranges = f.subarray(IN.lidarRanges, IN.lidarRanges + azimuths * elevations);
  const middle = Math.floor(elevations / 2);
  return {
    get timeS() { return f[IN.time]!; },
    imu: {
      get gx() { return f[IN.gyro]!; },
      get gy() { return f[IN.gyro + 1]!; },
      get gz() { return f[IN.gyro + 2]!; },
      get ax() { return f[IN.accel]!; },
      get ay() { return f[IN.accel + 1]!; },
      get az() { return f[IN.accel + 2]!; },
      get tempC() { return f[IN.imuTemp]!; },
    },
    baro: {
      get ok() { return f[IN.baroOk] === 1; },
      get fresh() { return fresh.baro; },
      get altM() { return f[IN.baroAlt]!; },
      get pressurePa() { return f[IN.baroPressure]!; },
      get tempC() { return f[IN.baroTemp]!; },
    },
    gps: {
      get ok() { return f[IN.gpsOk] === 1; },
      get fresh() { return fresh.gps; },
      get fix() { return f[IN.gpsFix] === 1; },
      get sats() { return f[IN.gpsSats]!; },
      get hdop() { return f[IN.gpsHdop]!; },
      get north() { return f[IN.gpsPos]!; },
      get east() { return f[IN.gpsPos + 1]!; },
      get altM() { return f[IN.gpsPos + 2]!; },
      get velN() { return f[IN.gpsVel]!; },
      get velE() { return f[IN.gpsVel + 1]!; },
      get velU() { return f[IN.gpsVel + 2]!; },
    },
    compass: {
      get ok() { return f[IN.compassOk] === 1; },
      get headingRad() { return f[IN.compassHeading]!; },
    },
    flow: {
      get ok() { return f[IN.flowOk] === 1; },
      get vx() { return f[IN.flowVx]!; },
      get vy() { return f[IN.flowVy]!; },
      get quality() { return f[IN.flowQuality]!; },
      get rangeM() { return f[IN.flowRange]!; },
      get rangeOk() { return f[IN.flowRangeOk] === 1; },
    },
    lidar: {
      get ok() { return f[IN.lidarOk] === 1; },
      get fresh() { return fresh.lidar; },
      azimuths,
      elevations,
      maxRangeM,
      ranges,
      at(az, el) {
        return azimuths > 0 && el >= 0 && el < elevations ? ranges[Math.trunc(el) * azimuths + ((Math.trunc(az) % azimuths) + azimuths) % azimuths]! : Infinity;
      },
      sector(fromDeg, toDeg) {
        if (azimuths === 0) return Infinity;
        const step = 360 / azimuths;
        let best = Infinity;
        for (let k = Math.ceil(fromDeg / step - 1e-9); k * step <= toDeg + 1e-9; k++) {
          const az = ((k % azimuths) + azimuths) % azimuths;
          for (let e = Math.max(0, middle - 1); e <= Math.min(elevations - 1, middle + 1); e++) best = Math.min(best, ranges[e * azimuths + az]!);
        }
        return best;
      },
    },
    sonar: {
      get ok() { return f[IN.sonarOk] === 1; },
      get front() { return f[IN.sonar]!; },
      get right() { return f[IN.sonar + 1]!; },
      get back() { return f[IN.sonar + 2]!; },
      get left() { return f[IN.sonar + 3]!; },
    },
    battery: {
      get volts() { return f[IN.batVolts]!; },
      get cellVolts() { return f[IN.batCells]! > 0 ? f[IN.batVolts]! / f[IN.batCells]! : 0; },
      get amps() { return f[IN.batAmps]!; },
      get mahUsed() { return f[IN.batUsed]!; },
      get cells() { return f[IN.batCells]!; },
    },
    esc: {
      get ok() { return f[IN.escOk] === 1; },
      rpm: f.subarray(IN.escRpm, IN.escRpm + MAX_PINS),
      tempC: f.subarray(IN.escTemp, IN.escTemp + MAX_PINS),
    },
  };
};

const makeRc = (f: Float64Array): RcInput => ({
  get throttle() { return f[IN.rc]!; },
  get roll() { return f[IN.rc + 1]!; },
  get pitch() { return f[IN.rc + 2]!; },
  get yaw() { return f[IN.rc + 3]!; },
  get aux1() { return f[IN.rcAux]!; },
  get aux2() { return f[IN.rcAux + 1]!; },
  get aux3() { return f[IN.rcAux + 2]!; },
  get aux4() { return f[IN.rcAux + 3]!; },
  get armed() { return f[IN.rcArmed] === 1; },
  get linkOk() { return f[IN.rcLink] === 1; },
  get rssi() { return f[IN.rcRssi]!; },
});

export const NO_LOOP = 'The program needs a function loop(dt, sensors, rc, state, api) or missionLoop(dt, sensors, rc, nav, api).';

/**
 * Runs one firmware program against the frame. The same class serves the sandboxed worker, the bench and the tests.
 * It never catches errors of the user's code: whoever owns the runtime decides what a crash means.
 */
export class FirmwareRuntime {
  mode: FirmwareMode = 'lowlevel';
  private readonly load: () => FirmwareModule;
  private readonly hw: Hardware;
  private readonly f: Float64Array;
  private readonly host: FirmwareHost;
  private readonly fresh: FreshFlags = { baro: false, gps: false, lidar: false };
  private readonly latched: FreshFlags = { baro: false, gps: false, lidar: false };
  private readonly sensors: Sensors;
  private readonly missionSensors: Sensors;
  private readonly rc: RcInput;
  private readonly api: FcApi;
  private readonly state: { -readonly [K in keyof FcState]: FcState[K] };
  private readonly plots: string[] = [];
  private readonly told = new Set<string>();
  private module: FirmwareModule = {};
  private stock: StockStabilizer | null = null;
  private missionClock = 0;
  private logWindow = 0;
  private logCount = 0;

  constructor(load: () => FirmwareModule, hw: Hardware, frame: Float64Array, host: FirmwareHost) {
    this.load = load;
    this.hw = hw;
    this.f = frame;
    this.host = host;
    this.sensors = makeSensors(frame, hw, this.fresh);
    this.missionSensors = makeSensors(frame, hw, this.latched);
    this.rc = makeRc(frame);
    this.state = {
      attitude: { roll: 0, pitch: 0, yaw: 0 }, setpoint: { roll: 0, pitch: 0, yaw: 0 }, position: { north: NaN, east: NaN, altM: NaN },
      backup: frame.subarray(OUT.backup, OUT.backup + BACKUP_SLOTS), bootCount: 0, resetReason: 'POWER_ON', uptimeS: 0,
    };
    this.api = this.makeApi();
  }

  private once(key: string, text: string): void {
    if (this.told.has(key)) return;
    this.told.add(key);
    this.host.warn(text);
  }

  private makeApi(): FcApi {
    const { f, hw } = this;
    const pins = hw.fc.motorPins;
    return {
      writeMotor: (pin, value) => {
        if (!Number.isInteger(pin) || pin < 1 || pin > pins) {
          this.once(`pin${pin}`, `writeMotor(${show(pin)}): the ${hw.fc.model} has motor pins 1 to ${pins}.`);
          return;
        }
        if (!Number.isFinite(value)) {
          this.once(`nan${pin}`, `writeMotor(${pin}) received ${show(value)}. The pin was set to 0.`);
          f[OUT.motor + pin - 1] = 0;
          return;
        }
        f[OUT.motor + pin - 1] = clamp(value, 0, 1);
      },
      setGimbal: (pitch, roll) => {
        if (Number.isFinite(pitch)) f[OUT.gimbalPitch] = clamp(pitch, -90 * DEG, 45 * DEG);
        if (Number.isFinite(roll)) f[OUT.gimbalRoll] = clamp(roll, -45 * DEG, 45 * DEG);
      },
      releasePayload: () => {
        f[OUT.release] = 1;
      },
      setLed: (hex) => {
        f[OUT.led] = Number.isFinite(hex) ? hex & 0xffffff : 0;
      },
      setBuzzer: (on) => {
        f[OUT.buzzer] = on ? 1 : 0;
      },
      plot: (name, value) => {
        const key = String(name).slice(0, 24);
        let i = this.plots.indexOf(key);
        if (i < 0) {
          if (this.plots.length >= MAX_PLOTS) {
            this.once('plots', `api.plot() supports ${MAX_PLOTS} channels. "${key}" and later names are ignored.`);
            return;
          }
          i = this.plots.push(key) - 1;
          this.host.plotName(i, key);
        }
        f[OUT.plots + i] = recordable(value);
      },
      log: (...message) => {
        const t = f[IN.time]!;
        if (t - this.logWindow >= 1 || t < this.logWindow) {
          if (this.logCount > LOG_LINES_PER_S) this.host.warn(`${this.logCount - LOG_LINES_PER_S} log lines dropped (limit ${LOG_LINES_PER_S} per second).`);
          this.logWindow = t;
          this.logCount = 0;
        }
        if (++this.logCount <= LOG_LINES_PER_S) this.host.log(message.map(show).join(' ').slice(0, MAX_LINE));
      },
    };
  }

  /** Fresh RAM: the module is evaluated again, then `init` runs. */
  boot(reason: ResetReason, bootCount: number): void {
    const { f, state } = this;
    resetPins(f);
    state.bootCount = bootCount;
    state.resetReason = reason;
    state.uptimeS = 0;
    // Backup registers.
    state.attitude.roll = f[OUT.attitude]!;
    state.attitude.pitch = f[OUT.attitude + 1]!;
    state.attitude.yaw = f[OUT.attitude + 2]!;
    state.position.north = state.position.east = state.position.altM = NaN;
    this.missionClock = 0;
    this.told.clear();
    this.fresh.baro = this.fresh.gps = this.fresh.lidar = false;
    this.latched.baro = this.latched.gps = this.latched.lidar = false;
    const m = this.load();
    plain('init', m.init);
    plain('loop', m.loop);
    plain('missionLoop', m.missionLoop);
    const low = m.loop !== undefined;
    const high = m.missionLoop !== undefined;
    if (low && high) throw new Error('Export either loop() or missionLoop(), not both.');
    if (!low && !high) throw new Error(NO_LOOP);
    this.module = m;
    this.mode = high ? 'autonomy' : 'lowlevel';
    // A private copy per boot: user code may scribble on it.
    const hw = JSON.parse(JSON.stringify(this.hw)) as Hardware;
    m.init?.(hw);
    this.stock = high ? new StockStabilizer(hw, state) : null;
  }

  tick(): void {
    const { f, state, fresh, latched, module: m } = this;
    const dt = f[IN.dt]!;
    state.uptimeS += dt;
    fresh.baro = f[IN.baroFresh] === 1;
    fresh.gps = f[IN.gpsFresh] === 1;
    fresh.lidar = f[IN.lidarFresh] === 1;
    if (this.stock && m.missionLoop) {
      latched.baro ||= fresh.baro;
      latched.gps ||= fresh.gps;
      latched.lidar ||= fresh.lidar;
      this.stock.estimate(dt, this.sensors, this.rc);
      this.missionClock += dt;
      if (this.missionClock >= MISSION_PERIOD - 1e-9) {
        m.missionLoop(this.missionClock, this.missionSensors, this.rc, this.stock.nav, this.api);
        this.missionClock = 0;
        latched.baro = latched.gps = latched.lidar = false;
      }
      this.stock.control(dt, this.rc, this.api);
    } else m.loop!(dt, this.sensors, this.rc, state, this.api);

    f[OUT.attitude] = recordable(state.attitude.roll);
    f[OUT.attitude + 1] = recordable(state.attitude.pitch);
    f[OUT.attitude + 2] = recordable(state.attitude.yaw);
    f[OUT.setpoint] = recordable(state.setpoint.roll);
    f[OUT.setpoint + 1] = recordable(state.setpoint.pitch);
    f[OUT.setpoint + 2] = recordable(state.setpoint.yaw);
    f[OUT.estimate] = state.position.north;
    f[OUT.estimate + 1] = state.position.east;
    f[OUT.estimate + 2] = state.position.altM;
  }
}
