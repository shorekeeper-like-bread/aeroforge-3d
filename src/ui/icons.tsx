/** Line icons on a 16 px grid. */
const PATHS = {
  undo: 'M6 3 3 6l3 3M3 6h6.5a3.5 3.5 0 0 1 0 7H7',
  redo: 'm10 3 3 3-3 3M13 6H6.5a3.5 3.5 0 0 0 0 7H9',
  save: 'M8 2.5V10M5 7.2l3 3 3-3M3 13.2h10',
  open: 'M2.5 12.5v-9h3.7l1.5 1.8h5.3V7M2.5 12.5 4.3 7h10.2l-1.8 5.5z',
  search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM10.6 10.6 14 14',
  close: 'm4 4 8 8M12 4l-8 8',
  trash: 'M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5M7 7v3.5M9 7v3.5',
  wand: 'M3 13 9.5 6.5M11 2v2.4M9.8 3.2h2.4M13.2 6.4v1.8M12.3 7.3h1.8M6.4 2.6v1.8M5.5 3.5h1.8',
  wire: 'M2.5 4.5h2.2c3.6 0 3 7 6.6 7h2.2M2.5 3v3M13.5 10v3',
  wrench: 'M10.2 2.6a3.4 3.4 0 0 0-4 4.4L2.6 10.6a1.6 1.6 0 0 0 2.3 2.3l3.6-3.6a3.4 3.4 0 0 0 4.4-4l-2.1 2.1-2-.5-.5-2z',
  layers: 'M8 2.2 13.8 5 8 7.8 2.2 5zM2.6 8 8 10.6 13.4 8M2.6 11 8 13.6l5.4-2.6',
  balance: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM8 2.5v11M2.5 8h11',
  spin: 'M13 8a5 5 0 1 1-1.8-3.8M13.2 2.2v2.6h-2.6',
  tag: 'M2.5 2.5h5.2l5.8 5.8-5.2 5.2-5.8-5.8zM5.4 5.4h.01',
  fit: 'M2.5 5.5v-3h3M13.5 5.5v-3h-3M2.5 10.5v3h3M13.5 10.5v3h-3',
  play: 'M5 3.2v9.6L12.6 8z',
  pause: 'M5.4 3.5v9M10.6 3.5v9',
  back: 'M11 3.5 6.5 8l4.5 4.5M4.5 3.5v9',
  forward: 'M5 3.5 9.5 8 5 12.5M11.5 3.5v9',
  bolt: 'M9 1.8 3.8 9H8l-1 5.2L12.2 7H8z',
  warning: 'M8 2.4 14.2 13H1.8zM8 6.4v3.2M8 11.3h.01',
  info: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 7.4v3.4M8 5.2h.01',
  check: 'm3 8.5 3.2 3.2L13 4.8',
  error: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4',
  camera: 'M2.5 5h2.6l1-1.6h3.8l1 1.6h2.6v7.6h-11zM8 10.8a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z',
  gamepad: 'M5 4.5h6a3.5 3.5 0 0 1 3.4 4.3l-.5 2.2a1.6 1.6 0 0 1-2.8.6L9.9 10H6.1l-1.2 1.6a1.6 1.6 0 0 1-2.8-.6l-.5-2.2A3.5 3.5 0 0 1 5 4.5zM5 6.6v2M4 7.6h2M10.6 7h.01M11.8 8.3h.01',
  chevron: 'm4 6 4 4 4-4',
  plus: 'M8 3v10M3 8h10',
  chip: 'M4.5 4.5h7v7h-7zM6.5 4.5v-2M9.5 4.5v-2M6.5 13.5v-2M9.5 13.5v-2M4.5 6.5h-2M4.5 9.5h-2M13.5 6.5h-2M13.5 9.5h-2',
  terminal: 'M2.5 3.5h11v9h-11zM5 6.5 6.8 8 5 9.5M8.4 9.8H11',
  chart: 'M2.5 2.5v11h11M4.8 10.5l2.4-4 2.2 2.6 3.6-5.4',
  wind: 'M2 6h7.5a1.8 1.8 0 1 0-1.7-2.4M2 8.5h10.2a1.8 1.8 0 1 1-1.7 2.4M2 11h5.4a1.5 1.5 0 1 1-1.4 2',
  eye: 'M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8zM8 9.8a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z',
  drone: 'm5 5 6 6M11 5l-6 6M5.6 3.7a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM14.4 3.7a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM5.6 12.3a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM14.4 12.3a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  code: 'M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5M9.2 3 6.8 13',
  city: 'M2 13.5h12M3.5 13.5v-7H7M7 13.5v-11h4v11M11 7.5h2.2v6M9 5h.01M9 7.4h.01M9 9.8h.01M5.2 8.8h.01M5.2 11h.01',
  gear: 'M8 10.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6 5 5M11 11l1.4 1.4M12.4 3.6 11 5M5 11l-1.4 1.4',
} satisfies Record<string, string>;

export type IconName = keyof typeof PATHS;

export const Icon = ({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className ?? ''}`}>
    <path d={PATHS[name]} />
  </svg>
);
