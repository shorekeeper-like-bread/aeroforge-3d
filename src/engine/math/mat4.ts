import type { V3 } from './vec3.ts';
import type { Q4 } from './quat.ts';

/** Column-major affine 4×4 matrix; `elements` can be handed to THREE.Matrix4.fromArray. */
export class Mat4 {
  readonly elements: Float64Array;

  constructor() {
    this.elements = new Float64Array(16);
    this.elements[0] = this.elements[5] = this.elements[10] = this.elements[15] = 1;
  }

  copy(o: Mat4): this {
    this.elements.set(o.elements);
    return this;
  }

  compose(p: V3, q: Q4, scale: V3): this {
    const e = this.elements;
    const { x, y, z, w } = q;
    e[0] = (1 - 2 * (y * y + z * z)) * scale.x;
    e[1] = 2 * (x * y + w * z) * scale.x;
    e[2] = 2 * (x * z - w * y) * scale.x;
    e[3] = 0;
    e[4] = 2 * (x * y - w * z) * scale.y;
    e[5] = (1 - 2 * (x * x + z * z)) * scale.y;
    e[6] = 2 * (y * z + w * x) * scale.y;
    e[7] = 0;
    e[8] = 2 * (x * z + w * y) * scale.z;
    e[9] = 2 * (y * z - w * x) * scale.z;
    e[10] = (1 - 2 * (x * x + y * y)) * scale.z;
    e[11] = 0;
    e[12] = p.x;
    e[13] = p.y;
    e[14] = p.z;
    e[15] = 1;
    return this;
  }

  /** this = a · b. Not aliasing-safe. */
  multiplyMatrices(a: Mat4, b: Mat4): this {
    const p = a.elements;
    const q = b.elements;
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        this.elements[c * 4 + r] =
          p[r]! * q[c * 4]! + p[4 + r]! * q[c * 4 + 1]! + p[8 + r]! * q[c * 4 + 2]! + p[12 + r]! * q[c * 4 + 3]!;
      }
    }
    return this;
  }

  /** Inverse of a rotation + translation (no scale). */
  setInverseRigid(o: Mat4): this {
    const s = o.elements;
    const [r00, r10, r20] = [s[0]!, s[1]!, s[2]!];
    const [r01, r11, r21] = [s[4]!, s[5]!, s[6]!];
    const [r02, r12, r22] = [s[8]!, s[9]!, s[10]!];
    const [tx, ty, tz] = [s[12]!, s[13]!, s[14]!];
    const e = this.elements;
    e[0] = r00;
    e[1] = r01;
    e[2] = r02;
    e[3] = 0;
    e[4] = r10;
    e[5] = r11;
    e[6] = r12;
    e[7] = 0;
    e[8] = r20;
    e[9] = r21;
    e[10] = r22;
    e[11] = 0;
    e[12] = -(r00 * tx + r10 * ty + r20 * tz);
    e[13] = -(r01 * tx + r11 * ty + r21 * tz);
    e[14] = -(r02 * tx + r12 * ty + r22 * tz);
    e[15] = 1;
    return this;
  }

  transformPoint<T extends V3>(v: V3, out: T): T {
    const e = this.elements;
    const x = e[0]! * v.x + e[4]! * v.y + e[8]! * v.z + e[12]!;
    const y = e[1]! * v.x + e[5]! * v.y + e[9]! * v.z + e[13]!;
    const z = e[2]! * v.x + e[6]! * v.y + e[10]! * v.z + e[14]!;
    out.x = x;
    out.y = y;
    out.z = z;
    return out;
  }

  transformDirection<T extends V3>(v: V3, out: T): T {
    const e = this.elements;
    const x = e[0]! * v.x + e[4]! * v.y + e[8]! * v.z;
    const y = e[1]! * v.x + e[5]! * v.y + e[9]! * v.z;
    const z = e[2]! * v.x + e[6]! * v.y + e[10]! * v.z;
    out.x = x;
    out.y = y;
    out.z = z;
    return out;
  }
}
