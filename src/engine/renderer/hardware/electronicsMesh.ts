import type { BatterySpec, FcSpec, PdbSpec, RxSpec } from '../../catalog/types.ts';
import { plugFace } from '../../catalog/electronics.ts';
import { Kit, circle, polygon } from '../kit.ts';
import type { PartMesh } from './partMesh.ts';
import { C } from './partMesh.ts';

const stackHoles = (r: number): ReturnType<typeof circle>[] => [-1, 1].flatMap((x) => [-1, 1].map((z) => circle(r, x * 0.01525, z * 0.01525)));

/** Leaded or leadless package: tinned legs under a moulded body. */
export const chip = (k: Kit, x: number, y: number, z: number, w: number, d: number, h = 0.0009, color: number = C.chip): void => {
  k.box('metal', [w * 1.12, 0.00024, d * 0.88], [x, y + 0.00012, z], C.tin);
  k.box('metal', [w * 0.88, 0.00024, d * 1.12], [x, y + 0.00012, z], C.tin);
  k.box('plastic', [w, h, d], [x, y + h / 2 + 0.00012, z], color);
};

/** Row of ceramic capacitors and resistors with tinned ends. */
export const passives = (k: Kit, x: number, y: number, z: number, count: number, dx: number, dz: number): void => {
  for (let i = 0; i < count; i++) {
    const px = x + dx * i;
    const pz = z + dz * i;
    const along = dx === 0;
    k.box('metal', along ? [0.0011, 0.0005, 0.0006] : [0.0006, 0.0005, 0.0011], [px, y + 0.00025, pz], C.tin);
    k.box('plastic', along ? [0.0006, 0.00052, 0.00062] : [0.00062, 0.00052, 0.0006], [px, y + 0.00026, pz], i % 3 === 0 ? 0x1c1d1f : 0xa98a68);
  }
};

/** Cable socket (JST-SH/GH) opening away from the board centre. */
export const socket = (k: Kit, x: number, y: number, z: number, w: number, yaw = 0, color: number = C.paper): void => {
  k.group([x, y, z], [0, yaw, 0], () => {
    k.box('plastic', [w, 0.0029, 0.0036], [0, 0.00145, 0], color);
    k.box('plastic', [w * 0.84, 0.0018, 0.0002], [0, 0.0016, 0.00181], 0x2a2b2d);
    k.box('metal', [w * 0.94, 0.0003, 0.0012], [0, 0.00015, -0.0022], C.tin);
  });
};

/** USB-C receptacle opening towards local +z. */
const usb = (k: Kit, x: number, y: number, z: number, yaw: number): void => {
  k.group([x, y, z], [0, yaw, 0], () => {
    k.soft('metal', [0.0089, 0.0031, 0.0072], 0.0014, [0, 0.00155, 0], C.alu, undefined, 2);
    k.box('plastic', [0.0066, 0.0014, 0.0002], [0, 0.00155, 0.00362], 0x0d0e10);
  });
};

const statusLed = (k: Kit, x: number, y: number, z: number, color: number): void => void k.box('glow', [0.0011, 0.0005, 0.0006], [x, y + 0.00025, z], color);

