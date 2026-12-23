# nui Architecture Design (v0 draft)

> Positioning: a custom-drawn, cross-platform GUI library. Rust core (wgpu rendering), exposing both a Rust API and a TS API to external developers.
> The TS side ships as npm packages with Bun as the host, and can be compiled into a single native executable with `bun build --compile --aot`.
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
│ L3 Components & interaction   nui-widgets    │
│    Declarative elements → reconcile →        │
│    incremental node-tree updates             │
│    State / focus / gestures / text editing / │
│    animation / theme                         │
├──────────────────────────────────────────────┤
│ L2 Scene & layout nui-core::scene, nui-layout│
│    Retained node tree, styles, layout        │
│    computation, hit testing, event routing   │
├──────────────────────────────────────────────┤
│ L1 Graphics          nui-gfx, nui-text       │
│    DrawList → batching → wgpu; text shaping; │
│    atlases                                   │
├──────────────────────────────────────────────┤
│ L0 Platform          nui-platform            │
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

### L0 Platform Layer `nui-platform`

Responsibility: wrap OS capabilities and translate platform events into nui's own event enums. The event loop belongs here; winit is the first choice internally, and winit types are not exposed externally.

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

### L1 Graphics Layer `nui-gfx` + `nui-text`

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

Text engine (`nui-text`): shaping, line breaking, font fallback, `TextRun` cache; externally it only exposes `shape(text, style, width) -> TextRun`. The IME text-editing model does not live here; it lives in L3.

### L2 Scene and Layout Layer `nui-core::scene` + `nui-layout`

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

### L3 Component and Interaction Layer `nui-widgets`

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

### L4 Language Surfaces and Bridge `nui-bridge`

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
EventBatch { window, events: [Press(node), Hover(node), Focus(node), TextChange(node, s), ...] }
LayoutResult { node, rect }
```

- Callbacks are registered by id; when Rust triggers one it only carries the id, and TS looks up the function by id.
- Encoding: `serde` + `postcard` (msgpack as fallback), with a protocol version number.
- Scheduling: at the end of each round of JS execution, changes are accumulated into one batch and sent to Rust; Rust receives once per frame. Events are batched in the opposite direction too.
- **Only interaction callbacks cross the bridge**: layout, painting, hit testing, scrolling, and caret movement all stay on the Rust side and never go through JS.

Conceptual TS surface API:

```ts
import { mount, signal, View, Text, Button } from "@nui/core";

function Counter() {
  const n = signal(0);
  return View({ class: "col", gap: 8 }, [
    Text(`clicked ${n()} times`),
    Button({ onPress: () => n(n() + 1) }, "add"),
  ]);
}

mount(Counter, { title: "nui demo", width: 800, height: 600 });
```

The TS side diffs the virtual tree and produces `TreeOp`s to send over. The Rust surface calls L3 directly and does not go through the protocol, which suits pure Rust hosts and internal tests.

A Solid binding `@nui/solid` (Solid 2.0 + `@solidjs/universal` custom renderer) is also provided:

```tsx
import { createSignal } from "solid-js";
import { mount } from "@nui/solid";

function Counter() {
  const [n, setN] = createSignal(0);
  return (
    <view direction="column" gap={8}>
      <text>clicked {n()} times</text>
      <button onPress={() => setN((v) => v + 1)}>add</button>
    </view>
  );
}

