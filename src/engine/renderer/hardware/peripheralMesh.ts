import type {
  AntennaSpec, BaroSpec, BuzzerSpec, CameraSpec, CargoSpec, FlowSpec, FrameSpec, GpsSpec, LedSpec, LidarSpec, SonarSpec, VtxSpec,
} from '../../catalog/types.ts';
import { sonarHeads } from '../../workbench/pose.ts';
import { Kit } from '../kit.ts';
import { chip, passives, socket } from './electronicsMesh.ts';
import type { PartMesh } from './partMesh.ts';
import { C } from './partMesh.ts';

const done = (k: Kit, moving: PartMesh['moving'] = []): PartMesh => ({ body: k.finish(), moving });

/** Objective pointing along −z with its front rim at `z`. */
const lens = (k: Kit, r: number, y: number, z: number, length: number, rim: number): void => {
  k.lathe('metal', [[r * 0.98, 0], [r, length * 0.12], [r, length * 0.55], [r * 0.9, length * 0.62], [r * 0.9, length * 0.9], [r * 0.96, length]], [0, y, z], 0x1f2225, 32, [Math.PI / 2, 0, 0]);
  k.ring('metal', r * 0.93, r * 0.09, [0, y, z], rim, [0, 0, 0], 32);
  // Stepped black baffle, then a domed front element with a blue-violet coating.
  k.lathe('plastic', [[0, length * 0.42], [r * 0.4, length * 0.4], [r * 0.62, length * 0.2], [r * 0.86, 0.0001]], [0, y, z], 0x08090b, 28, [Math.PI / 2, 0, 0]);
  k.lathe('glass', [[0, -r * 0.2], [r * 0.42, -r * 0.14], [r * 0.8, 0.0001]], [0, y, z], 0x5a49c8, 28, [Math.PI / 2, 0, 0]);
  k.cyl('metal', r * 0.28, r * 0.28, 0.0002, [0, y, z + length * 0.38], 0x2b2f66, 18, [Math.PI / 2, 0, 0]);
};

export const gpsMesh = (g: GpsSpec): PartMesh => {
  const k = new Kit();
  const [w, h, d] = g.size;
  k.lathe('plastic', [[0, 0], [0.0088, 0], [0.0088, 0.0018], [0.0046, 0.0052], [0.0036, 0.0088], [0, 0.0088]], [0, 0, 0], C.tpuBlack, 24);
  // Folding joint.
  k.cyl('metal', 0.0034, 0.0034, 0.0072, [0, 0.0118, 0], 0xc62f3b, 18, [0, 0, Math.PI / 2]);
  k.cyl('metal', 0.0014, 0.0014, 0.0096, [0, 0.0118, 0], C.steel, 10, [0, 0, Math.PI / 2]);
  k.cyl('carbon', 0.002, 0.002, h - 0.022, [0, 0.0125 + (h - 0.022) / 2, 0], C.white, 14);
  k.lathe('plastic', [[0.002, 0], [0.0042, 0.0014], [0.0076, 0.0024], [0, 0.0024]], [0, h - 0.0112, 0], C.tpuBlack, 20);
  k.soft('plastic', [w, 0.0085, d], 0.0024, [0, h - 0.005, 0], 0x1d2023, undefined, 3);
  k.label('gps-top', w * 0.86, d * 0.86, [0, h - 0.00068, 0]);
  k.box('glow', [0.0022, 0.0009, 0.0003], [0.0052, h - 0.0052, d / 2 + 0.0001], 0x35d06a);
  k.box('glow', [0.0022, 0.0009, 0.0003], [0.0014, h - 0.0052, d / 2 + 0.0001], 0x2f7bff);
  k.lead('plastic', [[0, h - 0.0098, 0.0062], [0, h - 0.016, 0.0034], [0.0005, h * 0.5, 0.0029], [0, 0.016, 0.0034], [0, 0.0044, 0.0072]], 0.0011, C.rubber, 22);
  socket(k, 0, 0.0004, 0.0058, 0.0172, 0, 0x24272b);
  return done(k);
};