export const fcMesh = (f: FcSpec): PartMesh => {
  const k = new Kit();
  const [w, , d] = f.size;
  const low = 0.0004;
  const y = 0.0018;
  k.board(f.id as 'fc-f405', w, d, y - low, [0, low, 0], 0.0035, stackHoles(0.002));
  const soft = f.model === 'F405' ? 0x2b2f33 : f.model === 'F722' ? 0x2f6fb5 : 0x8a4bb0;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      k.lathe('plastic', [[0.0016, -0.0011], [0.0029, -0.0011], [0.0023, 0.0007], [0.0029, 0.0025], [0.0016, 0.0025]], [sx * 0.01525, low, sz * 0.01525], soft, 14);
    }
  }
  if (f.model === 'F405') {
    // Budget layout: the processor sits diagonally, one IMU, the USB port takes the free left edge.
    k.group([0.0008, y, 0.0006], [0, Math.PI / 4, 0], () => {
      chip(k, 0, 0, 0, 0.01, 0.01, 0.0013);
      k.label('chip-F405', 0.0096, 0.0096, [0, 0.00146, 0]);
    });
    chip(k, 0.0088, y, -0.0068, 0.003, 0.003, 0.0009);
    chip(k, -0.0062, y, -0.0092, 0.005, 0.0038, 0.001);
    k.soft('metal', [0.0032, 0.0008, 0.0025], 0.0002, [0.0085, y + 0.0004, 0.0078], C.alu);
    usb(k, -0.0136, y, 0, -Math.PI / 2);
    socket(k, 0.0005, y, -0.0112, 0.009, Math.PI);
    k.box('metal', [0.0032, 0.0014, 0.0026], [-0.0066, y + 0.0007, 0.0098], C.alu);
    k.cyl('plastic', 0.0008, 0.0008, 0.0008, [-0.0066, y + 0.0017, 0.0098], 0x2a2b2d, 10);
    passives(k, -0.0092, y, -0.0056, 6, 0.0013, 0);
    passives(k, 0.0104, y, -0.002, 6, 0, 0.0013);
    passives(k, -0.002, y, 0.0098, 6, 0.0013, 0);
    statusLed(k, 0.0022, y, 0.0118, 0x2f7bff);
    statusLed(k, 0.0045, y, 0.0118, 0xff4030);
  } else if (f.model === 'F722') {
    k.group([-0.0032, y, 0.0024], [0, 0, 0], () => {
      chip(k, 0, 0, 0, 0.01, 0.01, 0.0013);
      k.label('chip-F722', 0.0096, 0.0096, [0, 0.00146, 0]);
    });
    // Two gyros side by side, the OSD generator and a barometer under its vented can.
    for (const x of [0.0058, 0.0098]) chip(k, x, y, -0.0072, 0.003, 0.003, 0.0009);
    chip(k, 0.0072, y, 0.0036, 0.0044, 0.0097, 0.0011);
    chip(k, -0.0078, y, -0.0068, 0.005, 0.0038, 0.001);
    k.box('metal', [0.0022, 0.001, 0.0026], [-0.0008, y + 0.0005, -0.0078], C.alu);
    k.cyl('plastic', 0.0003, 0.0003, 0.0001, [-0.0003, y + 0.00102, -0.0084], 0x0b0c0d, 8);
    usb(k, -0.0142, low - 0.0031, 0, -Math.PI / 2);
    socket(k, 0.0004, y, -0.0113, 0.0105, Math.PI);
    socket(k, -0.0072, y, 0.0112, 0.0062);
    passives(k, 0.0018, y, 0.01, 6, 0.0013, 0);
    passives(k, 0.0034, y, -0.0044, 6, 0.0013, 0);
    passives(k, -0.0104, y, -0.0024, 7, 0, 0.0013);
    k.box('metal', [0.003, 0.0011, 0.003], [0.0112, y + 0.00055, 0.0104], 0x777d84);
    statusLed(k, 0.002, y, 0.0118, 0x2f7bff);
    statusLed(k, 0.0042, y, 0.0118, 0x35d06a);
  } else {
    // The H743 runs hot enough for a heat spreader. Its gyros sit on a cut-out island under a shield.
    k.group([-0.0036, y, 0.0018], [0, 0, 0], () => {
      chip(k, 0, 0, 0, 0.014, 0.014, 0.0014);
      k.box('metal', [0.0104, 0.0006, 0.0104], [0, 0.0018, 0], 0x565d65);
      k.label('chip-H743', 0.0098, 0.0098, [0, 0.00212, 0]);
    });
    k.soft('metal', [0.0084, 0.0022, 0.0066], 0.0004, [0.0082, y + 0.0011, -0.0062], C.alu);
    k.box('metal', [0.0064, 0.0001, 0.0046], [0.0082, y + 0.00224, -0.0062], 0x8d959c);
    k.box('metal', [0.0105, 0.0016, 0.0112], [0.0082, y + 0.0008, 0.0056], 0xaab1b8);
    k.box('plastic', [0.0092, 0.0008, 0.0006], [0.0082, y + 0.0008, 0.0114], 0x121315);
    for (const x of [-0.0098, -0.0066]) {
      k.box('metal', [0.0022, 0.001, 0.0026], [x, y + 0.0005, -0.0084], C.alu);
      k.cyl('plastic', 0.0003, 0.0003, 0.0001, [x + 0.0005, y + 0.00102, -0.009], 0x0b0c0d, 8);
    }
    usb(k, -0.0142, low - 0.0031, 0, -Math.PI / 2);
    socket(k, -0.0002, y, -0.0113, 0.0118, Math.PI, 0x24272b);
    socket(k, -0.0042, y, 0.0114, 0.0082, 0, 0x24272b);
    passives(k, 0.0046, y, -0.0014, 7, 0.0013, 0);
    passives(k, -0.0122, y, -0.0046, 8, 0, 0.0013);
    statusLed(k, 0.0022, y, 0.0122, 0x2f7bff);
    statusLed(k, 0.004, y, 0.0122, 0x35d06a);
    statusLed(k, 0.0058, y, 0.0122, 0xffa726);
  }
  return { body: k.finish(), moving: [] };
};

