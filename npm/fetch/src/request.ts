// Request: normalized request metadata with a buffered body.

import { AbortSignal } from "./abort";
import { Body, type BodyInit, extractBody } from "./body";
import { Headers, type HeadersInit } from "./headers";
import { URL } from "./url";

const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const NORMALIZED_METHODS = new Set(["DELETE", "GET", "HEAD", "OPTIONS", "POST", "PUT"]);

export type RequestRedirect = "follow" | "manual" | "error";
export type RequestInfo = Request | string | URL;

export interface RequestInit {
  method?: string;
  headers?: HeadersInit;
  body?: BodyInit | null;
  signal?: AbortSignal;
  redirect?: RequestRedirect;
  timeoutMs?: number;
  maxRedirects?: number;
}

export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_MAX_REDIRECTS = 20;

function normalizeMethod(method: string): string {
  const text = String(method);
  if (!TOKEN.test(text)) throw new TypeError(`Invalid HTTP method: ${text}`);
  const upper = text.toUpperCase();
  return NORMALIZED_METHODS.has(upper) ? upper : text;
}

function normalizeRedirect(value: unknown): RequestRedirect {
  if (value === undefined) return "follow";
  if (value === "follow" || value === "manual" || value === "error") return value;
  throw new TypeError(`Invalid redirect mode: ${String(value)}`);
}

function normalizeTimeout(value: unknown): number {
  if (value === undefined) return DEFAULT_TIMEOUT_MS;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new TypeError(`Invalid timeoutMs: ${String(value)}`);
  }
  return Math.floor(value);
}

function normalizeMaxRedirects(value: unknown): number {
  if (value === undefined) return DEFAULT_MAX_REDIRECTS;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new TypeError(`Invalid maxRedirects: ${String(value)}`);
  }
  return value;
}

function resolveUrl(input: RequestInfo): string {
  if (input instanceof Request) return input.url;
  return new URL(String(input)).href;
}

export class Request extends Body {
  readonly method: string;
  readonly url: string;
  readonly headers: Headers;
  readonly signal: AbortSignal;
  readonly redirect: RequestRedirect;
  readonly timeoutMs: number;
  readonly maxRedirects: number;

  constructor(input: RequestInfo, init?: RequestInit) {
    const source = input instanceof Request ? input : null;
    if (source && init?.body === undefined && source.bodyUsed && source._peekBytes() !== null) {
      throw new TypeError("Cannot construct Request from a Request whose body has already been used.");
    }

    const method = normalizeMethod(init?.method ?? source?.method ?? "GET");
    const headers =
      init?.headers !== undefined ? new Headers(init.headers) : source ? new Headers(source.headers) : new Headers();
    const redirect = init?.redirect !== undefined ? normalizeRedirect(init.redirect) : (source?.redirect ?? "follow");
    const timeoutMs =
      init?.timeoutMs !== undefined ? normalizeTimeout(init.timeoutMs) : (source?.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    const maxRedirects =
      init?.maxRedirects !== undefined
        ? normalizeMaxRedirects(init.maxRedirects)
        : (source?.maxRedirects ?? DEFAULT_MAX_REDIRECTS);

    let signal: AbortSignal;
    if (init?.signal !== undefined) {
      if (!(init.signal instanceof AbortSignal)) throw new TypeError("Invalid signal: expected AbortSignal");
      signal = init.signal;
    } else {
      signal = source ? source.signal : new AbortSignal();
    }

    let bytes: Uint8Array | null = null;
    if (init?.body !== undefined && init.body !== null) {
      if (method === "GET" || method === "HEAD") {
        throw new TypeError(`Request with ${method} method cannot have a body.`);
      }
      const extracted = extractBody(init.body);
      bytes = extracted.bytes;
      if (extracted.contentType !== null && !headers.has("content-type")) {
        headers.set("content-type", extracted.contentType);
      }
    } else if (source) {
      const sourceBytes = source._peekBytes();
      if (sourceBytes !== null) bytes = sourceBytes.slice();
    }

    if ((method === "GET" || method === "HEAD") && bytes !== null) {
      throw new TypeError(`Request with ${method} method cannot have a body.`);
    }

    super(bytes);
    this.method = method;
    this.url = resolveUrl(input);
    this.headers = headers;
    this.signal = signal;
    this.redirect = redirect;
    this.timeoutMs = timeoutMs;
    this.maxRedirects = maxRedirects;
  }

  protected contentType(): string {
    return this.headers.get("content-type") ?? "";
  }

  clone(): Request {
    if (this.bodyUsed) throw new TypeError("Cannot clone a Request whose body has already been used.");
    return new Request(this);
  }
}
