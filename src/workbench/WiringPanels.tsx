import { useMemo } from 'react';
import { analyse } from '../app/analysis.ts';
import { useBuild } from '../app/buildStore.ts';
import { getFrame, getSpec } from '../engine/catalog/registry.ts';
import type { PadNet } from '../engine/catalog/types.ts';
import type { DroneBuild, PadRef, Wire } from '../engine/workbench/build.ts';
import { addWire, findPart, padKey, removeWire } from '../engine/workbench/build.ts';
import type { DeviceKey } from '../engine/workbench/circuitGraph.ts';
import type { NetClass } from '../engine/workbench/netStyle.ts';
import { NET_STYLE, belongTogether, netClass, padNet, wireClass } from '../engine/workbench/netStyle.ts';
import { allPads, wiresAt } from '../engine/workbench/wiring.ts';
import { t } from '../i18n/index.ts';
import { Button, IconButton, Section } from '../ui/controls.tsx';
import { actions } from './actions.ts';
import { bench } from './benchStore.ts';
import { netName, padName, shortName } from './describe.ts';

export const Swatch = ({ net }: { net: NetClass }) => (
  <span className="inline-block h-1 w-4 shrink-0 rounded-full" style={{ background: NET_STYLE[net].color }} />
);

const parse = (value: string): PadRef => {
  const i = value.lastIndexOf('.');
  return { part: value.slice(0, i), pad: value.slice(i + 1) };
};

/** Every pad a wire end may be moved to; what belongs there comes first, but nothing is ruled out. */
const PadOptions = ({ build, from, net }: { build: DroneBuild; from: PadRef; net: PadNet | null }) => {
  const [fits, rest] = useMemo(() => {
    const others = allPads(build).filter((p) => padKey(p.ref) !== padKey(from));
    const ok = others.filter((p) => net !== null && p.ref.part !== from.part && belongTogether(net, p.net));
    const set = new Set(ok);
    const groups = new Map<string, typeof others>();
    for (const p of others) if (!set.has(p)) groups.set(p.ref.part, [...(groups.get(p.ref.part) ?? []), p]);
    return [ok, [...groups]] as const;
  }, [build, from, net]);
  return (
    <>
      {fits.length > 0 && (
        <optgroup label={t('Belongs here')}>
          {fits.map((p) => <option key={padKey(p.ref)} value={padKey(p.ref)}>{padName(p.ref)}</option>)}
        </optgroup>
      )}
      {rest.map(([part, pads]) => (
        <optgroup key={part} label={shortName(part)}>
          {pads.map((p) => <option key={padKey(p.ref)} value={padKey(p.ref)}>{padName(p.ref)}</option>)}
        </optgroup>
      ))}
    </>
  );
};

const PadSelect = ({ build, label, value, fixed, onPick, open }: { build: DroneBuild; label: string; value: PadRef | null; fixed: PadRef; onPick: (to: PadRef | null) => void; open?: string }) => (
  <select aria-label={label} className="field" value={value ? padKey(value) : ''} onChange={(e) => onPick(e.currentTarget.value ? parse(e.currentTarget.value) : null)}>
    {open !== undefined && <option value="">{open}</option>}
    <PadOptions build={build} from={fixed} net={padNet(build, fixed)} />
  </select>
);

/** Both ends of the selected wire. */
export const WirePanel = ({ wire }: { wire: Wire }) => {
  const build = useBuild((s) => s.build);
  const net = wireClass(build, wire);
  const [a, b] = [padNet(build, wire.a), padNet(build, wire.b)];
  const odd = a !== null && b !== null && !belongTogether(a, b);
  return (
    <Section title={t('Selected wire')} aside={<IconButton icon="close" label={t('Deselect')} onClick={() => bench.selectWire(null)} />}>
      <p className="mb-3 flex items-center gap-2 text-ink-300"><Swatch net={net} />{NET_STYLE[net].label}</p>
      <div className="grid gap-3">
        {(['a', 'b'] as const).map((end) => {
          const endNet = end === 'a' ? a : b;
          return (
            <label key={end} className="grid gap-1">
              <span className="text-ink-300">{end === 'a' ? t('From') : t('To')}{endNet && <span className="text-ink-400">, {netName(endNet)}</span>}</span>
              <PadSelect build={build} label={end === 'a' ? t('From pad') : t('To pad')} value={wire[end]} fixed={wire[end === 'a' ? 'b' : 'a']} onPick={(to) => to && actions.rewire(wire.id, end, to)} />
            </label>
          );
        })}
      </div>
      {odd && <p className="mt-3 text-warn">{t('These two pads do not belong together. The drone will behave exactly as it is soldered.')}</p>}
      <Button tone="danger" icon="trash" className="mt-3 w-full" onClick={actions.remove}>{t('Remove wire')}</Button>
    </Section>
  );
};

