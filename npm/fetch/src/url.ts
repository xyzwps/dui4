// URL and URLSearchParams built on the host's WHATWG-compatible parser (Rust `url` crate).

import { getFetchHost } from "./host";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function hexByte(byte: number): string {
  return "%" + byte.toString(16).toUpperCase().padStart(2, "0");
}

function isUnreserved(byte: number): boolean {
  return (
    (byte >= 0x30 && byte <= 0x39) ||
    (byte >= 0x41 && byte <= 0x5a) ||
    (byte >= 0x61 && byte <= 0x7a) ||
    byte === 0x2a ||
    byte === 0x2d ||
    byte === 0x2e ||
    byte === 0x5f
  );
}

function formEncode(input: string): string {
  let out = "";
  for (const byte of encoder.encode(input)) {
    if (isUnreserved(byte)) out += String.fromCharCode(byte);
    else if (byte === 0x20) out += "+";
    else out += hexByte(byte);
  }
  return out;
}

function formDecode(input: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; ) {
    const ch = input[i]!;
    if (ch === "%" && i + 2 < input.length) {
      const hex = input.slice(i + 1, i + 3);
      if (/^[0-9a-fA-F]{2}$/.test(hex)) {
        bytes.push(parseInt(hex, 16));
        i += 3;
        continue;
      }
    }
    if (ch === "+") {
      bytes.push(0x20);
      i++;
      continue;
    }
    const cp = input.codePointAt(i)!;
    const char = String.fromCodePoint(cp);
    for (const byte of encoder.encode(char)) bytes.push(byte);
    i += cp > 0xffff ? 2 : 1;
  }
  return decoder.decode(new Uint8Array(bytes));
}

function parseQuery(input: string): [string, string][] {
  const query = input.startsWith("?") ? input.slice(1) : input;
  if (query === "") return [];
  const out: [string, string][] = [];
  for (const segment of query.split("&")) {
    if (segment === "") continue;
    const index = segment.indexOf("=");
    if (index < 0) out.push([formDecode(segment), ""]);
    else out.push([formDecode(segment.slice(0, index)), formDecode(segment.slice(index + 1))]);
  }
  return out;
}

export type URLSearchParamsInit =
  | string
  | URLSearchParams
  | [string, string][]
  | Record<string, string | string[]>;

export class URLSearchParams {
  private list: [string, string][] = [];
  private onChange: (() => void) | null = null;

  constructor(init?: URLSearchParamsInit) {
    if (init === undefined || init === null) return;
    if (init instanceof URLSearchParams) {
      this.list = init.list.map(([name, value]) => [name, value]);
    } else if (typeof init === "string") {
      this.list = parseQuery(init);
    } else if (Array.isArray(init)) {
      for (const pair of init) {
        if (!Array.isArray(pair) || pair.length !== 2) {
          throw new TypeError("URLSearchParams sequence must contain [name, value] pairs");
        }
        this.list.push([String(pair[0]), String(pair[1])]);
      }
    } else if (typeof init === "object") {
      for (const name of Object.keys(init)) {
        const raw = (init as Record<string, string | string[]>)[name]!;
        if (Array.isArray(raw)) for (const value of raw) this.list.push([name, String(value)]);
        else this.list.push([name, String(raw)]);
      }
    } else {
      throw new TypeError("Invalid URLSearchParams init");
    }
  }

  /** @internal */
  _bindOnChange(callback: (() => void) | null): void {
    this.onChange = callback;
  }

  /** @internal */
  _replaceFromQuery(query: string): void {
    this.list = parseQuery(query);
  }

  private changed(): void {
    this.onChange?.();
  }

  get size(): number {
    return this.list.length;
  }

  append(name: string, value: string): void {
    this.list.push([String(name), String(value)]);
    this.changed();
  }

  delete(name: string, value?: string): void {
    const target = String(name);
    const filterValue = value === undefined ? null : String(value);
    this.list = this.list.filter(([n, v]) => !(n === target && (filterValue === null || v === filterValue)));
    this.changed();
  }

