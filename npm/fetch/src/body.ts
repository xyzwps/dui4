// Body extraction, buffered Body mixin, and text helpers shared by Request and Response.

import { Blob } from "./blob";
import { encodeMultipart, FormData } from "./form-data";
import { URLSearchParams } from "./url";

export type BodyInit = string | URLSearchParams | Blob | FormData | ArrayBuffer | ArrayBufferView;

export interface ExtractedBody {
  bytes: Uint8Array;
  contentType: string | null;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function extractBody(body: BodyInit): ExtractedBody {
  if (typeof body === "string") {
    return { bytes: encoder.encode(body), contentType: "text/plain;charset=UTF-8" };
  }
  if (body instanceof URLSearchParams) {
    return {
      bytes: encoder.encode(body.toString()),
      contentType: "application/x-www-form-urlencoded;charset=UTF-8",
    };
  }
  if (body instanceof FormData) {
    const multipart = encodeMultipart(body);
    return { bytes: multipart.bytes, contentType: multipart.contentType };
  }
  if (body instanceof Blob) {
    return { bytes: body._rawBytes().slice(), contentType: body.type || null };
  }
  if (body instanceof ArrayBuffer) {
    return { bytes: new Uint8Array(body).slice(), contentType: null };
  }
  if (ArrayBuffer.isView(body)) {
    return {
      bytes: new Uint8Array(body.buffer, body.byteOffset, body.byteLength).slice(),
      contentType: null,
    };
  }
  throw new TypeError("Unsupported body type");
}

export function decodeUtf8(bytes: Uint8Array): string {
  return decoder.decode(bytes);
}

export abstract class Body {
  protected bodyBytes: Uint8Array | null;
  protected bodyUsedFlag = false;

  protected constructor(bytes: Uint8Array | null) {
    this.bodyBytes = bytes;
  }

  get bodyUsed(): boolean {
    return this.bodyUsedFlag;
  }

  get body(): null {
    return null;
  }

  protected abstract contentType(): string;

  protected consume(): Uint8Array {
    if (this.bodyUsedFlag) throw new TypeError("Body has already been consumed.");
    this.bodyUsedFlag = true;
    return this.bodyBytes ?? new Uint8Array(0);
  }

  protected cloneBytes(): Uint8Array | null {
    if (this.bodyUsedFlag) throw new TypeError("Body has already been consumed.");
    return this.bodyBytes ? this.bodyBytes.slice() : null;
  }

  /** @internal */
  _peekBytes(): Uint8Array | null {
    return this.bodyBytes;
  }

  /** @internal */
  _takeBodyForSend(): Uint8Array | null {
    if (this.bodyUsedFlag) throw new TypeError("Body has already been consumed.");
    this.bodyUsedFlag = true;
    return this.bodyBytes ? this.bodyBytes.slice() : null;
  }

  text(): Promise<string> {
    try {
      return Promise.resolve(decodeUtf8(this.consume()));
    } catch (err) {
      return Promise.reject(err);
    }
  }

  json(): Promise<unknown> {
    try {
      const text = decodeUtf8(this.consume());
      return Promise.resolve(JSON.parse(text));
    } catch (err) {
      return Promise.reject(err);
    }
  }

  arrayBuffer(): Promise<ArrayBuffer> {
    try {
      return Promise.resolve(this.consume().slice().buffer);
    } catch (err) {
      return Promise.reject(err);
    }
  }

  bytes(): Promise<Uint8Array> {
    try {
      return Promise.resolve(this.consume().slice());
    } catch (err) {
      return Promise.reject(err);
    }
  }

  blob(): Promise<Blob> {
    try {
      const bytes = this.consume();
      return Promise.resolve(new Blob([bytes.slice()], { type: this.contentType() }));
    } catch (err) {
      return Promise.reject(err);
    }
  }
}
