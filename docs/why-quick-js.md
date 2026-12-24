# Why QuickJS

dui4's TS surface runs on a host embedded in the Rust process. The host is `dui4-qjs`, built on QuickJS via `rquickjs` (QuickJS-NG). This note records why that engine was picked and what it costs.

## The constraint

dui4 is a custom-drawn UI library: layout, painting, text shaping, hit testing, scrolling, and caret movement stay in Rust. JS only holds app state, diffs the tree, and runs interaction callbacks. The JS engine is therefore a small part of the product, and its runtime should not dominate the shipped executable.

The TS side still needs the JS ecosystem for development (`solid-js`, TSX, the normal build tooling), so the goal is a single-file desktop executable that carries a modern JS engine without carrying an entire application runtime along with it.

## What the host needs

- Small enough to embed in the Rust binary, statically linked, with no sidecar files.
- Modern JS (ES2023 level) so Solid 2 and transpiled TS run without a compatibility layer.
- A synchronous embed API from Rust: evaluate a bundle, call host functions, and drive jobs/timers from our own loop.
- No Node/Bun API surface. Everything the UI needs already lives in Rust; a host with zero Node compatibility is simpler and smaller.
- Cheap message passing in both directions: commands go JS to Rust, interaction events come back to JS. `postcard` bytes cross as typed arrays, not text.

## Candidates

| Option | Result | Why not |
|---|---|---|
| Bun `bun build --compile --aot` | Worked as the first host; `ts-hello-world` was 88 MB | The Bun/JSC runtime dominates the binary. `--trim` is blocked by `native-code` from `bun:ffi.dlopen`, leaving ~35 MB of unused runtime even for a minimal `console.log`; the embedded DLL added another 11–14 MB, and the Windows 32-section limit turns remaining trim into filler. Getting near 60 MB was not possible on this path. |
| Node SEA | Ships the full Node runtime | Single-executable support exists, but embedding Node does not remove the runtime size problem. Node APIs are also irrelevant to the UI host. |
| Hermes | Strong mobile startup and memory profile | Built around React Native's model; modern JS support has gaps (for example `Proxy` arrived late), Rust integration needs a C++ bridge, and the Windows toolchain is heavier. The engine is tuned for RN workloads rather than a general Rust-embedded host. |
| QuickJS (QuickJS-NG via `rquickjs`) | Chosen | Small C codebase, full modern ES support (Proxy, Reflect, Promise, classes, etc.), statically linkable from Rust with no external dependencies, and a simple evaluate/jobs API we can drive from our own loop. |

Hermes is not a bad engine; it is optimized for a different contract. QuickJS gives us full language support and the lowest integration cost in Rust, and its footprint is small enough that the surrounding Rust UI stack is now most of the executable.

## Measurements

Windows x64, release profile (`opt-level = "z"`, LTO, `codegen-units = 1`, `strip`, `panic = "abort"`), `just pack ts-hello-world`:

| Artifact | Size |
|---|---|
| `ts-hello-world` JS bundle | 144,961 B (142 KiB) |
| `dui4-qjs` runtime executable | 6,168,576 B (5.88 MiB) |
| Packed `target/ts-hello-world.exe` | 6,313,553 B (6.02 MiB) |

The bundle is appended as plain bytes after the runtime executable and found through a 16-byte trailer (`[u64 LE bundle_len][magic "DUI4APP1"]`); nothing is extracted to disk. For comparison, the earlier Bun host produced an 88 MB executable for the same app.

## What we pay for it

- **Speed**: QuickJS is slower than JSC or Hermes. That is acceptable today because only interaction callbacks and tree diffing run in JS; layout and rendering never cross the bridge. Heavy JS interaction workloads have not been benchmarked yet.
- **Runtime surface**: QuickJS has no Node or Bun APIs. [`crates/dui4-qjs/src/bootstrap.js`](../crates/dui4-qjs/src/bootstrap.js) provides the small set the UI layer expects: `console` / `print`, `TextEncoder` / `TextDecoder`, `queueMicrotask`, timers, and `performance.now`. Bundling stays on Bun (`Bun.build` in the build toolchain) and produces a browser-targeted IIFE.
- **Threading**: QuickJS is single-threaded and not thread-safe. It owns the main thread and drives its loop from `__dui4Pump`; a separate `dui4-ui` thread runs the winit event loop and Rust `Runtime`. Commands move over an mpsc channel, outgoing events are queued and pulled by the JS tick. This also leaves the macOS main-thread conflict open.
- **Host contract**: the runtime installs `globalThis.__dui4Host` (`protocolVersion`, `createWindow`, `sendCommand`, `pollEvent`, `shutdown`, `log`) and keeps `@dui4/core` host-agnostic. A future Node / Electron host remains possible behind the same contract.
