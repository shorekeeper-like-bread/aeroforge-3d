import type { Text } from '../../i18n/index.ts';
import { language, t } from '../../i18n/index.ts';
import type { ComponentSpec, FcSpec, PadNet } from '../catalog/types.ts';
import { getComponent, getFrame } from '../catalog/registry.ts';
import type { DroneBuild, PadRef } from './build.ts';
import { padKey } from './build.ts';

export type IssueCode =
  | 'NO_BATTERY' | 'NO_FC' | 'NO_MOTORS'
  | 'SHORT_VBAT_GND' | 'SHORT_5V_GND' | 'OVERVOLTAGE' | 'BACKFEED' | 'REVERSE_POLARITY' | 'SIGNAL_ON_POWER' | 'PHASE_CONFLICT' | 'PHASE_SHARED'
  | 'FC_UNPOWERED' | 'ESC_UNPOWERED' | 'PART_UNPOWERED' | 'NO_GROUND'
  | 'MOTOR_NO_ESC' | 'ESC_NO_SIGNAL' | 'MOTOR_PIN_REMAPPED' | 'PIN_SHARED' | 'PINS_TIED'
  | 'UART_MISSING' | 'UART_CROSSED' | 'UART_SHARED' | 'UART_ONE_WAY'
  | 'I2C_MISSING' | 'I2C_SWAPPED' | 'SPI_MISSING'
  | 'VIDEO_OPEN' | 'NO_OSD' | 'NO_ANTENNA' | 'CONTROL_OPEN' | 'NO_CURRENT_SENSOR' | 'NO_VOLTAGE_SENSE';

/** `fatal` prevents arming. The rest lets the user fly the mistake. */
export type Severity = 'fatal' | 'error' | 'warning' | 'info';

export interface CircuitIssue {
  code: IssueCode;
  severity: Severity;
  message: string;
  parts: string[];
  wires: string[];
}

export interface MotorRoute {
  motor: number;
  /** FC motor pin (1-based) whose signal reaches this motor, 0 when none does. */
  pin: number;
  esc: string;
  /** ESC channel, 1-based. */
  channel: number;
}

export type DeviceKey = 'rx' | 'gps' | 'compass' | 'baro' | 'flow' | 'lidar' | 'sonar' | 'cargo' | 'gimbal' | 'led' | 'buzzer';

export interface DeviceBinding {
  ok: boolean;
  /** For example UART2, I2C1, S1. Empty when unbound. */
  bus: string;
  /** Firmware reads it in English; the interface translates it. */
  note: Text;
}

export interface ResolvedCircuit {
  issues: CircuitIssue[];
  canArm: boolean;
  shorted: boolean;
  powered: Record<string, boolean>;
  /** Index motor-1. `null` when no powered ESC output reaches the motor. */
  motorRoutes: (MotorRoute | null)[];
  devices: Partial<Record<DeviceKey, DeviceBinding>>;
  video: { live: boolean; osd: boolean; antenna: boolean };
  currentSense: boolean;
  voltageSense: boolean;
}

const POWER_NETS: ReadonlySet<PadNet> = new Set(['VBAT', 'GND', '5V', '12V']);

class UnionFind {
  private readonly parent = new Map<string, string>();

