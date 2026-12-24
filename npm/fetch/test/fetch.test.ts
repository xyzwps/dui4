import { beforeEach, expect, test } from "bun:test";
import { encodeHttpRequest, type HttpRequestWire } from "../src/codec";
import {
  AbortController,
  AbortSignal,
  Blob,
  DOMException,
  File,
  FormData,
  fetch,
  Headers,
  installFetch,
  Request,
  type RequestInit,
  Response,
  URL,
  URLSearchParams,
} from "../src/index";

interface CapturedRequest extends Omit<HttpRequestWire, "body"> {
  id: number;
  body: Uint8Array;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

class TestWriter {
  private buf: number[] = [];

  u8(value: number): void {
    this.buf.push(value & 0xff);
  }

  varint(value: number): void {
    let n = value;
    while (n >= 0x80) {
      this.u8((n % 128) | 0x80);
      n = Math.floor(n / 128);
    }
    this.u8(n);
  }

  str(value: string): void {
    const bytes = encoder.encode(value);
    this.varint(bytes.length);
    for (const byte of bytes) this.buf.push(byte);
  }

  bytes(value: Uint8Array): void {
    this.varint(value.length);
    for (const byte of value) this.buf.push(byte);
  }

  finish(): Uint8Array {
    return new Uint8Array(this.buf);
  }
}

class TestReader {
  private pos = 0;

  constructor(private readonly buf: Uint8Array) {}

  u8(): number {
    if (this.pos >= this.buf.length) throw new Error("truncated");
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
    }
  }

  str(): string {
    const len = this.varint();
    const slice = this.buf.subarray(this.pos, this.pos + len);
    this.pos += len;
    return decoder.decode(slice);
  }

  bytes(): Uint8Array {
    const len = this.varint();
    const slice = this.buf.subarray(this.pos, this.pos + len);
    this.pos += len;
    return slice.slice();
  }
}

function decodeRequest(bytes: Uint8Array): Omit<HttpRequestWire, "body"> & { body: Uint8Array } {
  const r = new TestReader(bytes);
  const version = r.varint();
  if (version !== 1) throw new Error(`unexpected codec version ${version}`);
  const method = r.str();
  const url = r.str();
  const headerCount = r.varint();
  const headers: [string, string][] = [];
  for (let i = 0; i < headerCount; i++) headers.push([r.str(), r.str()]);
  const body = r.bytes();
  const timeoutMs = r.varint();
  const redirect = r.u8();
  const maxRedirects = r.varint();
  return { method, url, headers, body, timeoutMs, redirect, maxRedirects };
}

function encodeResponseMessage(
  id: number,
  response: {
    status?: number;
    statusText?: string;
    url?: string;
    redirected?: boolean;
    headers?: [string, string][];
    body?: string | Uint8Array;
  },
): Uint8Array {
  const w = new TestWriter();
  w.varint(1);
  w.varint(id);
  w.u8(0);
  w.varint(response.status ?? 200);
  w.str(response.statusText ?? "OK");
  w.str(response.url ?? "https://example.com/");
  w.u8(response.redirected ? 1 : 0);
  const headers = response.headers ?? [];
  w.varint(headers.length);
  for (const [name, value] of headers) {
    w.str(name);
    w.str(value);
  }
  const body = response.body ?? "";
  w.bytes(typeof body === "string" ? encoder.encode(body) : body);
  return w.finish();
}

function encodeErrorMessage(id: number, errorKind: number, message: string): Uint8Array {
  const w = new TestWriter();
  w.varint(1);
  w.varint(id);
  w.u8(1);
  w.u8(errorKind);
  w.str(message);
  return w.finish();
}

const captured: CapturedRequest[] = [];
const aborted: number[] = [];
const queued: Uint8Array[] = [];
let nextId = 1;
let rejectNext = false;

function fakeParseUrl(input: string, base: string): string | null {
  try {
    const NativeURL = (globalThis as unknown as { URL: typeof globalThis.URL }).URL;
    const parsed = base ? new NativeURL(input, base) : new NativeURL(input);
    return JSON.stringify({
      href: parsed.href,
      protocol: parsed.protocol,
      username: parsed.username,
      password: parsed.password,
      host: parsed.host,
      hostname: parsed.hostname,
      port: parsed.port,
      pathname: parsed.pathname,
      search: parsed.search,
      hash: parsed.hash,
      origin: parsed.origin,
    });
  } catch {
    return null;
  }
}

