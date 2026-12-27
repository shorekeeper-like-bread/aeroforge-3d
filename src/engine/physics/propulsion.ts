import type { EscSpec, MotorSpec, PropSpec } from '../catalog/types.ts';
import { AIR_DENSITY, INCH, TAU, clamp } from '../math/index.ts';

/** Thrust and torque multipliers of a propeller spun backwards against its moulded hand. */
export const WRONG_HAND_THRUST = -0.45;
export const WRONG_HAND_TORQUE = 1.2;
export const H_FORCE_COEFF = 1.2;

/** Constants of one motor + propeller + ESC channel, precomputed from the catalog. */
export interface Rotor {
  readonly radius: number;
  readonly discArea: number;
  /** Static thrust T = ct Ω² and torque Q = cq Ω². */
  readonly ct: number;
  readonly cq: number;
  /** Axial speed per rad/s at which the blades stop pulling. */
  readonly pitchSpeed: number;
  readonly matched: boolean;
  /** Back-EMF and torque constant, V·s/rad = N·m/A. */
  readonly ke: number;
  readonly rw: number;
  readonly lc: number;
  readonly i0: number;
  readonly ron: number;
  /** Phase current at which the ESC stops adding torque. */
  readonly currentLimit: number;
  readonly inertia: number;
  readonly tau: number;
}

export const makeRotor = (motor: MotorSpec, prop: PropSpec | null, esc: EscSpec, thrustGain: number, matched: boolean): Rotor => {
  const D = prop?.diameterM ?? 0.03;
  const inertia = motor.rotorInertia + (prop?.inertia ?? 0);
  const perRad = AIR_DENSITY / (TAU * TAU);
  return {
    radius: D / 2,
    discArea: (Math.PI * D * D) / 4,
    ct: prop ? prop.thrustCoeff * perRad * D ** 4 * thrustGain : 0,
    // A bare bell still drags a little air.
    cq: prop ? prop.torqueCoeff * perRad * D ** 5 : 1e-11,
    pitchSpeed: prop ? (1.2 * prop.pitchInch * INCH) / TAU : 1,
    matched,
    ke: 60 / (TAU * motor.kv),
    rw: motor.windingResistanceOhm,
    lc: motor.commutationInductanceH,
    i0: motor.noLoadCurrentA,
    ron: esc.onResistanceOhm,
    // A PWM ESC has no current sensing: only the motor itself limits the current.
    currentLimit: esc.protocol === 'PWM' ? motor.maxCurrentA * 2.5 : Math.min(esc.burstCurrentA, motor.maxCurrentA * 1.35),
    inertia,
    tau: motor.motorTimeConstantS * (inertia / (motor.rotorInertia + motor.refPropInertia)),
  };
};

export interface RotorLoad {
  /** Force along the rotor axis, N. */
  thrust: number;
  /** Effective torque coefficient at this inflow: Q = cq Ω². */
  cq: number;
}

/**
 * Blade-element style corrections on top of T = ct Ω².
 * `axial` is the hub speed along the thrust axis, `lateral` in the disc plane, `height` the distance to the ground below.
 */
export const rotorAero = (r: Rotor, omega: number, axial: number, lateral: number, height: number, out: RotorLoad): void => {
  if (omega < 8) {
    out.thrust = 0;
    out.cq = r.cq;
    return;
  }
  const base = r.ct * omega * omega;
  const advance = (r.matched ? axial : -axial) / (r.pitchSpeed * omega);
  let f = clamp(1 - advance, -0.2, 1.15);
  let g = clamp(1 - 0.6 * advance, 0.25, 1.25);
  if (r.matched) {
    if (height < 4 * r.radius) {
      const x = r.radius / (4 * Math.max(height, r.radius / 2));
      f /= 1 - x * x;
    }
    if (axial < -0.5 && base > 0) {
      // Vortex ring state: sinking into the rotor's own wake at about its induced velocity.
      const vh = Math.sqrt(base / (2 * AIR_DENSITY * r.discArea));
      const x = -axial / vh;
      const bump = clamp(1 - Math.abs(x - 1.15) / 0.75, 0, 1) * clamp(1 - lateral / (1.5 * vh), 0, 1);
      f *= 1 - 0.25 * bump;
    }
  } else {
    f *= WRONG_HAND_THRUST;
    g *= WRONG_HAND_TORQUE;
  }
  out.thrust = base * f;
  out.cq = r.cq * g;
};

/**
 * Speed at which motor torque balances air torque for a mean phase voltage `emf` = duty × bus.
 * Solves Ke Ω + (cq Ω²/Kt + I0)(R + L Ω) = emf. The left side is increasing and convex, so Newton cannot diverge.
 */
export const steadySpeed = (r: Rotor, cq: number, emf: number, guess: number): number => {
  const R = r.rw + r.ron;
  if (emf <= r.i0 * R) return 0;
  let w = Math.max(guess, 1);
  for (let k = 0; k < 12; k++) {
    const i = (cq * w * w) / r.ke + r.i0;
    const z = R + r.lc * w;
    const err = r.ke * w + i * z - emf;
    const slope = r.ke + ((2 * cq * w) / r.ke) * z + i * r.lc;
    const next = Math.max(w - err / slope, 0);
    if (Math.abs(next - w) < 1e-4) return next;
    w = next;
  }
  return w;
};

/** Phase current needed to hold speed `omega` against torque `q` while accelerating at `alpha`. No regeneration. */
export const motorCurrent = (r: Rotor, q: number, alpha: number): number => Math.max(0, (q + r.inertia * alpha) / r.ke + r.i0);

/** Electrical power drawn from the bus: shaft power plus copper loss. */
export const motorPower = (r: Rotor, omega: number, current: number): number => r.ke * omega * current + current * current * (r.rw + r.ron);