export const baroMesh = (b: BaroSpec): PartMesh => {
  const k = new Kit();
  const [w, h, d] = b.size;
  k.board('baro-dps368', w, d, 0.0008, [0, 0.0004, 0], 0.0011);
  chip(k, -0.0042, 0.0012, 0.0014, 0.0018, 0.0018, 0.0007);
  // Open-cell foam keeps propwash off the port.
  k.soft('plastic', [0.0076, h - 0.0013, 0.0072], 0.0011, [0.0009, 0.0012 + (h - 0.0013) / 2, -0.0018], 0xd9b64c, undefined, 2);
  for (const [x, z] of [[-0.0008, -0.0032], [0.0026, -0.0006], [0.0004, 0.0006], [0.0032, -0.0036], [-0.0014, -0.0008]] as const) k.cyl('plastic', 0.0004, 0.0004, 0.0002, [x, h + 0.00005, z], 0x8f7426, 7);
  return done(k);
};

export const flowMesh = (f: FlowSpec): PartMesh => {
  const k = new Kit();
  const [w, h, d] = f.size;
  k.board('flow-pmw3901', w, d, 0.001, [0, 0.0005, 0], 0.0016);
  const y = 0.0015;
  // Pinhole optics of the flow chip and the paired apertures of the range finder.
  k.box('plastic', [0.0062, 0.0021, 0.0062], [0, y + 0.00105, -0.0052], 0x16181a);
  k.cyl('plastic', 0.0021, 0.0026, h - y - 0.0021, [0, (h + y + 0.0021) / 2, -0.0052], 0x101113, 22);
  k.cyl('glass', 0.0014, 0.0014, 0.0003, [0, h - 0.0001, -0.0052], 0x7fb4ff, 18);
  k.box('plastic', [0.0049, 0.0012, 0.0026], [0, y + 0.0006, 0.0034], 0x0f1012);
  for (const x of [-0.0014, 0.0014]) k.cyl('glass', 0.0006, 0.0006, 0.0002, [x, y + 0.00126, 0.0034], 0xff6a5a, 12);
  chip(k, 0.0062, y, 0.0002, 0.0028, 0.0028);
  passives(k, -0.0074, y, -0.0012, 6, 0, 0.0014);
  k.box('glow', [0.0011, 0.0005, 0.0006], [0.0068, y + 0.00025, -0.0104], 0x35d06a);
  return done(k);
};

export const lidarMesh = (l: LidarSpec): PartMesh => {
  const k = new Kit();
  const R = l.size[0] / 2;
  const H = l.size[1];
  const glass0 = 0.0165;
  const glass1 = 0.0365;
  // Finned aluminium base.
  k.lathe('metal', [[0, 0], [R - 0.0012, 0], [R, 0.0012], [R, 0.0028], [R - 0.002, 0.0034], [R - 0.002, 0.0046], [R, 0.0052], [R, 0.0068], [R - 0.002, 0.0074], [R - 0.002, 0.0086], [R, 0.0092], [R, glass0 - 0.0008], [R - 0.001, glass0]], [0, 0, 0], 0x3b4147, 48);
  k.ring('plastic', R - 0.0004, 0.0007, [0, glass0 - 0.0002, 0], C.tpuOrange, [Math.PI / 2, 0, 0], 48);
  // Emitter drum: one lit row per elevation ring of the real scan pattern.
  k.cyl('plastic', 0.0172, 0.0172, glass1 - glass0, [0, (glass0 + glass1) / 2, 0], 0x0c0d0f, 32);
  const rows = l.elevationsDeg.length;
  for (let r = 0; r < rows; r++) {
    const y = glass0 + ((r + 0.7) / (rows + 0.4)) * (glass1 - glass0);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      k.box('glow', [0.0014, 0.0011, 0.0003], [Math.sin(a) * 0.0173, y, Math.cos(a) * 0.0173], 0x7a1414, [0, a, 0]);
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    k.cyl('metal', 0.0011, 0.0011, glass1 - glass0, [Math.sin(a) * 0.0212, (glass0 + glass1) / 2, Math.cos(a) * 0.0212], C.alu, 8);
  }
  k.lathe('glass', [[R - 0.0012, glass0], [R - 0.0008, (glass0 + glass1) / 2], [R - 0.0012, glass1]], [0, 0, 0], 0x8a2430, 48);
  k.lathe('metal', [[R - 0.0012, glass1], [R, glass1 + 0.0008], [R, H - 0.003], [R - 0.003, H], [0, H]], [0, 0, 0], 0x4a5158, 48);
  k.sticker('lidar-top', R - 0.0032, [0, H + 0.00006, 0]);
  k.box('plastic', [0.024, 0.0066, 0.0026], [0, 0.0044, R - 0.0004], 0x15171a);
  k.group([0, 0.0122, -R - 0.0001], [0, Math.PI, 0], () => k.label('lidar-side', 0.0172, 0.0043, [0, 0.0004, 0], [0, 0, 0]));
  return done(k);
};

