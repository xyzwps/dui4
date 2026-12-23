// bun:ffi 绑定：加载内嵌/包内的 nui_ffi 动态库，收拢命令发送、事件轮询与线程安全通知回调。
// P5 只配了 Windows 平台包（@nui/core-win32-x64）；macOS/Linux 平台包与入口切换尚未接入。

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

// 进程级单例 sink：UI 线程退出后仍保留，避免 pending 的线程安全回调悬空；close 后再次 mount 直接复用。
function ensureSink(): void {
  if (sink) return;
  sink = new JSCallback(
    (_seq: number) => {
      try {
        drainOutgoing();
      } catch (err) {
        // 异常绝不能穿出 JSCallback：Bun 会直接终止进程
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
