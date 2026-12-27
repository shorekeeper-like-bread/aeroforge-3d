import type { ComponentProps, CSSProperties, ReactNode } from 'react';
import { useId } from 'react';
import type { IconName } from './icons.tsx';
import { Icon } from './icons.tsx';

const FOCUSABLE = 'inline-flex items-center justify-center gap-1.5 rounded-md whitespace-nowrap select-none motion-safe:transition-colors motion-safe:duration-150 aria-disabled:opacity-45';

const TONES = {
  solid: 'bg-accent font-semibold text-ink-950 [@media(hover:hover)]:hover:bg-[#e2f86a]',
  plain: 'border border-ink-600 bg-ink-800 text-ink-100 [@media(hover:hover)]:hover:border-ink-500 [@media(hover:hover)]:hover:bg-ink-700',
  quiet: 'text-ink-300 [@media(hover:hover)]:hover:bg-ink-800 [@media(hover:hover)]:hover:text-ink-100',
  danger: 'border border-bad/60 text-bad [@media(hover:hover)]:hover:bg-bad/15',
} as const;

interface ButtonProps extends Omit<ComponentProps<'button'>, 'type' | 'disabled'> {
  tone?: keyof typeof TONES;
  icon?: IconName;
  /** Stays focusable and announces that it does nothing right now. */
  off?: boolean;
  small?: boolean;
}

/** Text button. */
export const Button = ({ tone = 'plain', icon, off, small, children, className, onClick, ...rest }: ButtonProps) => (
  <button
    type="button"
    aria-disabled={off || undefined}
    onClick={off ? undefined : onClick}
    className={`${FOCUSABLE} ${TONES[tone]} ${small ? 'h-7 px-2 text-[13px]' : 'h-8 px-3'} ${className ?? ''}`}
    {...rest}
  >
    {icon && <Icon name={icon} />}
    {children}
  </button>
);

/** Icon-only button. With `pressed` it is a toggle whose name never changes. */
export const IconButton = ({ label, icon, pressed, off, onClick, className, ...rest }: Omit<ComponentProps<'button'>, 'type' | 'disabled' | 'children'> & { label: string; icon: IconName; pressed?: boolean; off?: boolean }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    aria-pressed={pressed}
    aria-disabled={off || undefined}
    onClick={off ? undefined : onClick}
    className={`${FOCUSABLE} size-8 text-ink-300 aria-pressed:bg-ink-100 aria-pressed:text-ink-950 [@media(hover:hover)]:hover:not-aria-pressed:bg-ink-700 [@media(hover:hover)]:hover:not-aria-pressed:text-ink-100 ${className ?? ''}`}
    {...rest}
  >
    <Icon name={icon} />
  </button>
);

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  /** Value with its unit; also what a screen reader says. */
  format?: (value: number) => string;
  /** The fill starts in the middle. */
  centred?: boolean;
  compact?: boolean;
  off?: boolean;
}

export const Slider = ({ label, value, min, max, step = 1, onChange, format = String, centred, compact, off }: SliderProps) => {
  const id = useId();
  const text = format(value);
  return (
    <div className={compact ? 'flex items-center gap-2' : ''}>
      <div className={compact ? 'contents' : 'flex items-baseline justify-between gap-2'}>
        <label htmlFor={id} className="text-ink-300">{label}</label>
        {!compact && <output htmlFor={id} className="font-mono text-[13px] tabular-nums text-ink-100">{text}</output>}
      </div>
      <input
        id={id}
        type="range"
        className="slider"
        data-centred={centred || undefined}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={off}
        aria-valuetext={text}
        style={{ '--control-value': value, '--attr-min': min, '--attr-max': max } as CSSProperties}
        onChange={(e) => onChange(e.currentTarget.valueAsNumber)}
      />
    </div>
  );
};

export const Switch = ({ label, checked, onChange, hint, off }: { label: string; checked: boolean; onChange: (on: boolean) => void; hint?: string; off?: boolean }) => (
  <label className="flex min-h-7 items-center justify-between gap-3">
    <span>
      {label}
      {hint && <span className="block text-[13px] text-ink-400">{hint}</span>}
    </span>
    <input type="checkbox" role="switch" className="switch" checked={checked} disabled={off} onChange={(e) => onChange(e.currentTarget.checked)} />
  </label>
);

interface ChoiceProps<T extends string | number> {
  label: string;
  value: T;
  options: readonly { value: T; label: string; title?: string }[];
  onChange: (value: T) => void;
  hideLabel?: boolean;
}

/** One of a few: native radio buttons in a row. */
export const Choice = <T extends string | number>({ label, value, options, onChange, hideLabel }: ChoiceProps<T>) => {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className={hideLabel ? 'sr-only' : 'mb-1 text-ink-300'}>{label}</legend>
      <div className="flex rounded-md border border-ink-600 bg-ink-950 p-0.5">
        {options.map((o) => (
          <label key={o.value} title={o.title} className="flex h-7 flex-1 items-center justify-center rounded-[3px] px-2.5 whitespace-nowrap text-ink-300 select-none has-checked:bg-ink-100 has-checked:font-medium has-checked:text-ink-950 has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-accent">
            <input type="radio" className="sr-only" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
};

export const Select = ({ label, hideLabel, children, className, ...rest }: ComponentProps<'select'> & { label: string; hideLabel?: boolean }) => (
  <label className={`flex min-w-0 items-center justify-between gap-3 ${className ?? ''}`}>
    <span className={hideLabel ? 'sr-only' : 'shrink-0 text-ink-300'}>{label}</span>
    <select className="field cursor-pointer" {...rest}>{children}</select>
  </label>
);

export const Section = ({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`border-b border-ink-700 px-4 py-3 ${className ?? ''}`}>
    <header className="mb-2 flex min-h-7 items-center justify-between gap-2">
      <h2 className="eyebrow">{title}</h2>
      {aside}
    </header>
    {children}
  </section>
);