export const sonarMesh = (s: SonarSpec, frame: FrameSpec): PartMesh => {
  const k = new Kit();
  const h = s.size[1];
  k.board('sonar-hub', 0.014, 0.018, 0.0008, [0, 0.0006, 0.006], 0.0012);
  chip(k, 0, 0.0014, 0.0034, 0.0036, 0.0036);
  sonarHeads(frame).forEach(([x, y, z], i) => {
    // Heads look forward, right, back and left.
    k.group([x, y, z], [0, Math.PI - (i * Math.PI) / 2, 0], () => {
      k.group([0, h / 2, -0.0008], [Math.PI / 2, 0, 0], () => k.board('sonar-face', 0.021, h, 0.0012, [0, 0, 0], 0.001));
      for (const [sx, tone] of [[-1, 0xc2c8cd], [1, 0xaab1b7]] as const) {
        k.cyl('metal', 0.0047, 0.0047, 0.0072, [sx * 0.0052, h * 0.54, 0.0038], tone, 24, [Math.PI / 2, 0, 0]);
        k.cyl('plastic', 0.0041, 0.0041, 0.0002, [sx * 0.0052, h * 0.54, 0.00752], 0x34383c, 24, [Math.PI / 2, 0, 0]);
        k.ring('metal', 0.0024, 0.00022, [sx * 0.0052, h * 0.54, 0.0076], C.alu, [0, 0, 0], 18);
      }
      k.box('metal', [0.0032, 0.0011, 0.0011], [0, h * 0.16, 0.001], C.alu);
      k.soft('plastic', [0.0132, 0.0026, 0.0092], 0.0008, [0, 0.0006, -0.0046], C.tpuOrange);
    });
    const l = Math.hypot(x, z);
    const ux = x / l;
    const uz = z / l;
    k.lead('plastic', [[ux * 0.006, 0.0022, 0.006 + uz * 0.006], [ux * l * 0.4 + uz * 0.004, 0.0052, uz * l * 0.4 - ux * 0.004], [ux * l * 0.75, 0.0042, uz * l * 0.75], [x - ux * 0.003, 0.0036, z - uz * 0.003]], 0.0009, C.rubber, 14);
  });
  return done(k);
};

