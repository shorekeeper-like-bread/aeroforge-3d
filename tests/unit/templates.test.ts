import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OUT } from '../../src/engine/firmware/fcFrame.ts';
import { DEG } from '../../src/engine/math/index.ts';
import type { SimSession } from '../../src/engine/sim/simSession.ts';
import { PRESETS, getPreset } from '../../src/engine/workbench/presets.ts';
import { boxCity } from '../support/boxCity.ts';
import { compile } from '../support/nodeThread.ts';
import { Flight } from '../support/flight.ts';
import { template, templateSource } from '../support/template.ts';

const BREEZE = { speed: 4, fromDeg: 200, turbulence: 0.5 };
const NAMES = readdirSync(new URL('../../src/engine/firmware/templates/', import.meta.url)).filter((f) => f.endsWith('.ts'));

const tiltOf = (s: SimSession): number => {
  const a = s.attitude();
  return Math.acos(Math.min(1, Math.cos(a.roll) * Math.cos(a.pitch))) / DEG;
};
const speedOf = (s: SimSession): number => s.drone.vel.length();
const damage = (f: Flight): number => f.events.filter((e) => e.kind === 'damage').length;

/** Holds a height with the throttle stick, like a pilot who watches the altimeter. */
const holdHeight = (s: SimSession, alt: number): void => {
  s.sticks.throttle = Math.max(0.05, Math.min(1, 0.5 + 0.08 * (alt - s.drone.pos.y) - 0.09 * s.drone.vel.y));
};

const clean = (f: Flight): void => {
  expect(f.link.errors).toEqual([]);
  expect(f.warnings).toEqual([]);
  expect(f.session.drone.nanTrips).toBe(0);
  expect(f.events.filter((e) => e.kind === 'reset')).toEqual([]);
};

describe('built-in programs', () => {
  it('are the five of the specification', () => {
    expect(NAMES).toEqual(['01_Blank_Starter.ts', '02_Stabilized_Quad_PID.ts', '03_Hexacopter_Fault_Tolerant.ts', '04_Altitude_GPS_Hold.ts', '05_City_Autonomous_LiDAR_Delivery.ts']);
  });

  it.each(NAMES)('%s compiles without a warning and runs for ten seconds on every preset', async (name) => {
    const result = await compile(templateSource(name), name);
    expect(result).toMatchObject({ ok: true, warnings: [] });
    const fw = await template(name);
    for (const p of PRESETS) {
      const f = new Flight({ build: p.build, firmware: fw });
      f.arm();
      f.run(10);
      clean(f);
      expect(f.session.armed, p.id).toBe(true);
    }
  });
});

describe('01 Blank starter', () => {
  it('introduces the hardware and passes a careful throttle on to every motor', async () => {
    const f = new Flight({ build: getPreset('freestyle-5').build, firmware: await template('01_Blank_Starter.ts') });
    f.arm();
    expect(f.logs.join('\n')).toMatch(/F722/);
    f.session.sticks.throttle = 0.5;
    f.run(1);
    expect([...f.session.pins].slice(0, 4)).toEqual([0.15, 0.15, 0.15, 0.15].map((x) => expect.closeTo(x, 6)));
    expect(f.session.drone.pos.y).toBeLessThan(0.2);
  });
});

