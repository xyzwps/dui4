// Host contract: the embedding runtime installs globalThis.__dui4Host before evaluating the app bundle and
// calls globalThis.__dui4Pump whenever native events may be queued, keeping @dui4/core host-agnostic.

import { decodeOutgoing, encodeCommand } from "./codec";
import { type Command, type Outgoing, PROTOCOL_VERSION } from "./protocol";

export interface Dui4Host {
  protocolVersion(): number;
  createWindow(title: string, width: number, height: number, decorations: boolean): number;
  sendCommand(bytes: Uint8Array): void;
  pollEvent(): Uint8Array | undefined;
  listFonts(): string;
  shutdown(): void;
  log(level: number, message: string): void;
}

type Listener = (msg: Outgoing) => void;

let host: Dui4Host | null = null;
let listener: Listener | null = null;

function requireHost(): Dui4Host {
  if (host) return host;
  const candidate = (globalThis as unknown as { __dui4Host?: Dui4Host }).__dui4Host;
  if (!candidate) {
    throw new Error("@dui4/core 必须在 dui4 宿主运行时中运行");
  }
  const hostVersion = candidate.protocolVersion();
  if (hostVersion !== PROTOCOL_VERSION) {
    throw new Error(`dui4 协议版本不匹配：TS 面 ${PROTOCOL_VERSION}，宿主 ${hostVersion}`);
  }
  host = candidate;
  return host;
}

function drainOutgoing(): void {
  const native = requireHost();
  for (;;) {
    const bytes = native.pollEvent();
    if (!bytes) return;
    const msg = decodeOutgoing(bytes);
    listener?.(msg);
  }
}

export function setNativeListener(fn: Listener | null): void {
  listener = fn;
}

export function createNativeWindow(title: string, width: number, height: number, decorations: boolean): number {
  return requireHost().createWindow(title, width, height, decorations);
}

export function sendCommand(cmd: Command): void {
  requireHost().sendCommand(encodeCommand(cmd));
}

export function drainNativeEvents(): void {
  drainOutgoing();
}

export function listNativeFonts(): string[] {
  const raw = requireHost().listFonts();
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((name): name is string => typeof name === "string" && name !== "");
}

export function shutdownNative(): void {
  requireHost().shutdown();
}

(globalThis as unknown as { __dui4Pump?: () => void }).__dui4Pump = () => {
  try {
    drainOutgoing();
  } catch (err) {
    console.error("[dui4] 处理原生事件失败：", err);
  }
};
