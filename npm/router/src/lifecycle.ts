import type { BeforeLeaveLifecycle, BeforeLeaveListener, NavigateOptions } from "./types";

export function createBeforeLeave(): BeforeLeaveLifecycle {
  const listeners = new Set<BeforeLeaveListener>();
  function subscribe(listener: BeforeLeaveListener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }
  let ignore = false;
  function confirm(to: string | number, options?: Partial<NavigateOptions>): boolean {
    if (ignore) {
      ignore = false;
      return true;
    }
    let defaultPrevented = false;
    const event = {
      to,
      options,
      get defaultPrevented() {
        return defaultPrevented;
      },
      preventDefault: () => {
        defaultPrevented = true;
      },
    };
    for (const l of listeners) {
      l.listener({
        ...event,
        from: l.location,
        retry: (force?: boolean) => {
          if (force) ignore = true;
          if (typeof to === "number") l.navigate(to);
          else l.navigate(to, { ...options, resolve: false });
        },
      });
    }
    return !defaultPrevented;
  }
  return {
    subscribe,
    confirm,
  };
}