  get(name: string): string | null {
    const target = String(name);
    const found = this.list.find(([n]) => n === target);
    return found ? found[1] : null;
  }

  getAll(name: string): string[] {
    const target = String(name);
    return this.list.filter(([n]) => n === target).map(([, v]) => v);
  }

  has(name: string, value?: string): boolean {
    const target = String(name);
    const filterValue = value === undefined ? null : String(value);
    return this.list.some(([n, v]) => n === target && (filterValue === null || v === filterValue));
  }

  set(name: string, value: string): void {
    const target = String(name);
    const nextValue = String(value);
    const next: [string, string][] = [];
    let replaced = false;
    for (const [n, v] of this.list) {
      if (n !== target) {
        next.push([n, v]);
      } else if (!replaced) {
        next.push([n, nextValue]);
        replaced = true;
      }
    }
    if (!replaced) next.push([target, nextValue]);
    this.list = next;
    this.changed();
  }

  sort(): void {
    this.list = this.list
      .map((entry, index) => ({ entry, index }))
      .sort((a, b) => {
        if (a.entry[0] < b.entry[0]) return -1;
        if (a.entry[0] > b.entry[0]) return 1;
        return a.index - b.index;
      })
      .map(({ entry }) => entry);
    this.changed();
  }

  forEach(callback: (value: string, name: string, parent: URLSearchParams) => void, thisArg?: unknown): void {
    for (const [name, value] of this.list) callback.call(thisArg, value, name, this);
  }

  *entries(): IterableIterator<[string, string]> {
    for (const [name, value] of this.list) yield [name, value];
  }

  *keys(): IterableIterator<string> {
    for (const [name] of this.list) yield name;
  }

  *values(): IterableIterator<string> {
    for (const [, value] of this.list) yield value;
  }

  [Symbol.iterator](): IterableIterator<[string, string]> {
    return this.entries();
  }

  toString(): string {
    return this.list.map(([name, value]) => `${formEncode(name)}=${formEncode(value)}`).join("&");
  }
}

interface ParsedUrl {
  href: string;
  protocol: string;
  username: string;
  password: string;
  host: string;
  hostname: string;
  port: string;
  pathname: string;
  search: string;
  hash: string;
  origin: string;
}

function parseWithHost(input: string, base: string): ParsedUrl {
  const host = getFetchHost();
  if (typeof host.parseUrl !== "function") {
    throw new TypeError("@dui4/fetch requires host.parseUrl");
  }
  const raw = host.parseUrl(input, base);
  if (!raw) throw new TypeError(`Invalid URL: ${input}`);
  return JSON.parse(raw) as ParsedUrl;
}

function encodeUserInfo(input: string): string {
  let out = "";
  for (const byte of encoder.encode(input)) {
    const ch = String.fromCharCode(byte);
    if (isUnreserved(byte) || "-._~!$&'()*+,;=%".includes(ch)) out += ch;
    else out += hexByte(byte);
  }
  return out;
}

export class URL {
  private data!: ParsedUrl;
  readonly searchParams: URLSearchParams;

  constructor(input: string | URL, base?: string | URL) {
    const baseText = base === undefined ? "" : String(base);
    this.data = parseWithHost(String(input), baseText);
    this.searchParams = new URLSearchParams(this.data.search);
    this.searchParams._bindOnChange(() => {
      const query = this.searchParams.toString();
      const hash = this.data.hash;
      const href = this.data.href;
      const withoutHash = hash && href.endsWith(hash) ? href.slice(0, href.length - hash.length) : href;
      const cut = withoutHash.indexOf("?");
      const basePart = cut >= 0 ? withoutHash.slice(0, cut) : withoutHash;
      try {
        this._apply(parseWithHost(`${basePart}${query ? `?${query}` : ""}${hash}`, ""));
      } catch {
        // Invalid serialized query; keep the previous URL state.
      }
    });
  }