mount(Counter, { title: "nui demo", width: 800, height: 600 });
```

- Shared layer: subpath exports `./protocol`, `./spec`, `./theme`, and `./host` of `@nui/core` extract protocol types, prop conversion, theme, and window session (callback table, batched Patch, close flow); the built-in mini runtime and the Solid binding share them, and only `./host` pulls in the native DLL.
- Fine-grained updates: Solid signals turn only changed nodes into `update`, and structural changes into `insert`/`move`/`remove` batches; `<text>` text children are merged on the JS side into a single `text` node's `content` without producing child nodes; a theme switch marks the entire mounted tree dirty to recompute default tokens. Built-in tags are lowercase; custom components are uppercase.
- Compilation: the Bun plugin (`@nui/solid/plugin`) compiles `.tsx` with `@solidjs/babel-plugin` (`generate: "universal", moduleName: "@nui/solid"`) + `@babel/preset-typescript`; the app's `tsconfig` sets `jsxImportSource` to `@nui/solid`, whose `./jsx-runtime` / `./jsx-dev-runtime` provide the JSX types. `bun build --compile` does not read the bunfig preload plugin, so the Solid examples run `npm/solid/scripts/transform.ts` in `precompile` to mirror their `.tsx`/`.ts` sources into a temporary `.nui-build` directory, compile `.nui-build/index.js` with `bun build --compile --aot`, and remove the directory in `postcompile`. Bun resolves `solid-js` under the `node` condition by default and would pick the non-reactive server build, so running, testing, and bundling need `--conditions=browser` (already included in `just e` / `test-solid` / `pack`). All examples compile natively through `bun build --compile --aot` (Bun >= 1.5).

**Host implementation: npm packages + Bun executable**

- Language surfaces ship as npm packages: `@nui/core` (JS + type declarations built from TS). Native libraries are split into per-platform packages via `optionalDependencies` (`@nui/core-win32-x64` / `darwin-arm64` / `linux-x64` …, pulling the matching binary for the platform at install time). esbuild / swc follow the same pattern.
- The host is Bun: `bun build --compile --aot` bundles JS and the Bun runtime into a single-file native executable with build-time AOT compilation (Bun >= 1.5).
- Bun's JS runs on the main thread, while the Rust core's UI thread and event loop run on a separate thread (feasible on Windows / Linux; see §5 for macOS).
- Two bridging options:

| Bridge | Pros | Costs |
|---|---|---|
| C ABI cdylib + `bun:ffi` | Thin interface, native to Bun, `JSCallback` (threadsafe) can deliver UI-thread events back to JS | Handwritten C headers and bindings, serves Bun only |
| napi-rs `.node` addon | Friendly types, works for Node / Bun | Bun's N-API implementation needs item-by-item verification (especially thread-safe callbacks); how to embed `.node` in a single file needs real testing |

The default is **C ABI + bun:ffi**: the protocol only has two kinds of messages, commands and events, so there is no need for napi's object model; napi-rs stays as the future path for Node / Electron compatibility.

P4 has been tested on real hardware (Windows):

- **Single file with native library**: the platform package imports the DLL via `import dllPath from "@nui/core-win32-x64/nui_ffi.dll" with { type: "file" }`, and `bun build --compile --aot` embeds it into the exe; at runtime it resolves to a virtual path like `B:/~BUN/root/...`, which `dlopen` can open directly, with no extraction to disk and no sidecar.
- **threadsafe `JSCallback`**: the Rust side enqueues calls asynchronously without blocking the UI thread; an exception escaping the callback kills Bun outright, so the callback entry must try/catch; callbacks that are not closed will not hold up process exit (the global singleton event sink stays alive to avoid racing with queued callbacks over lifetime).
- **Threads**: the Rust UI thread runs its own event loop; on Windows this requires `EventLoopBuilderExtWindows::with_any_thread(true)`; Bun's main thread is left to JS.
- **Shape**: `nui-ffi` only exports a thin C ABI (protocol version, set event sink, create window, send command, pull events, shut down); the Rust-side `Bridge` maintains a mirror of the TS tree, rebuilding the Element tree after applying a Patch; events knock via a threadsafe callback, and the JS side polls to pull batched messages.

P5 has landed (verified on Windows hardware; macOS / Linux not verified on hardware):

- **Theme system**: on the TS side, `theme.ts` provides `darkTheme` / `lightTheme` / `createTheme` (override tokens deep-merged into dark) / `getTheme` / `setTheme`; when a component is constructed, current theme tokens are resolved into concrete colors, font sizes, and spacing before going over the v1 protocol, so the protocol is unchanged. `mount({ theme })` sets the theme before the first frame; `setTheme` immediately triggers a full-tree rerender. On the Rust side, `Theme::dark()` / `Theme::light()` use the same token set as TS; `ButtonProps` / `InputProps` / `OverlayProps` provide `themed(&Theme)`, and `Default` aligns with dark.
- **Accessibility**: integrated `accesskit` + `accesskit_winit`. `Runtime` maps the node tree to an AccessKit tree (Window / Group / GenericContainer / Label / Button / TextInput, physical-pixel bounds, focused node); buttons and inputs expose Click / Focus / Blur / SetValue / ReplaceSelectedText; action requests return to Runtime to execute and trigger a repaint update. Verified on Windows with UI Automation: roles, names, values, and bounds are correct; Invoke on a button drives the TS callback and refreshes UI text; SetValue / SetFocus on an input updates the TS model, typed value, and focused node.
- **devtools**: F12 toggles the built-in inspector panel (overlaid at the end of draw commands, not part of the node tree); it shows viewport, scale, node count, overlay count, layout/frame timings, draw-command count, focus, and the node tree with logical coordinates / focus and hover markers / text labels and font sizes. The panel area intercepts pointers so controls underneath cannot be clicked by accident; programmable access via `Runtime::stats()` / `devtools_open()` / `set_devtools()`.
- **Theme switching and caching**: when a text node only changes `TextStyle` (e.g. font size), the taffy node is explicitly marked dirty, otherwise layout reuses stale measurements; a regression test has been added.
- **Platform status**: only Windows is verified locally. The Linux code path has no platform-specific branches (winit / wgpu / accesskit / arboard are all cross-platform), but has not been run on hardware. macOS is still limited by the conflict between Bun's main-thread occupancy and winit's main-thread requirement: `nui-ffi` refuses to create windows on macOS outright; TS-side `native.ts` currently statically points to the `@nui/core-win32-x64` DLL, and macOS/Linux platform packages and entry switching are not wired up yet.
- **Solid binding**: `@nui/solid` landed the Solid universal renderer adapter (lowercase built-in tags `view`/`text`/`button`/`input`/`scroll`/`overlay`, ref, Overlay anchor, reactive theme), the Bun JSX plugin, the `examples/ts-hello-world` example, and `just build-ts-solid` / `test-solid` / `e` / `pack`; the shared layer was extracted into `host.ts` / `spec.ts` of `@nui/core`, the original `@nui/core` mini-runtime example `examples/ts-hello-world-no-tsx` did not regress, and the theme example `examples/ts-theme` was migrated to the TSX style of `@nui/solid`. It has now been upgraded to Solid 2.0.6 (`@solidjs/universal` 2.0.6 + `@solidjs/babel-plugin` 2.0.5): ref uses Solid 2's standard variable ref / callback ref (removing `createRef`), JSX types are provided by `@nui/solid/jsx-runtime`, and `inst.flush()` first syncs Solid 2's transaction queue before emitting `TreeOp`s.

### L5 Component Library and Tools

- The design system (theme tokens, full component set) is a separate package, not stuffed into the core.
- `@nui/ui` (`npm/ui/`) implements the Ant Design v6 design language as components built on the built-in primitives: reactive light/dark `AntdTheme` tokens plus the implemented subset (Button, Typography, Flex, Space, Divider, Input, Checkbox, Radio, Switch, Select, Card, Tag, Statistic, Alert, Progress, Tabs, Breadcrumb). It is precompiled with the Solid JSX plugin into `dist/` because the Bun JSX plugin skips `node_modules`. The full component checklist and known limitations live in `docs/ui/antd-components.md`; `examples/ts-gallery` exercises both built-in primitives and the implemented components; `just build-ts-ui` / `test-ui` / `e ts-gallery` cover it.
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
| Binding | C ABI cdylib + `bun:ffi` | napi-rs | See §3 L4; npm ships binaries in per-platform packages |
| Packaging | `bun build --compile --aot` | — | Single-file native executable |
| Font enumeration | fontdb | — | Same ecosystem as cosmic-text |

## 5. Threads and Frame Loop

- **UI main thread**: event loop → event routing → component updates / reconcile → layout → generate DrawList → submit to GPU.
- **Rendering**: submit on the UI thread first (wgpu opens its own session); split out a render thread only when there is a bottleneck, not preemptively.
- **JS thread**: separate; interacts only through bridge messages and holds no pointer into the Rust tree.
- **Frame scheduling**: dirty flags + vsync; no repaint when nothing is dirty; keep requesting frames only while animations are running.
- **Main-thread constraint**: macOS requires windows and the event loop on the main thread, while Bun's main thread is occupied by the JS event loop; this conflict needs its own spike (possibly let Rust own the main thread and run JS on a worker thread). Windows / Linux have no such restriction, so a dedicated UI thread works.

## 6. Repository Layout

```
nui/
  crates/
    nui-platform/    L0
    nui-gfx/         L1 rendering
    nui-text/        L1 text
    nui-layout/      L2 layout
    nui-core/        L2 scene tree, event routing
    nui-widgets/     L3 components and interaction
    nui-bridge/      L4 protocol (no host binding)
    nui-ffi/         L4 C ABI export (bun:ffi host)
    nui-napi/        L4 napi-rs adapter (fallback for Node / Electron)
  npm/
    nui/             npm package @nui/core (TS surface + type declarations; per-platform binary packages; built-in mini runtime)
    solid/           npm package @nui/solid (Solid binding + Bun JSX plugin)
    ui/              npm package @nui/ui (Ant Design style component library on top of the primitives)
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
| P4 | Bridge + TS-side npm packages + bun:ffi host + `bun build --compile --aot` | The same counter in TS compiles into a single runnable exe |
| P5 | accessibility, theme system, devtools, mac/Linux adaptation | Externally usable release |

