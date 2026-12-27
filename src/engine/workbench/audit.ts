import type { DroneBuild } from './build.ts';
import type { Fit } from './compat.ts';
import { checkFit } from './compat.ts';
import type { ResolvedCircuit } from './circuitGraph.ts';
import { solveCircuit } from './circuitGraph.ts';

export interface MountIssue {
  socketId: string;
  fit: Exclude<Fit, 'ok'>;
  reasons: string[];
}

export interface BuildAudit {
  circuit: ResolvedCircuit;
  mounts: MountIssue[];
  /** Everything that keeps the drone on the bench, in plain words. */
  blockers: string[];
  ready: boolean;
}

/** Full pre-flight check: mounting problems of the installed parts plus the electrical verdict. */
export const auditBuild = (build: DroneBuild): BuildAudit => {
  const circuit = solveCircuit(build);
  const mounts: MountIssue[] = [];
  const told = new Set<string>();
  for (const p of build.parts) {
    const { fit, reasons, touches } = checkFit(build, p.componentId, p.socketId);
    // Two parts that touch are one finding, not two.
    const known = touches.length > 0 && touches.every((t) => told.has(t));
    const news = known ? reasons.slice(0, -1) : reasons;
    if (touches.length > 0) told.add(p.socketId);
    if (fit !== 'ok' && news.length > 0) mounts.push({ socketId: p.socketId, fit, reasons: news });
  }
  const blockers = [
    ...circuit.issues.filter((i) => i.severity === 'fatal').map((i) => i.message),
    ...mounts.filter((m) => m.fit === 'bad').map((m) => `${m.socketId}: ${m.reasons.join(' ')}`),
  ];
  return { circuit, mounts, blockers, ready: blockers.length === 0 };
};
