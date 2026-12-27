import { afterEach, describe, expect, it } from 'vitest';
import type { City } from '../../src/engine/city/cityGenerator.ts';
import { TAG, generateCity } from '../../src/engine/city/cityGenerator.ts';
import { cityWorld } from '../../src/engine/city/cityWorld.ts';
import { makePose, vehicleAt } from '../../src/engine/city/traffic.ts';
import { neutralSticks } from '../../src/engine/physics/radio.ts';
import type { SimCommand, SimNote } from '../../src/engine/sim/simHost.ts';
import { SimHost } from '../../src/engine/sim/simHost.ts';
import { RecordRing, SCAN_STRIDE, TEL, TEL_STRIDE } from '../../src/engine/sim/telemetry.ts';
import { getPreset } from '../../src/engine/workbench/presets.ts';
import { CALM, Flight } from '../support/flight.ts';
import { living, nodeThread } from '../support/nodeThread.ts';
import { template, templateImage } from '../support/template.ts';

const city = generateCity(7);
const idle = (): { loop: () => void } => ({ loop: () => {} });
const damage = (f: Flight): number => f.events.filter((e) => e.kind === 'damage').length;

const deliver = async (c: City, target: number, wind: number): Promise<Flight> => {
  const firmware = await template('05_City_Autonomous_LiDAR_Delivery.ts', (s) => s.replace("'nearest' = 'nearest'", `'nearest' = ${target}`));
  const f = new Flight({
    build: getPreset('lidar-delivery-7').build, firmware, world: cityWorld(c), mission: c.mission, home: c.home, seed: c.seed,
    wind: { speed: 5, fromDeg: wind, turbulence: 0.6 },
  });
  f.arm();
  for (let t = 0; t < 330 && !f.logs.some((l) => l.startsWith('Mission complete')); t++) f.run(1);
  return f;
};

describe('flying in the city', () => {
  it.each([[1, 0], [2, 4], [3, 2], [7, 3], [42, 1], [42, 4]])('program 05 delivers in city %i to zone %i and lands on the helipad', async (seed, target) => {
    const c = generateCity(seed);
    const f = await deliver(c, target, seed * 77 + target * 50);
    expect(f.events.find((e) => e.kind === 'delivered')).toMatchObject({ zone: c.zones[target]!.name });
    expect(damage(f)).toBe(0);
    const { pos } = f.session.drone;
    expect(Math.hypot(pos.x, pos.z)).toBeLessThan(5);
    expect(pos.y - c.home.y).toBeLessThan(0.3);
    expect(f.link.errors).toEqual([]);
  });

  it('stands still on the helipad', () => {
    for (const id of ['freestyle-5', 'cinewhoop-3', 'lidar-delivery-7', 'hex-8']) {
      const f = new Flight({ build: getPreset(id).build, firmware: idle, world: cityWorld(city), home: city.home });
      f.run(4);
      const { pos } = f.session.drone;
      expect(Math.hypot(pos.x, pos.z)).toBeLessThan(0.02);
      expect(pos.y).toBeGreaterThan(city.home.y);
      expect(pos.y).toBeLessThan(city.home.y + 0.2);
      expect(damage(f)).toBe(0);
    }
  });

  it('is run over when it lies on the avenue, and stays finite', () => {
    const world = cityWorld(city);
    const pose = makePose();
    // A lane, and the moment just before the next car.
    vehicleAt(city.traffic, 0, 0, pose);
    const lane = city.traffic.lanes[0]!;
    const f = new Flight({ build: getPreset('freestyle-5').build, firmware: idle, world, home: lane.axis === 'x' ? { x: 60, y: 0, z: lane.across } : { x: lane.across, y: 0, z: 60 } });
    let top = 0;
    f.run(40, (s) => {
      const { vel, pos } = s.drone;
      if (!vel.isFinite() || !pos.isFinite()) throw new Error('not finite');
      top = Math.max(top, vel.length());
    });
    expect(top).toBeGreaterThan(6);
    expect(top).toBeLessThan(40);
    expect(damage(f)).toBeGreaterThan(0);
  });

  it('rides along on the roof of a bus', () => {
    const world = cityWorld(city);
    const pose = makePose();
    const { traffic } = city;
    const bus = Array.from({ length: traffic.count }, (_, i) => i).find((i) => traffic.data[i * 4 + 3] === 2 && Math.abs(vehicleAt(traffic, i, 1, pose).x) < 200 && Math.abs(pose.z) < 200)!;
    vehicleAt(traffic, bus, 0.004, pose);
    const f = new Flight({ build: getPreset('freestyle-5').build, firmware: idle, world, home: { x: pose.x, y: pose.height + 0.02, z: pose.z } });
    f.session.drone.vel.set(pose.vx, 0, pose.vz);
    f.run(6);
    vehicleAt(traffic, bus, 6, pose);
    const { pos, vel } = f.session.drone;
    expect(Math.abs(pos.x - pose.x)).toBeLessThan(pose.hx);
    expect(Math.abs(pos.z - pose.z)).toBeLessThan(pose.hz);
    expect(pos.y).toBeGreaterThan(pose.height);
    expect(Math.hypot(vel.x - pose.vx, vel.z - pose.vz)).toBeLessThan(0.5);
  });

  it('survives being thrown into every kind of thing the city is made of', () => {
    const world = cityWorld(city);
    const f = new Flight({ build: getPreset('hex-8').build, firmware: idle, world, home: city.home });
    const { data, count, tag } = city.prims;
    for (const t of Object.values(TAG)) {
      const i = tag.findIndex((x, k) => x === t && k < count && data[k * 8 + 1]! > 0.05);
      const o = i * 8;
      f.session.respawn();
      const { pos, vel, quat } = f.session.drone;
      pos.set(data[o]! + data[o + 3]! + 1.2, Math.max(0.6, data[o + 1]!), data[o + 2]!);
      vel.set(-28, 0, 0.3);
      f.run(2.5, () => {
        if (!pos.isFinite() || !vel.isFinite() || !quat.isFinite()) throw new Error(`tag ${t}: not finite`);
        if (vel.length() > 60 || pos.y < -0.2) throw new Error(`tag ${t}: thrown out at ${vel.length()} m/s, height ${pos.y}`);
      });
    }
  });
});

