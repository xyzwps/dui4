# @dui4/fetch Feature Roadmap

Feature inventory, implementation difficulty, and current progress for `@dui4/fetch` and its host HTTP capability.

- Difficulty: **Low** (small API surface or straightforward mapping), **Medium** (multiple interacting parts or platform behavior), **High** (large protocol/API surface or architectural work).
- Status: **Done** (implemented and covered by tests), **Planned** (accepted for a later phase, not started), **Not planned** (excluded from the current direction).
- Last updated: 2026-12-24

## Summary

| Area | State |
|---|---|
| Phase 1 (buffered fetch + host HTTP capability) | Complete |
| Streaming, HTTP cache, cookies, proxies | Deferred |
| Browser-only CORS/mode/credentials model | Not planned for the current host model |

## Host HTTP Capability (`crates/dui4-qjs/src/http.rs`)

| Feature | Difficulty | Status | Progress / Notes |
|---|---|---|---|
| Host contract `httpStart` / `httpAbort` / `pollHttp` / `parseUrl` | Medium | Done | Binary request in, queued binary responses out, completion drained by `__dui4PumpHttp` each tick |
| Versioned binary wire codec | Medium | Done | Codec version 1; TS mirror in `npm/fetch/src/codec.ts`; request body cap 64 MiB, response body cap 64 MiB, header cap 1024 |
| Worker pool for blocking HTTP I/O | Medium | Done | 4 named worker threads; QuickJS never owns sockets |
| Abort pending requests | Medium | Done | Cancelled IDs are discarded before or after execution; queued responses are not cancelable |
| TLS via rustls + webpki roots | Low | Done | `ureq` default TLS; no OpenSSL dependency |
| gzip / brotli decompression | Low | Done | Enabled through `ureq` features `gzip` and `brotli` |
| Per-request timeout | Low | Done | Default 30 s; connect timeout 15 s; timeout classified as `ERROR_TIMEOUT` |
| Redirect modes `follow` / `manual` / `error` | Medium | Done | Shared agent with `redirects(0)` plus manual loop; default max 20 redirects |
| Redirect method/body rewrite | Medium | Done | 301/302 POST → GET, 303 non-HEAD → GET, 307/308 preserve method and body |
| Cross-origin sensitive header stripping | Low | Done | Strips `authorization`, `cookie`, `proxy-authorization` across origins |
| Duplicate response headers (e.g. `set-cookie`) | Low | Done | Preserved individually in wire format and `Headers.getSetCookie()` |
| URL parsing and relative resolution | Low | Done | Delegates to Rust `url`; surfaced synchronously as `host.parseUrl` JSON |
| Scheme restriction (`http:` / `https:`) | Low | Done | Other schemes return `ERROR_INVALID_URL` |
| HTTP/2 and HTTP/3 | High | Planned | Currently HTTP/1.1 through `ureq` |
| Streaming request/response transport | High | Planned | Host buffers whole bodies; no chunked streaming handoff to JS |
| User-configurable TLS / client certificates / custom CA | Medium | Planned | Uses bundled webpki roots only |
| Proxy configuration | Medium | Planned | No explicit proxy settings exposed |
| HTTP cache / conditional requests | High | Not planned | Callers manage `etag` / `if-none-match` headers themselves |
| Cookie jar | Medium | Planned | Host does not store or replay cookies; callers set `Cookie` manually |
| deflate / zstd content encoding | Low | Planned | Only gzip and brotli are enabled |
| WebSocket / SSE | High | Not planned | Out of scope for the fetch package |

## Core Fetch API (`npm/fetch/src`)

