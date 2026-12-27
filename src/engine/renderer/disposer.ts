interface Disposable {
  dispose(): void;
}

/** Collects everything a view allocates (GPU resources, listeners, timers) so that leaving a workspace frees all of it. */
export class Disposer {
  private items: Disposable[] = [];
  private closed = false;

  own<T extends Disposable>(item: T): T {
    if (this.closed) {
      item.dispose();
      return item;
    }
    this.items.push(item);
    return item;
  }

  /** Runs `fn` when the owner is disposed. */
  defer(fn: () => void): void {
    this.own({ dispose: fn });
  }

  listen<K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions): void;
  listen<K extends keyof WindowEventMap>(target: Window, type: K, fn: (e: WindowEventMap[K]) => void, options?: AddEventListenerOptions): void;
  listen<K extends keyof DocumentEventMap>(target: Document, type: K, fn: (e: DocumentEventMap[K]) => void, options?: AddEventListenerOptions): void;
  listen(target: EventTarget, type: string, fn: (e: never) => void, options?: AddEventListenerOptions): void {
    target.addEventListener(type, fn as EventListener, options);
    this.defer(() => target.removeEventListener(type, fn as EventListener, options));
  }

  dispose(): void {
    this.closed = true;
    const items = this.items;
    this.items = [];
    for (let i = items.length - 1; i >= 0; i--) items[i]!.dispose();
  }
}
