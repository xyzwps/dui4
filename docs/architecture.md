# dui4 Architecture Design (v0 draft)

> Positioning: a custom-drawn, cross-platform GUI library. Rust core (wgpu rendering), exposing both a Rust API and a TS API to external developers.
> The TS side ships as npm packages and runs on an embedded QuickJS host runtime (`dui4-qjs`); `just pack` appends the JS bundle to the runtime executable to produce a single native executable. Bun is used only as the build and test toolchain.
> This document settles three things: how to split the layers, what API each layer provides, and which technology each layer picks. Open decisions live in §9.

## 1. Scope

- In scope: Windows / macOS / Linux desktop; all pixels drawn by us; text editing, IME, and accessibility built to general-purpose library standards.
- Out of scope: mobile, web, bridging native controls.

## 2. Overall Layering

```
┌──────────────────────────────────────────────┐
│ L5 Component library & tools (design system, │
│    devtools, CLI)                            │
├──────────────────────────────────────────────┤
│ L4 Language surfaces (TS / Rust) + bridge    │
├──────────────────────────────────────────────┤
│ L3 Components & interaction   dui4-widgets    │
│    Declarative elements → reconcile →        │
│    incremental node-tree updates             │
│    State / focus / gestures / text editing / │
│    animation / theme                         │
├──────────────────────────────────────────────┤
│ L2 Scene & layout dui4-core::scene, dui4-layout│
│    Retained node tree, styles, layout        │
│    computation, hit testing, event routing   │
├──────────────────────────────────────────────┤
│ L1 Graphics          dui4-gfx, dui4-text       │
│    DrawList → batching → wgpu; text shaping; │
│    atlases                                   │
├──────────────────────────────────────────────┤
│ L0 Platform          dui4-platform            │
│    Window / event loop / GPU surface / IME / │
│    clipboard / cursor / accessibility /      │
│    font enumeration / DPI                    │
└──────────────────────────────────────────────┘
```

Three principles:

1. **Dependencies point downward only.** Upper layers call lower layers' public APIs; lower layers don't know upper layers exist.
2. **What belongs to the OS stays with the OS; everything else we draw ourselves.** The platform layer only keeps windows, event loop, input, IME, clipboard, cursor, accessibility integration, font enumeration, and DPI; all controls are custom-drawn.
3. **Leave seams at the volatile points.** Platform, renderer, text engine, and layout algorithm are isolated behind traits so replacing an implementation doesn't touch upper layers.

## 3. Layer Responsibilities and APIs

### L0 Platform Layer `dui4-platform`

Responsibility: wrap OS capabilities and translate platform events into dui4's own event enums. The event loop belongs here; winit is the first choice internally, and winit types are not exposed externally.

```rust
pub struct WindowOptions {
    pub title: String,
    pub size: PhysicalSize,
    pub min_size: Option<PhysicalSize>,
    pub decorations: bool,
    pub transparent: bool,
}

pub trait WindowHandle {
    fn raw_window_handle(&self) -> RawWindowHandle;
    fn size(&self) -> PhysicalSize;
    fn scale_factor(&self) -> f32;
    fn request_redraw(&self);
    fn set_title(&self, title: &str);
    fn set_cursor(&self, cursor: Cursor);
    fn set_ime_cursor_area(&self, area: Rect);
}

pub trait Platform {
    fn clipboard(&self) -> &dyn Clipboard;
    fn fonts(&self) -> &dyn FontRegistry;
    fn accessibility(&self) -> &dyn Accessibility;
    fn system_theme(&self) -> ThemeKind;
    fn run(&mut self, handler: impl FnMut(&mut dyn Platform, PlatformEvent));
}

pub enum PlatformEvent {
    PointerDown { window: WindowId, pos: Point, button: MouseButton, modifiers: Modifiers },
    PointerMove { window: WindowId, pos: Point },
    PointerUp { window: WindowId, pos: Point, button: MouseButton },
    Wheel { window: WindowId, delta: Point, phase: ScrollPhase },
    Key { window: WindowId, event: KeyEvent },
    Ime { window: WindowId, event: ImeEvent }, // Preedit / Commit / Disable
    Focus { window: WindowId, focused: bool },
    Resize { window: WindowId, size: PhysicalSize },
    ScaleFactorChanged { window: WindowId, scale: f32 },
    CloseRequested { window: WindowId },
}
```