/** Every pad of a part and what is soldered to it. */
export const PadTable = ({ part }: { part: string }) => {
  const build = useBuild((s) => s.build);
  const edit = useBuild((s) => s.edit);
  const instance = findPart(build, part);
  if (!instance) return null;
  const pads = allPads(build).filter((p) => p.ref.part === part);
  return (
    <Section title={t('Connections')} aside={<span className="text-[13px] text-ink-400">{pads.length === 1 ? t('1 pad') : t('{n} pads', { n: pads.length })}</span>}>
      <ul className="grid gap-1.5">
        {pads.map((p) => {
          const list = wiresAt(build, p.ref);
          return (
            <li key={p.ref.pad} className="grid grid-cols-[6.25rem_1fr] items-start gap-2">
              <span className="flex h-8 items-center gap-2 truncate" title={netName(p.net)}><Swatch net={netClass(p.net)} /><span className="truncate font-mono text-[13px]">{p.ref.pad}</span></span>
              <span className="grid gap-1">
                {list.map((w) => (
                  <PadSelect
                    key={w.wire.id}
                    build={build}
                    label={t('{pad} connects to', { pad: p.ref.pad })}
                    value={w.other}
                    fixed={p.ref}
                    open={t('Remove wire')}
                    onPick={(to) => (to ? actions.rewire(w.wire.id, w.end === 'a' ? 'b' : 'a', to) : edit((b) => removeWire(b, w.wire.id)))}
                  />
                ))}
                {list.length === 0 && <PadSelect build={build} label={t('Connect {pad} to', { pad: p.ref.pad })} value={null} fixed={p.ref} open={t('Open')} onPick={(to) => to && edit((b) => addWire(b, p.ref, to))} />}
              </span>
            </li>
          );
        })}
      </ul>
    </Section>
  );
};

const DEVICE: Record<DeviceKey, string> = {
  rx: t('Receiver'), gps: 'GPS', compass: t('Compass'), baro: t('Barometer'), flow: t('Flow sensor'), lidar: 'LiDAR', sonar: t('Proximity ring'), cargo: t('Cargo release'), gimbal: t('Gimbal'), led: t('LEDs'), buzzer: t('Buzzer'),
};

/** Which FC pin reaches which motor, and which bus every device ended up on. Read from the solved circuit, not from the wire list. */
export const RoutingPanel = () => {
  const build = useBuild((s) => s.build);
  const { circuit } = analyse(build).audit;
  const fc = findPart(build, 'fc');
  const pins = fc ? getSpec(fc.componentId, 'fc').motorPins : 0;
  const motors = getFrame(build.frameId).arms.length;
  const devices = Object.entries(circuit.devices) as [DeviceKey, NonNullable<(typeof circuit.devices)[DeviceKey]>][];
  return (
    <>
      <Section title={t('Motor outputs')}>
        <p className="mb-2 text-[13px] text-ink-400">{t('The firmware writes to pins. Pick the pin that is soldered to each motor.')}</p>
        <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5">
          {Array.from({ length: motors }, (_, i) => {
            const route = circuit.motorRoutes[i];
            const n = i + 1;
            return (
              <li key={n} className="min-w-0">
                <label className="flex items-center justify-between gap-1.5 whitespace-nowrap">
                  <span className={route && route.pin === n ? 'text-ink-200' : 'text-warn'}>M{n}</span>
                  <select aria-label={t('FC pin of motor {n}', { n })} className="field w-[4.5rem] pr-0" disabled={!route || pins === 0} value={route?.pin || ''} onChange={(e) => actions.motorPin(n, Number(e.currentTarget.value))}>
                    {!route?.pin && <option value="">{t('Open')}</option>}
                    {Array.from({ length: pins }, (_p, k) => <option key={k} value={k + 1}>{t('Pin {n}', { n: k + 1 })}</option>)}
                  </select>
                </label>
              </li>
            );
          })}
        </ul>
      </Section>
      {devices.length > 0 && (
        <Section title={t('Devices')}>
          <ul className="grid gap-1">
            {devices.map(([key, d]) => (
              <li key={key} className="flex items-baseline justify-between gap-3">
                <span>{DEVICE[key]}</span>
                <span className={`text-right font-mono text-[13px] ${d.ok ? 'text-ink-200' : 'text-warn'}`}>{d.ok ? d.bus : t(d.note)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title={t('Wire colours')} aside={<Button small tone="quiet" onClick={actions.clearWires} off={build.wires.length === 0}>{t('Remove all wires')}</Button>}>
        <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
          {(Object.keys(NET_STYLE) as NetClass[]).map((n) => <li key={n} className="flex items-center gap-2"><Swatch net={n} />{NET_STYLE[n].label}</li>)}
        </ul>
      </Section>
    </>
  );
};
