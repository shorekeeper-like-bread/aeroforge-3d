import { t } from '../../i18n/index.ts';
import type { PadNet } from '../catalog/types.ts';
import { findComponent } from '../catalog/registry.ts';
import type { DroneBuild, PadRef, Wire } from './build.ts';
import { findPart } from './build.ts';

/** What a pad or a wire carries, as shown to the user. The 3D cables and the legend read the same table. */
export type NetClass = 'vbat' | 'gnd' | '5v' | '12v' | 'signal' | 'phase' | 'uart' | 'i2c' | 'spi' | 'video' | 'sense' | 'aux' | 'rf';

export const NET_STYLE: Record<NetClass, { label: string; color: string }> = {
  vbat: { label: t('Battery +'), color: '#ff4d3d' },
  gnd: { label: t('Ground'), color: '#5a646b' },
  '5v': { label: '5 V', color: '#ff9a2e' },
  '12v': { label: '12 V', color: '#ffd23e' },
  signal: { label: t('Motor signal'), color: '#f2f5f7' },
  phase: { label: t('Motor phases'), color: '#7fa8c9' },
  uart: { label: 'UART', color: '#39d98a' },
  i2c: { label: 'I²C', color: '#b18cff' },
  spi: { label: 'SPI', color: '#ff7ac0' },
  video: { label: t('Video'), color: '#dfe36a' },
  sense: { label: t('Current sense'), color: '#8fd3ff' },
  aux: { label: t('LED, buzzer, servo'), color: '#5fd0d6' },
  rf: { label: t('Antenna'), color: '#d9a84a' },
};

const CLASS: Record<PadNet, NetClass> = {
  VBAT: 'vbat', GND: 'gnd', '5V': '5v', '12V': '12v', MOTOR_OUT: 'signal', ESC_SIG: 'signal', PHASE_OUT: 'phase', PHASE_IN: 'phase',
  UART_TX: 'uart', UART_RX: 'uart', SDA: 'i2c', SCL: 'i2c', SPI: 'spi', VID_IN: 'video', VID_OUT: 'video', CURR_OUT: 'sense', CURR_IN: 'sense',
  PWM_OUT: 'aux', PWM_IN: 'aux', LED_OUT: 'aux', LED_IN: 'aux', BUZ_OUT: 'aux', BUZ_IN: 'aux', RF: 'rf',
};

export const netClass = (net: PadNet): NetClass => CLASS[net];

/** The pad a normal wire from `net` goes to. Anything else can still be soldered, it just will not work. */
const PARTNER: Record<PadNet, PadNet> = {
  VBAT: 'VBAT', GND: 'GND', '5V': '5V', '12V': '12V', MOTOR_OUT: 'ESC_SIG', ESC_SIG: 'MOTOR_OUT', PHASE_OUT: 'PHASE_IN', PHASE_IN: 'PHASE_OUT',
  UART_TX: 'UART_RX', UART_RX: 'UART_TX', SDA: 'SDA', SCL: 'SCL', SPI: 'SPI', VID_IN: 'VID_OUT', VID_OUT: 'VID_IN', CURR_OUT: 'CURR_IN', CURR_IN: 'CURR_OUT',
  PWM_OUT: 'PWM_IN', PWM_IN: 'PWM_OUT', LED_OUT: 'LED_IN', LED_IN: 'LED_OUT', BUZ_OUT: 'BUZ_IN', BUZ_IN: 'BUZ_OUT', RF: 'RF',
};

export const belongTogether = (a: PadNet, b: PadNet): boolean => PARTNER[a] === b;

export const padNet = (build: DroneBuild, ref: PadRef): PadNet | null => {
  const part = findPart(build, ref.part);
  return (part && findComponent(part.componentId)?.pads.find((p) => p.id === ref.pad)?.net) ?? null;
};

/** Colour group of a wire. A supply wins over the signal it was soldered to, because that is what flows through it. */
export const wireClass = (build: DroneBuild, wire: Wire): NetClass => {
  const a = padNet(build, wire.a);
  const b = padNet(build, wire.b);
  const pair = [a, b];
  for (const rail of ['VBAT', '12V', '5V', 'GND'] as const) if (pair.includes(rail)) return CLASS[rail];
  return a ? CLASS[a] : 'aux';
};
