import { createSignal, onCleanup, type Element as SolidElement, untrack } from "solid-js";
import { type BaseRouterProps, createRouterComponent } from "./components";
import type { LocationChange, RouterContext, RouterUtils } from "./types";

export interface RouterConfig {
  get: () => string | LocationChange;
  set: (next: LocationChange) => void;
  init?: (notify: (value?: string | LocationChange) => void) => () => void;
  create?: (router: RouterContext) => void;
  utils?: Partial<RouterUtils>;
}

export function createRouter(config: RouterConfig): (props: BaseRouterProps) => SolidElement {
  let ignore = false;
  const wrap = (value: string | LocationChange): LocationChange => (typeof value === "string" ? { value } : value);
  const [rawSource, setRawSource] = createSignal(wrap(config.get()), {
    equals: (a, b) => a.value === b.value && a.state === b.state,
    ownedWrite: true,
  });
  const source = (): LocationChange => rawSource();
  const setSource = (next: LocationChange): LocationChange => {
    if (!ignore) config.set(next);
    setRawSource(next);
    return next;
  };
  if (config.init) {
    const unsubscribe = config.init((value = config.get()) => {
      ignore = true;
      try {
        setRawSource(wrap(value));
      } finally {
        ignore = false;
      }
    });
    onCleanup(unsubscribe);
  }
  return createRouterComponent({
    signal: [source, setSource],
    create: config.create,
    utils: config.utils,
  });
}

export type MemoryHistory = {
  get: () => string;
  set: (change: LocationChange) => void;
  go: (delta: number) => void;
  listen: (listener: (value: string) => void) => () => void;
};

export function createMemoryHistory() {
  const entries = ["/"];
  let index = 0;
  const listeners: ((value: string) => void)[] = [];
  const go = (n: number) => {
    index = Math.max(0, Math.min(index + n, entries.length - 1));
    const value = entries[index]!;
    for (const listener of listeners) listener(value);
  };
  return {
    get: () => entries[index]!,
    set: ({ value, replace }: LocationChange) => {
      if (replace) {
        entries[index] = value;
      } else {
        entries.splice(index + 1, entries.length - index, value);
        index++;
      }
      for (const listener of listeners) listener(value);
    },
    back: () => {
      go(-1);
    },
    forward: () => {
      go(1);
    },
    go,
    listen: (listener: (value: string) => void) => {
      listeners.push(listener);
      return () => {
        const idx = listeners.indexOf(listener);
        if (idx >= 0) listeners.splice(idx, 1);
      };
    },
  };
}

export type MemoryRouterProps = BaseRouterProps & {
  history?: MemoryHistory;
};

export function MemoryRouter(props: MemoryRouterProps): SolidElement {
  const memoryHistory = untrack(() => props.history) ?? createMemoryHistory();
  return createRouter({
    get: memoryHistory.get,
    set: memoryHistory.set,
    init: memoryHistory.listen,
    utils: {
      go: memoryHistory.go,
    },
  })(props);
}
