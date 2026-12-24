// Raw host access for the HTTP capability: request tracking and the per-tick completion pump.

import { decodeHttpResponse, type HttpResponseWire } from "./codec";

export interface Dui4FetchHost {
  httpStart(bytes: Uint8Array): number;
  httpAbort(id: number): void;
  pollHttp(): Uint8Array | undefined;
  parseUrl(input: string, base: string): string | null;
}

interface PendingEntry {
  resolve: (msg: HttpResponseWire) => void;
  reject: (err: unknown) => void;
}

const pending = new Map<number, PendingEntry>();

export function getFetchHost(): Dui4FetchHost {
  const candidate = (globalThis as unknown as { __dui4Host?: Partial<Dui4FetchHost> }).__dui4Host;
  if (!candidate || typeof candidate.httpStart !== "function" || typeof candidate.pollHttp !== "function") {
    throw new TypeError("@dui4/fetch requires the dui4 host HTTP capability");
  }
  if (typeof candidate.httpAbort !== "function") {
    throw new TypeError("@dui4/fetch requires host.httpAbort");
  }
  return candidate as Dui4FetchHost;
}

export function trackPending(id: number, entry: PendingEntry): void {
  pending.set(id, entry);
}

export function untrackPending(id: number): boolean {
  return pending.delete(id);
}

export function drainHttp(): void {
  let host: Dui4FetchHost;
  try {
    host = getFetchHost();
  } catch {
    return;
  }
  for (;;) {
    let bytes: Uint8Array | undefined;
    try {
      bytes = host.pollHttp();
    } catch (err) {
      console.error("[dui4/fetch] pollHttp failed:", err);
      return;
    }
    if (!bytes) return;
    let msg: HttpResponseWire;
    try {
      msg = decodeHttpResponse(bytes);
    } catch (err) {
      console.error("[dui4/fetch] invalid host response:", err);
      continue;
    }
    const entry = pending.get(msg.id);
    if (!entry) continue;
    pending.delete(msg.id);
    try {
      entry.resolve(msg);
    } catch (err) {
      console.error("[dui4/fetch] pending handler failed:", err);
    }
  }
}

const globalScope = globalThis as unknown as { __dui4PumpHttp?: () => void };
if (typeof globalScope.__dui4PumpHttp !== "function") {
  globalScope.__dui4PumpHttp = drainHttp;
}