export const pdbMesh = (p: PdbSpec): PartMesh => {
  const k = new Kit();
  const [w, , d] = p.size;
  const y = 0.0018;
  k.board('pdb-filtered', w, d, 0.0014, [0, 0.0004, 0], 0.003, stackHoles(0.0019));
  // Two buck converters: a moulded inductor each, 12 V larger than 5 V.
  for (const [x, z, s] of [[-0.0062, -0.0052, 0.0066], [0.0066, -0.0052, 0.0056]] as const) {
    k.soft('plastic', [s, 0.0024, s], 0.0005, [x, y + 0.0012, z], 0x4b5057);
    k.box('metal', [s * 1.14, 0.0004, s * 0.5], [x, y + 0.0002, z], C.tin);
    chip(k, x * 0.98, y, z + 0.0064, 0.0034, 0.0028);
  }
  // Current shunt: four-terminal metal strip across the battery input.
  k.box('metal', [0.0112, 0.0009, 0.0044], [0, y + 0.00045, 0.0098], C.copper);
  k.box('plastic', [0.0062, 0.0012, 0.0046], [0, y + 0.0007, 0.0098], 0x1a1b1d);
  chip(k, 0.0092, y, 0.0088, 0.0024, 0.0016, 0.0008);
  for (const x of [-0.0112, -0.0092]) for (const z of [0.0072, 0.0098]) k.box('plastic', [0.0016, 0.0013, 0.0021], [x, y + 0.00065, z], 0xb59468);
  passives(k, -0.0042, y, 0.0054, 7, 0.0013, 0);
  statusLed(k, -0.0118, y, -0.0118, 0x35d06a);
  statusLed(k, 0.0118, y, -0.0118, 0xffa726);
  return { body: k.finish(), moving: [] };
};

