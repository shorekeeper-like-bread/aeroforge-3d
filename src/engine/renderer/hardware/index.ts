import type { ComponentSpec, FrameSpec, Rotation } from '../../catalog/types.ts';
import { batteryMesh, fcMesh, pdbMesh, rxMesh } from './electronicsMesh.ts';
import { frameMesh } from './frameMesh.ts';
import type { PartMesh } from './partMesh.ts';
import { antennaMesh, baroMesh, buzzerMesh, cameraMesh, cargoMesh, flowMesh, gpsMesh, ledMesh, lidarMesh, sonarMesh, vtxMesh } from './peripheralMesh.ts';
import { escMesh, motorMesh, propMesh } from './propulsionMesh.ts';

export type { MovingName, PartMesh } from './partMesh.ts';

export interface MeshVariant {
  /** Airframe the part is mounted on; the proximity ring spreads to its edges. */
  readonly frame: FrameSpec;
  /** Handedness of a propeller. */
  readonly hand?: Rotation;
}

/** Everything besides the component id that changes the geometry. */
export const meshKey = (spec: ComponentSpec, v: MeshVariant): string =>
  spec.kind === 'prop' ? `${spec.id}|${v.hand ?? 'CCW'}` : spec.kind === 'sonar' ? `${spec.id}|${v.frame.id}` : spec.id;

/** Builds the procedural geometry of any catalog component in its own axes. */
export const buildPartMesh = (spec: ComponentSpec, v: MeshVariant): PartMesh => {
  switch (spec.kind) {
    case 'frame': return frameMesh(spec);
    case 'motor': return motorMesh(spec);
    case 'prop': return propMesh(spec, v.hand ?? 'CCW');
    case 'esc': return escMesh(spec);
    case 'fc': return fcMesh(spec);
    case 'pdb': return pdbMesh(spec);
    case 'rx': return rxMesh(spec);
    case 'battery': return batteryMesh(spec);
    case 'gps': return gpsMesh(spec);
    case 'baro': return baroMesh(spec);
    case 'flow': return flowMesh(spec);
    case 'lidar': return lidarMesh(spec);
    case 'sonar': return sonarMesh(spec, v.frame);
    case 'camera': return cameraMesh(spec);
    case 'vtx': return vtxMesh(spec);
    case 'antenna': return antennaMesh(spec);
    case 'cargo': return cargoMesh(spec);
    case 'led': return ledMesh(spec);
    case 'buzzer': return buzzerMesh(spec);
    default: {
      const never: never = spec;
      return never;
    }
  }
};