function installFakeHost(): void {
  (globalThis as unknown as Record<string, unknown>).__dui4Host = {
    httpStart(bytes: Uint8Array): number {
      if (rejectNext) {
        rejectNext = false;
        return 0;
      }
      const request = decodeRequest(bytes);
      const id = nextId++;
      captured.push({ id, ...request });
      return id;
    },
    httpAbort(id: number): void {
      aborted.push(id);
    },
    pollHttp(): Uint8Array | undefined {
      return queued.shift();
    },
    parseUrl: fakeParseUrl,
  };
}

function enqueue(...messages: Uint8Array[]): void {
  queued.push(...messages);
  const pump = (globalThis as unknown as { __dui4PumpHttp?: () => void }).__dui4PumpHttp;
  if (typeof pump === "function") pump();
}

function lastRequest(): CapturedRequest {
  const request = captured[captured.length - 1];
  if (!request) throw new Error("no request captured");
  return request;
}

beforeEach(() => {
  captured.length = 0;
  aborted.length = 0;
  queued.length = 0;
  nextId = 1;
  rejectNext = false;
  installFakeHost();
});

test("Headers normalizes names, joins duplicate values, and preserves set-cookie", () => {
  const headers = new Headers([
    ["X-Test", "  a  "],
    ["x-test", "b"],
    ["Set-Cookie", "a=1"],
    ["set-cookie", "b=2"],
  ]);
  expect(headers.get("X-TEST")).toBe("a, b");
  expect(headers.get("missing")).toBeNull();
  expect(headers.getSetCookie()).toEqual(["a=1", "b=2"]);
  expect(headers.has("x-test")).toBe(true);

  headers.set("X-Test", "only");
  expect(headers.get("x-test")).toBe("only");
  headers.append("x-test", "extra");
  expect(headers.get("x-test")).toBe("only, extra");
  headers.delete("x-test");
  expect(headers.has("x-test")).toBe(false);

  const order = [...new Headers({ b: "2", a: "1", c: "3" }).keys()];
  expect(order).toEqual(["a", "b", "c"]);

  expect(() => headers.append("bad name", "x")).toThrow(TypeError);
  expect(() => headers.append("x-ok", "bad\r\nvalue")).toThrow(TypeError);
});

test("URL resolves relative inputs and keeps searchParams in sync", () => {
  const url = new URL("/path?x=1#frag", "https://example.com/base/");
  expect(url.href).toBe("https://example.com/path?x=1#frag");
  expect(url.origin).toBe("https://example.com");
  expect(url.protocol).toBe("https:");
  expect(url.pathname).toBe("/path");
  expect(url.search).toBe("?x=1");
  expect(url.hash).toBe("#frag");
  expect(url.searchParams.get("x")).toBe("1");

  url.searchParams.set("q", "hello world");
  url.searchParams.append("tag", "你");
  expect(url.search).toBe("?x=1&q=hello+world&tag=%E4%BD%A0");
  expect(url.href).toBe("https://example.com/path?x=1&q=hello+world&tag=%E4%BD%A0#frag");

  url.search = "?a=1&a=2";
  expect(url.searchParams.getAll("a")).toEqual(["1", "2"]);
  expect(url.searchParams.size).toBe(2);
  url.searchParams.sort();
  expect(url.searchParams.toString()).toBe("a=1&a=2");

  url.pathname = "other";
  url.port = "8080";
  url.hash = "top";
  expect(url.href).toBe("https://example.com:8080/other?a=1&a=2#top");

  expect(() => new URL("not a url")).toThrow(TypeError);
});

test("URLSearchParams encodes, decodes, and iterates entries", () => {
  const params = new URLSearchParams("?a=1&b=hello+world&a=2&c=%E4%BD%A0&flag");
  expect(params.getAll("a")).toEqual(["1", "2"]);
  expect(params.get("b")).toBe("hello world");
  expect(params.get("c")).toBe("你");
  expect(params.get("flag")).toBe("");
  expect([...params]).toEqual([
    ["a", "1"],
    ["b", "hello world"],
    ["a", "2"],
    ["c", "你"],
    ["flag", ""],
  ]);

  params.delete("a", "1");
  expect(params.getAll("a")).toEqual(["2"]);
  params.append("x", "y z");
  expect(params.toString()).toBe("b=hello+world&a=2&c=%E4%BD%A0&flag=&x=y+z");

  const fromObject = new URLSearchParams({ k: ["1", "2"], v: "3" });
  expect(fromObject.getAll("k")).toEqual(["1", "2"]);
  expect(fromObject.get("v")).toBe("3");
});

