// Blob / File: in-memory byte containers used by bodies and FormData.

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export type BlobPart = string | Blob | ArrayBuffer | ArrayBufferView;

function normalizeType(type: string): string {
  const text = String(type);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) return "";
  }
  return text.toLowerCase();
}

export function blobPartToBytes(part: BlobPart): Uint8Array {
  if (typeof part === "string") return encoder.encode(part);
  if (part instanceof Blob) return part._rawBytes().slice();
  if (part instanceof ArrayBuffer) return new Uint8Array(part).slice();
  if (ArrayBuffer.isView(part)) {
    return new Uint8Array(part.buffer, part.byteOffset, part.byteLength).slice();
  }
  throw new TypeError("Unsupported Blob part");
}

export class Blob {
  private readonly data: Uint8Array;
  readonly type: string;

  constructor(parts: BlobPart[] = [], options?: { type?: string }) {
    if (!Array.isArray(parts)) throw new TypeError("Blob parts must be an array");
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (const part of parts) {
      const chunk = blobPartToBytes(part);
      chunks.push(chunk);
      total += chunk.length;
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    this.data = merged;
    this.type = normalizeType(options?.type ?? "");
  }

  get size(): number {
    return this.data.length;
  }

  slice(start = 0, end = this.size, contentType = ""): Blob {
    const size = this.size;
    let from = Math.trunc(Number(start)) || 0;
    let to = end === undefined ? size : Math.trunc(Number(end)) || 0;
    if (from < 0) from = Math.max(size + from, 0);
    else from = Math.min(from, size);
    if (to < 0) to = Math.max(size + to, 0);
    else to = Math.min(to, size);
    if (to < from) to = from;
    return new Blob([this.data.subarray(from, to)], { type: String(contentType) });
  }

  text(): Promise<string> {
    return Promise.resolve(decoder.decode(this.data));
  }

  arrayBuffer(): Promise<ArrayBuffer> {
    return Promise.resolve(this.data.slice().buffer);
  }

  bytes(): Promise<Uint8Array> {
    return Promise.resolve(this.data.slice());
  }

  /** @internal */
  _rawBytes(): Uint8Array {
    return this.data;
  }
}

export class File extends Blob {
  readonly name: string;
  readonly lastModified: number;

  constructor(parts: BlobPart[], name: string, options?: { type?: string; lastModified?: number }) {
    super(parts, options);
    this.name = String(name);
    this.lastModified = options?.lastModified ?? Date.now();
  }
}