export const cameraMesh = (c: CameraSpec): PartMesh => {
  const k = new Kit();
  const [w, h, d] = c.size;
  if (c.gimbal) return gimbalMesh();
  const mid = h / 2;
  const front = -d / 2;
  if (c.analog) {
    // Micro camera: moulded cube, long M12 lens, green sensor board at the back.
    k.soft('plastic', [w, h, 0.0088], 0.0016, [0, mid, front + 0.0118], 0x1a1c1f, undefined, 2);
    k.cyl('plastic', 0.0074, 0.0084, 0.0022, [0, mid, front + 0.0064], 0x232629, 28, [-Math.PI / 2, 0, 0]);
    lens(k, 0.0065, mid, front, 0.0066, 0x34383d);
    k.box('plastic', [w * 0.9, h * 0.9, 0.0011], [0, mid, d / 2 - 0.0042], 0x1f6a43);
    socket(k, 0, mid - 0.0014, d / 2 - 0.0018, 0.0094, 0, C.paper);
    for (const x of [-1, 1]) {
      k.cyl('metal', 0.0016, 0.0016, 0.0012, [x * (w / 2 + 0.0005), mid, front + 0.0118], C.steel, 12, [0, 0, Math.PI / 2]);
      k.soft('plastic', [0.0014, h * 0.92, 0.0062], 0.0005, [x * (w / 2 + 0.0004), mid * 0.92, front + 0.0118], C.tpuOrange);
    }
    return done(k);
  }
  // Digital camera: machined housing with cooling fins and a wide front element.
  k.soft('metal', [w * 0.94, h * 0.94, 0.0158], 0.0016, [0, mid, front + 0.0142], 0x2c3136, undefined, 2);
  for (let i = 0; i < 5; i++) {
    for (const s of [-1, 1]) k.box('metal', [0.0009, h * 0.78, 0.0013], [s * w * 0.482, mid, front + 0.0092 + i * 0.0026], 0x3a4046);
    k.box('metal', [w * 0.72, 0.0008, 0.0013], [0, h * 0.975, front + 0.0092 + i * 0.0026], 0x3a4046);
  }
  k.cyl('metal', 0.0102, 0.0108, 0.0032, [0, mid, front + 0.0052], 0x24282c, 34, [-Math.PI / 2, 0, 0]);
  lens(k, 0.0094, mid, front, 0.0052, 0xc62f3b);
  k.box('plastic', [w * 0.86, h * 0.86, 0.002], [0, mid, d / 2 - 0.0042], 0x15171a);
  k.box('metal', [0.0148, 0.0036, 0.0034], [0, mid - 0.0012, d / 2 - 0.0018], C.alu);
  k.box('glow', [0.0014, 0.0014, 0.0002], [w * 0.36, h * 0.84, front + 0.0062], 0xff4030);
  return done(k);
};

/** The head keeps its horizon: the yoke follows roll, the ball follows roll and pitch. Both turn about the lens centre. */
const gimbalMesh = (): PartMesh => {
  const k = new Kit();
  const y = 0.022;
  const z = -0.012;
  k.soft('metal', [0.036, 0.0052, 0.03], 0.0016, [0, 0.0056, 0.006], 0x2c3136, undefined, 2);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.ball('plastic', 0.0024, [sx * 0.0148, 0.0018, 0.006 + sz * 0.0118], 0xc62f3b, 12);
  k.soft('plastic', [0.0255, 0.0108, 0.0142], 0.0018, [0, 0.0132, 0.0132], 0x1a1c1f, undefined, 2);
  k.cyl('metal', 0.0082, 0.0082, 0.0088, [0, y, 0.0112], 0x3a4046, 28, [Math.PI / 2, 0, 0]);
  k.ring('metal', 0.0076, 0.0005, [0, y, 0.0068], C.tpuOrange, [0, 0, 0], 28);
  socket(k, 0, 0.0046, 0.0194, 0.0152, 0, 0x24272b);
  const yoke = new Kit();
  yoke.cyl('metal', 0.0066, 0.0066, 0.0026, [0, 0, 0.0174], 0x50575e, 24, [Math.PI / 2, 0, 0]);
  yoke.soft('metal', [0.0235, 0.0068, 0.0034], 0.0012, [0.0098, 0, 0.0178], 0x50575e);
  yoke.soft('metal', [0.0032, 0.0068, 0.0215], 0.0012, [0.0203, 0, 0.0084], 0x50575e);
  yoke.cyl('metal', 0.0062, 0.0062, 0.0044, [0.0196, 0, 0], 0x3a4046, 24, [0, 0, Math.PI / 2]);
  yoke.ring('metal', 0.0057, 0.0004, [0.0219, 0, 0], C.tpuOrange, [0, Math.PI / 2, 0], 24);
  const head = new Kit();
  head.ball('plastic', 0.0162, [0, 0, 0], 0x1d2023, 30);
  head.cyl('metal', 0.0112, 0.0122, 0.0046, [0, 0, -0.0138], 0x2c3136, 32, [-Math.PI / 2, 0, 0]);
  lens(head, 0.0098, 0, -0.0168, 0.0048, C.alu);
  head.cyl('glass', 0.0022, 0.0022, 0.0004, [0.0092, 0.0078, -0.0118], 0xff4a4a, 14, [-Math.PI / 2 + 0.6, 0.4, 0]);
  return done(k, [{ name: 'yoke', pivot: [0, y, z], pieces: yoke.finish() }, { name: 'head', pivot: [0, y, z], pieces: head.finish() }]);
};