describe('02 Stabilized quad', () => {
  it.each(PRESETS.map((p) => p.id))('flies %s through a whole programme and lands it when the radio dies', async (id) => {
    const f = new Flight({ build: getPreset(id).build, firmware: await template('02_Stabilized_Quad_PID.ts'), wind: BREEZE });
    f.arm();
    const s = f.session;
    const st = s.sticks;
    st.throttle = 0.62;
    f.run(2);
    expect(s.drone.pos.y).toBeGreaterThan(1.5);
    st.throttle = 0.5;
    f.run(2);
    expect(tiltOf(s)).toBeLessThan(6);

    // Stick forward: nose down, and it goes north.
    st.pitch = -0.5;
    f.run(1);
    expect(s.attitude().pitch / DEG).toBeGreaterThan(-24);
    expect(s.attitude().pitch / DEG).toBeLessThan(-16);
    f.run(1);
    expect(-s.drone.vel.z).toBeGreaterThan(2);

    st.pitch = 0.5;
    f.run(1.5);
    st.pitch = 0;
    const before = s.attitude().yaw;
    st.yaw = 0.5;
    f.run(1);
    const turned = s.attitude().yaw - before;
    expect(turned - Math.round(turned / (2 * Math.PI)) * 2 * Math.PI).toBeGreaterThan(0.6);
    st.yaw = 0;
    f.run(0.8);
    expect(Math.abs(s.drone.omega.y)).toBeLessThan(0.3);

    s.radio.jammed = true;
    let hardest = 0;
    f.run(22, () => {
      hardest = Math.max(hardest, -s.drone.vel.y);
    });
    expect(hardest).toBeLessThan(3.5);
    expect(s.drone.pos.y).toBeLessThan(0.4);
    expect(speedOf(s)).toBeLessThan(0.05);
    expect(Math.max(...s.pins)).toBe(0);
    expect(damage(f)).toBe(0);
    clean(f);
  });

  it('knows its attitude to a few degrees, also after a long sprint that fools the accelerometer', async () => {
    const f = new Flight({ build: getPreset('freestyle-5').build, firmware: await template('02_Stabilized_Quad_PID.ts'), wind: BREEZE });
    f.arm();
    const error = (s: SimSession): number => {
      const a = s.attitude();
      const o = f.link.frame;
      return Math.hypot(a.roll - o[OUT.attitude]!, a.pitch - o[OUT.attitude + 1]!) / DEG;
    };
    f.run(8, (s) => holdHeight(s, 15));
    expect(error(f.session)).toBeLessThan(5);
    f.session.sticks.pitch = -0.5;
    f.run(6, (s) => holdHeight(s, 15));
    expect(error(f.session)).toBeLessThan(8);
    f.session.sticks.pitch = 0;
    let worst = 0;
    f.run(60, (s) => {
      holdHeight(s, 15);
      worst = Math.max(worst, error(s));
    });
    expect(worst).toBeLessThan(6);
    expect(error(f.session)).toBeLessThan(3);
  });

  it('needs the board angle from the settings when the flight controller is mounted sideways', async () => {
    const { updateConfig } = await import('../../src/engine/workbench/build.ts');
    const build = updateConfig(getPreset('freestyle-5').build, 'fc', { yawDeg: 90 });
    const fly = async (edit?: (s: string) => string): Promise<number> => {
      const f = new Flight({ build, firmware: await template('02_Stabilized_Quad_PID.ts', edit) });
      f.arm();
      let worst = 0;
      f.run(4, (s) => {
        s.sticks.throttle = 0.6;
        worst = Math.max(worst, tiltOf(s));
      });
      return worst;
    };
    expect(await fly()).toBeGreaterThan(60);
    const fixed = (s: string): string => {
      const t = s.replace(/const BOARD_YAW = 0\b/, 'const BOARD_YAW = 90');
      expect(t).not.toBe(s);
      return t;
    };
    expect(await fly(fixed)).toBeLessThan(6);
  });
});

describe('03 Fault-tolerant hexacopter', () => {
  const lose = async (motors: number[]): Promise<{ f: Flight; tilt: number; low: number }> => {
    const f = new Flight({ build: getPreset('hex-8').build, firmware: await template('03_Hexacopter_Fault_Tolerant.ts'), wind: { speed: 3, fromDeg: 40, turbulence: 0.5 } });
    f.arm();
    f.run(6, (s) => holdHeight(s, 20));
    for (const m of motors) f.session.drone.killMotor(m);
    let tilt = 0;
    let low = Infinity;
    f.run(8, (s) => {
      holdHeight(s, 20);
      tilt = Math.max(tilt, tiltOf(s));
      low = Math.min(low, s.drone.pos.y);
    });
    clean(f);
    return { f, tilt, low };
  };

  it.each([1, 2, 3, 4, 5, 6])('keeps its height and attitude when motor %i dies', async (n) => {
    const { f, tilt, low } = await lose([n - 1]);
    expect(tilt).toBeLessThan(14);
    expect(low).toBeGreaterThan(19);
    expect(Math.abs(f.session.drone.omega.y)).toBeLessThan(60 * DEG);
    expect(f.logs.join('\n')).toContain(`MOTOR ${n} LOST`);
    expect(f.logs.filter((l) => l.includes('LOST'))).toHaveLength(1);
  });

  it.each([[5, 6], [1, 4], [2, 3]])('keeps flying without the opposite motors %i and %i', async (a, b) => {
    const { tilt, low } = await lose([a - 1, b - 1]);
    expect(tilt).toBeLessThan(10);
    expect(low).toBeGreaterThan(19);
  });

  it('is what saves the day: the plain program falls out of the sky with the same fault', async () => {
    const f = new Flight({ build: getPreset('hex-8').build, firmware: await template('02_Stabilized_Quad_PID.ts') });
    f.arm();
    f.run(6, (s) => holdHeight(s, 20));
    f.session.drone.killMotor(0);
    let tilt = 0;
    f.run(8, (s) => {
      holdHeight(s, 20);
      tilt = Math.max(tilt, tiltOf(s));
    });
    expect(tilt).toBeGreaterThan(25);
  });
});

