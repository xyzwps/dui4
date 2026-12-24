// fetch: bridge Request/Response over the host HTTP capability.

import { abortError } from "./abort";
import {
  encodeHttpRequest,
  ERROR_TIMEOUT,
  REDIRECT_ERROR,
  REDIRECT_FOLLOW,
  REDIRECT_MANUAL,
  type HttpResponseWire,
} from "./codec";
import { DOMException } from "./dom-exception";
import { getFetchHost, trackPending, untrackPending, type Dui4FetchHost } from "./host";
import { Request, type RequestInit, type RequestInfo, type RequestRedirect } from "./request";
import { Response } from "./response";

export type FetchInput = RequestInfo;

function redirectMode(mode: RequestRedirect): number {
  if (mode === "manual") return REDIRECT_MANUAL;
  if (mode === "error") return REDIRECT_ERROR;
  return REDIRECT_FOLLOW;
}

function send(request: Request): Promise<Response> {
  const signal = request.signal;
  if (signal.aborted) return Promise.reject(signal.reason ?? abortError());

  let body: Uint8Array | null;
  try {
    body = request._takeBodyForSend();
  } catch (err) {
    return Promise.reject(err);
  }

  let host: Dui4FetchHost;
  try {
    host = getFetchHost();
  } catch (err) {
    return Promise.reject(err);
  }

  const wire = encodeHttpRequest({
    method: request.method,
    url: request.url,
    headers: request.headers._rawEntries(),
    body: body ?? new Uint8Array(0),
    timeoutMs: request.timeoutMs,
    redirect: redirectMode(request.redirect),
    maxRedirects: request.maxRedirects,
  });

  return new Promise<Response>((resolve, reject) => {
    let settled = false;
    let id = 0;
    const onAbort = (): void => {
      if (settled) return;
      settled = true;
      untrackPending(id);
      try {
        host.httpAbort(id);
      } catch (err) {
        console.error("[dui4/fetch] httpAbort failed:", err);
      }
      reject(signal.reason ?? abortError());
    };
    const cleanup = (): void => {
      signal.removeEventListener("abort", onAbort);
    };
    const settleReject = (err: unknown): void => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    try {
      id = host.httpStart(wire);
    } catch (err) {
      settleReject(err);
      return;
    }
    if (typeof id !== "number" || !Number.isInteger(id) || id <= 0) {
      settleReject(new TypeError("fetch failed: host rejected the request"));
      return;
    }
    if (signal.aborted) {
      onAbort();
      return;
    }

    trackPending(id, {
      resolve: (msg: HttpResponseWire) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (msg.type === "error") {
          if (msg.errorKind === ERROR_TIMEOUT) {
            reject(new DOMException(msg.message || "The operation timed out.", "TimeoutError"));
          } else {
            reject(new TypeError(`fetch failed: ${msg.message || "network error"}`));
          }
          return;
        }
        try {
          resolve(
            Response._fromHost({
              status: msg.status,
              statusText: msg.statusText,
              url: msg.url,
              redirected: msg.redirected,
              headers: msg.headers,
              body: msg.body,
            }),
          );
        } catch (err) {
          reject(err);
        }
      },
      reject: settleReject,
    });

    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) onAbort();
  });
}

export function fetch(input: FetchInput, init?: RequestInit): Promise<Response> {
  let request: Request;
  try {
    request = input instanceof Request && init === undefined ? input : new Request(input, init);
  } catch (err) {
    return Promise.reject(err);
  }
  return send(request);
}