### L1 Graphics Layer `dui4-gfx` + `dui4-text`

Responsibility: GPU device/surface, draw-command batching, glyph and image atlases, clipping/transforms/layers, dirty-region repaint. `Frame` only accepts draw commands and never touches the node tree.

```rust
pub trait Renderer {
    fn begin_frame(&mut self, target: SurfaceId, size: PhysicalSize, scale: f32) -> Frame;
    fn present(&mut self, frame: Frame);
}

pub enum PaintOp {
    Quad { rect: Rect, radii: Corners, fill: Brush, stroke: Option<Stroke>, shadow: Option<Shadow> },
    Path { path: PathId, fill: Option<Brush>, stroke: Option<Stroke> },
    TextRun { run: TextRunId, origin: Point },
    Image { image: ImageId, dst: Rect, src: Option<Rect>, fit: ImageFit },
    PushClip(Rect), PopClip,
    PushTransform(Affine), PopTransform,
    PushLayer(LayerProps), PopLayer, // offscreen compositing for shadows/blur, etc.
}
```

Text engine (`dui4-text`): shaping, line breaking, font fallback, `TextRun` cache; externally it only exposes `shape(text, style, width) -> TextRun`. The IME text-editing model does not live here; it lives in L3.

### L2 Scene and Layout Layer `dui4-core::scene` + `dui4-layout`

Responsibility: retained node tree (arena storage), styles, layout computation and caching, hit testing, event routing primitives (capture → target → bubble, pointer capture).

```rust
pub struct NodeId(u64);

pub struct Node {
    pub style: Style,      // layout + paint + transform + clip + interaction flags
    pub children: Vec<NodeId>,
    pub layout: LayoutBox, // layout result (physical pixels)
    pub flags: NodeFlags,  // dirty / interactive / clip / ...
}

impl Tree {
    pub fn create(&mut self, style: Style) -> NodeId;
    pub fn update(&mut self, node: NodeId, style: Style);
    pub fn set_children(&mut self, node: NodeId, children: &[NodeId]);
    pub fn remove(&mut self, node: NodeId);

    pub fn layout(&mut self, root: NodeId, constraint: Size);
    pub fn paint(&self, root: NodeId, frame: &mut Frame);
    pub fn hit_test(&self, root: NodeId, p: Point) -> Vec<NodeId>; // hit stack, top → bottom
}

pub trait LayoutEngine {
    fn compute(&mut self, tree: &mut Tree, root: NodeId, avail: Size);
}
```

- **Layout is flex only**: every visible node is a flex container; no grid / block / inline system.
- **`display` has only two values**: `visible` and `none`. `none` participates in neither layout nor painting (it is not CSS `visibility: hidden`).
- Other styles follow the common CSS subset: padding/margin, sizing, background, border, border radius, text.
- Incremental layout: dirty flags bubble upward, and unchanged subtrees reuse their previous results.

### L3 Component and Interaction Layer `dui4-widgets`

Responsibility: collapse "rewrite the whole description tree whenever state changes" into minimal changes against L2, and provide all interaction subsystems.

```rust
// Declarative element description: lightweight, regenerated on every build
pub enum Element {
    View(ViewProps, Vec<Element>),
    Text(TextProps),
    Image(ImageProps),
    Button(ButtonProps, Box<Element>),
    Input(InputProps),
    Scroll(ScrollProps, Vec<Element>),
    Custom(Box<dyn CustomElement>),
}

pub trait CustomElement {
    fn build(&self, cx: &mut BuildCx) -> Element;
    fn apply(&mut self, node: NodeId, cx: &mut ApplyCx);
}

pub fn mount(root: impl Fn(&mut BuildCx) -> Element, window: WindowId) -> Handle;
```

