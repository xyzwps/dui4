// Binary codec for the host HTTP capability; mirrors crates/dui4-qjs/src/http.rs.
// Keep the field order and tags in sync with the Rust encoder.

export const CODEC_VERSION = 1;

export const REDIRECT_FOLLOW = 0;
export const REDIRECT_MANUAL = 1;
export const REDIRECT_ERROR = 2;

export const ERROR_NETWORK = 0;
export const ERROR_TIMEOUT = 1;
export const ERROR_TOO_LARGE = 2;
export const ERROR_INVALID_URL = 3;
export const ERROR_REDIRECT = 4;
export const ERROR_TOO_MANY_REDIRECTS = 5;

export interface HttpRequestWire {
  method: string;
  url: string;
  headers: [string, string][];
  body: Uint8Array;
  timeoutMs: number;
  redirect: number;
  maxRedirects: number;
}

export type HttpResponseWire =
  | {
      type: "response";
      id: number;
      status: number;
      statusText: string;
      url: string;
      redirected: boolean;
      headers: [string, string][];
      body: Uint8Array;
    }
  | {
      type: "error";
      id: number;
      errorKind: number;
      message: string;
    };

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

class Writer {
  private buf = new Uint8Array(128);
  private len = 0;

  private ensure(n: number): void {
    const need = this.len + n;
    if (need <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < need) cap *= 2;
    const next = new Uint8Array(cap);
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
  }

  u8(value: number): void {
    this.ensure(1);
    this.buf[this.len++] = value & 0xff;
  }

  varint(value: number): void {
    if (!Number.isInteger(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) {
      throw new RangeError(`varint out of range: ${value}`);
    }
    let n = value;
    while (n >= 0x80) {
      this.u8((n % 128) | 0x80);
      n = Math.floor(n / 128);
    }
    this.u8(n);
  }

  bytes(value: Uint8Array): void {
    this.varint(value.length);
    this.ensure(value.length);
    this.buf.set(value, this.len);
    this.len += value.length;
  }

  str(value: string): void {
    this.bytes(textEncoder.encode(value));
  }

  finish(): Uint8Array {
    return this.buf.slice(0, this.len);
  }
}

class Reader {
  private pos = 0;

  constructor(private readonly buf: Uint8Array) {}

  u8(): number {
    if (this.pos >= this.buf.length) throw new Error("http message truncated");
    return this.buf[this.pos++]!;
  }

  varint(): number {
    let result = 0;
    let scale = 1;
    for (;;) {
      const byte = this.u8();
      result += (byte & 0x7f) * scale;
      if ((byte & 0x80) === 0) return result;
      scale *= 128;
      if (scale > Number.MAX_SAFE_INTEGER) throw new Error("varint too long");
    }
  }

  len(): number {
    const value = this.varint();
    if (value > this.buf.length - this.pos) throw new Error("http message truncated");
    return value;
  }

  str(): string {
    const len = this.len();
    const slice = this.buf.subarray(this.pos, this.pos + len);
    this.pos += len;
    return textDecoder.decode(slice);
  }

  bytes(): Uint8Array {
    const len = this.len();
    const slice = this.buf.subarray(this.pos, this.pos + len);
    this.pos += len;
    return slice;
  }

  bool(): boolean {
    const value = this.u8();
    if (value > 1) throw new Error(`invalid bool byte: ${value}`);
    return value === 1;
  }

  finish(): void {
    if (this.pos !== this.buf.length) {
      throw new Error(`${this.buf.length - this.pos} trailing bytes`);
    }
  }
}

export function encodeHttpRequest(request: HttpRequestWire): Uint8Array {
  const w = new Writer();
  w.varint(CODEC_VERSION);
  w.str(request.method);
  w.str(request.url);
  w.varint(request.headers.length);
  for (const [name, value] of request.headers) {
    w.str(name);
    w.str(value);
  }
  w.bytes(request.body);
  w.varint(request.timeoutMs);
  w.u8(request.redirect);
  w.varint(request.maxRedirects);
  return w.finish();
}

export function decodeHttpResponse(bytes: Uint8Array): HttpResponseWire {
  const r = new Reader(bytes);
  const version = r.varint();
  if (version !== CODEC_VERSION) {
    throw new Error(`http codec version mismatch: expected ${CODEC_VERSION}, got ${version}`);
  }
  const id = r.varint();
  const kind = r.u8();
  if (kind === 0) {
    const status = r.varint();
    const statusText = r.str();
    const url = r.str();
    const redirected = r.bool();
    const headerCount = r.varint();
    const headers: [string, string][] = [];
    for (let i = 0; i < headerCount; i++) headers.push([r.str(), r.str()]);
    const body = r.bytes();
    r.finish();
    return { type: "response", id, status, statusText, url, redirected, headers, body };
  }
  if (kind === 1) {
    const errorKind = r.u8();
    const message = r.str();
    r.finish();
    return { type: "error", id, errorKind, message };
  }
  throw new Error(`unknown http response kind: ${kind}`);
}