export const rxMesh = (r: RxSpec): PartMesh => {
  const k = new Kit();
  const [w, , d] = r.size;
  const y = 0.0012;
  if (r.link === 'ELRS') {
    k.board('rx-elrs-24', w, d, 0.0008, [0, 0.0004, 0], 0.0008);
    k.soft('metal', [0.0084, 0.0015, 0.0078], 0.0002, [0, y + 0.00075, -0.0012], C.alu);
    // Ceramic tower antenna on the tail.
    k.box('plastic', [0.0052, 0.0017, 0.0021], [0, y + 0.00085, 0.0068], 0xd8d4c8);
    k.box('metal', [0.0056, 0.0004, 0.0009], [0, y + 0.0002, 0.0068], C.gold);
    statusLed(k, 0.0038, y, 0.0042, 0x35d06a);
    k.cyl('plastic', 0.0007, 0.0007, 0.0006, [-0.0036, y + 0.0003, 0.0042], 0x2a2b2d, 8);
    return { body: k.finish(), moving: [] };
  }
  k.board('rx-crossfire-915', w, d, 0.0009, [0, 0.0004, 0], 0.0009);
  k.soft('metal', [0.0108, 0.0022, 0.0112], 0.0003, [0, y + 0.0011, -0.0014], 0xa8afb6);
  k.cyl('metal', 0.0014, 0.0014, 0.0011, [0, y + 0.00055, 0.0086], C.gold, 14);
  statusLed(k, 0.0046, y, 0.0072, 0x35d06a);
  // 915 MHz needs length: a coax pigtail ends in a T dipole behind the airframe.
  k.lead('plastic', [[0, y + 0.0015, 0.0086], [0, y + 0.003, 0.014], [-0.0045, y + 0.0062, 0.022], [-0.009, y + 0.0072, 0.0335]], 0.0007, C.rubber, 16);
  k.soft('plastic', [0.0058, 0.0038, 0.0074], 0.0008, [-0.009, y + 0.0072, 0.0352], 0x2b63b8);
  k.cyl('plastic', 0.0009, 0.0009, 0.046, [-0.009, y + 0.0072, 0.0374], C.rubber, 8, [0, 0, Math.PI / 2]);
  for (const s of [-1, 1]) k.ball('plastic', 0.0013, [-0.009 + s * 0.023, y + 0.0072, 0.0374], 0x2b63b8, 10);
  return { body: k.finish(), moving: [] };
};

/** Mated XT60 pair whose rear face is where the airframe leads start. */
const plug = (k: Kit, x: number, y: number, z: number, pack: number): void => {
  const outline = polygon([[-0.0079, -0.004], [0.0079, -0.004], [0.0079, 0.0021], [0.0058, 0.0041], [-0.0058, 0.0041], [-0.0079, 0.0021]], 0.0008);
  for (const [at, scale, color] of [[-0.0078, 1, C.xt60], [-0.0144, 0.93, 0xe0a512]] as const) {
    k.group([x, y, z + at], [-Math.PI / 2, 0, 0], () => k.plate('plastic', outline.clone(), [], at === -0.0078 ? 0.0078 : 0.0066, [0, -0.0078 + (at === -0.0078 ? 0 : 0.0012), 0], color, 0.0004), [scale, 1, scale]);
  }
  for (const [s, color] of [[-1, 0xc4231c], [1, 0x1a1c1f]] as const) {
    k.lead('plastic', [[x + s * 0.0036, y, pack - 0.004], [x + s * 0.0036, y, z - 0.012]], 0.0019, color, 4);
    k.cyl('metal', 0.0019, 0.0019, 0.0012, [x + s * 0.0036, y, z + 0.0003], C.gold, 12, [Math.PI / 2, 0, 0]);
  }
};

const RAINBOW = [0x1a1c1f, 0xc4231c, 0xe0d9cc, 0xe3b723, 0x2f74c0, 0x2f9b57, 0xd8762b];

