import { useRef } from 'react';
import type { CameraPreset } from '../engine/renderer/workbenchScene.ts';
import { Button, Choice, IconButton, Slider } from '../ui/controls.tsx';
import { useRovingFocus } from '../ui/roving.ts';
import { actions } from './actions.ts';
import { bench, useBench } from './benchStore.ts';

const VIEWS: readonly { id: CameraPreset | 'fit'; label: string }[] = [
  { id: 'iso', label: 'Front quarter' }, { id: 'rear', label: 'Rear quarter' }, { id: 'top', label: 'Top' }, { id: 'front', label: 'Front' }, { id: 'side', label: 'Right side' },
  { id: 'bottom', label: 'Belly' },
];

const Rule = () => <span role="separator" aria-orientation="vertical" className="h-6 w-px bg-ink-700 @max-2xl:hidden" />;

/** Tools of the viewport. */
export const BenchToolbar = () => {
  const ref = useRef<HTMLDivElement>(null);
  useRovingFocus(ref, true);
  const { mode, explode, overlays: sets } = useBench();
  const overlays = sets[mode];
  return (
    <div className="pointer-events-none z-10 flex flex-wrap items-start justify-center gap-2 p-2 max-lg:border-b max-lg:border-ink-700 lg:absolute lg:inset-x-0 lg:top-0 lg:p-3">
      <div className="pointer-events-auto rounded-lg border border-ink-700 bg-ink-900/95 p-1">
        <Choice
          label="Workbench mode"
          hideLabel
          value={mode}
          options={[{ value: 'assemble', label: 'Assemble', title: 'Fit and adjust parts (W)' }, { value: 'wire', label: 'Wire', title: 'Solder and trace wires (W)' }]}
          onChange={bench.setMode}
        />
      </div>
      <div ref={ref} role="toolbar" aria-label="View tools" focusgroup="toolbar wrap" className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-lg border border-ink-700 bg-ink-900/95 px-2 py-1">
        <div className="w-36 pl-1 @3xl:w-44"><Slider label="Explode" compact value={Math.round(explode * 100)} min={0} max={100} format={(v) => `${v} %`} onChange={(v) => bench.setExplode(v / 100)} /></div>
        <Rule />
        <div role="group" aria-label="Overlays" className="flex gap-0.5">
          <IconButton icon="balance" label="Centre of mass and inertia axes" pressed={overlays.balance} onClick={() => bench.toggleOverlay('balance')} />
          <IconButton icon="spin" label="Motor directions" pressed={overlays.spin} onClick={() => bench.toggleOverlay('spin')} />
          <IconButton icon="tag" label="Motor numbers" pressed={overlays.labels} onClick={() => bench.toggleOverlay('labels')} />
        </div>
        <Rule />
        <label>
          <span className="sr-only">Camera view</span>
          <select className="field h-8 w-28 @3xl:w-32" value="" onChange={(e) => bench.look(e.currentTarget.value as CameraPreset)}>
            <option value="" disabled hidden>View from</option>
            {VIEWS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
        </label>
        <IconButton icon="fit" label="Fit the drone into view (F)" onClick={() => bench.look('fit')} />
        <Rule />
        <Button tone={mode === 'wire' ? 'solid' : 'quiet'} icon="wand" title="Auto-wire: solder every part the standard way" onClick={actions.autoWire}><span className="@max-2xl:sr-only">Auto-wire</span></Button>
      </div>
    </div>
  );
};
