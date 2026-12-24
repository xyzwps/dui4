# First-Screen Startup Optimization

> Records what we did to shrink the time from process start to "window on screen with content",
> measured on Windows (dev profile, `ts-gallery` example). All numbers below come from temporary
> timestamp instrumentation in the process itself; the instrumentation was removed after profiling.

## The problem

Cold start used to take ~2.65 s to first painted content, and the first ~1–2 s of that showed a
transparent, empty window: the host revealed the window in `resumed()` before any frame existed,
then paid for wgpu backend probing, GPU device creation, and the first render serially while the
user stared at nothing.

## What we changed

### 1. Show the window only after the first content frame

The native window is created with `with_visible(false)`. `Runner` keeps a `shown` flag; while the
window is hidden, `after()` checks `Runtime::has_content()` (mounted tree non-empty) and only then
renders, calls `set_visible(true)`, and marks the window shown. Empty frames are skipped entirely —
presenting them into a hidden swapchain is pure cost.

One subtlety: on Windows a hidden window receives no reliable `WM_PAINT`, so the reveal frame is
rendered directly inside `after()`, not in the `RedrawRequested` handler.

Result: zero blank-window time. What the user sees first is a fully painted frame.

### 2. Windows uses the D3D12 backend only

`wgpu::Instance::new` eagerly initializes *every* enabled backend. On Windows that meant loading
`vulkan-1.dll` + ICD DLLs + `vkCreateInstance`, and for GLES a dedicated thread owning a hidden
1×1 window with a dummy `wglCreateContext` and the full 4.6→4.2 OpenGL function-pointer ladder.
That probing alone cost ~0.8 s. With D3D12-only the whole instance takes tens of ms:

```rust
let mut desc = wgpu::InstanceDescriptor::new_without_display_handle();
desc.backends = wgpu::Backends::DX12;
```

Other platforms keep the default backend set.

### 3. GPU core prewarm on a background thread

Instance + adapter + device + queue (`GfxCore` in `dui4-gfx`) do not need a window, so they are
built on a `dui4-gfx-prewarm` thread that `dui4-qjs` starts before the JS bundle is even loaded
(`dui4_gfx::start_prewarm()`). `Renderer::new` then only pays for the surface, the default
config, and pipeline creation, picking up the warmed core via `take_core()` (with a synchronous
fallback if no prewarm was started).

This moves ~700 ms of driver initialization off the critical path; it now overlaps window
creation and the JS-side render instead of blocking them.

### 4. Unblock the JS thread before GPU setup finishes

`window_created` (which releases `spawn_window` and lets Solid start rendering) is sent in
`resumed()` right after the a11y adapter exists — before `Renderer::new`. The JS render and the
remaining GPU setup run in parallel. The window is still invisible at that point, so nothing
half-initialized is ever shown.

### 5. Defer `surface.configure` to the first render, and short-circuit duplicate resizes

winit fires two duplicate `Resized` events right after window creation, and each DX12
`surface.configure` costs ~70–90 ms. `Renderer` now keeps a `needs_config` flag: `new()` and
`resize()` only update the stored configuration, and the single actual `configure` happens on
the first `render()` — one swapchain build covers all startup size changes. `resize()` also
returns early when the size is unchanged.

This was the real cause of the mysterious ~270 ms "delay" in delivering the first command batch:
the wake signal was fine, the UI thread was just busy rebuilding the swapchain twice.

## Measured outcome (dev profile, ts-gallery, relative to process start)

| Milestone                  | Before this round | After |
|----------------------------|-------------------|-------|
| JS unblocked (can render)  | +1348 ms          | ~+270 ms |
| First patch command sent   | +1374 ms          | ~+285 ms |
| GPU core ready             | +1317 ms          | ~+700 ms (off critical path) |
| First content frame painted| +1885 ms          | ~+1.10 s |
| **Window shown with content** | ~+1.89 s       | **~+1.06–1.15 s** |

Overall, from the original ~2.65 s to first content plus 1–2 s of visible blank window, down to
~1.1 s with no blank window at all.

## Things we measured and deliberately did NOT do

- **Disabling wgpu validation flags in debug builds**: no measurable effect on adapter/device
  init time (it is D3D12 driver loading, not validation). Kept the defaults.
- **Spawning the UI thread before the JS bundle loads**: only ~20 ms of overlap, not worth the
  `run()` API restructuring.
- **Batching commands / protocol v14**: the first flush is already a single 11 KB patch command;
  the channel is not the bottleneck.

## Remaining costs and next candidates

- **~700 ms GPU core cold init** (d3d12.dll load, DXGI factory, device creation): a hardware/driver
  floor. Already fully overlapped; it only bites when prewarm finishes late.
- **~180 ms first-frame text shaping/rasterization** (`prepare_texts` cold path, one image per text):
  the glyph atlas planned in `dui4-core` (see `paint.rs`, "P2") is the proper fix, plus possibly a
  release-profile re-check since the dev profile inflates this.
- **~30 ms present + the single deferred `configure`** at first frame.
