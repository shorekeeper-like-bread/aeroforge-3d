import { t } from '../../i18n/index.ts';
import type { CatalogGroup, ComponentKind, ComponentSpec, FrameSpec, SpecOf } from './types.ts';
import { FRAMES } from './frames.ts';
import { ESCS, MOTORS, PROPS } from './propulsionParts.ts';
import { BATTERIES, CONTROLLERS, PDBS, RECEIVERS } from './electronics.ts';
import { IMAGING, NAVIGATION, PAYLOADS } from './peripherals.ts';

export const CATALOG: readonly ComponentSpec[] = [
  ...FRAMES, ...MOTORS, ...PROPS, ...ESCS, ...CONTROLLERS, ...PDBS, ...RECEIVERS, ...BATTERIES, ...NAVIGATION, ...IMAGING, ...PAYLOADS,
];

export const GROUPS: readonly { id: CatalogGroup; label: string }[] = [
  { id: 'frames', label: t('Frames') },
  { id: 'motors', label: t('Motors') },
  { id: 'propellers', label: t('Propellers') },
  { id: 'escs', label: t('ESCs') },
  { id: 'controllers', label: t('Flight controllers') },
  { id: 'power', label: t('Power & receivers') },
  { id: 'batteries', label: t('Batteries') },
  { id: 'navigation', label: t('Navigation & sensing') },
  { id: 'imaging', label: t('FPV & imaging') },
  { id: 'payload', label: t('Payload & utility') },
];

const byId = new Map<string, ComponentSpec>(CATALOG.map((c) => [c.id, c]));
if (byId.size !== CATALOG.length) throw new Error('Duplicate component id in the catalog');

export const findComponent = (id: string): ComponentSpec | undefined => byId.get(id);

export const getComponent = (id: string): ComponentSpec => {
  const c = byId.get(id);
  if (!c) throw new Error(`Unknown component "${id}"`);
  return c;
};

/** Looks a component up and narrows it, failing loudly if a build refers to the wrong kind of part. */
export const getSpec = <K extends ComponentKind>(id: string, kind: K): SpecOf<K> => {
  const c = getComponent(id);
  if (c.kind !== kind) throw new Error(`Component "${id}" is a ${c.kind}, expected ${kind}`);
  return c as SpecOf<K>;
};

export const getFrame = (id: string): FrameSpec => getSpec(id, 'frame');
