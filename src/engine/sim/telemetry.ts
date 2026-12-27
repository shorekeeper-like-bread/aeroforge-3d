import { MAX_AZ, MAX_EL } from '../firmware/fcFrame.ts';

/** One flight record per physics step. Live view, replay, OSD and Blackbox all read these slots. */
let size = 0;
const slot = (n = 1): number => {
  const at = size;
  size += n;
  return at;
};

export const TEL = {
  /** Centre of mass, world axes. */
  pos: slot(3),
  quat: slot(4),
  vel: slot(3),
  /** Roll, pitch and yaw rate, rad/s, FRD. */
  rate: slot(3),
  /** True attitude, the firmware's estimate and its setpoint: roll, pitch, yaw. */
  att: slot(3),
  est: slot(3),
  set: slot(3),
  /** Per motor. */
  rotor: slot(8),
  thrust: slot(8),
  amps: slot(8),
  escTemp: slot(8),
  /** Per FC pin, what the ESCs really received. */
  pins: slot(8),
  busV: slot(), busA: slot(), usedMah: slot(), soc: slot(), vibration: slot(),
  /** Specific force in g. */
  load: slot(),
  /** What the firmware reads from its gyro (rad/s) and accelerometer (m/s²), in the axes of the board. */
  gyro: slot(3),
  accel: slot(3),
  /** Air and motor loads without weight: force along body up (N), roll, pitch and yaw torque (N·m, FRD). */
  wrench: slot(4),
  rc: slot(4),
  /** 1 while armed. */
  armed: slot(),
  /** Index into FC_PHASES. */
  phase: slot(),
  boots: slot(),
  linkOk: slot(), rssi: slot(), video: slot(),
  /** Height above the surface below. */
  agl: slot(),
  baroAlt: slot(),
  heading: slot(),
  /** World position the GPS reports. NaN without a fix. */
  gps: slot(3),
  gpsSats: slot(), gpsHdop: slot(), skyView: slot(),
  /** World position the firmware believes in. NaN when it has none. */
  belief: slot(3),
  wind: slot(3),
  /** 0xRRGGBB split into 0..1 channels: a Float32 cannot hold every packed colour next to its neighbours safely. */
  led: slot(3),
  buzzer: slot(),
  /** Servo angles relative to the airframe. */
  gimbal: slot(2),
  /** Bit i: propeller i gone; bit 8 + i: motor i gone; bit 16: battery; bit 17: payload. */
  lost: slot(),
  /** Bit i: ESC i dead. */
  escDead: slot(),
  /** Position and attitude of the dropped parcel and the torn-out battery. NaN while attached. */
  parcel: slot(7),
  pack: slot(7),
  /** Number of the last complete LiDAR scan. */
  scan: slot(),
  loopMs: slot(),
  contacts: slot(),
  plots: slot(16),
} as const;

export const TEL_STRIDE = size;
export const TEL_HZ = 500;
export const TEL_SECONDS = 60;

/** World points of one LiDAR scan, NaN where nothing came back. Scan n of a session is record n − 1 of its ring. */
export const SCAN_STRIDE = MAX_AZ * MAX_EL * 3;
export const SCAN_HZ = 20;

export const FC_PHASES = ['off', 'booting', 'running', 'halted'] as const;
export type FcPhase = (typeof FC_PHASES)[number];

export const LOST_BATTERY = 1 << 16;
export const LOST_PAYLOAD = 1 << 17;

const bytes = (n: number, shared: boolean): ArrayBufferLike => (shared ? new SharedArrayBuffer(n) : new ArrayBuffer(n));

/**
 * Fixed-size ring of records with one writer and any number of readers. `count` only grows, so record k always means
 * the same moment: time = k / rate. Allocated once.
 */
export class RecordRing {
  readonly stride: number;
  readonly capacity: number;
  readonly data: Float32Array;
  private readonly head: Int32Array;

  constructor(stride: number, capacity: number, buffers: { data: ArrayBufferLike; head: ArrayBufferLike }) {
    this.stride = stride;
    this.capacity = capacity;
    this.data = new Float32Array(buffers.data);
    this.head = new Int32Array(buffers.head);
  }

  static allocate(stride: number, capacity: number, shared: boolean): { data: ArrayBufferLike; head: ArrayBufferLike } {
    return { data: bytes(stride * capacity * 4, shared), head: bytes(4, shared) };
  }

  /** Records written so far. */
  get count(): number {
    return Atomics.load(this.head, 0);
  }

  /** Oldest record that is still intact. One slot stays free because the writer may be filling it. */
  get first(): number {
    return Math.max(0, this.count - this.capacity + 1);
  }

  offset(record: number): number {
    return (record % this.capacity) * this.stride;
  }

  /** Makes the record at `offset(count)` visible. */
  commit(): void {
    Atomics.add(this.head, 0, 1);
  }

  clear(): void {
    Atomics.store(this.head, 0, 0);
  }
}