- **Reconcile**: same key and same type reuse the node and call `apply`; otherwise rebuild the subtree. Dirty flags are collected at the end of a frame for a unified layout + paint pass.
- **State**: fine-grained signals. A state change only reruns components subscribed to it.
- **Interaction services** (all independent modules):
  - `FocusManager`: tab order, focus ring, keyboard navigation
  - `Gesture`: click/double-click/long-press/drag/wheel; scroll physics curves
  - `TextInputController`: caret, selection, preedit, wired to platform IME events — a key module
  - `AnimationDriver`: frame-driven interpolation and transitions
  - `Overlay`: independent layer for popovers / tooltips / menus
  - `Theme`: design tokens → style resolution
- Built-in basic controls: View, Text, Image, Button, Input, Scroll, Checkbox, Radio, Switch, List, etc.

### L4 Language Surfaces and Bridge `dui4-bridge`

The Rust surface and the TS surface share one protocol.

**Commands (TS → Rust)**

```text
CreateWindow { ... }
Patch { ops: Vec<TreeOp> }   // Insert / Update / Remove / Move
Focus { node } / Blur { node }
EventReply { callback, handled }
QueryLayout { node }
```

**Events (Rust → TS)**

```text
EventBatch { window, events: [Callback { id, text }, Closed, ThemeChanged { dark }, Scroll { id, x, y }] }
LayoutResult { node, rect }
```

- Callbacks are registered by id; when Rust triggers one it only carries the id, and TS looks up the function by id.
- Encoding: `serde` + `postcard` (msgpack as fallback), with a protocol version number.
- Scheduling: at the end of each round of JS execution, changes are accumulated into one batch and sent to Rust; Rust receives once per frame. Events are batched in the opposite direction too.
- **Interaction stays on the Rust side**: layout, painting, hit testing, scrolling, and caret movement never go through JS; only registered callbacks cross the bridge. A scroll node with `onScroll` reports its post-wheel offset in logical pixels through the `Scroll { id, x, y }` event (added in protocol version 8), which virtualized lists use to render only the visible slice plus spacer views.

Conceptual TS surface API:

```ts
import { mount, signal, View, Text, Button } from "@dui4/core";

function Counter() {
  const n = signal(0);
  return View({ class: "col", gap: 8 }, [
    Text(`clicked ${n()} times`),
    Button({ onPress: () => n(n() + 1) }, "add"),
  ]);
}

mount(Counter, { title: "dui4 demo", width: 800, height: 600 });
```

The TS side diffs the virtual tree and produces `TreeOp`s to send over. The Rust surface calls L3 directly and does not go through the protocol, which suits pure Rust hosts and internal tests.

A Solid binding `@dui4/solid` (Solid 2.0 + `@solidjs/universal` custom renderer) is also provided:

```tsx
import { createSignal } from "solid-js";
import { mount } from "@dui4/solid";

function Counter() {
  const [n, setN] = createSignal(0);
  return (
    <view direction="column" gap={8}>
      <text>clicked {n()} times</text>
      <button onPress={() => setN((v) => v + 1)}>add</button>
    </view>
  );
}

mount(Counter, { title: "dui4 demo", width: 800, height: 600 });
```

