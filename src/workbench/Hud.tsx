import type { ReactNode } from 'react';
import { analyse } from '../app/analysis.ts';
import { useBuild } from '../app/buildStore.ts';
import { grouped, t } from '../i18n/index.ts';
import type { IconName } from '../ui/icons.tsx';
import { Icon } from '../ui/icons.tsx';

type Tone = 'plain' | 'ok' | 'warn' | 'bad';
type OffsetDir = 'aft' | 'forward' | 'right' | 'left' | 'aft-right' | 'aft-left' | 'forward-right' | 'forward-left';

const TONE: Record<Tone, string> = { plain: 'text-ink-100', ok: 'text-ok', warn: 'text-warn', bad: 'text-bad' };
const int = (x: number): string => grouped(Math.round(x));

const OFFSET_TITLE: Record<OffsetDir, string> = {
  aft: t('Centre of mass aft of the middle of the rotors'),
  forward: t('Centre of mass forward of the middle of the rotors'),
  right: t('Centre of mass right of the middle of the rotors'),
  left: t('Centre of mass left of the middle of the rotors'),
  'aft-right': t('Centre of mass aft and right of the middle of the rotors'),
  'aft-left': t('Centre of mass aft and left of the middle of the rotors'),
  'forward-right': t('Centre of mass forward and right of the middle of the rotors'),
  'forward-left': t('Centre of mass forward and left of the middle of the rotors'),
};

const OFFSET_DIR: Record<OffsetDir, string> = {
  aft: t('aft'),
  forward: t('forward'),
  right: t('right'),
  left: t('left'),
  'aft-right': t('aft and right'),
  'aft-left': t('aft and left'),
  'forward-right': t('forward and right'),
  'forward-left': t('forward and left'),
};

const offsetDir = (x: number, z: number): OffsetDir | null => {
  const az = Math.abs(z) >= 0.5;
  const ax = Math.abs(x) >= 0.5;
  if (az && ax) return z > 0 ? (x > 0 ? 'aft-right' : 'aft-left') : (x > 0 ? 'forward-right' : 'forward-left');
  if (az) return z > 0 ? 'aft' : 'forward';
  if (ax) return x > 0 ? 'right' : 'left';
  return null;
};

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
    ? [t('Short circuit'), 'bad', 'bolt']
    : blockers.length
      ? [t('Cannot arm'), 'bad', 'error']
      : errors
        ? [errors === 1 ? t('1 wiring fault') : t('{n} wiring faults', { n: errors }), 'warn', 'warning']
        : [t('Ready to arm'), 'ok', 'check'];
  const lean = Math.hypot(offset.x, offset.z);
  const dir = offsetDir(offset.x, offset.z);
  return (
    <div className="@container shrink-0 border-t border-ink-700 bg-ink-950">
      <dl data-testid="hud" className="grid grid-cols-3 gap-y-2 py-2 @lg:grid-cols-4 @min-[52rem]:h-[4.25rem] @min-[52rem]:grid-cols-[repeat(6,minmax(0,1fr))_minmax(9.5rem,1.2fr)] @min-[52rem]:divide-x @min-[52rem]:divide-ink-700">
        <Figure label={t('All-up weight')} value={int(p.auwG)} unit="g" />
        <Figure label={t('Max thrust')} value={int(p.maxThrustG)} unit="g" title={t('Drawing {amps} A at full throttle', { amps: int(p.fullCurrentA) })} />
        <Figure label={t('Thrust ratio')} title={t('Maximum thrust divided by weight')} value={p.twr.toFixed(1)} unit=": 1" tone={p.twr < 1.3 ? 'bad' : p.twr < 2 ? 'warn' : 'plain'} />
        <Figure label={t('Hover throttle')} value={p.hoverThrottle === null ? t('No lift') : (p.hoverThrottle * 100).toFixed(0)} unit={p.hoverThrottle === null ? undefined : '%'} tone={p.hoverThrottle === null ? 'bad' : p.hoverThrottle > 0.6 ? 'warn' : 'plain'} />
        <Figure label={t('Hover time')} value={p.hoverMinutes > 0 ? p.hoverMinutes.toFixed(1) : '0'} unit={t('min')} title={t('{amps} A in the hover, 80 % of the pack', { amps: p.hoverCurrentA.toFixed(1) })} />
        <Figure label={t('CG offset')} value={lean < 0.5 ? '0' : lean.toFixed(0)} unit="mm" tone={lean > 12 ? 'warn' : 'plain'} title={dir ? OFFSET_TITLE[dir] : t('Centre of mass in the middle of the rotors')}>
          {dir && (
            <>
              {/* Seen from above, nose up. */}
              <svg viewBox="0 0 16 16" aria-hidden="true" className="ml-2 inline-block size-4 align-[-2px] text-ink-300" style={{ rotate: `${Math.atan2(offset.x, -offset.z)}rad` }}>
                <path d="M8 14V3M3.5 7 8 2.5 12.5 7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="sr-only"> {OFFSET_DIR[dir]}</span>
            </>
          )}
        </Figure>
        <div className="flex min-w-0 flex-col justify-center px-3 col-span-2 @min-[52rem]:col-span-1 @xl:px-4">
          <dt className="text-[13px] text-ink-400">{t('Wiring')}</dt>
          <dd data-testid="wiring-status" className={`flex items-center gap-1.5 truncate leading-6 font-medium ${TONE[tone]}`}>
            <Icon name={icon} />
            {text}
          </dd>
        </div>
      </dl>
    </div>
  );
};