export const batteryMesh = (b: BatterySpec): PartMesh => {
  const k = new Kit();
  const [w, h, d] = b.size;
  const end = d / 2;
  const top = h;
  const [px, py, pz] = plugFace(b.size);
  if (b.chemistry === 'LiIon') {
    // Three by two 21700 cells in line, spot-welded nickel strips, paper sleeve around the middle.
    const r = 0.0105;
    for (const row of [-1, 1]) {
      for (const col of [-1, 0, 1]) {
        const at = [col * 0.0213, r + 0.0007, row * 0.0358] as const;
        k.cyl('plastic', r, r, 0.0695, [...at], b.labelColor, 26, [Math.PI / 2, 0, 0]);
        k.cyl('metal', r * 0.93, r * 0.93, 0.0708, [...at], C.tin, 22, [Math.PI / 2, 0, 0]);
        k.ring('plastic', r * 0.72, 0.0012, [at[0], at[1], at[2] + 0.0352], 0xf2f0ea, [0, 0, 0], 18);
      }
      k.box('metal', [0.052, 0.0072, 0.0003], [0, r + 0.0007, row * 0.0716], C.alu);
      for (const x of [-0.0225, -0.0195, -0.0015, 0.0015, 0.0195, 0.0225]) k.cyl('metal', 0.0006, 0.0006, 0.0002, [x, r + 0.0007, row * 0.0718], 0x7d858c, 8, [Math.PI / 2, 0, 0]);
    }
    k.soft('plastic', [w - 0.0004, h - 0.0004, 0.092], 0.0095, [0, h / 2, 0], 0x23272b, undefined, 3);
  } else {
    k.soft('plastic', [w, h - 0.0003, d], 0.0032, [0, h / 2, 0], 0x1b1d20, undefined, 3);
    // The folded pouch edges show at the nose of the pack, one per cell.
    for (let i = 0; i < b.cells; i++) k.box('metal', [w * 0.78, (h / b.cells) * 0.6, 0.0008], [0, ((i + 0.5) * (h - 0.004)) / b.cells + 0.002, -end], 0xaab0b6);
  }
  const L = d * 0.94;
  const long = b.chemistry === 'LiIon' ? 0.09 : L;
  k.label(`pack-top:${b.id}`, long, (long / L) * w * 0.86, [0, top + 0.00006, 0], [-Math.PI / 2, 0, Math.PI / 2]);
  if (b.chemistry !== 'LiIon') {
    k.label(`pack-side:${b.id}`, L, h * 0.84, [w / 2 + 0.00006, h / 2, 0], [0, Math.PI / 2, 0]);
    k.label(`pack-side:${b.id}`, L, h * 0.84, [-w / 2 - 0.00006, h / 2, 0], [0, -Math.PI / 2, 0]);
  }
  // Velcro straps, two on the long packs.
  for (const z of d > 0.12 ? [-0.034, 0.034] : [0]) {
    const s = 0.0145;
    k.box('plastic', [w + 0.0024, 0.0011, s], [0, top + 0.0005, z], C.rubber);
    for (const x of [-1, 1]) k.box('plastic', [0.0011, h + 0.0036, s], [x * (w / 2 + 0.0007), h / 2 - 0.0013, z], C.rubber);
    k.label('strap', s * 0.98, w * 0.94, [0, top + 0.00112, z], [-Math.PI / 2, 0, -Math.PI / 2]);
    k.box('metal', [0.0013, 0.0052, s + 0.003], [w / 2 + 0.0015, h * 0.72, z], C.dark);
  }
  plug(k, px, py, pz, end);
  // Balance lead folded back along the side.
  const bx = -w / 2 - 0.0018;
  for (let i = 0; i <= b.cells; i++) {
    const o = (i - b.cells / 2) * 0.0011;
    k.lead('plastic', [[-w * 0.3, py + o, end - 0.002], [-w * 0.3 - 0.002, py + o, end + 0.0045], [bx - 0.0012, h * 0.4 + o, end + 0.0015], [bx, h * 0.36 + o, end - 0.0155]], 0.00048, RAINBOW[i % RAINBOW.length]!, 9);
  }
  k.box('plastic', [0.0042, 0.0026 + b.cells * 0.0012, 0.0092], [bx - 0.0005, h * 0.36, end - 0.0202], C.paper);
  return { body: k.finish(), moving: [] };
};
