import { useEffect, useRef, useState } from 'react';
import { analyse } from '../app/analysis.ts';
import { useBuild } from '../app/buildStore.ts';
import { notify } from '../app/notices.ts';
import { probe } from '../app/probe.ts';
import type { Hover } from '../engine/renderer/workbenchScene.ts';
import { WorkbenchScene } from '../engine/renderer/workbenchScene.ts';
import { getHost, hostProblem } from '../engine/renderer/host.ts';
import type { DroneBuild } from '../engine/workbench/build.ts';
import { NET_STYLE, netClass, wireClass } from '../engine/workbench/netStyle.ts';
import { wiresAt } from '../engine/workbench/wiring.ts';
import { t } from '../i18n/index.ts';
import { actions } from './actions.ts';
import { bench, useBench } from './benchStore.ts';
import { BenchToolbar } from './BenchToolbar.tsx';
import { DRAG_TYPE } from './CatalogPanel.tsx';
import { mountLabel, netName, padName, partName, wireName } from './describe.ts';
import { Swatch } from './WiringPanels.tsx';

const HoverText = ({ build, what }: { build: DroneBuild; what: Hover }) => {
  switch (what.kind) {
    case 'part': return <><b className="font-medium text-ink-100">{partName(build, what.id)}</b><br />{what.id === 'frame' ? t('Frame') : mountLabel(build, what.id)}</>;
    case 'socket':
      return (
        <>
          <b className={`font-medium ${what.fit === 'ok' ? 'text-ok' : what.fit === 'warn' ? 'text-warn' : 'text-bad'}`}>{mountLabel(build, what.id)}</b>
          {what.reasons.map((r) => <span key={r} className="block">{r}</span>)}
        </>
      );
    case 'pad': {
      const list = wiresAt(build, what.ref);
      return (
        <>
          <span className="flex items-center gap-2 font-medium text-ink-100"><Swatch net={netClass(what.net)} />{padName(what.ref)}</span>
          {list.length > 0
            ? t('{net}, wired to {pads}', { net: netName(what.net), pads: list.map((w) => padName(w.other)).join(', ') })
            : t('{net}, open', { net: netName(what.net) })}
        </>
      );
    }
    case 'wire': {
      const w = build.wires.find((x) => x.id === what.id);
      if (!w) return null;
      const net = wireClass(build, w);
      return <><span className="flex items-center gap-2 font-medium text-ink-100"><Swatch net={net} />{wireName(w)}</span>{NET_STYLE[net].label}</>;
    }
  }
};

/** Room the label needs beside the pointer, CSS pixels: its greatest width, and four lines. */
const CARD_W = 272;
const CARD_H = 110;

/** Follows the cursor and names what is under it. */
const HoverCard = () => {
  const hover = useBench((s) => s.hover);
  const build = useBuild((s) => s.build);
  if (!hover) return null;
  return (
    <div
      data-testid="hover-card"
      className="pointer-events-none absolute top-0 left-0 z-10 w-max max-w-64 rounded-md border border-ink-600 bg-ink-950/95 px-2.5 py-1.5 text-[13px] leading-snug text-ink-300"
      style={{ transform: `translate(${Math.round(hover.x)}px, ${Math.round(hover.y)}px) translate(${hover.left ? 'calc(-100% - 12px)' : '14px'}, ${hover.up ? 'calc(-100% - 12px)' : '16px'})` }}
    >
      <HoverText build={build} what={hover.what} />
    </div>
  );
};

const Hint = () => {
  const { pending, drawing, mode, selection, wire } = useBench();
  const text = pending
    ? t('Choose a mount. Esc cancels.')
    : drawing
      ? t('Wire from {pad}: click the pad it goes to. Esc cancels.', { pad: padName(drawing) })
      : mode === 'wire' && !selection && !wire
        ? t('Drag from pad to pad to add a wire. Click a wire to move its ends.')
        : null;
  if (!text) return null;
  return <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-md bg-ink-950/85 px-3 py-1 whitespace-nowrap text-ink-200">{text}</p>;
};