- Shared layer: subpath exports `./protocol`, `./spec`, `./theme`, and `./host` of `@dui4/core` extract protocol types, prop conversion, theme, and window session (callback table, batched Patch, close flow); the built-in mini runtime and the Solid binding share them, and only `./native` talks to the host through the injected `globalThis.__dui4Host` contract.
- Fine-grained updates: Solid signals turn only changed nodes into `update`, and structural changes into `insert`/`move`/`remove` batches; `<text>` text children are merged on the JS side into a single `text` node's `content` without producing child nodes; a theme switch marks the entire mounted tree dirty to recompute default tokens. Built-in tags are lowercase; custom components are uppercase.
- Compilation: the Bun plugin (`@dui4/solid/plugin`) compiles `.tsx` with `@solidjs/babel-plugin` (`generate: "universal", moduleName: "@dui4/solid"`) + `@babel/preset-typescript`; the app's `tsconfig` sets `jsxImportSource` to `@dui4/solid`, whose `./jsx-runtime` / `./jsx-dev-runtime` provide the JSX types. `npm/solid/scripts/bundle.ts` runs `Bun.build` with that plugin, outputting a browser-targeted IIFE bundle to `target/bundles/<name>/index.js` together with any imported PNG/JPEG assets emitted beside it; `just e <name>` runs the QuickJS host on that file, and `just pack <name>` appends it to the release runtime executable and copies sibling asset files next to the executable. Bun resolves `solid-js` under the `node` condition by default and would pick the non-reactive server build, so bundling and tests need `--conditions=browser` / `conditions: ["browser"]` (already included in the bundle script, `test-solid`, and `test-ui`).

**Host implementation: npm packages + embedded QuickJS runtime**

- Language surfaces ship as npm packages: `@dui4/core` (JS + type declarations built from TS), `@dui4/solid`, `@dui4/ui`, and `@dui4/fetch`. There are no per-platform binary packages.
- The host is `dui4-qjs` (`crates/dui4-qjs`): a Rust executable embedding QuickJS (`rquickjs`) that evaluates the JS bundle and owns the window. Bun remains the build and test toolchain only.
- QuickJS runs on the main thread; a separate `dui4-ui` thread runs the winit event loop and the Rust `Runtime`. Commands go JS → UI over an mpsc channel plus a wake callback; outgoing events are queued and pulled by the JS side each tick. On Windows / Linux this works; see §5 for macOS.
- Host contract: the runtime installs `globalThis.__dui4Host = { protocolVersion, createWindow, sendCommand, pollEvent, listFonts, shutdown, log }` before evaluating `bootstrap.js` and the app bundle. `sendCommand` takes a `Uint8Array`, and `pollEvent` returns a `Uint8Array` or `undefined`, so binary postcard messages cross directly without base64. The bundle assigns `globalThis.__dui4Pump`, which the runtime calls every 25 ms tick to drain outgoing events. `@dui4/core`'s `native.ts` resolves the host lazily on first use, keeping the JS layer host-agnostic and importable under Bun tests.
- **Fonts**: `listFonts()` on the host returns a JSON array of sorted unique family names discovered from fontdb, cached in `dui4-qjs` after the first call. `@dui4/core/fonts` (also re-exported by `@dui4/solid`) exposes `listFonts(): string[]`; these names and the generic families are accepted by `fontFamily` and resolved through cosmic-text's `Family::Name`.
- `bootstrap.js` provides `console` / `print` (routed to the host log), `TextEncoder` / `TextDecoder`, `queueMicrotask`, timers (`setTimeout` / `setInterval` / `clearTimeout` / `clearInterval` driven by `__dui4RunTimers`), and `performance.now`.
- **Networking (`@dui4/fetch`)**: the host contract adds `httpStart(bytes) -> id`, `httpAbort(id)`, `pollHttp() -> bytes | undefined`, and `parseUrl(input, base) -> JSON | null`. `dui4-qjs` (`crates/dui4-qjs/src/http.rs`) executes requests on a 4-thread `ureq` pool (rustls TLS, gzip/brotli) with a manual redirect loop supporting `follow` / `manual` / `error`, 301/302/303 POST→GET rewrite, cross-origin auth/cookie stripping, a 30 s default timeout, and a 64 MiB response cap; completions are queued and drained each tick by `globalThis.__dui4PumpHttp`. Request and response bytes use a versioned binary codec mirrored in `npm/fetch/src/codec.ts` and `crates/dui4-qjs/src/http.rs`. `npm/fetch` implements buffered `fetch` with `Headers`, `Request`, `Response`, `AbortController` / `AbortSignal`, `DOMException`, `URL` / `URLSearchParams`, `Blob` / `File`, and `FormData`; there is no `ReadableStream` or request/response streaming in this phase. `installFetch()` installs the globals, `examples/ts-getman` (a minimal Postman-style request sender without history) demonstrates it, and `just build-ts-fetch` / `test-fetch` cover it.
- The `Bridge` in `dui4-qjs` maintains a mirror of the TS tree, rebuilds the Element tree after applying a Patch, and batches events back on each host tick.
- **Assets**: `@dui4/ui` stores its monochrome component icons as raw PNG files under `npm/ui/src/assets/icons/` and imports them through ESM; `npm/ui/scripts/build.ts` preserves those imports in `dist` and copies the files to `dist/assets`. App bundling emits imported images next to the JS bundle. `dui4-qjs` sets the runtime asset directory to the bundle directory in development and the executable directory in packed apps, so relative `image` `src` values resolve there. Consumers packaging apps must ship the emitted asset files with the executable; `just pack` copies non-JS files next to the bundle into the output directory.
- Packaging: `dui4-qjs pack <bundle.js> <output>` copies the runtime executable and appends `[bundle][u64 LE bundle_len][magic "DUI4APP1"]` (16-byte trailer), then copies non-JS sibling files from the bundle directory next to the output executable. On startup, the runtime checks its own executable for that trailer first and falls back to a bundle path given on the command line. Release profile uses `opt-level = "z"`, LTO, `codegen-units = 1`, `strip`, and `panic = "abort"`. `just pack <name>` produces `target/<name>.exe` at roughly 6 MiB (vs ~85 MiB with Bun `--compile --aot`; see [why-quick-js.md](why-quick-js.md)).

