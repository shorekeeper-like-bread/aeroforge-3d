import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import type { RigMode } from '../engine/physics/testRig.ts';
import { t } from '../i18n/index.ts';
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
  { value: 'clamp', label: t('Clamp'), title: t('Rigid clamp: the drone cannot move. For motor tests.') },
  { value: 'roll', label: t('Roll'), title: t('Seesaw that turns about the roll axis only') },
  { value: 'pitch', label: t('Pitch'), title: t('Seesaw that turns about the pitch axis only') },
  { value: 'tether', label: t('3-axis'), title: t('Tethered gimbal: free in roll, pitch and yaw') },
];

const TABS: readonly { id: BenchTab; label: string; panel: () => ReactNode }[] = [
  { id: 'motors', label: t('Motors'), panel: () => <MotorsPanel /> },
  { id: 'radio', label: t('Radio'), panel: () => <RadioPanel /> },
  { id: 'sensors', label: t('Sensors'), panel: () => <SensorsPanel /> },
  { id: 'step', label: t('Step response'), panel: () => <StepPanel /> },
];

const Head = () => {
  const rig = useStand((s) => s.rig);
  const on = useStand((s) => s.sticks.arm);
  const off = useStand((s) => s.status !== 'running' || s.testing);
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-ink-700 bg-ink-950 px-3 py-1.5">
      <Choice label={t('Test stand')} hideLabel value={rig} options={STANDS} onChange={stand.setRig} />
      <span className="flex-1" />
      <IconButton icon="undo" label={t('Restart: repair the drone, charge the battery, level it')} off={off} onClick={stand.restart} />
      <Button data-testid="arm" tone={on ? 'danger' : 'plain'} icon="bolt" className="w-24" off={off} title={on ? t('Lock the motors') : t('Let the program drive the motors. The throttle must be at zero.')} onClick={() => stand.setSticks({ arm: !on })}>{on ? t('Disarm') : t('Arm')}</Button>
    </div>
  );
};

const Tabs = () => {
  const tab = useIde((s) => s.tab);
  const bar = useRef<HTMLDivElement>(null);
  useRovingFocus(bar);
  return (
    <>
      <div ref={bar} role="tablist" aria-label={t('Bench tools')} focusgroup="tablist nomemory" className="flex h-9 shrink-0 overflow-x-auto border-b border-ink-700 bg-ink-950 px-1">
        {TABS.map((item) => (
          <button key={item.id} id={`bench-${item.id}`} type="button" role="tab" aria-selected={tab === item.id} focusgroupstart={tab === item.id ? '' : undefined} className="tab tab-small" onClick={() => useIde.setState({ tab: item.id })}>{item.label}</button>
        ))}
      </div>
      {TABS.map((item) => (
        <section key={item.id} role="tabpanel" aria-labelledby={`bench-${item.id}`} hidden={tab !== item.id} className="min-h-0 flex-1 overflow-y-auto">
          {tab === item.id && item.panel()}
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
        <Splitter label={t('Height of the picture')} axis="y" value={height} min={0.25} max={0.8} stops={[0.35, 0.5, 0.68]} onChange={(viewHeight) => useIde.setState({ viewHeight })} />
        <Tabs />
      </div>
    </div>
  );
};