describe('04 Altitude and GPS hold', () => {
  const takeOff = async (id: string, edit?: (s: string) => string): Promise<Flight> => {
    const f = new Flight({ build: getPreset(id).build, firmware: await template('04_Altitude_GPS_Hold.ts', edit), wind: { speed: 5, fromDeg: 250, turbulence: 0.6 } });
    f.arm();
    f.run(2);
    expect(f.session.drone.pos.y).toBeLessThan(0.2);
    f.session.sticks.throttle = 0.9;
    f.run(6);
    f.session.sticks.throttle = 0.5;
    f.run(3);
    expect(f.session.drone.pos.y).toBeGreaterThan(8);
    return f;
  };
  /** North, then east: a corner the way home has to follow. */
  const leave = (f: Flight): void => {
    const { sticks } = f.session;
    sticks.pitch = -0.8;
    f.run(6);
    sticks.pitch = 0;
    sticks.roll = 0.8;
    f.run(6);
    sticks.roll = 0;
    f.run(2);
  };
  const isHome = (f: Flight): void => {
    const { pos } = f.session.drone;
    expect(Math.hypot(pos.x, pos.z)).toBeLessThan(2.5);
    expect(pos.y).toBeLessThan(0.3);
    expect(speedOf(f.session)).toBeLessThan(0.05);
    expect(damage(f)).toBe(0);
  };

  it.each(['freestyle-5', 'lidar-delivery-7', 'hex-8'])('holds %s in place, follows its own trail home and lands when the link is lost', async (id) => {
    const f = await takeOff(id);
    const { drone } = f.session;
    const at = drone.pos.clone();
    let drift = 0;
    f.run(12, () => {
      drift = Math.max(drift, drone.pos.distanceTo(at));
    });
    expect(drift).toBeLessThan(2.5);
    leave(f);
    expect(Math.hypot(drone.pos.x, drone.pos.z)).toBeGreaterThan(40);
    f.session.radio.jammed = true;
    // The trail went north first, then east. The direct way home would cut the corner by about 28 m.
    let corner = Infinity;
    const cornerZ = drone.pos.z;
    f.run(75, () => {
      corner = Math.min(corner, Math.hypot(drone.pos.x, drone.pos.z - cornerZ));
    });
    expect(corner).toBeLessThan(9);
    isHome(f);
    expect(f.logs.join('\n')).toMatch(/Radio link lost: returning to home along \d+ waypoints/);
    clean(f);
  });

  it('comes home on the switch, and gives the drone back when the pilot moves the sticks', async () => {
    const f = await takeOff('freestyle-5');
    leave(f);
    const { sticks } = f.session;
    sticks.aux1 = 1;
    f.run(4);
    expect(f.logs.at(-1)).toMatch(/Return switch/);
    sticks.aux1 = 0;
    sticks.roll = 0.6;
    f.run(1);
    expect(f.logs.at(-1)).toMatch(/pilot has the sticks/);
    sticks.roll = 0;
    f.run(2);
    expect(speedOf(f.session)).toBeLessThan(2);
    sticks.aux1 = 1;
    f.run(70);
    isHome(f);
    clean(f);
  });

  it('turns back by itself when the battery runs low', async () => {
    const f = await takeOff('freestyle-5');
    leave(f);
    const { drone } = f.session;
    drone.usedAh = (0.93 * getPresetCapacity()) / 1000;
    f.run(70);
    expect(f.logs.join('\n')).toMatch(/Battery low \(\d\.\d\d V per cell\)/);
    isHome(f);
  });

  it('climbs above the roofs before it goes home when a reset has wiped the trail', async () => {
    const f = await takeOff('freestyle-5', (s) => {
      const t = s.replace('  clock += dt;\n', "  clock += dt;\n  if (sensors.timeS > 27 && sensors.timeS < 27.1) throw new Error('cosmic ray');\n");
      expect(t).not.toBe(s);
      return t;
    });
    leave(f);
    const { drone } = f.session;
    f.run(8);
    expect(f.events.filter((e) => e.kind === 'reset')).toHaveLength(1);
    expect(f.logs.join('\n')).toMatch(/Awake in mid-air/);
    expect(drone.pos.y).toBeGreaterThan(3);
    const away = Math.hypot(drone.pos.x, drone.pos.z);
    expect(away).toBeGreaterThan(40);
    f.session.radio.jammed = true;
    let top = 0;
    let lowAway = Infinity;
    f.run(190, () => {
      top = Math.max(top, drone.pos.y);
      const off = Math.hypot(drone.pos.x, drone.pos.z);
      if (off > 15 && off < away - 10) lowAway = Math.min(lowAway, drone.pos.y);
    });
    expect(top).toBeGreaterThan(140);
    expect(lowAway).toBeGreaterThan(135);
    isHome(f);
  });

  it('lands on the stick', async () => {
    const f = await takeOff('hex-8');
    f.session.sticks.throttle = 0;
    f.run(25);
    expect(f.session.drone.pos.y).toBeLessThan(0.3);
    expect(speedOf(f.session)).toBeLessThan(0.05);
    expect(f.logs.at(-1)).toMatch(/Landed/);
    expect(damage(f)).toBe(0);
    clean(f);
  });

  it('works on optical flow alone near the ground', async () => {
    const f = new Flight({ build: getPreset('cinewhoop-3').build, firmware: await template('04_Altitude_GPS_Hold.ts') });
    f.arm();
    f.session.sticks.throttle = 0.8;
    f.run(2.5);
    f.session.sticks.throttle = 0.5;
    f.run(3);
    const at = f.session.drone.pos.clone();
    f.run(10);
    expect(f.session.drone.pos.distanceTo(at)).toBeLessThan(1.5);
    f.session.radio.jammed = true;
    f.run(40);
    expect(f.session.drone.pos.y).toBeLessThan(0.3);
    expect(damage(f)).toBe(0);
    clean(f);
  });
});