describe('simulation thread in the city', () => {
  const hosts: SimHost[] = [];
  afterEach(async () => {
    for (const h of hosts.splice(0)) h.stop();
    for (let i = 0; i < 100 && living.size > 0; i++) await new Promise((r) => setTimeout(r, 10));
    expect(living.size).toBe(0);
  });

  it.each([true, false])('runs wind, faults, daylight and LiDAR (shared memory %s)', async (shared) => {
    const buffers = RecordRing.allocate(TEL_STRIDE, 8192, shared);
    const points = RecordRing.allocate(SCAN_STRIDE, 128, shared);
    const ring = new RecordRing(TEL_STRIDE, 8192, buffers);
    const scans = new RecordRing(SCAN_STRIDE, 128, points);
    const notes: SimNote[] = [];
    const host = new SimHost({
      spawnFirmware: nodeThread,
      post: (n) => {
        if (n.type === 'records') {
          for (let i = 0; i < n.data.length; i += TEL_STRIDE) {
            ring.data.set(n.data.subarray(i, i + TEL_STRIDE), ring.offset(ring.count));
            ring.commit();
          }
        } else if (n.type === 'scan') {
          scans.data.set(n.data, scans.offset(scans.count));
          scans.commit();
        } else notes.push(n);
      },
    });
    hosts.push(host);
    const send = (c: SimCommand): void => host.receive(c);
    const read = (slot: number): number => ring.data[ring.offset(ring.count - 1) + slot]!;
    const until = async (what: string, ok: () => boolean): Promise<void> => {
      for (let i = 0; i < 600; i++) {
        if (ok()) return;
        await new Promise((r) => setTimeout(r, 10));
      }
      throw new Error(`Waited in vain for: ${what}. ${JSON.stringify(notes.slice(-3))}`);
    };
    send({
      type: 'start',
      setup: {
        build: getPreset('lidar-delivery-7').build, image: await templateImage('05_City_Autonomous_LiDAR_Delivery.ts'), scene: { kind: 'city', seed: 7 }, seed: 5, wind: CALM,
        records: shared ? { buffers, capacity: 8192 } : null, scans: shared ? { buffers: points, capacity: 128 } : null,
      },
    });
    send({ type: 'run', timeScale: 4 });
    await until('a satellite fix and a scan', () => ring.count > 0 && read(TEL.gpsSats) > 8 && scans.count > 2);
    expect(scans.count).toBe(read(TEL.scan));
    // The pad, the kerbs and the trees around the plaza.
    const o = scans.offset(scans.count - 1);
    const seen = Array.from({ length: SCAN_STRIDE / 3 }, (_, i) => scans.data[o + i * 3]!).filter(Number.isFinite).length;
    expect(seen).toBeGreaterThan(20);

    send({ type: 'fault', fault: 'gpsJam', on: true });
    await until('no satellites', () => read(TEL.gpsSats) === 0);
    send({ type: 'fault', fault: 'rcLoss', on: true });
    await until('a lost link', () => read(TEL.linkOk) === 0);
    send({ type: 'gust', speed: 15, toDeg: 90 });
    await until('the gust', () => read(TEL.wind) > 12);
    send({ type: 'wind', settings: { speed: 9, fromDeg: 0, turbulence: 0 } });
    await until('wind from the north', () => read(TEL.wind + 2) > 3);
    send({ type: 'wind', settings: { speed: NaN, fromDeg: NaN, turbulence: Infinity } });
    send({ type: 'gust', speed: NaN, toDeg: NaN });
    send({ type: 'light', level: NaN });
    send({ type: 'killMotor', index: NaN });
    send({ type: 'killMotor', index: 1 });
    await until('a dead ESC', () => read(TEL.escDead) === 2);
    send({ type: 'respawn', clear: true });
    await until('everything back', () => read(TEL.escDead) === 0 && read(TEL.phase) === 2 && read(TEL.gpsSats) > 8 && read(TEL.linkOk) === 1);

    send({ type: 'sticks', sticks: { ...neutralSticks(), arm: true } });
    await until('take-off', () => read(TEL.agl) > 5);
    expect(ring.data.subarray(ring.offset(ring.count - 1), ring.offset(ring.count - 1) + TEL.pos + 3).every(Number.isFinite)).toBe(true);
    expect(notes.filter((n) => n.type === 'broken' || n.type === 'crash')).toEqual([]);
  });
});