test("Blob, File, and FormData expose expected buffered behavior", async () => {
  const blob = new Blob(["he", new Uint8Array([0x6c, 0x6c]), "o"], { type: "Text/Plain" });
  expect(blob.type).toBe("text/plain");
  expect(blob.size).toBe(5);
  expect(await blob.text()).toBe("hello");
  expect(await blob.slice(1, 4).text()).toBe("ell");
  expect([...(await blob.bytes())]).toEqual([104, 101, 108, 108, 111]);

  const file = new File(["data"], "note.txt", { type: "text/plain", lastModified: 123 });
  expect(file.name).toBe("note.txt");
  expect(file.lastModified).toBe(123);
  expect(file.size).toBe(4);

  const form = new FormData();
  form.append("name", "alice");
  form.append("file", new File(["abc"], "a.txt", { type: "text/plain" }));
  form.append("file", "second");
  expect(form.get("name")).toBe("alice");
  expect(form.getAll("file").length).toBe(2);
  form.set("name", "bob");
  expect(form.get("name")).toBe("bob");
  form.delete("file");
  expect(form.has("file")).toBe(false);
  expect([...form.keys()]).toEqual(["name"]);
  expect(() => form.append("bad\nname", "x")).toThrow(TypeError);
});

test("fetch GET sends request over host and decodes response", async () => {
  const promise = fetch("https://example.com/api?x=1", { headers: { accept: "text/plain" } });
  const request = lastRequest();
  expect(request.method).toBe("GET");
  expect(request.url).toBe("https://example.com/api?x=1");
  expect(request.headers).toEqual([["accept", "text/plain"]]);
  expect(request.body.length).toBe(0);
  expect(request.timeoutMs).toBe(30000);
  expect(request.redirect).toBe(0);
  expect(request.maxRedirects).toBe(20);

  enqueue(
    encodeResponseMessage(request.id, {
      status: 201,
      statusText: "Created",
      url: "https://example.com/final",
      redirected: true,
      headers: [
        ["content-type", "application/json"],
        ["set-cookie", "a=1"],
        ["set-cookie", "b=2"],
      ],
      body: JSON.stringify({ ok: true }),
    }),
  );

  const response = await promise;
  expect(response.status).toBe(201);
  expect(response.statusText).toBe("Created");
  expect(response.ok).toBe(true);
  expect(response.url).toBe("https://example.com/final");
  expect(response.redirected).toBe(true);
  expect(response.type).toBe("basic");
  expect(response.headers.get("content-type")).toBe("application/json");
  expect(response.headers.getSetCookie()).toEqual(["a=1", "b=2"]);
  expect(await response.json()).toEqual({ ok: true });
  expect(response.bodyUsed).toBe(true);
});

