// Minimal AbortController / AbortSignal with event listener support.

import { DOMException } from "./dom-exception";

export interface AbortEvent {
  type: "abort";
  target: AbortSignal;
}

type AbortListener = ((event: AbortEvent) => void) | { handleEvent(event: AbortEvent): void };

interface ListenerRecord {
  listener: AbortListener;
  fn: (event: AbortEvent) => void;
  once: boolean;
}

function wrapListener(listener: AbortListener): (event: AbortEvent) => void {
  if (typeof listener === "function") return listener;
  return (event) => listener.handleEvent(event);
}

export function abortError(): DOMException {
  return new DOMException("The operation was aborted.", "AbortError");
}

export class AbortSignal {
  private _aborted = false;
  private _reason: unknown = undefined;
  private listeners = new Set<ListenerRecord>();
  onabort: ((event: AbortEvent) => void) | null = null;

  get aborted(): boolean {
    return this._aborted;
  }

  get reason(): unknown {
    return this._reason;
  }

  throwIfAborted(): void {
    if (this._aborted) throw this._reason;
  }

  addEventListener(
    type: string,
    listener: AbortListener | null,
    options?: boolean | { once?: boolean },
  ): void {
    if (type !== "abort" || !listener) return;
    const once = typeof options === "object" && options !== null ? !!options.once : false;
    this.listeners.add({ listener, fn: wrapListener(listener), once });
  }

  removeEventListener(type: string, listener: AbortListener | null): void {
    if (type !== "abort" || !listener) return;
    for (const record of Array.from(this.listeners)) {
      if (record.listener === listener) this.listeners.delete(record);
    }
  }

  /** @internal */
  _abort(reason: unknown): void {
    if (this._aborted) return;
    this._aborted = true;
    this._reason = reason;
    const event: AbortEvent = { type: "abort", target: this };
    const onabort = this.onabort;
    if (onabort) {
      try {
        onabort(event);
      } catch (err) {
        console.error("[dui4/fetch] abort listener failed:", err);
      }
    }
    for (const record of Array.from(this.listeners)) {
      if (record.once) this.listeners.delete(record);
      try {
        record.fn(event);
      } catch (err) {
        console.error("[dui4/fetch] abort listener failed:", err);
      }
    }
    this.listeners.clear();
  }

  static abort(reason?: unknown): AbortSignal {
    const signal = new AbortSignal();
    signal._abort(reason ?? abortError());
    return signal;
  }

  static timeout(ms: number): AbortSignal {
    const signal = new AbortSignal();
    setTimeout(() => {
      signal._abort(new DOMException("The operation timed out.", "TimeoutError"));
    }, Number(ms));
    return signal;
  }
}

export class AbortController {
  readonly signal = new AbortSignal();

  abort(reason?: unknown): void {
    this.signal._abort(reason ?? abortError());
  }
}
