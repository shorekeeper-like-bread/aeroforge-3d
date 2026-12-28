import { analyse } from '../app/analysis.ts';
import { useBuild } from '../app/buildStore.ts';
import { notify } from '../app/notices.ts';
import { getComponent, getFrame } from '../engine/catalog/registry.ts';
import { autoWire } from '../engine/workbench/autoWire.ts';
import type { DroneBuild, PadRef } from '../engine/workbench/build.ts';
import { addWire, changeFrame, findPart, parseBuild, placePart, removePart, removeWire, rewire, updateConfig, wireId } from '../engine/workbench/build.ts';
import { checkFit } from '../engine/workbench/compat.ts';
import type { Preset } from '../engine/workbench/presets.ts';
import { assignMotorPin } from '../engine/workbench/wiring.ts';
import { t } from '../i18n/index.ts';
import { bench, useBench } from './benchStore.ts';
import { mountLabel, padName, wireName } from './describe.ts';

const { edit } = useBuild.getState();
const now = (): DroneBuild => useBuild.getState().build;

/** Kinds of which every arm carries one. */
const perArm = (componentId: string): string | null => {
  const s = getComponent(componentId);
  return s.kind === 'motor' || s.kind === 'prop' ? s.kind : s.kind === 'esc' && s.pattern === 'arm' ? 'esc' : null;
};

/** Everything the workbench can do to the build, with the message the user sees afterwards. */
export const actions = {
  place(componentId: string, socketId: string): void {
    const old = findPart(now(), socketId);
    edit((b) => placePart(b, componentId, socketId));
    const name = getComponent(componentId).name;
    notify(
      old
        ? t('{name} replaces {old}.', { name, old: getComponent(old.componentId).name })
        : t('{name} fitted: {mount}.', { name, mount: mountLabel(now(), socketId) }),
      'ok',
    );
    // Keep going until every arm has one.
    const kind = perArm(componentId);
    const open = kind && getFrame(now().frameId).arms.some((_, i) => findPart(now(), `${kind}:${i + 1}`)?.componentId !== componentId);
    if (open) useBench.setState({ selection: null });
    else useBench.setState({ pending: null, selection: socketId, wire: null });
  },

  /** Fits the component to all arms at once. */
  placeAll(componentId: string): void {
    const kind = perArm(componentId);
    if (!kind) return;
    const arms = getFrame(now().frameId).arms.map((_, i) => `${kind}:${i + 1}`);
    const good = arms.filter((s) => checkFit(now(), componentId, s).fit !== 'bad');
    if (good.length === 0) {
      notify(checkFit(now(), componentId, arms[0]!).reasons.join(' '), 'bad');
      return;
    }
    edit((b) => good.reduce((x, s) => placePart(x, componentId, s), b));
    useBench.setState({ pending: null, selection: good[0]!, wire: null });
    notify(t('{name} fitted to {good} of {total} arms.', { name: getComponent(componentId).name, good: good.length, total: arms.length }), good.length === arms.length ? 'ok' : 'warn');
  },

  canPlaceAll: (componentId: string): boolean => perArm(componentId) !== null,

  frame(id: string): void {
    const before = now();
    if (before.frameId === id) return;
    edit((b) => changeFrame(b, id));
    const lost = before.parts.length - now().parts.length;
    bench.select('frame');
    notify(
      lost > 0
        ? t('{frame}: {count} parts have no mount on it and were removed.', { frame: getFrame(id).name, count: lost })
        : t('Everything moved to the {frame}.', { frame: getFrame(id).name }),
      lost > 0 ? 'warn' : 'ok',
    );
  },

  remove(): void {
    const { selection, wire } = useBench.getState();
    if (wire) {
      edit((b) => removeWire(b, wire));
      bench.selectWire(null);
      notify(t('Wire removed.'));
    } else if (selection && selection !== 'frame') {
      const part = findPart(now(), selection);
      if (!part) return;
      edit((b) => removePart(b, selection));
      bench.select(null);
      notify(t('{name} removed, with its wires.', { name: getComponent(part.componentId).name }));
    }
  },

  slide(socketId: string, slideM: number): void {
    edit((b) => (findPart(b, socketId)?.config.slideM === slideM ? b : updateConfig(b, socketId, { slideM })), `slide:${socketId}`);
  },

  connect(a: PadRef, b: PadRef): void {
    const before = now();
    edit((x) => addWire(x, a, b));
    if (now() === before) {
      notify(t('Those pads are already connected.'));
      return;
    }
    bench.selectWire(wireId(a, b));
    const shorted = analyse(now()).audit.circuit.shorted && !analyse(before).audit.circuit.shorted;
    if (shorted) notify(t('Sparks: {a} to {b} shorts the battery. The drone cannot arm.', { a: padName(a), b: padName(b) }), 'bad');
    else notify(t('Wire added: {a} to {b}.', { a: padName(a), b: padName(b) }), 'ok');
  },

  rewire(id: string, end: 'a' | 'b', to: PadRef): void {
    const wire = now().wires.find((w) => w.id === id);
    if (!wire) return;
    edit((b) => rewire(b, id, end, to));
    const next = wireId(end === 'a' ? wire.b : wire.a, to);
    if (now().wires.some((w) => w.id === next)) bench.selectWire(next);
    notify(t('Wire moved: {wire}.', { wire: wireName({ id: next, a: end === 'a' ? to : wire.a, b: end === 'a' ? wire.b : to }) }), 'ok');
  },

  motorPin(motor: number, pin: number): void {
    edit((b) => assignMotorPin(b, analyse(b).audit.circuit, motor, pin));
    notify(t('Motor {motor} now listens to FC pin {pin}.', { motor, pin }), pin === motor ? 'ok' : 'warn');
  },

  autoWire(): void {
    edit(autoWire);
    useBench.setState({ wire: null });
    notify(t('Auto-wire placed {count} wires.', { count: now().wires.length }), 'ok');
  },

  clearWires(): void {
    edit((b) => (b.wires.length ? { ...b, wires: [] } : b));
    useBench.setState({ wire: null });
    notify(t('All wires removed.'));
  },

  preset(p: Preset): void {
    edit(() => p.build);
    useBench.setState({ pending: null, selection: null, wire: null });
    bench.look('iso');
    notify(t('{name} loaded. Undo brings your build back.', { name: p.name }), 'ok');
  },

  save(): void {
    const b = now();
    const url = URL.createObjectURL(new Blob([JSON.stringify(b, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${b.name.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'build'}.aeroforge.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(t('Saved as {file}.', { file: a.download }), 'ok');
  },

  async open(file: File): Promise<void> {
    if (file.size > 2_000_000) {
      notify(t('That file is too large to be a build.'), 'bad');
      return;
    }
    const { build, problems } = parseBuild(await file.text());
    if (!build) {
      notify(problems.join(' '), 'bad');
      return;
    }
    edit(() => build);
    useBench.setState({ pending: null, selection: null, wire: null });
    bench.look('iso');
    notify(
      problems.length === 0
        ? t('{name} opened.', { name: build.name })
        : problems.length === 1
          ? t('{name} opened. 1 entry was changed or skipped: {problem}', { name: build.name, problem: problems[0]! })
          : t('{name} opened. {count} entries were changed or skipped: {problem}', { name: build.name, count: problems.length, problem: problems[0]! }),
      problems.length ? 'warn' : 'ok',
    );
  },
};
