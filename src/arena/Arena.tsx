import type { MouseEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import { useBuild } from '../app/buildStore.ts';
import { clearSerial } from '../app/serial.ts';
import { ArenaScene } from '../engine/renderer/arenaScene.ts';
import { getHost, hostProblem } from '../engine/renderer/host.ts';
import { TEL_HZ } from '../engine/sim/telemetry.ts';
import { t } from '../i18n/index.ts';
import { Console } from '../ide/Drawer.tsx';
import { Button, IconButton } from '../ui/controls.tsx';
import { useRovingFocus } from '../ui/roving.ts';
import { Splitter } from '../ui/Splitter.tsx';
import { StickPad } from '../ui/StickPad.tsx';
import { Blackbox } from './Blackbox.tsx';
import { FlyPanel } from './FlyPanel.tsx';
import { StatusStrip } from './StatusStrip.tsx';
import { Transport } from './Transport.tsx';
import type { DrawerTab, PanelTab } from './arenaStore.ts';
import { arena, armedBefore, pilot, playback, useArena } from './arenaStore.ts';
import { listen } from './input.ts';
import { Osd } from './osd.ts';
import { AirPanel, FaultPanel, ViewPanel } from './panels.tsx';
import { DroneSound } from './sound.ts';

const TABS: readonly { id: PanelTab; label: string }[] = [{ id: 'fly', label: t('Fly') }, { id: 'view', label: t('View') }, { id: 'air', label: t('Weather') }, { id: 'faults', label: t('Faults') }];
const BODY: Record<PanelTab, () => React.ReactNode> = { fly: () => <FlyPanel />, view: () => <ViewPanel />, air: () => <AirPanel />, faults: () => <FaultPanel /> };

const Panel = () => {
  const tab = useArena((s) => s.tab);
  const tabs = useRef<HTMLDivElement>(null);
  useRovingFocus(tabs);
  return (
    <aside aria-label={t('Settings of the arena')} className="flex w-76 shrink-0 flex-col border-l border-ink-700 bg-ink-900 max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:z-20">
      <div ref={tabs} role="tablist" aria-label={t('Settings')} focusgroup="tablist nomemory" className="flex h-9 shrink-0 items-stretch border-b border-ink-700 bg-ink-950">
        {TABS.map((t) => (
          <button key={t.id} id={`arena-${t.id}`} type="button" role="tab" aria-selected={tab === t.id} focusgroupstart={tab === t.id ? '' : undefined} className="tab tab-small" onClick={() => arena.setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      {TABS.map((t) => (
        <div key={t.id} role="tabpanel" aria-labelledby={`arena-${t.id}`} hidden={tab !== t.id} className="min-h-0 flex-1 overflow-y-auto">{tab === t.id && BODY[t.id]()}</div>
      ))}
    </aside>
  );
};

const OUTPUTS: readonly { id: DrawerTab; label: string }[] = [{ id: 'blackbox', label: 'Blackbox' }, { id: 'serial', label: t('Serial console') }];

/** Under the time line: charts of the flight, and what the program writes. */
const Output = () => {
  const output = useArena((s) => s.output);
  const tabs = useRef<HTMLDivElement>(null);
  useRovingFocus(tabs);
  return (
    <div className="flex h-full min-h-0 flex-col bg-ink-900">
      <div className="flex h-8 shrink-0 items-stretch border-y border-ink-700 bg-ink-950 pr-1">
        <div ref={tabs} role="tablist" aria-label={t('Records')} focusgroup="tablist nomemory" className="flex flex-1">
          {OUTPUTS.map((t) => (
            <button key={t.id} id={`record-${t.id}`} type="button" role="tab" aria-selected={output === t.id} focusgroupstart={output === t.id ? '' : undefined} className="tab tab-small" onClick={() => arena.setOutput(t.id)}>{t.label}</button>
          ))}
        </div>
        {output === 'serial' && <IconButton icon="trash" label={t('Clear the console')} className="!size-7 self-center" onClick={clearSerial} />}
        <IconButton icon="close" label={t('Close')} className="!size-7 self-center" onClick={arena.toggleDrawer} />
      </div>
      <div role="tabpanel" aria-labelledby="record-blackbox" hidden={output !== 'blackbox'} className="min-h-0 flex-1">{output === 'blackbox' && <Blackbox />}</div>
      <div role="tabpanel" aria-labelledby="record-serial" hidden={output !== 'serial'} className="min-h-0 flex-1">{output === 'serial' && <Console />}</div>
    </div>
  );
};

/** Two gimbals over the picture, for touch screens and for a look at what the keys do. */
const Sticks = () => {
  const sticks = useArena((s) => s.sticks);
  const off = useArena((s) => s.play !== 'live' || s.status !== 'running');
  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-between [&>*]:pointer-events-auto [&>*]:w-34 [&>*]:rounded-lg [&>*]:bg-ink-950/70 [&>*]:p-1.5">
      <StickPad
        label={t('Throttle and yaw')} off={off} x={sticks.yaw} y={sticks.throttle * 2 - 1}
        onMove={(x, y) => {
          pilot.hold('yaw', x);
          pilot.hold('throttle', (y + 1) / 2);
        }}
        onRelease={() => {
          pilot.hold('yaw', null);
          pilot.hold('throttle', null);
        }}
      />
      <StickPad
        label={t('Pitch and roll')} off={off} x={sticks.roll} y={-sticks.pitch}
        onMove={(x, y) => {
          pilot.hold('roll', x);
          pilot.hold('pitch', -y);
        }}
        onRelease={() => {
          pilot.hold('roll', null);
          pilot.hold('pitch', null);
        }}
      />
    </div>
  );
};

/** Whatever stands between the user and the flight. */
const Curtain = () => {
  const status = useArena((s) => s.status);
  const problem = useArena((s) => s.problem);
  if (status === 'running') return null;
  if (status === 'broken') {
    return (
      <div role="alert" className="absolute inset-0 grid place-content-center justify-items-center gap-2 bg-ink-950/85 p-6 text-center">
        <p className="eyebrow">{t('The simulation has stopped')}</p>
        <p className="max-w-md text-ink-300">{problem}</p>
        <Button onClick={arena.retry}>{t('Try again')}</Button>
      </div>
    );
  }
  return (
    <div className={`absolute inset-0 grid place-content-center text-center ${status === 'building' ? 'bg-ink-900' : ''}`}>
      <p className="rounded-lg bg-ink-950/80 px-4 py-2 text-ink-200">{status === 'building' ? t('Building the city…') : t('Starting the flight…')}</p>
    </div>
  );
};

/** The third workspace. The scene lives outside React; the store of the arena drives it. */
export const Arena = () => {
  const view = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLCanvasElement>(null);
  const [failed] = useState(hostProblem);
  const panel = useArena((s) => s.panel);
  const drawer = useArena((s) => s.drawer);
  const shown = useArena((s) => s.pads);
  const height = useArena((s) => s.drawerHeight);
  const goggles = useArena((s) => s.screen === 'fpv');
  const refusal = useArena((s) => s.refusal);

  useEffect(() => {
    if (failed !== null) return;
    const osd = new Osd(screen.current!);
    let sound: DroneSound | null = null;
    const scene: ArenaScene = new ArenaScene(getHost(), playback, {
      drawn: (rec, inner) => {
        const { state, speed } = playback;
        osd.draw(inner, scene.fpv, (playback.at - armedBefore(playback.at)) / TEL_HZ);
        sound?.update(rec, scene.distance, state === 'paused' ? 0 : speed);
      },
    });
    scene.mount(box.current!);
    const refit = (): void => {
      const model = scene.model;
      sound?.dispose();
      sound = null;
      if (!model) return;
      osd.setDrone(model);
      if (useArena.getState().sound) sound = new DroneSound(model);
    };
    const off = [
      arena.open(scene),
      listen(),
      useArena.subscribe((now, before) => {
        if (now.status !== before.status || now.sound !== before.sound) refit();
        if (now.play !== before.play && now.play === 'paused') sound?.silence();
        if (now.city !== before.city && now.city) osd.setHome(now.city.home.x, now.city.home.z);
      }),
    ];
    const { city } = useArena.getState();
    if (city) osd.setHome(city.home.x, city.home.z);
    const onHide = (): void => {
      if (document.hidden) sound?.silence();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      for (const stop of off) stop();
      sound?.dispose();
      osd.dispose();
      scene.dispose();
    };
  }, [failed]);

  /** A click must not leave the space bar on the button that was clicked: space belongs to the time machine. */
  const giveBack = (e: MouseEvent): void => {
    if (e.detail > 0 && e.target instanceof Element && !e.target.closest('select, textarea, input[type="number"], [role="log"]')) view.current?.focus({ preventScroll: true });
  };
  const drone = useBuild((s) => s.build.name);

  return (
    <div className="flex h-full flex-col" data-testid="arena" onClick={giveBack}>
      <div className="relative flex min-h-0 flex-1" style={drawer ? { flex: `${1 - height} 1 0` } : undefined}>
        <div ref={view} tabIndex={-1} role="group" aria-label={t('Flight of {name}', { name: drone })} className="relative min-w-0 flex-1 overflow-hidden bg-ink-900 outline-none select-none">
          <div ref={box} data-testid="arena-view" className="absolute inset-0" />
          <canvas ref={screen} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
          {failed !== null ? (
            <div role="alert" className="absolute inset-0 grid place-content-center gap-1 p-6 text-center">
              <p className="eyebrow">{t('The 3D view could not start')}</p>
              <p className="text-ink-300">{t('AEROFORGE-3D needs WebGL 2. {reason}', { reason: failed })}</p>
            </div>
          ) : (
            <>
              {!goggles && <StatusStrip />}
              {shown && <Sticks />}
              <p role="status" className="pointer-events-none absolute inset-x-0 top-3 mx-auto w-fit max-w-[min(26rem,calc(100%-24rem))] text-center">
                {refusal && <span className="inline-block rounded-md bg-ink-950/85 px-3 py-1 text-warn">{refusal}</span>}
              </p>
              <Curtain />
            </>
          )}
        </div>
        {panel && <Panel />}
      </div>
      {drawer && <Splitter label={t('Height of the 3D view')} axis="y" value={1 - height} min={0.25} max={0.8} stops={[0.4, 0.6, 0.75]} onChange={(v) => arena.setDrawerHeight(1 - v)} />}
      <Transport />
      {drawer && <div className="min-h-0" style={{ flex: `${height} 1 0` }}><Output /></div>}
    </div>
  );
};