export const vtxMesh = (t: VtxSpec): PartMesh => {
  const k = new Kit();
  const [w, h, d] = t.size;
  k.board('vtx-1w', w, d, 0.0011, [0, 0.0004, 0], 0.0022);
  const y = 0.0015;
  // Milled heat spreader over the output stage.
  k.soft('metal', [0.0232, 0.0018, 0.0186], 0.0006, [0, y + 0.0009, 0.0002], 0x23507e);
  for (let i = 0; i < 6; i++) k.box('metal', [0.0232, h - y - 0.0019, 0.0011], [0, (h + y + 0.0017) / 2, -0.0078 + i * 0.0019], 0x23507e);
  k.label('vtx-plate', 0.0168, 0.0066, [0, y + 0.00188, 0.0058]);
  k.cyl('metal', 0.0021, 0.0021, 0.0046, [0, 0.0032, d / 2 - 0.0016], C.gold, 16, [Math.PI / 2, 0, 0]);
  k.box('metal', [0.0056, 0.0036, 0.0018], [0, 0.0031, d / 2 - 0.0042], C.gold);
  t.powerLevelsMw.forEach((_, i) => k.box('glow', [0.0011, 0.0006, 0.0008], [-0.0112 + i * 0.0019, y + 0.0003, 0.0122], i < 2 ? 0x35d06a : i === 2 ? 0xffa726 : 0xff4030));
  return done(k);
};

export const antennaMesh = (a: AntennaSpec): PartMesh => {
  const k = new Kit();
  const h = a.size[1];
  // SMA nut and ferrule.
  k.cyl('metal', 0.0042, 0.0042, 0.0062, [0, 0.0033, 0], C.gold, 6);
  k.cyl('metal', 0.0034, 0.0037, 0.0024, [0, 0.0076, 0], C.gold, 18);
  if (a.style === 'stubby') {
    k.lathe('plastic', [[0, 0.0082], [0.0041, 0.0084], [0.0042, 0.0108], [0.0036, 0.0126], [0.0034, h - 0.0034], [0.0022, h], [0, h]], [0, 0, 0], C.rubber, 24);
    k.ring('plastic', 0.0038, 0.0006, [0, 0.0117, 0], 0xc62f3b, [Math.PI / 2, 0, 0], 24);
    return done(k);
  }
  k.cyl('metal', 0.0016, 0.0016, 0.044, [0, 0.0305, 0], 0x8a6a3a, 12);
  k.cyl('plastic', 0.0021, 0.0021, 0.012, [0, 0.0142, 0], C.rubber, 12);
  // Pagoda: three etched discs, the top one rotated copper arcs, joined by phasing stubs.
  const R = a.size[0] / 2;
  const discs = [[0.0508, R], [0.0565, R], [0.0628, R * 0.82]] as const;
  discs.forEach(([y, r], i) => {
    k.cyl('plastic', r, r, 0.001, [0, y, 0], 0x15803f, 36);
    for (const side of [-1, 1]) {
      for (let j = 0; j < 3; j++) {
        const rot = (j / 3) * Math.PI * 2 + i * 0.5;
        for (let q = 0; q < 5; q++) {
          const t = rot + q * 0.22;
          k.box('metal', [r * 0.24, 0.00012, 0.0011], [Math.sin(t) * r * 0.84, y + side * 0.00056, Math.cos(t) * r * 0.84], C.copper, [0, t, 0]);
        }
        k.box('metal', [0.001, 0.00012, r * 0.8], [Math.sin(rot) * r * 0.42, y + side * 0.00056, Math.cos(rot) * r * 0.42], C.copper, [0, rot, 0]);
      }
    }
  });
  for (let j = 0; j < 3; j++) {
    const t = (j / 3) * Math.PI * 2;
    k.cyl('metal', 0.0005, 0.0005, 0.0058, [Math.sin(t) * R * 0.62, 0.0537, Math.cos(t) * R * 0.62], C.tin, 8);
  }
  k.ball('metal', 0.0012, [0, h - 0.0006, 0], C.tin, 10);
  return done(k);
};