P5 has landed (verified on Windows hardware; macOS / Linux not verified on hardware):

- **Theme system**: on the TS side, `theme.ts` provides `darkTheme` / `lightTheme` / `createTheme` (override tokens deep-merged into dark) / `getTheme` / `setTheme`; when a component is constructed, current theme tokens are resolved into concrete colors, font sizes, and spacing before going over the v1 protocol, so the protocol is unchanged. `mount({ theme })` sets the theme before the first frame; `setTheme` immediately triggers a full-tree rerender. `setTheme("system")` (and `setAntdTheme("system")` in `@dui4/ui`) follows the OS light/dark appearance: the winit host reads the initial appearance at window creation and forwards `WindowEvent::ThemeChanged` as the `ThemeChanged { dark }` bridge event (introduced in protocol version 7), which `@dui4/core` feeds into `setSystemTheme`; the initial value is queued before window creation reports ready, so `mount({ theme: "system" })` resolves without a startup flash. On the Rust side, `Theme::dark()` / `Theme::light()` use the same token set as TS; `ButtonProps` / `InputProps` / `OverlayProps` provide `themed(&Theme)`, and `Default` aligns with dark.
- **Accessibility**: integrated `accesskit` + `accesskit_winit`. `Runtime` maps the node tree to an AccessKit tree (Window / Group / GenericContainer / Label / Button / TextInput, physical-pixel bounds, focused node); buttons and inputs expose Click / Focus / Blur / SetValue / ReplaceSelectedText; action requests return to Runtime to execute and trigger a repaint update. Verified on Windows with UI Automation: roles, names, values, and bounds are correct; Invoke on a button drives the TS callback and refreshes UI text; SetValue / SetFocus on an input updates the TS model, typed value, and focused node.
- **devtools**: F12 toggles the built-in inspector panel (overlaid at the end of draw commands, not part of the node tree); it shows viewport, scale, node count, overlay count, layout/frame timings, draw-command count, focus, and the node tree with logical coordinates / focus and hover markers / text labels and font sizes. The panel area intercepts pointers so controls underneath cannot be clicked by accident; programmable access via `Runtime::stats()` / `devtools_open()` / `set_devtools()`.
- **Theme switching and caching**: when a text node only changes `TextStyle` (e.g. font size), the taffy node is explicitly marked dirty, otherwise layout reuses stale measurements; a regression test has been added.
- **Platform status**: only Windows is verified locally. The Linux code path has no platform-specific branches (winit / wgpu / accesskit / arboard are all cross-platform), but has not been run on hardware. macOS is still limited by the conflict between QuickJS's main-thread event loop and winit's main-thread requirement: `dui4-qjs` refuses to create windows on macOS outright.
- **Solid binding**: `@dui4/solid` landed the Solid universal renderer adapter (lowercase built-in tags `view`/`text`/`button`/`input`/`scroll`/`overlay`, ref, Overlay anchor, reactive theme), the Bun JSX plugin, the `examples/ts-hello-world` example, and `just build-ts-solid` / `test-solid` / `e` / `pack`; the shared layer was extracted into `host.ts` / `spec.ts` of `@dui4/core`, the original `@dui4/core` mini-runtime example `examples/ts-hello-world-no-tsx` did not regress. It has now been upgraded to Solid 2.0.6 (`@solidjs/universal` 2.0.6 + `@solidjs/babel-plugin` 2.0.5): ref uses Solid 2's standard variable ref / callback ref (removing `createRef`), JSX types are provided by `@dui4/solid/jsx-runtime`, and `inst.flush()` first syncs Solid 2's transaction queue before emitting `TreeOp`s.

