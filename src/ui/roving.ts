import type { RefObject } from 'react';
import { useEffect } from 'react';

declare module 'react' {
  interface HTMLAttributes<T> {
    /** https://open-ui.org/components/scoped-focusgroup.explainer/ */
    focusgroup?: string;
    focusgroupstart?: '';
  }
}

const ITEMS = 'button, [role="tab"], input, select';

/**
 * Arrow keys inside a tab list or a toolbar. Browsers with `focusgroup` do this themselves; for the others this hook keeps
 * exactly one item in the tab order.
 */
export const useRovingFocus = (ref: RefObject<HTMLElement | null>, wrap = false): void => {
  useEffect(() => {
    const box = ref.current;
    if (!box || 'focusGroup' in HTMLElement.prototype) return;
    const items = (): HTMLElement[] => [...box.querySelectorAll<HTMLElement>(ITEMS)].filter((e) => e.closest('[role="tablist"],[role="toolbar"]') === box);
    const settle = (active?: HTMLElement): void => {
      const list = items();
      const current = active ?? list.find((e) => e.getAttribute('aria-selected') === 'true') ?? list.find((e) => e.tabIndex === 0) ?? list[0];
      for (const e of list) e.tabIndex = e === current ? 0 : -1;
    };
    settle();
    const onKey = (e: KeyboardEvent): void => {
      const list = items();
      const i = list.indexOf(e.target as HTMLElement);
      // A slider keeps its own arrow keys.
      if (i < 0 || (e.target instanceof HTMLInputElement && e.target.type === 'range')) return;
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      let to = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : step === 0 ? -1 : i + step;
      if (wrap) to = step === 0 ? to : (to + list.length) % list.length;
      const next = list[to];
      if (!next) return;
      e.preventDefault();
      settle(next);
      next.focus();
    };
    const onFocus = (e: FocusEvent): void => {
      if (items().includes(e.target as HTMLElement)) settle(e.target as HTMLElement);
    };
    const watch = new MutationObserver(() => settle());
    watch.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-selected'] });
    box.addEventListener('keydown', onKey);
    box.addEventListener('focusin', onFocus);
    return () => {
      watch.disconnect();
      box.removeEventListener('keydown', onKey);
      box.removeEventListener('focusin', onFocus);
    };
  }, [ref, wrap]);
};
