// Host contract: the embedding runtime installs globalThis.__nuiHost before evaluating the app bundle and
// calls globalThis.__nuiPump whenever native events may be queued, keeping @nui/core host-agnostic.

import { decodeOutgoing, encodeCommand } from "./codec";
import { PROTOCOL_VERSION, type Command, type Outgoing } from "./protocol";

export interface NuiHost {
  protocolVersion(): number;
  createWindow(title: string, width: number, height: number): number;
  sendCommand(bytes: Uint8Array): void;
  pollEvent(): Uint8Array | undefined;
  shutdown(): void;
  log(level: number, message: string): void;
}

type Listener = (msg: Outgoing) => void;

let host: NuiHost | null = null;
let listener: Listener | null = null;

function requireHost(): NuiHost {
  if (host) return host;
  const candidate = (globalThis as unknown as { __nuiHost?: NuiHost }).__nuiHost;
  if (!candidate) {
    throw new Error("@nui/core 必须在 nui 宿主运行时中运行");
  }
  const hostVersion = candidate.protocolVersion();
  if (hostVersion !== PROTOCOL_VERSION) {
    throw new Error(`nui 协议版本不匹配：TS 面 ${PROTOCOL_VERSION}，宿主 ${hostVersion}`);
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

export function createNativeWindow(title: string, width: number, height: number): number {
  return requireHost().createWindow(title, width, height);
}

export function sendCommand(cmd: Command): void {
  requireHost().sendCommand(encodeCommand(cmd));
}

export function drainNativeEvents(): void {
  drainOutgoing();
}

export function shutdownNative(): void {
  requireHost().shutdown();
}

(globalThis as unknown as { __nuiPump?: () => void }).__nuiPump = () => {
  try {
    drainOutgoing();
  } catch (err) {
    console.error("[nui] 处理原生事件失败：", err);
  }
};
