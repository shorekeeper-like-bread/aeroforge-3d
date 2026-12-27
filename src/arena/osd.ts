import { DEG } from '../engine/math/index.ts';
import type { DroneModel } from '../engine/physics/droneModel.ts';
import type { Rect } from '../engine/renderer/arenaScene.ts';
import { TEL } from '../engine/sim/telemetry.ts';
import { findPart } from '../engine/workbench/build.ts';

const LOW_CELL = 3.5;
const EMPTY_CELL = 3.3;
/** No picture at all below this link quality. */
const NO_VIDEO = 0.02;
const BLINK_MS = 500;

/** What of the equipment decides about the display. */
interface Equipment {
  readonly camera: boolean;
  readonly osd: boolean;
  readonly gps: boolean;
  readonly baro: boolean;
  readonly cells: number;
}

/** The text that the flight controller writes over the camera picture, in the manner of Betaflight. */
export class Osd {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly watch: ResizeObserver;
  private fit: Equipment = { camera: false, osd: false, gps: false, baro: false, cells: 1 };
  private w = 0;
  private h = 0;
  private size = 14;
  private blank = true;
  private home = { x: 0, z: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.watch = new ResizeObserver(([e]) => {
      this.w = e!.contentRect.width;
      this.h = e!.contentRect.height;
      const k = Math.min(window.devicePixelRatio, 2);
      canvas.width = Math.max(1, Math.round(this.w * k));
      canvas.height = Math.max(1, Math.round(this.h * k));
      this.ctx.setTransform(k, 0, 0, k, 0, 0);
      this.blank = true;
    });
    this.watch.observe(canvas);
  }

  dispose(): void {
    this.watch.disconnect();
  }

  setDrone(m: DroneModel): void {
    const { build } = m;
    this.fit = {
      camera: findPart(build, 'camera') !== undefined,
      osd: m.fc?.hasOsd ?? false,
      gps: m.circuit.devices.gps?.ok ?? false,
      baro: (m.fc?.hasBaro ?? false) || (m.circuit.devices.baro?.ok ?? false),
      cells: m.battery?.cells ?? 1,
    };
  }

  setHome(x: number, z: number): void {
    this.home = { x, z };
  }

  private text(s: string, x: number, y: number, align: CanvasTextAlign = 'left'): void {
    const { ctx } = this;
    ctx.textAlign = align;
    ctx.strokeText(s, x, y);
    ctx.fillText(s, x, y);
  }

