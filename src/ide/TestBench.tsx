import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import type { RigMode } from '../engine/physics/testRig.ts';
import { Button, Choice, IconButton } from '../ui/controls.tsx';
import { useRovingFocus } from '../ui/roving.ts';
import { Splitter } from '../ui/Splitter.tsx';
import type { BenchTab } from './ideStore.ts';
import { useIde } from './ideStore.ts';
import { MotorsPanel } from './MotorsPanel.tsx';
import { RadioPanel } from './RadioPanel.tsx';
import { SensorsPanel } from './SensorsPanel.tsx';
import { stand, useStand } from './standStore.ts';
import { StandStatus, StandView } from './StandView.tsx';
import { StepPanel } from './StepPanel.tsx';

const STANDS: readonly { value: RigMode; label: string; title: string }[] = [
  { value: 'clamp', label: 'Clamp', title: 'Rigid clamp: the drone cannot move. For motor tests.' },
  { value: 'roll', label: 'Roll', title: 'Seesaw that turns about the roll axis only' },
  { value: 'pitch', label: 'Pitch', title: 'Seesaw that turns about the pitch axis only' },
  { value: 'tether', label: '3-axis', title: 'Tethered gimbal: free in roll, pitch and yaw' },
];

const TABS: readonly { id: BenchTab; label: string; panel: () => ReactNode }[] = [
  { id: 'motors', label: 'Motors', panel: () => <MotorsPanel /> },
  { id: 'radio', label: 'Radio', panel: () => <RadioPanel /> },
  { id: 'sensors', label: 'Sensors', panel: () => <SensorsPanel /> },
  { id: 'step', label: 'Step response', panel: () => <StepPanel /> },
];

const Head = () => {
  const rig = useStand((s) => s.rig);
  const on = useStand((s) => s.sticks.arm);
  const off = useStand((s) => s.status !== 'running' || s.testing);
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-ink-700 bg-ink-950 px-3 py-1.5">
      <Choice label="Test stand" hideLabel value={rig} options={STANDS} onChange={stand.setRig} />
      <span className="flex-1" />
      <IconButton icon="undo" label="Restart: repair the drone, charge the battery, level it" off={off} onClick={stand.restart} />
      <Button data-testid="arm" tone={on ? 'danger' : 'plain'} icon="bolt" className="w-24" off={off} title={on ? 'Lock the motors' : 'Let the program drive the motors. The throttle must be at zero.'} onClick={() => stand.setSticks({ arm: !on })}>{on ? 'Disarm' : 'Arm'}</Button>
    </div>
  );
};

const Tabs = () => {
  const tab = useIde((s) => s.tab);
  const bar = useRef<HTMLDivElement>(null);
  useRovingFocus(bar);
  return (
    <>
      <div ref={bar} role="tablist" aria-label="Bench tools" focusgroup="tablist nomemory" className="flex h-9 shrink-0 overflow-x-auto border-b border-ink-700 bg-ink-950 px-1">
        {TABS.map((t) => (
          <button key={t.id} id={`bench-${t.id}`} type="button" role="tab" aria-selected={tab === t.id} focusgroupstart={tab === t.id ? '' : undefined} className="tab tab-small" onClick={() => useIde.setState({ tab: t.id })}>{t.label}</button>
        ))}
      </div>
      {TABS.map((t) => (
        <section key={t.id} role="tabpanel" aria-labelledby={`bench-${t.id}`} hidden={tab !== t.id} className="min-h-0 flex-1 overflow-y-auto">
          {tab === t.id && t.panel()}
        </section>
      ))}
    </>
  );
};

/** The drone on a test stand, running the flashed program. */
export const TestBench = () => {
  const height = useIde((s) => s.viewHeight);
  useEffect(() => stand.open(), []);
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="bench">
      <Head />
      <StandStatus />
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 shrink-0" style={{ height: `${height * 100}%` }}><StandView /></div>
        <Splitter label="Height of the picture" axis="y" value={height} min={0.25} max={0.8} stops={[0.35, 0.5, 0.68]} onChange={(viewHeight) => useIde.setState({ viewHeight })} />
        <Tabs />
      </div>
    </div>
  );
};
