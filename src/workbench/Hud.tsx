import type { ReactNode } from 'react';
import { analyse } from '../app/analysis.ts';
import { useBuild } from '../app/buildStore.ts';
import type { IconName } from '../ui/icons.tsx';
import { Icon } from '../ui/icons.tsx';

type Tone = 'plain' | 'ok' | 'warn' | 'bad';
const TONE: Record<Tone, string> = { plain: 'text-ink-100', ok: 'text-ok', warn: 'text-warn', bad: 'text-bad' };
const int = (x: number): string => Math.round(x).toLocaleString('en');

const Figure = ({ label, value, unit, tone = 'plain', title, children }: { label: string; value: string; unit?: string; tone?: Tone; title?: string; children?: ReactNode }) => (
  <div className="flex min-w-0 flex-col justify-center px-3 @xl:px-4" title={title}>
    <dt className="truncate text-[13px] text-ink-400">{label}</dt>
    <dd className={`truncate font-mono text-[19px] leading-6 tabular-nums ${TONE[tone]}`}>
      {value}
      {unit && <span className="ml-1 text-[13px] text-ink-400">{unit}</span>}
      {children}
    </dd>
  </div>
);

/** Flight figures of the current build, computed by the flight model. */
export const Hud = () => {
  const build = useBuild((s) => s.build);
  const { audit, performance: p, offset } = analyse(build);
  const { circuit, blockers } = audit;
  const errors = circuit.issues.filter((i) => i.severity === 'error').length;
  const [text, tone, icon]: [string, Tone, IconName] = circuit.shorted
    ? ['Short circuit', 'bad', 'bolt']
    : blockers.length
      ? ['Cannot arm', 'bad', 'error']
      : errors
        ? [`${errors} wiring ${errors === 1 ? 'fault' : 'faults'}`, 'warn', 'warning']
        : ['Ready to arm', 'ok', 'check'];
  const lean = Math.hypot(offset.x, offset.z);
  const where = [Math.abs(offset.z) >= 0.5 && (offset.z > 0 ? 'aft' : 'forward'), Math.abs(offset.x) >= 0.5 && (offset.x > 0 ? 'right' : 'left')].filter(Boolean).join(' and ');
  return (
    <div className="@container shrink-0 border-t border-ink-700 bg-ink-950">
      <dl data-testid="hud" className="grid grid-cols-3 gap-y-2 py-2 @lg:grid-cols-4 @min-[52rem]:h-[4.25rem] @min-[52rem]:grid-cols-[repeat(6,minmax(0,1fr))_minmax(9.5rem,1.2fr)] @min-[52rem]:divide-x @min-[52rem]:divide-ink-700">
        <Figure label="All-up weight" value={int(p.auwG)} unit="g" />
        <Figure label="Max thrust" value={int(p.maxThrustG)} unit="g" title={`Drawing ${int(p.fullCurrentA)} A at full throttle`} />
        <Figure label="Thrust ratio" title="Maximum thrust divided by weight" value={p.twr.toFixed(1)} unit=": 1" tone={p.twr < 1.3 ? 'bad' : p.twr < 2 ? 'warn' : 'plain'} />
        <Figure label="Hover throttle" value={p.hoverThrottle === null ? 'No lift' : (p.hoverThrottle * 100).toFixed(0)} unit={p.hoverThrottle === null ? undefined : '%'} tone={p.hoverThrottle === null ? 'bad' : p.hoverThrottle > 0.6 ? 'warn' : 'plain'} />
        <Figure label="Hover time" value={p.hoverMinutes > 0 ? p.hoverMinutes.toFixed(1) : '0'} unit="min" title={`${p.hoverCurrentA.toFixed(1)} A in the hover, 80 % of the pack`} />
        <Figure label="CG offset" value={lean < 0.5 ? '0' : lean.toFixed(0)} unit="mm" tone={lean > 12 ? 'warn' : 'plain'} title={where ? `Centre of mass ${where} of the middle of the rotors` : 'Centre of mass in the middle of the rotors'}>
          {where && (
            <>
              {/* Seen from above, nose up. */}
              <svg viewBox="0 0 16 16" aria-hidden="true" className="ml-2 inline-block size-4 align-[-2px] text-ink-300" style={{ rotate: `${Math.atan2(offset.x, -offset.z)}rad` }}>
                <path d="M8 14V3M3.5 7 8 2.5 12.5 7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="sr-only"> {where}</span>
            </>
          )}
        </Figure>
        <div className="flex min-w-0 flex-col justify-center px-3 col-span-2 @min-[52rem]:col-span-1 @xl:px-4">
          <dt className="text-[13px] text-ink-400">Wiring</dt>
          <dd data-testid="wiring-status" className={`flex items-center gap-1.5 truncate leading-6 font-medium ${TONE[tone]}`}>
            <Icon name={icon} />
            {text}
          </dd>
        </div>
      </dl>
    </div>
  );
};