test("fetch POST supports string, URLSearchParams, Blob, and FormData bodies", async () => {
  const cases: Array<{ init: RequestInit; contentType: string; check: (body: string) => void }> = [
    {
      init: { method: "post", body: "hello" },
      contentType: "text/plain;charset=UTF-8",
      check: (body) => expect(body).toBe("hello"),
    },
    {
      init: { method: "POST", body: new URLSearchParams({ a: "1", b: "x y" }) },
      contentType: "application/x-www-form-urlencoded;charset=UTF-8",
      check: (body) => expect(body).toBe("a=1&b=x+y"),
    },
    {
      init: { method: "POST", body: new Blob(["hi"], { type: "Text/Plain" }) },
      contentType: "text/plain",
      check: (body) => expect(body).toBe("hi"),
    },
    {
      init: { method: "POST", body: new Uint8Array([0x61, 0x62]) },
      contentType: "",
      check: (body) => expect(body).toBe("ab"),
    },
  ];

  for (const item of cases) {
    const promise = fetch("https://example.com/post", item.init);
    const request = lastRequest();
    expect(request.method).toBe("POST");
    const contentType = request.headers.find(([name]) => name === "content-type")?.[1] ?? "";
    expect(contentType).toBe(item.contentType);
    item.check(decoder.decode(request.body));
    enqueue(encodeResponseMessage(request.id, { body: "ok" }));
    const response = await promise;
    expect(await response.text()).toBe("ok");
  }

  const form = new FormData();
  form.append("field", "value");
  form.append("upload", new File(["abc"], "a.txt", { type: "text/plain" }));
  const formPromise = fetch("https://example.com/upload", { method: "POST", body: form });
  const formRequest = lastRequest();
  const formType = formRequest.headers.find(([name]) => name === "content-type")?.[1] ?? "";
  expect(formType).toMatch(/^multipart\/form-data; boundary=----dui4FormBoundary/);
  const boundary = formType.split("boundary=")[1]!;
  const multipart = decoder.decode(formRequest.body);
  expect(multipart).toContain(`--${boundary}\r\nContent-Disposition: form-data; name="field"\r\n\r\nvalue\r\n`);
  expect(multipart).toContain(
    `--${boundary}\r\nContent-Disposition: form-data; name="upload"; filename="a.txt"\r\nContent-Type: text/plain\r\n\r\nabc\r\n`,
  );
  expect(multipart.endsWith(`--${boundary}--\r\n`)).toBe(true);
  enqueue(encodeResponseMessage(formRequest.id, { body: "done" }));
  expect(await (await formPromise).text()).toBe("done");
});

test("Request methods, validation, cloning, and body reuse", async () => {
  await expect(fetch("https://example.com/", { method: "GET", body: "x" })).rejects.toBeInstanceOf(TypeError);
  expect(() => new Request("https://example.com/", { method: "GET", body: "x" })).toThrow(TypeError);
  await expect(
    fetch("https://example.com/", { method: "POST", body: "x", redirect: "nope" as never }),
  ).rejects.toBeInstanceOf(TypeError);
  await expect(fetch("https://example.com/", { method: "POST", body: "x", timeoutMs: 0 })).rejects.toBeInstanceOf(
    TypeError,
  );

  const request = new Request("https://example.com/a", {
    method: "patch",
    headers: { "x-a": "1" },
    body: "body",
    redirect: "manual",
    timeoutMs: 1500,
    maxRedirects: 3,
  });
  expect(request.method).toBe("patch");
  expect(request.headers.get("x-a")).toBe("1");
  expect(request.headers.get("content-type")).toBe("text/plain;charset=UTF-8");
  expect(request.redirect).toBe("manual");
  expect(request.timeoutMs).toBe(1500);
  expect(request.maxRedirects).toBe(3);

  const cloned = request.clone();
  expect(await cloned.text()).toBe("body");
  expect(request.bodyUsed).toBe(false);

  const promise = fetch(request);
  expect(request.bodyUsed).toBe(true);
  const sent = lastRequest();
  expect(sent.redirect).toBe(1);
  expect(sent.maxRedirects).toBe(3);
  expect(sent.timeoutMs).toBe(1500);
  enqueue(encodeResponseMessage(sent.id, { body: "ok" }));
  await promise;
  await expect(fetch(request)).rejects.toBeInstanceOf(TypeError);
});

test("redirect modes are encoded and url is validated via host parser", async () => {
  for (const [mode, code] of [
    ["follow", 0],
    ["manual", 1],
    ["error", 2],
  ] as const) {
    const promise = fetch("https://example.com/r", { redirect: mode });
    expect(lastRequest().redirect).toBe(code);
    enqueue(encodeResponseMessage(lastRequest().id, { body: "ok" }));
    await promise;
  }

  const before = captured.length;
  await expect(fetch("/relative", { redirect: "manual" })).rejects.toBeInstanceOf(TypeError);
  expect(captured.length).toBe(before);
});