### L5 Component Library and Tools

- The design system (theme tokens, full component set) is a separate package, not stuffed into the core.
- `@dui4/ui` (`npm/ui/`) implements the Ant Design v6 design language as components built on the built-in primitives: reactive light/dark `AntdTheme` tokens plus the implemented subset (Button, Typography, Flex, Space, Divider, Input, Checkbox, Radio, Switch, Select, Card, Tag, Statistic, Alert, Progress, Tabs, Breadcrumb). It is precompiled with the Solid JSX plugin into `dist/` because the Bun JSX plugin skips `node_modules`. The full component checklist and known limitations live in `docs/ui/antd-components.md`; `examples/ts-gallery` exercises both built-in primitives and the implemented components; `just build-ts-ui` / `test-ui` / `e ts-gallery` cover it.
- devtools: node-tree inspector, performance panel, reload.
- CLI: create, build, package.

## 4. Technology Selection

| Subsystem | First choice | Fallback | Rationale / Cost |
|---|---|---|---|
| Window / event loop | winit | Build per platform | Mature cross-platform, integrated with the raw-window-handle ecosystem; weaker fine-grained control, fill gaps as needed |
| GPU | wgpu | vello (optional 2D backend) | Backends cover Vulkan/DX12/Metal/GL; leave a trait seam for 2D accelerated backends |
| Vector drawing | lyon tessellation + SDF for simple shapes | vello | Mature, small dependency footprint; GPU compute pipeline is complex, don't take it on yet |
| Text shaping | cosmic-text | parley + swash | Shaping / line breaking / fallback all in one |
| Layout | taffy (Flexbox feature only) | In-house flex engine (with taffy as reference) | For flex only, taffy is sufficient and stable; in-house is for when performance or semantics fall short |
| Accessibility | accesskit | Hand-written native per platform | Cross-platform de facto a11y standard, has winit integration |
| Clipboard | arboard | Native per platform | Sufficient |
| File dialogs | rfd | — | Optional, not in the core |
| JS bridge encoding | serde + postcard | msgpack | Small, fast, native to Rust |
| Binding | Embedded QuickJS host `dui4-qjs` (`rquickjs`) with the `globalThis.__dui4Host` contract | napi-rs (future Node / Electron host) | No per-platform binary packages, no FFI callback threading issues, and a single executable ~6 MiB instead of Bun's ~85 MiB; QuickJS is slower than JSC but only interaction callbacks cross into JS |
| Packaging | `dui4-qjs pack` appends the JS bundle to the runtime executable | — | Single-file native executable |
| Networking | `ureq` (blocking HTTP/1.1) on a host worker pool + manual redirect loop | HTTP/2 or streaming client later | TLS via rustls, gzip/brotli, no OpenSSL; keeps sockets out of QuickJS and needs no runtime dependencies in the JS package |
| Font enumeration | fontdb | — | Same ecosystem as cosmic-text |