  private _apply(parsed: ParsedUrl): void {
    this.data = parsed;
    this.searchParams._replaceFromQuery(parsed.search);
  }

  private _tryApply(input: string): void {
    let parsed: ParsedUrl;
    try {
      parsed = parseWithHost(input, "");
    } catch {
      return;
    }
    this._apply(parsed);
  }

  private get userInfo(): string {
    if (!this.data.username && !this.data.password) return "";
    const password = this.data.password ? `:${this.data.password}` : "";
    return `${this.data.username}${password}@`;
  }

  private _rebuild(parts: Partial<Pick<ParsedUrl, "protocol" | "username" | "password" | "host" | "pathname" | "search" | "hash">>): void {
    const protocol = parts.protocol ?? this.data.protocol;
    const username = parts.username ?? this.data.username;
    const password = parts.password ?? this.data.password;
    const host = parts.host ?? this.data.host;
    const pathname = parts.pathname ?? this.data.pathname;
    const search = parts.search ?? this.data.search;
    const hash = parts.hash ?? this.data.hash;
    const userinfo = !username && !password ? "" : `${username}${password ? `:${password}` : ""}@`;
    this._tryApply(`${protocol}//${userinfo}${host}${pathname}${search}${hash}`);
  }

  get href(): string {
    return this.data.href;
  }

  set href(value: string) {
    this._tryApply(String(value));
  }

  get origin(): string {
    return this.data.origin;
  }

  get protocol(): string {
    return this.data.protocol;
  }

  set protocol(value: string) {
    const text = String(value);
    if (!/^[A-Za-z][A-Za-z0-9+.-]*:?$/.test(text)) return;
    const next = (text.endsWith(":") ? text : `${text}:`).toLowerCase();
    this._tryApply(`${next}${this.data.href.slice(this.data.protocol.length)}`);
  }

  get username(): string {
    return this.data.username;
  }

  set username(value: string) {
    this._rebuild({ username: encodeUserInfo(String(value)) });
  }

  get password(): string {
    return this.data.password;
  }

  set password(value: string) {
    this._rebuild({ password: encodeUserInfo(String(value)) });
  }

  get host(): string {
    return this.data.host;
  }

  set host(value: string) {
    this._rebuild({ host: String(value) });
  }

  get hostname(): string {
    return this.data.hostname;
  }

  set hostname(value: string) {
    const text = String(value);
    const next = text.includes(":") && !text.startsWith("[") ? `[${text}]` : text;
    this._rebuild({ host: this.data.port ? `${next}:${this.data.port}` : next });
  }

  get port(): string {
    return this.data.port;
  }

  set port(value: string) {
    const text = String(value);
    if (text !== "" && !/^\d+$/.test(text)) return;
    this._rebuild({ host: text === "" ? this.data.hostname : `${this.data.hostname}:${text}` });
  }

  get pathname(): string {
    return this.data.pathname;
  }

  set pathname(value: string) {
    const text = String(value);
    this._rebuild({ pathname: text.startsWith("/") ? text : `/${text}` });
  }

  get search(): string {
    return this.data.search;
  }

  set search(value: string) {
    const text = String(value);
    if (text === "" || text === "?") {
      this._rebuild({ search: "" });
      return;
    }
    const withMark = text.startsWith("?") ? text : `?${text}`;
    const hashIndex = withMark.indexOf("#");
    this._rebuild({ search: hashIndex >= 0 ? withMark.slice(0, hashIndex) : withMark });
  }

  get hash(): string {
    return this.data.hash;
  }

  set hash(value: string) {
    const text = String(value);
    if (text === "" || text === "#") {
      this._rebuild({ hash: "" });
      return;
    }
    this._rebuild({ hash: text.startsWith("#") ? text : `#${text}` });
  }

  toString(): string {
    return this.data.href;
  }

  toJSON(): string {
    return this.data.href;
  }
}
