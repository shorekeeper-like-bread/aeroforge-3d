import { create } from 'zustand';

export type NoticeTone = 'info' | 'ok' | 'warn' | 'bad';

interface Notice {
  readonly id: number;
  readonly text: string;
  readonly tone: NoticeTone;
}

let next = 1;
let timer = 0;

/** The one line of feedback at the lower edge of the window; also what a screen reader announces. */
export const useNotice = create<{ notice: Notice | null }>()(() => ({ notice: null }));

export const notify = (text: string, tone: NoticeTone = 'info'): void => {
  window.clearTimeout(timer);
  useNotice.setState({ notice: { id: next++, text, tone } });
  timer = window.setTimeout(() => useNotice.setState({ notice: null }), 3200 + text.length * 45);
};

export const dismissNotice = (): void => {
  window.clearTimeout(timer);
  useNotice.setState({ notice: null });
};