  /** `rec` is the moment that the picture shows, `flown` seconds after arming; null clears the canvas. */
  draw(rec: Float32Array | null, r: Rect, flown: number): void {
    const { ctx, w, h } = this;
    if (rec === null) {
      if (!this.blank) ctx.clearRect(0, 0, w, h);
      this.blank = true;
      return;
    }
    this.blank = false;
    ctx.clearRect(0, 0, w, h);
    const [x0, y0, W, H] = [r.x * w, r.y * h, r.w * w, r.h * h];
    this.size = Math.round(Math.min(24, Math.max(11, Math.min(W / 34, H / 22))));
    ctx.font = `500 ${this.size}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgb(0 0 0 / 0.85)';
    ctx.fillStyle = '#f4f6f6';
    ctx.lineWidth = Math.max(2.5, this.size / 5);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, W, H);
    ctx.clip();
    const cx = x0 + W / 2;
    const cy = y0 + H / 2;
    const { fit } = this;
    const booted = rec[TEL.phase] === 2;
    if (!fit.camera) this.text('NO CAMERA', cx, cy, 'center');
    else if (rec[TEL.video]! < NO_VIDEO) this.text('NO SIGNAL', cx, cy, 'center');
    else if (fit.osd && booted) this.instruments(rec, x0, y0, W, H, rec[TEL.armed] === 1 ? flown : 0);
    ctx.restore();
  }

  private instruments(rec: Float32Array, x0: number, y0: number, W: number, H: number, flown: number): void {
    const { ctx, fit, size } = this;
    const margin = Math.max(size, Math.min(W, H) * 0.06);
    const row = size * 1.45;
    const [left, right, top, bottom] = [x0 + margin, x0 + W - margin, y0 + margin, y0 + H - margin];
    const cx = x0 + W / 2;
    const cy = y0 + H / 2;
    this.horizon(rec, cx, cy, Math.min(W, H));

    const cell = rec[TEL.busV]! / fit.cells;
    this.text(`RSSI ${Math.round(rec[TEL.rssi]! * 100)}`, left, top);
    this.text(`${rec[TEL.busV]!.toFixed(1)}V ${cell.toFixed(2)}V/C`, left, bottom - row);
    this.text(`${rec[TEL.busA]!.toFixed(1)}A ${Math.round(rec[TEL.usedMah]!)}mAh`, left, bottom);
    const sats = rec[TEL.gpsSats]!;
    const fix = Number.isFinite(rec[TEL.gps]!);
    if (fit.gps) {
      this.text(`SAT ${sats}`, right, top, 'right');
      if (fix) {
        const [dx, dz] = [rec[TEL.gps]! - this.home.x, rec[TEL.gps + 2]! - this.home.z];
        this.text(`HOME ${Math.round(Math.sqrt(dx * dx + dz * dz))}m`, right, top + row, 'right');
        const v = Math.sqrt(rec[TEL.vel]! ** 2 + rec[TEL.vel + 2]! ** 2);
        this.text(`${Math.round(v * 3.6)}km/h`, left, cy);
      }
    }
    if (fit.baro) this.text(`${rec[TEL.baroAlt]!.toFixed(1)}m`, right, cy, 'right');
    const s = Math.floor(Math.max(0, flown));
    this.text(`${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`, right, bottom, 'right');

    const warnings: string[] = [];
    if (rec[TEL.linkOk] !== 1) warnings.push('RX LOSS');
    if (cell < EMPTY_CELL) warnings.push('LAND NOW');
    else if (cell < LOW_CELL) warnings.push('LOW BATTERY');
    if (fit.gps && !fix) warnings.push('NO GPS FIX');
    if (rec[TEL.armed] !== 1) warnings.push('DISARMED');
    const blink = performance.now() % (BLINK_MS * 2) < BLINK_MS * 1.4;
    warnings.forEach((t, i) => {
      if (blink || t === 'DISARMED' || t === 'NO GPS FIX') this.text(t, cx, y0 + H * 0.72 + i * row, 'center');
    });
    ctx.textAlign = 'left';
  }

  /** Drawn from the attitude that the program believes in, as a real flight controller does it. */
  private horizon(rec: Float32Array, cx: number, cy: number, size: number): void {
    const { ctx } = this;
    const [roll, pitch] = [rec[TEL.est]!, rec[TEL.est + 1]!];
    if (!Number.isFinite(roll) || !Number.isFinite(pitch)) return;
    const half = size * 0.24;
    const shift = Math.max(-half, Math.min(half, (pitch / (40 * DEG)) * half));
    const path = (): void => {
      ctx.beginPath();
      ctx.moveTo(-half, 0);
      ctx.lineTo(-half * 0.25, 0);
      ctx.moveTo(half * 0.25, 0);
      ctx.lineTo(half, 0);
      ctx.stroke();
    };
    ctx.save();
    ctx.translate(cx, cy);
    // The frame around the aircraft: fixed.
    ctx.lineCap = 'butt';
    const mark = (): void => {
      ctx.beginPath();
      ctx.moveTo(-size * 0.035, 0);
      ctx.lineTo(-size * 0.012, 0);
      ctx.moveTo(size * 0.012, 0);
      ctx.lineTo(size * 0.035, 0);
      ctx.moveTo(0, -size * 0.012);
      ctx.lineTo(0, -size * 0.03);
      ctx.stroke();
    };
    const thin = Math.max(1.5, size / 320);
    const twice = (draw: () => void): void => {
      ctx.strokeStyle = 'rgb(0 0 0 / 0.75)';
      ctx.lineWidth = thin * 2.6;
      draw();
      ctx.strokeStyle = '#f4f6f6';
      ctx.lineWidth = thin;
      draw();
    };
    twice(mark);
    ctx.rotate(-roll);
    ctx.translate(0, shift);
    twice(path);
    ctx.restore();
  }
}
