# Native Executable Size

Measured on Windows with Bun 1.5 using `bun build --compile --aot --trim`:

| Program | Size |
|---|---|
| Minimal `console.log` with `--compile` | ~156 MiB |
| Minimal `console.log` with `--compile --aot` | ~72 MiB |
| Minimal `console.log` with `--compile --aot --trim` | ~35 MiB (37 MB) |
| `examples/ts-hello-world` with `--compile --aot --trim` | ~85 MiB (88 MB) |

Without `--trim`, the examples are 88-92 MiB.

## Why `ts-hello-world` Cannot Reach About 60 MB

- `--explain=trim` reports `blocked by native-code` from `bun:ffi.dlopen`. This leaves roughly 35 MiB of otherwise-unused Bun runtime in the executable (interpreter, filesystem router, fetch/S3/WebSocket, archive, sockets/TLS, and other features that would otherwise be removed).
- The embedded `nui_ffi.dll` adds about 14 MiB in a debug build (about 11 MiB in a release build).
- The Windows 32-section limit turns much of the remaining trim into filler rather than shrinking the file.

Under the current "single file + AOT CLI + embedded DLL" constraint, `ts-hello-world` cannot reach about 60 MB.

Other options give negligible savings:

- `--disallow-code-generation-from-strings`: 0
- `--trim-locales=en`: 0
- `--no-compile-function-source`: ~0.4 MB
- `--minify`: ~0.1 MB
- Programmatic `compile.trim.remove`: ~48 KB

## Options to Explore Later

- `--no-compile-runtime`: produces about 19 MB but requires Bun on the target machine (and cannot be combined with `--trim`).
- Release DLL with LTO/strip: saves a few MiB.
- Sidecar DLL: removes the embedded ~14 MiB but ships two files.
- Move FFI into a separate Rust helper process: gets past the `native-code` trim blocker. Theoretically brings the single-file exe into the 40-50 MiB range, at the cost of a multi-process architecture.