test("AbortController rejects pending requests and notifies host", async () => {
  const preAborted = AbortSignal.abort();
  await expect(fetch("https://example.com/", { signal: preAborted })).rejects.toBeInstanceOf(DOMException);
  expect(captured.length).toBe(0);

  const controller = new AbortController();
  const promise = fetch("https://example.com/slow", { signal: controller.signal });
  const request = lastRequest();
  controller.abort();
  expect(aborted).toEqual([request.id]);
  await expect(promise).rejects.toMatchObject({ name: "AbortError" });

  const custom = new AbortController();
  const customPromise = fetch("https://example.com/slow", { signal: custom.signal });
  const customRequest = lastRequest();
  const reason = new Error("stop now");
  custom.abort(reason);
  await expect(customPromise).rejects.toBe(reason);
  expect(aborted).toContain(customRequest.id);

  const late = new AbortController();
  const latePromise = fetch("https://example.com/fast", { signal: late.signal });
  const lateRequest = lastRequest();
  enqueue(encodeResponseMessage(lateRequest.id, { body: "ok" }));
  expect(await (await latePromise).text()).toBe("ok");
  late.abort();
  expect(aborted).not.toContain(lateRequest.id);
});

test("host errors map to TimeoutError, TypeError, and rejected starts", async () => {
  const timeoutPromise = fetch("https://example.com/timeout");
  const timeoutRequest = lastRequest();
  enqueue(encodeErrorMessage(timeoutRequest.id, 1, ""));
  await expect(timeoutPromise).rejects.toMatchObject({ name: "TimeoutError" });

  const networkPromise = fetch("https://example.com/net");
  const networkRequest = lastRequest();
  enqueue(encodeErrorMessage(networkRequest.id, 0, "connection refused"));
  await expect(networkPromise).rejects.toBeInstanceOf(TypeError);
  await expect(networkPromise).rejects.toThrow("connection refused");

  rejectNext = true;
  const rejectedPromise = fetch("https://example.com/rejected", { method: "POST", body: "x" });
  await expect(rejectedPromise).rejects.toBeInstanceOf(TypeError);
  rejectNext = false;

  delete (globalThis as unknown as Record<string, unknown>).__dui4Host;
  await expect(fetch("https://example.com/no-host")).rejects.toBeInstanceOf(TypeError);
  installFakeHost();
});

test("Response body helpers, clone, and validation", async () => {
  const response = new Response("hello", { status: 200, statusText: "OK", headers: { "x-a": "1" } });
  expect(response.ok).toBe(true);
  expect(response.headers.get("content-type")).toBe("text/plain;charset=UTF-8");
  const clone = response.clone();
  expect(await response.text()).toBe("hello");
  expect(await clone.text()).toBe("hello");
  expect(response.bodyUsed).toBe(true);
  await expect(response.text()).rejects.toBeInstanceOf(TypeError);
  expect(() => response.clone()).toThrow(TypeError);

  const json = Response.json({ value: 42 });
  expect(json.headers.get("content-type")).toBe("application/json");
  expect(await json.json()).toEqual({ value: 42 });

  expect(() => new Response("x", { status: 204 })).toThrow(TypeError);
  expect(() => new Response(null, { status: 599 })).not.toThrow();
  expect(() => new Response(null, { status: 600 })).toThrow(RangeError);
  expect(() => new Response(null, { statusText: "bad\r\n" })).toThrow(TypeError);

  const blobResponse = new Response(new Blob([new Uint8Array([1, 2, 3])], { type: "application/octet-stream" }));
  const out = await blobResponse.blob();
  expect(out.type).toBe("application/octet-stream");
  expect([...(await out.bytes())]).toEqual([1, 2, 3]);
});

test("installFetch fills only missing globals", () => {
  const existing = { fetch: "custom" };
  const target: Record<string, unknown> = existing;
  installFetch(target);
  expect(target.fetch).toBe("custom");
  expect(target.Headers).toBe(Headers);
  expect(target.Request).toBe(Request);
  expect(target.Response).toBe(Response);
  expect(target.AbortController).toBe(AbortController);
});

test("codec round-trips request fields used by fetch", () => {
  const bytes = encodeHttpRequest({
    method: "PUT",
    url: "https://example.com/put",
    headers: [["x-a", "1"]],
    body: new Uint8Array([1, 2]),
    timeoutMs: 1000,
    redirect: 2,
    maxRedirects: 5,
  });
  const decoded = decodeRequest(bytes);
  expect(decoded.method).toBe("PUT");
  expect(decoded.url).toBe("https://example.com/put");
  expect(decoded.headers).toEqual([["x-a", "1"]]);
  expect([...decoded.body]).toEqual([1, 2]);
  expect(decoded.timeoutMs).toBe(1000);
  expect(decoded.redirect).toBe(2);
  expect(decoded.maxRedirects).toBe(5);
});
