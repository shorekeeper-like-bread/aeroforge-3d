import { getSpec } from '../catalog/registry.ts';
import { GRAVITY } from '../math/index.ts';
import { findPart, standardSpin } from '../workbench/build.ts';
import type { DroneModel } from '../physics/droneModel.ts';
import { computePerformance } from '../physics/performance.ts';
import { steadySpeed } from '../physics/propulsion.ts';

export interface MissionInfo {
  home: Place;
  zones: Place[];
}

export const NO_MISSION: MissionInfo = { home: { name: 'Home', north: 0, east: 0, altM: 0, radiusM: 2 }, zones: [] };

/** Everything `init(hw)` gets to see. Plain data, so it can be posted to the firmware worker. */
export const describeHardware = (m: DroneModel, mission: MissionInfo = NO_MISSION): Hardware => {
  const { circuit, frame, fc } = m;
  const ok = (k: keyof typeof circuit.devices): boolean => circuit.devices[k]?.ok === true;
  const lidarPart = findPart(m.build, 'lidar');
  const lidar = lidarPart ? getSpec(lidarPart.componentId, 'lidar') : null;
  const nominalV = m.battery ? m.battery.cells * (m.battery.chemistry === 'LiPo' ? 3.8 : 3.6) : 0;
  const r = m.sites.find((s) => s.rotor && s.hasProp)?.rotor ?? null;
  let maxThrustN = 0;
  let yawLeadS = 0;
  let curve: [number, number, number, number] = [0, 1, 0, 0];
  if (r && nominalV > 0) {
    const w = steadySpeed(r, r.cq, nominalV, 2000);
    const R = r.rw + r.ron;
    maxThrustN = r.ct * w * w;
    // Torque on the frame while the speed changes: J Ω' + 2 cq Ω ΔΩ. The ratio of the two parts at hover.
    yawLeadS = r.inertia / (2 * r.cq * Math.sqrt((m.mass * GRAVITY) / (m.sites.length * r.ct)));
    // emf = Ke Ω + (cq Ω²/Kt + I0)(R + L Ω), written as a polynomial in Ω / Ω_max.
    curve = [
      (r.i0 * R) / nominalV,
      ((r.ke + r.i0 * r.lc) * w) / nominalV,
      (r.cq * R * w * w) / (r.ke * nominalV),
      (r.cq * r.lc * w * w * w) / (r.ke * nominalV),
    ];
  }
  return {
    fc: {
      model: fc?.model ?? 'F405', loopHz: fc?.loopHz ?? 500, motorPins: fc?.motorPins ?? 0, uarts: fc?.uarts ?? 0,
      watchdogMs: fc?.watchdogMs ?? 4, osd: circuit.video.osd,
    },
    motors: frame.arms.map((a, i) => {
      const spin = standardSpin(frame, i + 1);
      const route = circuit.motorRoutes.find((x) => x?.pin === i + 1);
      const esc = route && findPart(m.build, route.esc);
      return {
        pin: i + 1, wired: route !== undefined && route !== null, rpmTelemetry: esc ? getSpec(esc.componentId, 'esc').protocol === 'DShot600' : false,
        x: -a.tip[1], y: a.tip[0], spin, yaw: spin === 'CCW' ? 1 : -1,
      };
    }),
    sensors: {
      baro: fc?.hasBaro === true || ok('baro'), gps: ok('gps'), compass: ok('compass'), flow: ok('flow'), lidar: ok('lidar'), sonar: ok('sonar'),
      voltage: circuit.voltageSense, current: circuit.currentSense,
    },
    buses: Object.entries(circuit.devices).map(([device, b]) => ({ device, bus: b.bus, status: b.note })),
    airframe: {
      massKg: m.mass,
      inertia: [m.inertia.get(2, 2), m.inertia.get(0, 0), m.inertia.get(1, 1)],
      maxThrustN, yawPerThrust: r && r.ct > 0 ? r.cq / r.ct : 0, yawLeadS,
      hoverThrottle: computePerformance(m).hoverThrottle ?? 1,
      motorTauS: r?.tau ?? 0.03, nominalV, throttleCurve: curve,
    },
    lidar: lidar && ok('lidar') ? { azimuths: lidarPart!.config.lidarAzimuths ?? 48, elevationsDeg: lidar.elevationsDeg, maxRangeM: lidar.maxRangeM } : null,
    mission,
    config: { boardYawDeg: 0, maxTiltDeg: 32, maxSpeed: 12, maxClimb: 4, propsOut: false },
  };
};
