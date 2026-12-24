// Response: buffered HTTP response with status, headers, and body helpers.

import { Body, extractBody, type BodyInit, type ExtractedBody } from "./body";
import { Headers, type HeadersInit } from "./headers";

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

export interface ResponseInit {
  status?: number;
  statusText?: string;
  headers?: HeadersInit;
}

export interface HostResponseMeta {
  status: number;
  statusText: string;
  url: string;
  redirected: boolean;
  headers: [string, string][];
  body: Uint8Array;
}

export class Response extends Body {
  readonly status: number;
  readonly statusText: string;
  readonly headers: Headers;
  readonly url: string = "";
  readonly redirected: boolean = false;
  readonly type: string = "default";

  constructor(body?: BodyInit | null, init?: ResponseInit) {
    const status = init?.status ?? 200;
    if (typeof status !== "number" || !Number.isInteger(status) || status < 200 || status > 599) {
      throw new RangeError(`Invalid response status: ${String(status)}`);
    }
    const statusText = init?.statusText ?? "";
    if (/[\r\n]/.test(statusText)) throw new TypeError("Invalid response statusText");
    const headers = new Headers(init?.headers);

    let bytes: Uint8Array | null = null;
    if (body !== undefined && body !== null) {
      if (NULL_BODY_STATUSES.has(status)) {
        throw new TypeError(`Response with status ${status} cannot have a body.`);
      }
      const extracted: ExtractedBody = extractBody(body);
      bytes = extracted.bytes;
      if (extracted.contentType !== null && !headers.has("content-type")) {
        headers.set("content-type", extracted.contentType);
      }
    }

    super(bytes);
    this.status = status;
    this.statusText = statusText;
    this.headers = headers;
  }

  get ok(): boolean {
    return this.status >= 200 && this.status < 300;
  }

  protected contentType(): string {
    return this.headers.get("content-type") ?? "";
  }

  clone(): Response {
    if (this.bodyUsed) throw new TypeError("Cannot clone a Response whose body has already been used.");
    const clone = new Response(this.cloneBytes(), {
      status: this.status,
      statusText: this.statusText,
      headers: this.headers,
    });
    Object.assign(clone, { url: this.url, redirected: this.redirected, type: this.type });
    return clone;
  }

  static json(data: unknown, init?: ResponseInit): Response {
    const text = JSON.stringify(data);
    const headers = new Headers(init?.headers);
    if (!headers.has("content-type")) headers.set("content-type", "application/json");
    return new Response(text === undefined ? "" : text, { ...init, headers });
  }

  /** @internal */
  static _fromHost(meta: HostResponseMeta): Response {
    const response = new Response(null, {
      status: meta.status,
      statusText: meta.statusText,
      headers: Headers._fromRaw(meta.headers),
    });
    response.bodyBytes = meta.body;
    Object.assign(response, { url: meta.url, redirected: meta.redirected, type: "basic" });
    return response;
  }
}
