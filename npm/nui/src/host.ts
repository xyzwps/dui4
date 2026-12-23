// Window session: creates the native window, sends batched commands, and manages the callback registry and close flow; shared by the built-in runtime and the Solid binding.

import { createNativeWindow, drainNativeEvents, sendCommand, setNativeListener, shutdownNative } from "./native";
import type { Command, Outgoing, TreeOp } from "./protocol";
import { setTheme, type ThemeInput } from "./theme";

export type CallbackHandler = (text: string) => void;

export interface HostOptions {
  title: string;
  width: number;
  height: number;
  theme?: ThemeInput;
  onClose?: () => void;
}

let activeHost: Host | null = null;

export class Host {
  readonly windowId: number;
  private callbacks = new Map<number, CallbackHandler>();
  private keepalive: ReturnType<typeof setInterval> | null = null;
  private _closed = false;
  private readonly options: HostOptions;

  private constructor(options: HostOptions) {
    this.options = options;
    setNativeListener((msg) => this.handleOutgoing(msg));
    try {
      this.windowId = createNativeWindow(options.title, options.width, options.height);
      if (this.windowId === 0xffffffff) throw new Error("创建窗口失败");
    } catch (err) {
      setNativeListener(null);
      throw err;
    }
    if (options.theme !== undefined) setTheme(options.theme);
    this.keepalive = setInterval(() => {}, 1 << 30);
  }

  static open(options: HostOptions): Host {
    if (activeHost) throw new Error("当前进程已有一个 nui 窗口");
    const host = new Host(options);
    activeHost = host;
    return host;
  }

  get closed(): boolean {
    return this._closed;
  }

  registerCallback(nodeId: number, slot: number, handler: CallbackHandler | null): number | null {
    const cid = (nodeId * 4 + slot) >>> 0;
    if (handler) {
      this.callbacks.set(cid, handler);
      return cid;
    }
    this.callbacks.delete(cid);
    return null;
  }

  releaseCallbacks(nodeId: number): void {
    for (let slot = 0; slot < 4; slot++) this.callbacks.delete((nodeId * 4 + slot) >>> 0);
  }

  patch(ops: TreeOp[]): void {
    if (this._closed || ops.length === 0) return;
    try {
      const cmd: Command = { type: "patch", window: this.windowId, ops };
      sendCommand(cmd);
    } catch (err) {
      console.error("[nui] 发送 Patch 失败：", err);
    }
  }

  close(): void {
    if (this._closed) return;
    try {
      shutdownNative();
    } catch (err) {
      console.error("[nui] 关闭原生线程失败：", err);
    }
    try {
      drainNativeEvents();
    } catch (err) {
      console.error("[nui] 排空原生事件失败：", err);
    }
    this.handleClosed();
  }

  private handleClosed(): void {
    if (this._closed) return;
    this._closed = true;
    if (this.keepalive !== null) {
      clearInterval(this.keepalive);
      this.keepalive = null;
    }
    try {
      shutdownNative();
    } catch (err) {
      console.error("[nui] 关闭原生线程失败：", err);
    }
    activeHost = null;
    setNativeListener(null);
    try {
      this.options.onClose?.();
    } catch (err) {
      console.error("[nui] onClose 回调失败：", err);
    }
  }

  private handleOutgoing(msg: Outgoing): void {
    if (msg.type !== "eventBatch") return;
    for (const ev of msg.batch.events) {
      if (ev.type === "callback") {
        const handler = this.callbacks.get(ev.id);
        if (handler) {
          try {
            handler(ev.text ?? "");
          } catch (err) {
            console.error("[nui] 回调执行失败：", err);
          }
        }
      } else if (ev.type === "closed" && !this._closed) {
        this.handleClosed();
      }
    }
  }
}
