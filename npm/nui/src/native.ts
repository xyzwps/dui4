// bun:ffi binding: loads the embedded/bundled nui_ffi dynamic library and encapsulates command sending, event polling, and the thread-safe notification callback.
// P5 only ships the Windows platform package (@nui/core-win32-x64); macOS/Linux platform packages and entry switching are not wired up yet.

import dllPath from "@nui/core-win32-x64/nui_ffi.dll" with { type: "file" };
import { dlopen, JSCallback } from "bun:ffi";
import { decodeOutgoing, encodeCommand } from "./codec";
import { PROTOCOL_VERSION, type Command, type Outgoing } from "./protocol";

const lib = dlopen(dllPath, {
  nui_protocol_version: { args: [], returns: "u32" },
  nui_set_event_sink: { args: ["ptr"], returns: "void" },
  nui_create_window: { args: ["ptr", "u32", "f32", "f32"], returns: "u32" },
  nui_send_command: { args: ["ptr", "u32"], returns: "void" },
  nui_poll_events: { args: ["ptr", "u32"], returns: "u32" },
  nui_shutdown: { args: [], returns: "void" },
});

const hostVersion = lib.symbols.nui_protocol_version();
if (hostVersion !== PROTOCOL_VERSION) {
  throw new Error(`nui 协议版本不匹配：TS 面 ${PROTOCOL_VERSION}，原生库 ${hostVersion}`);
}

type Listener = (msg: Outgoing) => void;

let listener: Listener | null = null;
let sink: JSCallback | null = null;
let pollBuf = new Uint8Array(256);
const titleEncoder = new TextEncoder();

function drainOutgoing(): void {
  for (;;) {
    let n = lib.symbols.nui_poll_events(pollBuf, pollBuf.byteLength);
    if (n === 0) return;
    if (n > pollBuf.byteLength) {
      pollBuf = new Uint8Array(n);
      n = lib.symbols.nui_poll_events(pollBuf, pollBuf.byteLength);
      if (n === 0) return;
    }
    const msg = decodeOutgoing(pollBuf.subarray(0, n));
    listener?.(msg);
  }
}

// Process-wide singleton sink: kept alive after the UI thread exits so pending thread-safe callbacks are never left dangling; reused directly on mount after close.
function ensureSink(): void {
  if (sink) return;
  sink = new JSCallback(
    (_seq: number) => {
      try {
        drainOutgoing();
      } catch (err) {
        // Exceptions must never escape the JSCallback: Bun would terminate the process
        console.error("[nui] 处理原生事件失败：", err);
      }
    },
    { args: ["u32"], returns: "void", threadsafe: true },
  );
  lib.symbols.nui_set_event_sink(sink.ptr!);
}

export function setNativeListener(fn: Listener | null): void {
  listener = fn;
}

export function createNativeWindow(title: string, width: number, height: number): number {
  ensureSink();
  const bytes = titleEncoder.encode(title);
  return lib.symbols.nui_create_window(bytes, bytes.byteLength, width, height);
}

export function sendCommand(cmd: Command): void {
  ensureSink();
  const bytes = encodeCommand(cmd);
  lib.symbols.nui_send_command(bytes, bytes.byteLength);
}

export function drainNativeEvents(): void {
  drainOutgoing();
}

export function shutdownNative(): void {
  lib.symbols.nui_shutdown();
}