## 8. Risks

1. **IME and text editing**: candidate window positioning, preedit, platform differences — the most easily underestimated area; P3 gets its own schedule slot.
2. **Accessibility**: integrating accesskit is not hard, but getting node-tree semantics right requires designing it at the component layer first.
3. **Cross-language bridge performance**: only callbacks cross the bridge, so volume is manageable; hold the line that "layout/painting never cross the bridge".
4. **Layout and text measurement**: flex itself is simple; the hard part is text measurement callbacks and incremental caching.
5. **Fonts and HiDPI**: fallback chains, multi-monitor scale switches.
6. **General-purpose library API stability**: APIs are not public before P1; the Rust surface freezes starting at P2, and the protocol freezes at P4.
7. **Bun and native hosts**: single-file embedded native libraries and thread-safe callbacks have been proven feasible on Windows; the macOS main-thread conflict remains open.
8. **Native executable size**: `ts-hello-world` remains around 85 MiB under `--compile --aot --trim`; see [native-executable-size.md](native-executable-size.md) for measurements, causes, and options to explore later.

## 9. Open Decisions

- How to resolve the Bun main-thread conflict on macOS (Rust owns the main thread + JS on a worker thread, or support only Win / Linux for now).
- The first platform is Windows (easier local debugging), with mac / Linux deferred to P5.
- Whether repo name, crate naming, and npm scope should just use `nui` / `@nui`.
