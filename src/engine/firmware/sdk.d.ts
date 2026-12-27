/**
 * AEROFORGE firmware SDK. These types are global: no imports are needed or possible.
 * Axes are FRD (x forward, y right, z down), angles are radians, roll right / pitch up / yaw clockwise are positive.
 */

interface MotorPin {
  /** Number to pass to `api.writeMotor`. */
  readonly pin: number;
  /** An ESC signal pad is soldered to this pin. */
  readonly wired: boolean;
  /** `sensors.esc.rpm[pin - 1]` is live. */
  readonly rpmTelemetry: boolean;
  /** Where the motor with this number sits in the standard order, metres forward and right of the frame centre. */
  readonly x: number;
  readonly y: number;
  readonly spin: 'CW' | 'CCW';
  /** +1 when more thrust here turns the nose clockwise (a CCW motor), −1 otherwise. */
  readonly yaw: 1 | -1;
}

interface Place {
  readonly name: string;
  /** Metres from the home pad. */
  readonly north: number;
  readonly east: number;
  /** Height of the surface above the home pad, metres. */
  readonly altM: number;
  readonly radiusM: number;
}

/** Settings of the built-in stabilizer. Change them in `init()`; they only matter in autonomy mode. */
interface StabilizerConfig {
  /** Mounting angle of the flight controller, clockwise from above. */
  boardYawDeg: number;
  maxTiltDeg: number;
  /** Horizontal and vertical speed limits, m/s. */
  maxSpeed: number;
  maxClimb: number;
  /** Set to true when every motor turns opposite to the standard order. */
  propsOut: boolean;
}

interface Hardware {
  readonly fc: {
    readonly model: 'F405' | 'F722' | 'H743';
    readonly loopHz: number;
    readonly motorPins: number;
    readonly uarts: number;
    readonly watchdogMs: number;
    readonly osd: boolean;
  };
  /** One entry per motor position of the frame. */
  readonly motors: readonly MotorPin[];
  readonly sensors: {
    readonly baro: boolean;
    readonly gps: boolean;
    readonly compass: boolean;
    readonly flow: boolean;
    readonly lidar: boolean;
    readonly sonar: boolean;
    readonly voltage: boolean;
    readonly current: boolean;
  };
  readonly buses: readonly { readonly device: string; readonly bus: string; readonly status: string }[];
  /** Figures the Workbench computed from the parts you installed. */
  readonly airframe: {
    readonly massKg: number;
    /** Moments of inertia about the roll, pitch and yaw axes, kg·m². */
    readonly inertia: readonly [roll: number, pitch: number, yaw: number];
    /** Static thrust of one motor at full throttle and `nominalV`, newtons. */
    readonly maxThrustN: number;
    /** Yaw torque per newton of thrust, metres. */
    readonly yawPerThrust: number;
    /**
     * A motor that speeds up twists the frame at once, long before its propeller drag has grown. This is how many seconds
     * that kick is ahead. Smooth the yaw torque with this time constant, or the yaw loop is several times too strong.
     */
    readonly yawLeadS: number;
    readonly hoverThrottle: number;
    readonly motorTauS: number;
    readonly nominalV: number;
    /** throttle = c0 + c1·w + c2·w² + c3·w³ with w = sqrt(thrust / maxThrustN). */
    readonly throttleCurve: readonly [number, number, number, number];
  };
  readonly lidar: { readonly azimuths: number; readonly elevationsDeg: readonly number[]; readonly maxRangeM: number } | null;
  readonly mission: { readonly home: Place; readonly zones: readonly Place[] };
  readonly config: StabilizerConfig;
}