export const cargoMesh = (c: CargoSpec): PartMesh => {
  const k = new Kit();
  const [w, h, d] = c.size;
  const module = 0.013;
  k.soft('plastic', [0.046, 0.0078, 0.05], 0.0022, [0, 0.0039, 0], 0x23272b, undefined, 2);
  for (const z of [-0.0125, 0.0125]) {
    // Pot magnets: steel shell, copper coil, centre pole.
    k.lathe('metal', [[0.0106, 0.0078], [0.0106, module], [0.0092, module], [0.0092, 0.0092], [0.0044, 0.0092], [0.0044, module], [0, module]], [0, 0, z], 0x9aa2a9, 32);
    for (let i = 0; i < 5; i++) k.ring('metal', 0.005 + i * 0.0009, 0.0005, [0, module - 0.0007, z], i % 2 ? 0xb9622c : 0xd98548, [Math.PI / 2, 0, 0], 24);
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.screw([x * 0.0195, 0.0077, z * 0.0215], 0.0018, 0.0011);
  k.box('glow', [0.0016, 0.0003, 0.0016], [0.0185, 0.0079, 0], 0xffa726);
  socket(k, 0, 0.0044, 0.0238, 0.0156, 0, 0x24272b);
  const p = new Kit();
  const ph = h - module;
  p.box('metal', [0.034, 0.0008, 0.052], [0, -ph / 2 - 0.0001, 0], 0xa9b0b6);
  p.label('parcel-top', w, d, [0, ph / 2, 0]);
  p.label('parcel-top', w, d, [0, -ph / 2, 0], [Math.PI / 2, 0, 0]);
  p.label('parcel-side', d, ph, [w / 2, 0, 0], [0, Math.PI / 2, Math.PI]);
  p.label('parcel-side', d, ph, [-w / 2, 0, 0], [0, -Math.PI / 2, Math.PI]);
  p.label('parcel-end', w, ph, [0, 0, d / 2], [0, 0, Math.PI]);
  p.label('parcel-end', w, ph, [0, 0, -d / 2], [0, Math.PI, Math.PI]);
  return done(k, [{ name: 'parcel', pivot: [0, module + ph / 2, 0], pieces: p.finish() }]);
};

export const ledMesh = (l: LedSpec): PartMesh => {
  const k = new Kit();
  const [w, , d] = l.size;
  k.board('led-rgb', w, d, 0.0007, [0, 0.0002, 0], 0.0012);
  for (let i = 0; i < l.leds; i++) {
    const x = -0.0112 + i * 0.0049;
    k.box('plastic', [0.0036, 0.0013, 0.0036], [x, 0.00155, 0], 0xf0eee8);
    k.cyl('led', 0.0014, 0.0014, 0.0004, [x, 0.0022, 0], C.white, 16);
    k.box('plastic', [0.0006, 0.0004, 0.0011], [x + 0.00245, 0.0011, 0.0026], 0xb59468);
  }
  return done(k);
};

export const buzzerMesh = (b: BuzzerSpec): PartMesh => {
  const k = new Kit();
  const h = b.size[1];
  const r = b.size[0] / 2;
  k.lathe('plastic', [[0, 0.0008], [r, 0.0008], [r, h - 0.0005], [r - 0.0005, h], [0.0012, h], [0.0011, h - 0.001], [0, h - 0.001]], [0, 0, 0], 0x141518, 30);
  k.sticker('buzzer-top', r * 0.84, [0, h + 0.00005, 0]);
  for (const x of [-0.002, 0.002]) k.cyl('metal', 0.0004, 0.0004, 0.0012, [x, 0.0005, 0.0036], C.tin, 8);
  return done(k);
};