## 5. Threads and Frame Loop

- **UI main thread**: event loop → event routing → component updates / reconcile → layout → generate DrawList → submit to GPU.
- **Rendering**: submit on the UI thread first (wgpu opens its own session); split out a render thread only when there is a bottleneck, not preemptively.
- **JS main thread**: QuickJS runs on the main thread; interacts only through bridge messages and holds no pointer into the Rust tree.
- **Frame scheduling**: dirty flags + vsync; no repaint when nothing is dirty; keep requesting frames only while animations are running.
- **Main-thread constraint**: macOS requires windows and the event loop on the main thread, while QuickJS's execution loop currently occupies the main thread; this conflict needs its own spike (possibly let Rust own the main thread and run QuickJS on a worker thread, or run the QuickJS loop on a dedicated thread). Windows / Linux have no such restriction, so a dedicated UI thread works.

## 6. Repository Layout

```
dui4/
  crates/
    dui4-platform/    L0
    dui4-gfx/         L1 rendering
    dui4-text/        L1 text
    dui4-layout/      L2 layout
    dui4-core/        L2 scene tree, event routing
    dui4-widgets/     L3 components and interaction
    dui4-bridge/      L4 protocol (no host binding)
    dui4-qjs/         L4 embedded QuickJS host runtime (evaluate bundle, pack executable)
  npm/
    core/            npm package @dui4/core (TS surface + type declarations; built-in mini runtime)
    solid/           npm package @dui4/solid (Solid binding + Bun JSX plugin)
    ui/              npm package @dui4/ui (Ant Design style component library on top of the primitives)
    fetch/           npm package @dui4/fetch (buffered fetch and Web API types over the host HTTP capability)
  examples/
  docs/
```

## 7. Delivery Phases

| Phase | Content | Acceptance |
|---|---|---|
| P0 | winit window + wgpu draws rectangles and text | A text window appears locally (Windows) |
| P1 | Node tree, taffy layout, hit testing, event routing, basic controls | A clickable counter in pure Rust |
| P2 | reconcile, state, focus, scrolling, Overlay | Component-tree driven with complete interactions |
| P3 | Text input + IME, text selection editing | Chinese input method types Chinese normally |
| P4 | Bridge + TS-side npm packages + QuickJS host runtime + single-file `pack` | The same counter in TS packs into a single runnable exe |
| P5 | accessibility, theme system, devtools, mac/Linux adaptation | Externally usable release |

## 8. Risks

1. **IME and text editing**: candidate window positioning, preedit, platform differences — the most easily underestimated area; P3 gets its own schedule slot.
2. **Accessibility**: integrating accesskit is not hard, but getting node-tree semantics right requires designing it at the component layer first.
3. **Cross-language bridge performance**: only callbacks cross the bridge, so volume is manageable; hold the line that "layout/painting never cross the bridge".
4. **Layout and text measurement**: flex itself is simple; the hard part is text measurement callbacks and incremental caching.
5. **Fonts and HiDPI**: fallback chains, multi-monitor scale switches.
6. **General-purpose library API stability**: APIs are not public before P1; the Rust surface freezes starting at P2, and the protocol freezes at P4.
7. **QuickJS and native hosts**: the embedded QuickJS runtime has been verified on Windows (window creation, command/event transfer, callback updates, packed executable). QuickJS throughput under heavy JS interaction is lower than JSC and remains to be measured; the macOS main-thread conflict remains open.
8. **Native executable size**: the QuickJS runtime packs `ts-hello-world` into roughly 6 MiB; the earlier Bun baseline was ~85 MiB. See [why-quick-js.md](why-quick-js.md).

## 9. Open Decisions

- How to resolve the macOS main-thread conflict (Rust owns the main thread + QuickJS on a worker thread, or support only Win / Linux for now).
- The first platform is Windows (easier local debugging), with mac / Linux deferred to P5.