/** 3D view of the bench. The scene lives outside React and follows the stores. */
export const Viewport = () => {
  const box = useRef<HTMLDivElement>(null);
  const scene = useRef<WorkbenchScene | null>(null);
  const [failed] = useState(hostProblem);

  useEffect(() => {
    if (failed !== null) return;
    const s = new WorkbenchScene(getHost(), {
      select: bench.select,
      selectWire: bench.selectWire,
      hover: (what, x, y) => {
        const now = useBench.getState().hover;
        const { clientWidth: w, clientHeight: h } = box.current!;
        if (what) useBench.setState({ hover: { what, x, y, left: x > w - CARD_W, up: y > h - CARD_H } });
        else if (now) useBench.setState({ hover: null });
      },
      place: actions.place,
      refuse: (reasons) => notify(reasons.join(' '), 'bad'),
      slide: actions.slide,
      connect: actions.connect,
      rewire: actions.rewire,
      drawing: (drawing) => useBench.setState({ drawing }),
    });
    scene.current = s;
    const show = (): void => {
      const { build } = useBuild.getState();
      s.setBuild(build, analyse(build).model);
    };
    const follow = (b: ReturnType<typeof useBench.getState>): void => {
      s.setMode(b.mode);
      s.setExplode(b.explode);
      s.setOverlays(b.overlays[b.mode]);
      s.setPending(b.pending);
      s.setSelection(b.selection);
      s.setWire(b.wire);
    };
    s.mount(box.current!);
    probe.pointOf = (id) => s.pointOf(id);
    show();
    follow(useBench.getState());
    const offBuild = useBuild.subscribe((now, before) => now.build !== before.build && show());
    const offBench = useBench.subscribe((now, before) => {
      if (now.hover === before.hover) follow(now);
      if (now.look !== before.look) {
        if (now.look.preset === 'fit') s.reframe();
        else s.look(now.look.preset);
      }
    });
    return () => {
      offBuild();
      offBench();
      s.dispose();
      probe.pointOf = null;
      scene.current = null;
      useBench.setState({ hover: null, drawing: null });
    };
  }, [failed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement;
      if (t.closest('input:not([type="range"], [type="radio"], [type="checkbox"]), textarea, select, dialog')) return;
      const mod = e.ctrlKey || e.metaKey;
      const { mode, explode, pending } = useBench.getState();
      const { undo, redo } = useBuild.getState();
      const key = e.key.toLowerCase();
      if (mod && key === 'z') (e.shiftKey ? redo : undo)();
      else if (mod && key === 'y') redo();
      else if (mod || e.altKey) return;
      else if (key === 'delete' || key === 'backspace') actions.remove();
      else if (key === 'escape') {
        if (scene.current?.cancel()) return;
        if (pending) bench.pick(null);
        else bench.select(null);
      } else if (key === 'f') bench.look('fit');
      else if (key === 'e') bench.setExplode(explode > 0 ? 0 : 1);
      else if (key === 'w') bench.setMode(mode === 'wire' ? 'assemble' : 'wire');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="@container relative flex min-h-0 min-w-0 flex-1 flex-col bg-ink-900 max-lg:sticky max-lg:top-0 max-lg:z-10 max-lg:h-[54dvh] max-lg:flex-none">
      <BenchToolbar />
      <div className="relative min-h-0 flex-1">
        <div
          ref={box}
          data-testid="bench-view"
          className="absolute inset-0"
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            scene.current?.dragOver(e.clientX, e.clientY);
          }}
          onDragLeave={() => scene.current?.dragLeave()}
          onDrop={(e) => {
            if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
            e.preventDefault();
            scene.current?.drop(e.clientX, e.clientY);
          }}
        />
        {failed && (
          <div role="alert" className="absolute inset-0 grid place-content-center gap-1 p-6 text-center">
            <p className="eyebrow">{t('The 3D view could not start')}</p>
            <p className="text-ink-300">{t('AEROFORGE-3D needs WebGL 2. {reason}', { reason: failed })}</p>
          </div>
        )}
        <HoverCard />
        <Hint />
      </div>
    </div>
  );
};