const getPresetCapacity = (): number => {
  const f = new Flight({ build: getPreset('freestyle-5').build, firmware: () => ({ loop: () => {} }) });
  return f.session.drone.model.battery!.capacityMah;
};

describe('05 City delivery', () => {
  const ZONES = [[3, 3], [-3, 2], [4, -2], [-2, -4], [2, 5]] as const;

  it.each([1, 2, 4])('delivers between the towers of city %i without touching anything, and comes home', async (seed) => {
    const { world, mission } = boxCity(seed, ZONES[seed % 5]);
    const f = new Flight({ build: getPreset('lidar-delivery-7').build, firmware: await template('05_City_Autonomous_LiDAR_Delivery.ts'), world, mission, seed, wind: { speed: 5, fromDeg: 30 + seed * 77, turbulence: 0.7 } });
    f.arm();
    const { pos } = f.session.drone;
    let gap = Infinity;
    for (let t = 0; t < 230 && !f.logs.some((l) => l.startsWith('Mission complete')); t++) {
      f.run(1);
      if (pos.y > 10) for (let k = 0; k < 24; k++) gap = Math.min(gap, world.distance(pos.x, pos.y, pos.z, Math.cos((k / 12) * Math.PI), 0, Math.sin((k / 12) * Math.PI), 60));
    }
    expect(f.events.find((e) => e.kind === 'delivered')).toMatchObject({ zone: 'Test roof' });
    expect(damage(f)).toBe(0);
    expect(gap).toBeGreaterThan(4);
    expect(Math.hypot(pos.x, pos.z)).toBeLessThan(5);
    expect(pos.y).toBeLessThan(0.3);
    clean(f);
  });

  it('comes home with the parcel when the pilot aborts', async () => {
    const { world, mission } = boxCity(3, ZONES[3]);
    const f = new Flight({ build: getPreset('lidar-delivery-7').build, firmware: await template('05_City_Autonomous_LiDAR_Delivery.ts'), world, mission, seed: 3 });
    f.arm();
    f.run(30);
    f.session.sticks.aux1 = 1;
    f.run(100);
    expect(f.logs.join('\n')).toMatch(/Aborted/);
    expect(f.events.some((e) => e.kind === 'released')).toBe(false);
    expect(Math.hypot(f.session.drone.pos.x, f.session.drone.pos.z)).toBeLessThan(5);
    expect(f.session.drone.pos.y).toBeLessThan(0.3);
    expect(damage(f)).toBe(0);
  });

  it('stays on the ground when there is nowhere to deliver to', async () => {
    const f = new Flight({ build: getPreset('lidar-delivery-7').build, firmware: await template('05_City_Autonomous_LiDAR_Delivery.ts') });
    f.arm();
    f.run(5);
    expect(f.session.drone.pos.y).toBeLessThan(0.2);
    expect(f.logs.filter((l) => l.startsWith('No delivery zone'))).toHaveLength(1);
  });
});