  find(k: string): string {
    let root = k;
    for (let p = this.parent.get(root); p !== undefined && p !== root; p = this.parent.get(root)) root = p;
    let cur = k;
    while (cur !== root) {
      const next = this.parent.get(cur) ?? root;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

interface PadNode {
  ref: PadRef;
  net: PadNet;
  spec: ComponentSpec;
}

const joinAnd = (items: readonly string[]): string => items.join(language === 'vi' ? ' và ' : ' and ');

export const solveCircuit = (build: DroneBuild): ResolvedCircuit => {
  const frame = getFrame(build.frameId);
  const parts = new Map(build.parts.map((p) => [p.socketId, getComponent(p.componentId)]));
  const issues: CircuitIssue[] = [];
  const report = (code: IssueCode, severity: Severity, message: string, partIds: string[] = [], wires: string[] = []): void => {
    issues.push({ code, severity, message, parts: partIds, wires });
  };

  const pads = new Map<string, PadNode>();
  const uf = new UnionFind();
  for (const [id, spec] of parts) {
    for (const p of spec.pads) pads.set(`${id}.${p.id}`, { ref: { part: id, pad: p.id }, net: p.net, spec });
    for (const bond of spec.bonds) for (const other of bond.slice(1)) uf.union(`${id}.${bond[0]}`, `${id}.${other}`);
  }
  const wires = build.wires.filter((w) => pads.has(padKey(w.a)) && pads.has(padKey(w.b)));
  for (const w of wires) uf.union(padKey(w.a), padKey(w.b));

  const netOf = (part: string, pad: string): string => uf.find(`${part}.${pad}`);
  const members = new Map<string, PadNode[]>();
  for (const [key, node] of pads) {
    const root = uf.find(key);
    const list = members.get(root);
    if (list) list.push(node);
    else members.set(root, [node]);
  }
  const onNet = (root: string, net: PadNet, kind?: ComponentSpec['kind']): PadNode[] =>
    (members.get(root) ?? []).filter((n) => n.net === net && (kind === undefined || n.spec.kind === kind));

  /** Wires on the shortest conductive path between two pads, for highlighting the culprit. */
  const pathWires = (from: string, to: string): string[] => {
    const edges = new Map<string, { to: string; wire: string | null }[]>();
    const link = (a: string, b: string, wire: string | null): void => {
      (edges.get(a) ?? edges.set(a, []).get(a)!).push({ to: b, wire });
      (edges.get(b) ?? edges.set(b, []).get(b)!).push({ to: a, wire });
    };
    for (const w of wires) link(padKey(w.a), padKey(w.b), w.id);
    for (const [id, spec] of parts) for (const bond of spec.bonds) for (const o of bond.slice(1)) link(`${id}.${bond[0]}`, `${id}.${o}`, null);
    const prev = new Map<string, { from: string; wire: string | null }>([[from, { from, wire: null }]]);
    const queue = [from];
    for (let k = queue.shift(); k !== undefined && k !== to; k = queue.shift()) {
      for (const e of edges.get(k) ?? []) {
        if (prev.has(e.to)) continue;
        prev.set(e.to, { from: k, wire: e.wire });
        queue.push(e.to);
      }
    }
    const path: string[] = [];
    for (let k = to; prev.has(k) && k !== from; k = prev.get(k)!.from) {
      const w = prev.get(k)!.wire;
      if (w) path.push(w);
    }
    return path;
  };

  const nameOf = (id: string): string => parts.get(id)?.name ?? id;
  const volts = new Map<string, number>();
  const powered: Record<string, boolean> = {};
  const battery = parts.get('battery');
  const fc = parts.get('fc') as FcSpec | undefined;
  let ground: string | null = null;
  let vbatNet: string | null = null;
  let shorted = false;

  // ── Supply rails ────────────────────────────────────────────────────────────────────────────
  if (battery?.kind === 'battery') {
    vbatNet = netOf('battery', 'BAT+');
    ground = netOf('battery', 'BAT-');
    if (vbatNet === ground) {
      shorted = true;
      report('SHORT_VBAT_GND', 'fatal', t('Battery positive is shorted to ground. Connecting this pack would arc and burn the wiring.'), ['battery'], pathWires('battery.BAT+', 'battery.BAT-'));
      vbatNet = null;
      ground = null;
    } else {
      volts.set(vbatNet, battery.cells * 4.2);
    }
  } else {
    report('NO_BATTERY', 'fatal', t('No battery installed.'));
  }

  if (ground !== null) {
    const flagged = new Set<string>();
    for (let changed = true; changed; ) {
      changed = false;
      for (const [id, spec] of parts) {
        for (const reg of spec.regulators ?? []) {
          const vin = Math.max(0, ...reg.inPads.map((p) => volts.get(netOf(id, p)) ?? 0));
          if (vin < reg.volts + reg.dropoutV || !reg.gnd.some((p) => netOf(id, p) === ground)) continue;
          for (const outPad of reg.outPads) {
            const out = netOf(id, outPad);
            const present = volts.get(out);
            const key = `${id}.${outPad}`;
            if (out === ground) {
              if (!flagged.has(key)) {
                flagged.add(key);
                shorted = true;
                report('SHORT_5V_GND', 'fatal', t('The {volts} V rail of {name} is shorted to ground.', { volts: reg.volts, name: nameOf(id) }), [id], pathWires(key, 'battery.BAT-'));
              }
            } else if (present === undefined) {
              volts.set(out, reg.volts);
              changed = true;
            } else if (Math.abs(present - reg.volts) > 0.5 && !flagged.has(key)) {
              // Two sources on one net: the higher one wins and drives current into the other.
              flagged.add(key);
              volts.set(out, Math.max(present, reg.volts));
              changed = true;
              report('BACKFEED', 'fatal', t('The {volts} V output of {name} is tied to a {present} V net.', { volts: reg.volts, name: nameOf(id), present: present.toFixed(0) }), [id], pathWires(key, 'battery.BAT+'));
            }
          }
        }
      }
    }
  }

  // ── Part supplies ───────────────────────────────────────────────────────────────────────────
  for (const [id, spec] of parts) {
    const s = spec.supply;
    if (!s) continue;
    powered[id] = false;
    if (ground === null) continue;
    const supplyNets = s.pads.map((p) => netOf(id, p));
    const gndNets = s.gnd.map((p) => netOf(id, p));
    const v = Math.max(0, ...supplyNets.map((n) => volts.get(n) ?? 0));
    const grounded = gndNets.includes(ground);
    const vGnd = Math.max(0, ...gndNets.map((n) => volts.get(n) ?? 0));
    if (vGnd > 0 && (supplyNets.includes(ground) || (v > 0 && v < vGnd))) {
      report('REVERSE_POLARITY', 'fatal', t('{name} is wired with reversed polarity.', { name: nameOf(id) }), [id]);
      continue;
    }
    if (v > s.maxV) {
      report('OVERVOLTAGE', 'fatal', t('{name} would see {v} V but is rated for {max} V.', { name: nameOf(id), v: v.toFixed(1), max: s.maxV.toFixed(1) }), [id]);
      continue;
    }
    powered[id] = grounded && v >= s.minV;
    if (powered[id]) continue;
    const gotV = v.toFixed(1);
    const minV = s.minV.toFixed(1);
    if (spec.kind === 'fc') {
      const msg = v <= 0
        ? (!spec.regulators
          ? t('The flight controller has no supply voltage. This board has no 5 V regulator: add a PDB or an ESC with a BEC.')
          : t('The flight controller has no supply voltage.'))
        : !grounded
          ? t('The flight controller has no ground connection.')
          : t('The flight controller gets {v} V, needs at least {min} V.', { v: gotV, min: minV });
      report('FC_UNPOWERED', 'fatal', msg, [id]);
    } else if (spec.kind === 'esc') {
      const msg = v <= 0
        ? t('{name} ({id}) has no supply voltage. Its motors will not turn.', { name: nameOf(id), id })
        : !grounded
          ? t('{name} ({id}) has no ground connection. Its motors will not turn.', { name: nameOf(id), id })
          : t('{name} ({id}) gets {v} V, needs at least {min} V. Its motors will not turn.', { name: nameOf(id), id, v: gotV, min: minV });
      report('ESC_UNPOWERED', 'error', msg, [id]);
    } else {
      const msg = v <= 0
        ? t('{name} has no supply voltage.', { name: nameOf(id) })
        : !grounded
          ? t('{name} has no ground connection.', { name: nameOf(id) })
          : t('{name} gets {v} V, needs at least {min} V.', { name: nameOf(id), v: gotV, min: minV });
      report(v > 0 && !grounded ? 'NO_GROUND' : 'PART_UNPOWERED', 'warning', msg, [id]);
    }
  }

  // ── Signal pads resting on supply rails ─────────────────────────────────────────────────────
  for (const [root, list] of members) {
    const v = volts.get(root) ?? 0;
    const grounded = root === ground;
    if (v === 0 && !grounded) continue;
    for (const n of list) {
      if (POWER_NETS.has(n.net)) continue;
      report(
        'SIGNAL_ON_POWER', v > 5.5 ? 'fatal' : 'error',
        grounded
          ? t('{name} pad {pad} is connected to ground.', { name: nameOf(n.ref.part), pad: n.ref.pad })
          : t('{name} pad {pad} is connected to a {v} V rail.', { name: nameOf(n.ref.part), pad: n.ref.pad, v: v.toFixed(0) }),
        [n.ref.part],
        wires.filter((w) => padKey(w.a) === padKey(n.ref) || padKey(w.b) === padKey(n.ref)).map((w) => w.id),
      );
    }
  }

  if (!fc) report('NO_FC', 'fatal', t('No flight controller installed.'));

  // ── Motor routing: FC pin → ESC channel → phase wires → motor ───────────────────────────────
  const motorRoutes: (MotorRoute | null)[] = [];
  const motorsOnPin = new Map<number, number[]>();
  let motorCount = 0;
  for (let n = 1; n <= frame.arms.length; n++) {
    motorRoutes.push(null);
    const id = `motor:${n}`;
    if (!parts.has(id)) continue;
    motorCount++;
    const outputs = onNet(netOf(id, 'PH'), 'PHASE_OUT', 'esc');
    if (outputs.length === 0) {
      report('MOTOR_NO_ESC', 'error', t('Motor {n} has no ESC output wired to it.', { n }), [id]);
      continue;
    }
    if (outputs.length > 1) {
      report('PHASE_CONFLICT', 'fatal', t('Motor {n} is driven by {count} ESC outputs at once; their bridges would short each other.', { n, count: outputs.length }), [id, ...outputs.map((o) => o.ref.part)]);
      continue;
    }
    const out = outputs[0]!.ref;
    const channel = Number(out.pad.slice(3));
    const pins = onNet(netOf(out.part, `S${channel}`), 'MOTOR_OUT', 'fc').map((p) => Number(p.ref.pad.slice(1))).sort((a, b) => a - b);
    if (pins.length === 0) report('ESC_NO_SIGNAL', 'error', t('Motor {n}: ESC channel S{channel} is not connected to a flight controller motor pin.', { n, channel }), [id, out.part]);
    if (pins.length > 1) report('PINS_TIED', 'error', t('FC pins {pins} are tied together; the lowest one wins.', { pins: joinAnd(pins.map((k) => `M${k}`)) }), ['fc']);
    const pin = pins[0] ?? 0;
    if (powered[out.part]) motorRoutes[n - 1] = { motor: n, pin, esc: out.part, channel };
    if (pin > 0) {
      motorsOnPin.set(pin, [...(motorsOnPin.get(pin) ?? []), n]);
      if (pin !== n) report('MOTOR_PIN_REMAPPED', 'warning', t('Motor {n} is driven by FC pin M{pin}, not M{n}. Firmware must use the pin, or it will correct the wrong corner.', { n, pin }), [id, 'fc']);
    }
  }
  const onOutput = new Map<string, number[]>();
  for (const r of motorRoutes) if (r) onOutput.set(`${r.esc}#${r.channel}`, [...(onOutput.get(`${r.esc}#${r.channel}`) ?? []), r.motor]);
  for (const motors of onOutput.values()) {
    if (motors.length < 2) continue;
    report('PHASE_SHARED', 'error', t('Motors {motors} hang on one ESC output. An ESC can only commutate one rotor, so they stall.', { motors: joinAnd(motors.map(String)) }), motors.map((m) => `motor:${m}`));
    for (const m of motors) motorRoutes[m - 1] = null;
  }
  for (const [pin, motors] of motorsOnPin) {
    if (motors.length > 1) report('PIN_SHARED', 'warning', t('FC pin M{pin} drives motors {motors} together.', { pin, motors: joinAnd(motors.map(String)) }), ['fc', ...motors.map((m) => `motor:${m}`)]);
  }
  if (motorCount === 0) report('NO_MOTORS', 'fatal', t('No motors installed.'));

  // ── Buses ───────────────────────────────────────────────────────────────────────────────────
  const devices: ResolvedCircuit['devices'] = {};
  const fcOn = powered.fc === true;
  const uartUsers = new Map<number, string[]>();

  const bindUart = (id: string): DeviceBinding => {
    const txNet = netOf(id, 'TX');
    const rxPins = onNet(txNet, 'UART_RX', 'fc').map((p) => Number(p.ref.pad.slice(2)));
    if (rxPins.length === 0) {
      if (onNet(txNet, 'UART_TX', 'fc').length > 0) {
        report('UART_CROSSED', 'error', t("{name}: TX is wired to the flight controller's TX. TX must go to RX.", { name: nameOf(id) }), [id, 'fc']);
        return { ok: false, bus: '', note: 'TX wired to TX' };
      }
      report('UART_MISSING', 'warning', t('{name} is not connected to a UART.', { name: nameOf(id) }), [id]);
      return { ok: false, bus: '', note: 'no UART' };
    }
    const n = Math.min(...rxPins);
    uartUsers.set(n, [...(uartUsers.get(n) ?? []), id]);
    const back = parts.get(id)!.pads.some((p) => p.id === 'RX') && !onNet(netOf(id, 'RX'), 'UART_TX', 'fc').some((p) => p.ref.pad === `TX${n}`);
    if (back) {
      // The LiDAR must be told to start scanning; a receiver or GPS streams on its own.
      const needsCommand = parts.get(id)!.kind === 'lidar';
      report(
        'UART_ONE_WAY', needsCommand ? 'error' : 'info',
        needsCommand
          ? t('{name}: RX is not wired to TX{n}. It never receives the start-scan command.', { name: nameOf(id), n })
          : t('{name}: RX is not wired to TX{n}. Data arrives, but it cannot be configured.', { name: nameOf(id), n }),
        [id],
      );
      if (needsCommand) return { ok: false, bus: `UART${n}`, note: 'no start command' };
    }
    return { ok: true, bus: `UART${n}`, note: 'online' };
  };

  const bindI2c = (id: string, what?: string): DeviceBinding => {
    if (!fc) return { ok: false, bus: '', note: 'no FC' };
    const sda = onNet(netOf(id, 'SDA'), 'SDA', 'fc').length > 0;
    const scl = onNet(netOf(id, 'SCL'), 'SCL', 'fc').length > 0;
    if (sda && scl) return { ok: true, bus: 'I2C1', note: 'online' };
    if (onNet(netOf(id, 'SDA'), 'SCL', 'fc').length > 0 || onNet(netOf(id, 'SCL'), 'SDA', 'fc').length > 0) {
      report('I2C_SWAPPED', 'error', what === undefined ? t('The compass on the GPS mast: SDA and SCL are swapped.') : t('{what}: SDA and SCL are swapped.', { what }), [id, 'fc']);
      return { ok: false, bus: '', note: 'SDA/SCL swapped' };
    }
    report(
      'I2C_MISSING', 'warning',
      what === undefined
        ? (fc.hasI2c ? t('The compass on the GPS mast is not connected to the I²C bus.') : t('The compass on the GPS mast needs I²C, which the {fc} does not have.', { fc: fc.name }))
        : (fc.hasI2c ? t('{what} is not connected to the I²C bus.', { what }) : t('{what} needs I²C, which the {fc} does not have.', { what, fc: fc.name })),
      [id],
    );
    return { ok: false, bus: '', note: 'no I²C' };
  };

  const bindOutput = (id: string, pad: string, source: PadNet, missing: Text): DeviceBinding => {
    const hit = onNet(netOf(id, pad), source, 'fc')[0];
    if (hit) return { ok: true, bus: hit.ref.pad, note: 'online' };
    report('CONTROL_OPEN', 'warning', t(missing), [id]);
    return { ok: false, bus: '', note: 'no control wire' };
  };

  for (const [id, spec] of parts) {
    switch (spec.kind) {
      case 'rx':
        devices.rx = bindUart(id);
        break;
      case 'gps':
        devices.gps = bindUart(id);
        devices.compass = bindI2c(id);
        break;
      case 'lidar':
        devices.lidar = bindUart(id);
        break;
      case 'flow':
        if (onNet(netOf(id, 'SPI'), 'SPI', 'fc').length > 0) devices.flow = { ok: true, bus: 'SPI1', note: 'online' };
        else devices.flow = bindUart(id);
        break;
      case 'baro':
        devices.baro = bindI2c(id, spec.name);
        break;
      case 'sonar':
        devices.sonar = bindI2c(id, spec.name);
        break;
      case 'cargo':
        devices.cargo = bindOutput(id, 'REL', 'PWM_OUT', 'The cargo release is not connected to a flight controller output.');
        break;
      case 'led':
        devices.led = bindOutput(id, 'DIN', 'LED_OUT', 'The LED strip is not connected to a flight controller output.');
        break;
      case 'buzzer':
        devices.buzzer = bindOutput(id, 'BZ-', 'BUZ_OUT', 'The buzzer is not connected to a flight controller output.');
        powered[id] = (volts.get(netOf(id, '5V')) ?? 0) >= 4.3;
        break;
      case 'camera':
        if (spec.gimbal) devices.gimbal = bindOutput(id, 'GIM', 'PWM_OUT', 'The gimbal is not connected to a flight controller output.');
        break;
      default:
        break;
    }
  }
  for (const [n, users] of uartUsers) {
    if (users.length < 2) continue;
    report('UART_SHARED', 'error', t('{users} talk over each other on UART{n}. Both are unusable.', { users: joinAnd(users.map(nameOf)), n }), users);
    for (const id of users) {
      const key = parts.get(id)!.kind as DeviceKey;
      devices[key] = { ok: false, bus: `UART${n}`, note: 'bus conflict' };
    }
  }
  const socketOf: Record<DeviceKey, string> = {
    rx: 'rx', gps: 'gps', compass: 'gps', baro: 'baro', flow: 'flow', lidar: 'lidar', sonar: 'sonar', cargo: 'cargo', gimbal: 'camera', led: 'led', buzzer: 'buzzer',
  };
  for (const key of Object.keys(devices) as DeviceKey[]) {
    const d = devices[key]!;
    if (d.ok && !(fcOn && powered[socketOf[key]])) devices[key] = { ...d, ok: false, note: 'no power' };
  }

  // ── Video chain ─────────────────────────────────────────────────────────────────────────────
  const video = { live: false, osd: false, antenna: false };
  if (parts.has('camera') && parts.has('vtx')) {
    const cam = netOf('camera', 'VID');
    const vtx = netOf('vtx', 'VID');
    // Copper first, power second: an unpowered board is already reported and must not look like an open wire.
    const throughFc = fc?.hasOsd === true && onNet(cam, 'VID_IN', 'fc').length > 0 && onNet(vtx, 'VID_OUT', 'fc').length > 0;
    const direct = cam === vtx;
    video.live = (direct || (throughFc && fcOn)) && powered.camera === true && powered.vtx === true;
    video.osd = video.live && throughFc && fcOn;
    if (!direct && !throughFc) report('VIDEO_OPEN', 'warning', t('The camera signal does not reach the video transmitter.'), ['camera', 'vtx']);
    else if (!throughFc) report('NO_OSD', 'info', t('Video bypasses the flight controller, so the FPV picture has no on-screen display.'), ['camera', 'vtx']);
  }
  if (parts.has('vtx')) {
    video.antenna = onNet(netOf('vtx', 'RF'), 'RF', 'antenna').length > 0;
    if (!video.antenna) report('NO_ANTENNA', 'warning', t('The video transmitter has no antenna. Range drops to a few metres and the output stage overheats.'), ['vtx']);
  }

  // ── Analogue sensing ────────────────────────────────────────────────────────────────────────
  let currentSense = false;
  let voltageSense = false;
  if (fc) {
    currentSense = fcOn && onNet(netOf('fc', 'CURR'), 'CURR_OUT').some((n) => powered[n.ref.part]);
    voltageSense = fcOn && vbatNet !== null && netOf('fc', 'VBAT') === vbatNet;
    if (fcOn && !currentSense) report('NO_CURRENT_SENSOR', 'info', t('No current sensor signal: consumed mAh stays at zero.'), ['fc']);
    if (fcOn && !voltageSense) report('NO_VOLTAGE_SENSE', 'warning', t('The flight controller cannot measure battery voltage (VBAT pad is open).'), ['fc']);
  }

  const rank: Record<Severity, number> = { fatal: 0, error: 1, warning: 2, info: 3 };
  issues.sort((a, b) => rank[a.severity] - rank[b.severity]);
  return {
    issues, shorted, powered, motorRoutes, devices, video, currentSense, voltageSense,
    canArm: !issues.some((i) => i.severity === 'fatal'),
  };
};