| Feature | Difficulty | Status | Progress / Notes |
|---|---|---|---|
| `fetch(input, init)` | Medium | Done | Input accepts `Request`, string, or `URL`; all construction errors reject the returned promise |
| `Headers` | Low | Done | Case-insensitive names, multi-value append, validation, sorted iteration, `getSetCookie`, `size` |
| `Request` | Medium | Done | Method normalization/validation, headers, body, signal, redirect, `timeoutMs`, `maxRedirects`, `clone` |
| `Response` | Medium | Done | Status/statusText validation, `ok`, headers, body helpers, `clone`, `Response.json`, null-body statuses (101/204/205/304) |
| Buffered `Body` mixin | Medium | Done | `text` / `json` / `arrayBuffer` / `bytes` / `blob`; `bodyUsed`; second consumption rejects |
| Body input types | Low | Done | `string`, `URLSearchParams`, `Blob` / `File`, `FormData`, `ArrayBuffer`, `ArrayBufferView`; auto `content-type` |
| `AbortController` / `AbortSignal` | Medium | Done | `abort(reason)`, `AbortSignal.abort`, `AbortSignal.timeout`, `throwIfAborted`, `onabort`, listeners with `once` |
| Error mapping | Low | Done | Timeout → `DOMException("TimeoutError")`; network/redirect/size errors → `TypeError`; abort preserves custom reason |
| `DOMException` | Low | Done | `Error` subclass with `name` / `message` |
| `URL` | Medium | Done | Built on host parser; component getters/setters; live `searchParams` sync; relative input with base |
| `URLSearchParams` | Low | Done | `append` / `delete` / `get` / `getAll` / `has` / `set` / `sort` / `size` / iteration / form-urlencoded serialization |
| `Blob` / `File` | Low | Done | Buffered bytes, `slice`, `text` / `arrayBuffer` / `bytes`, type normalization, `File` metadata |
| `FormData` + multipart encoding | Medium | Done | Entry operations, CR/LF name validation, boundary generation, string and file parts |
| `installFetch()` global injection | Low | Done | Installs missing globals only; does not overwrite existing bindings |
| Streaming bodies (`ReadableStream`, `body.getReader()`, upload/download progress) | High | Planned | `body` currently returns `null`; bodies are fully buffered before delivery |
| Request/response `duplex` and half-duplex streaming | High | Planned | Tied to streaming transport |
| `Request.mode` / `credentials` / `referrer` / `referrerPolicy` / `keepalive` / `integrity` / `priority` | Medium | Not planned | Browser security and navigation concepts do not map to the native host model |
| CORS preflight and response filtering | High | Not planned | Native host has no web origin policy; no browser same-origin restrictions |
| `Response.type` variants (`opaque`, `opaqueredirect`, `cors`) | Low | Not planned | Host responses are exposed directly as `type = "basic"`; manual redirect returns the real 3xx response |
| Automatic HTTP cache (`Cache-Control`, revalidation) | High | Not planned | No shared cache layer |
| `URL.createObjectURL` / `revokeObjectURL` | Medium | Planned | Blob URLs are not implemented |
| Static URL helpers (`URL.canParse`, `URL.parse`) | Low | Planned | Only the constructor is available |
| `AbortSignal.any()` and dependent signals | Low | Planned | `AbortController`, `AbortSignal.abort`, and `AbortSignal.timeout` exist |
| Charset-aware decoding (non-UTF-8) | Medium | Planned | `TextDecoder` and body decoding are UTF-8 only |
| `FormData` `filename*` / RFC 5987 encoding for non-ASCII filenames | Low | Planned | Basic `%22` / CR / LF escaping only |
| Forbidden header filtering | Low | Not planned | Native callers may set any valid header name |
| `data:` / `file:` / `blob:` URL fetching | Medium | Not planned | Host accepts `http:` and `https:` only |
| Strict spec error classes and detailed error codes | Low | Planned | All non-timeout/abort failures surface as `TypeError` with a host message |
| Full URL setter edge cases (opaque paths, IPv6, credentials, malformed overrides) | Medium | Planned | Covered for common http/https cases; invalid rebuilds are ignored |

## Integration, Examples, and Tests

| Feature | Difficulty | Status | Progress / Notes |
|---|---|---|---|
| `@dui4/fetch` npm package metadata and build | Low | Done | `package.json`, `tsconfig.json`, `just build-ts-fetch` |
| Justfile recipes and bundle dependency | Low | Done | `test-fetch`, `clean`, `bundle` builds fetch before bundling examples |
| Workspace lockfile entries | Low | Done | `npm/fetch` and `examples/ts-getman` added to `bun.lock` |
| Example app | Low | Done | `examples/ts-getman` is a minimal Postman-style sender: method/URL/headers/body, send and cancel, formatted response body and headers; no history recording |
| Host Rust unit tests | Medium | Done | 7 tests using local TCP servers: GET/POST, duplicate headers, redirects, timeout, abort, URL parsing |
| TS unit tests with fake host | Medium | Done | 13 tests covering Headers, URL, Blob/FormData, fetch flows, redirects, abort, errors, Response semantics |
| Unbounded/edge response size tests | Low | Planned | Size-cap path is implemented but not exercised by a large-body test |
| Automated QuickJS end-to-end test | Medium | Planned | Current verification stops at Rust host tests, TS fake-host tests, and bundling; no automated real-network test inside the QuickJS window runtime |
| Documentation | Low | Done | `docs/architecture.md` documents the host contract, codec, and package layout |
