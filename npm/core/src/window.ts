// Native window state and controls: caption-button actions and the reactive maximized flag.

import { sendCommand } from "./native";
import type { WindowAction } from "./protocol";

let maximized = false;
const listeners = new Set<() => void>();

const ACTIONS: Record<"minimize" | "toggleMaximize" | "close", WindowAction> = {
  minimize: 0,
  toggleMaximize: 1,
  close: 2,
};

function sendWindowAction(action: "minimize" | "toggleMaximize" | "close"): void {
  sendCommand({ type: "windowAction", action: ACTIONS[action] });
}

export function minimizeWindow(): void {
  sendWindowAction("minimize");
}

export function toggleMaximizeWindow(): void {
  sendWindowAction("toggleMaximize");
}

export function closeWindow(): void {
  sendWindowAction("close");
}

export function isWindowMaximized(): boolean {
  return maximized;
}

export function onWindowStateChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

// Host-driven: reflects the native window's maximized state.
export function setWindowMaximized(value: boolean): void {
  if (maximized === value) return;
  maximized = value;
  for (const fn of [...listeners]) fn();
}
