// Header list with case-insensitive names, multi-values, and WHATWG-style iteration order.

const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

function normalizeName(name: string): string {
  const value = String(name);
  if (!TOKEN.test(value)) throw new TypeError(`Invalid header name: ${value}`);
  return value.toLowerCase();
}

function normalizeValue(value: string): string {
  const text = String(value).replace(/^[\t\n\r ]+|[\t\n\r ]+$/g, "");
  if (/[\r\n]/.test(text)) throw new TypeError("Invalid header value");
  return text;
}

export type HeadersInit = Headers | [string, string][] | Record<string, string>;

export class Headers {
  private map = new Map<string, string[]>();

  constructor(init?: HeadersInit) {
    if (init === undefined || init === null) return;
    if (init instanceof Headers) {
      for (const [name, value] of init._rawEntries()) this.append(name, value);
      return;
    }
    if (Array.isArray(init)) {
      for (const pair of init) {
        if (!Array.isArray(pair) || pair.length !== 2) {
          throw new TypeError("Headers init sequence must contain [name, value] pairs");
        }
        this.append(pair[0]!, pair[1]!);
      }
      return;
    }
    if (typeof init === "object") {
      for (const name of Object.keys(init as Record<string, string>)) {
        this.append(name, (init as Record<string, string>)[name]!);
      }
      return;
    }
    throw new TypeError("Invalid Headers init");
  }

  append(name: string, value: string): void {
    const key = normalizeName(name);
    const text = normalizeValue(value);
    const list = this.map.get(key);
    if (list) list.push(text);
    else this.map.set(key, [text]);
  }

  delete(name: string): void {
    this.map.delete(normalizeName(name));
  }

  get(name: string): string | null {
    const list = this.map.get(normalizeName(name));
    return list ? list.join(", ") : null;
  }

  getSetCookie(): string[] {
    return [...(this.map.get("set-cookie") ?? [])];
  }

  has(name: string): boolean {
    return this.map.has(normalizeName(name));
  }

  set(name: string, value: string): void {
    this.map.set(normalizeName(name), [normalizeValue(value)]);
  }

  get size(): number {
    return this.map.size;
  }

  forEach(callback: (value: string, name: string, parent: Headers) => void, thisArg?: unknown): void {
    for (const [name, value] of this.entries()) {
      callback.call(thisArg, value, name, this);
    }
  }

  *entries(): IterableIterator<[string, string]> {
    const names = Array.from(this.map.keys()).sort();
    for (const name of names) {
      yield [name, this.map.get(name)!.join(", ")];
    }
  }

  *keys(): IterableIterator<string> {
    for (const [name] of this.entries()) yield name;
  }

  *values(): IterableIterator<string> {
    for (const [, value] of this.entries()) yield value;
  }

  [Symbol.iterator](): IterableIterator<[string, string]> {
    return this.entries();
  }

  /** @internal */
  _rawEntries(): [string, string][] {
    const out: [string, string][] = [];
    for (const name of Array.from(this.map.keys()).sort()) {
      for (const value of this.map.get(name)!) out.push([name, value]);
    }
    return out;
  }

  /** @internal */
  static _fromRaw(pairs: [string, string][]): Headers {
    const headers = new Headers();
    for (const [name, value] of pairs) {
      const key = name.toLowerCase();
      const list = headers.map.get(key);
      if (list) list.push(value);
      else headers.map.set(key, [value]);
    }
    return headers;
  }
}