interface Sensors {
  /** Seconds since power-on of the simulation. */
  readonly timeS: number;
  /** In the flight controller's own axes: a rotated board gives rotated readings. */
  readonly imu: {
    readonly gx: number; readonly gy: number; readonly gz: number;
    readonly ax: number; readonly ay: number; readonly az: number;
    readonly tempC: number;
  };
  /** `altM` is relative to the home pad. `fresh` is true on the tick a new sample arrived. */
  readonly baro: { readonly ok: boolean; readonly fresh: boolean; readonly altM: number; readonly pressurePa: number; readonly tempC: number };
  /** 10 Hz and about 120 ms old. */
  readonly gps: {
    readonly ok: boolean; readonly fresh: boolean; readonly fix: boolean; readonly sats: number; readonly hdop: number;
    readonly north: number; readonly east: number; readonly altM: number;
    readonly velN: number; readonly velE: number; readonly velU: number;
  };
  /** Clockwise from north. Bends when large currents flow close to the mast. */
  readonly compass: { readonly ok: boolean; readonly headingRad: number };
  /** Ground speed along the drone's forward and right axes, m/s, and height above the surface. */
  readonly flow: {
    readonly ok: boolean; readonly vx: number; readonly vy: number;
    /** 0 to 1. Below about 0.3 the speeds are noise. */
    readonly quality: number;
    readonly rangeM: number; readonly rangeOk: boolean;
  };
  readonly lidar: {
    readonly ok: boolean;
    readonly fresh: boolean;
    readonly azimuths: number;
    readonly elevations: number;
    readonly maxRangeM: number;
    /** ranges[elevation * azimuths + azimuth]. Azimuth 0 is straight ahead, growing clockwise. No return: Infinity. */
    readonly ranges: ArrayLike<number>;
    at(azimuth: number, elevation: number): number;
    /** Shortest range between two bearings (degrees, clockwise from the nose) over the three middle rings. */
    sector(fromDeg: number, toDeg: number): number;
  };
  /** Metres; Infinity beyond 4.5 m. */
  readonly sonar: { readonly ok: boolean; readonly front: number; readonly right: number; readonly back: number; readonly left: number };
  readonly battery: { readonly volts: number; readonly cellVolts: number; readonly amps: number; readonly mahUsed: number; readonly cells: number };
  /** Index = pin − 1. DShot ESCs only. */
  readonly esc: { readonly ok: boolean; readonly rpm: ArrayLike<number>; readonly tempC: ArrayLike<number> };
}

interface RcInput {
  /** 0 to 1. */
  readonly throttle: number;
  /** −1 to 1: right, nose up and clockwise are positive. */
  readonly roll: number;
  readonly pitch: number;
  readonly yaw: number;
  readonly aux1: number;
  readonly aux2: number;
  readonly aux3: number;
  readonly aux4: number;
  readonly armed: boolean;
  /** False after the link has been silent for 250 ms. The sticks then hold their last values. */
  readonly linkOk: boolean;
  readonly rssi: number;
}

interface FcState {
  /** Write your attitude estimate here. The OSD horizon and the Blackbox read it. Survives a reset. */
  readonly attitude: { roll: number; pitch: number; yaw: number };
  /** Write the attitude you are trying to reach. */
  readonly setpoint: { roll: number; pitch: number; yaw: number };
  /** Write the position you believe in (metres north, east, up of home), or leave it alone. */
  readonly position: { north: number; east: number; altM: number };
  /** 24 numbers of backup RAM. Unlike your variables they survive a watchdog reset; all zero after power-on. */
  readonly backup: Float64Array;
  /** 1 after power-on, higher after every reset. */
  readonly bootCount: number;
  readonly resetReason: 'POWER_ON' | 'WATCHDOG' | 'EXCEPTION' | 'BROWNOUT';
  /** Seconds since the last boot. */
  readonly uptimeS: number;
}

interface FcApi {
  /** Drives an FC motor PIN (1-based), 0 to 1. The wiring decides which motor turns. */
  writeMotor(pin: number, value01: number): void;
  /** Gimbal angles, radians. Positive pitch looks up. */
  setGimbal(pitch: number, roll: number): void;
  /** Opens the cargo pod. */
  releasePayload(): void;
  /** 0xRRGGBB */
  setLed(hex: number): void;
  setBuzzer(on: boolean): void;
  /** Streams a named channel to the Blackbox. Up to 16 different names. */
  plot(name: string, value: number): void;
  /** Serial console, at most 40 lines per second. */
  log(...message: unknown[]): void;
}

/** High-level commands to the built-in stabilizer. Each command stays active until you replace it. */
interface Autopilot {
  readonly north: number;
  readonly east: number;
  /** Metres above the home pad. */
  readonly altM: number;
  /** Height above whatever is below, or Infinity when nothing measures it. */
  readonly aglM: number;
  readonly velN: number;
  readonly velE: number;
  readonly velU: number;
  readonly roll: number;
  readonly pitch: number;
  readonly yaw: number;
  readonly armed: boolean;
  readonly airborne: boolean;
  /** False while neither GPS nor optical flow can hold a position. */
  readonly positionOk: boolean;
  setVelocity(north: number, east: number): void;
  /** Along the drone's current heading. */
  setBodyVelocity(forward: number, right: number): void;
  goTo(north: number, east: number): void;
  setAltitude(altM: number): void;
  setClimbRate(up: number): void;
  setYaw(rad: number): void;
  faceTo(north: number, east: number): void;
  hold(): void;
  takeoff(altM: number): void;
  land(): void;
}
