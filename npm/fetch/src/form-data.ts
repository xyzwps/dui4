// FormData entries and multipart/form-data encoding.

import { Blob, File } from "./blob";

export type FormDataValue = string | File;

export interface MultipartBody {
  bytes: Uint8Array;
  contentType: string;
}

const encoder = new TextEncoder();

function normalizeName(name: string): string {
  const text = String(name);
  if (/[\r\n]/.test(text)) throw new TypeError("FormData field name must not contain newlines");
  return text;
}

function convertValue(value: unknown, filename?: string): FormDataValue {
  if (value instanceof Blob) {
    const isFile = value instanceof File;
    const resolvedName = filename !== undefined ? String(filename) : isFile ? value.name : "blob";
    const lastModified = isFile ? value.lastModified : Date.now();
    return new File([value._rawBytes()], resolvedName, { type: value.type, lastModified });
  }
  return String(value);
}

export class FormData {
  private list: [string, FormDataValue][] = [];

  append(name: string, value: unknown, filename?: string): void {
    this.list.push([normalizeName(name), convertValue(value, filename)]);
  }

  set(name: string, value: unknown, filename?: string): void {
    const key = normalizeName(name);
    const next = convertValue(value, filename);
    const out: [string, FormDataValue][] = [];
    let replaced = false;
    for (const [n, v] of this.list) {
      if (n !== key) out.push([n, v]);
      else if (!replaced) {
        out.push([n, next]);
        replaced = true;
      }
    }
    if (!replaced) out.push([key, next]);
    this.list = out;
  }

  delete(name: string): void {
    const key = String(name);
    this.list = this.list.filter(([n]) => n !== key);
  }

  get(name: string): FormDataValue | null {
    const key = String(name);
    const found = this.list.find(([n]) => n === key);
    return found ? found[1] : null;
  }

  getAll(name: string): FormDataValue[] {
    const key = String(name);
    return this.list.filter(([n]) => n === key).map(([, v]) => v);
  }

  has(name: string): boolean {
    const key = String(name);
    return this.list.some(([n]) => n === key);
  }

  forEach(callback: (value: FormDataValue, name: string, parent: FormData) => void, thisArg?: unknown): void {
    for (const [name, value] of this.list) callback.call(thisArg, value, name, this);
  }

  *entries(): IterableIterator<[string, FormDataValue]> {
    for (const [name, value] of this.list) yield [name, value];
  }

  *keys(): IterableIterator<string> {
    for (const [name] of this.list) yield name;
  }

  *values(): IterableIterator<FormDataValue> {
    for (const [, value] of this.list) yield value;
  }

  [Symbol.iterator](): IterableIterator<[string, FormDataValue]> {
    return this.entries();
  }

  /** @internal */
  _entries(): [string, FormDataValue][] {
    return this.list;
  }
}

function escapeDisposition(value: string): string {
  return value.replace(/"/g, "%22").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}

export function encodeMultipart(form: FormData): MultipartBody {
  const boundary = `----dui4FormBoundary${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
  const chunks: Uint8Array[] = [];
  let total = 0;
  const push = (value: string | Uint8Array): void => {
    const bytes = typeof value === "string" ? encoder.encode(value) : value;
    chunks.push(bytes);
    total += bytes.length;
  };

  for (const [name, value] of form._entries()) {
    push(`--${boundary}\r\n`);
    if (typeof value === "string") {
      push(`Content-Disposition: form-data; name="${escapeDisposition(name)}"\r\n\r\n`);
      push(value);
      push("\r\n");
    } else {
      const filename = escapeDisposition(value instanceof File ? value.name : "blob");
      push(`Content-Disposition: form-data; name="${escapeDisposition(name)}"; filename="${filename}"\r\n`);
      push(`Content-Type: ${value.type || "application/octet-stream"}\r\n\r\n`);
      push(value._rawBytes());
      push("\r\n");
    }
  }
  push(`--${boundary}--\r\n`);

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return { bytes, contentType: `multipart/form-data; boundary=${boundary}` };
}
