use std::sync::Arc;

use accesskit_winit::{Adapter, Event as A11yEvent, WindowEvent as A11yWindowEvent};
use dui4_gfx::Renderer;
use winit::application::ApplicationHandler;
use winit::dpi::{LogicalSize, PhysicalPosition, PhysicalSize};
use winit::event::{ElementState, Ime, MouseButton, MouseScrollDelta, WindowEvent};
use winit::event_loop::{ActiveEventLoop, EventLoop, EventLoopProxy};
use winit::keyboard::{KeyCode, ModifiersState, PhysicalKey};
use winit::window::{Icon as WindowIcon, Theme, Window, WindowId};
#[cfg(windows)]
use winit::platform::windows::WindowAttributesExtWindows;

use crate::element::Element;
use crate::runtime::{Key, Modifiers, Runtime, WindowAction};

/// Options for the native window created by the host.
#[derive(Clone, Debug)]
pub struct WindowOptions {
    pub title: String,
    pub width: f32,
    pub height: f32,
    pub decorations: bool,
}

impl WindowOptions {
    pub fn new(title: impl Into<String>, width: f32, height: f32) -> Self {
        Self {
            title: title.into(),
            width,
            height,
            decorations: true,
        }
    }

    pub fn decorations(mut self, decorations: bool) -> Self {
        self.decorations = decorations;
        self
    }
}

/// The dui4 brand icon embedded into every host window.
fn window_icon() -> Option<WindowIcon> {
    let rgba = image::load_from_memory(include_bytes!("../assets/dui4-icon.png"))
        .ok()?
        .to_rgba8();
    let (width, height) = (rgba.width(), rgba.height());
    WindowIcon::from_rgba(rgba.into_raw(), width, height).ok()
}

pub(crate) enum HostSignal {
    Wake,
    Exit,
    A11y(A11yEvent),
    /// Pointer moved over a native non-client region (Windows caption buttons); coordinates are client-area pixels.
    WindowHover { x: f32, y: f32, inside: bool },
}

impl From<A11yEvent> for HostSignal {
    fn from(event: A11yEvent) -> Self {
        HostSignal::A11y(event)
    }
}

/// Host hooks: let a bridge host plug in its own command channel and event aggregation; plain launch uses a no-op implementation.
pub trait HostHooks {
    fn started(&mut self, wake: Box<dyn Fn() + Send + Sync>, exit: Box<dyn Fn() + Send + Sync>);
    fn user_event(&mut self, runtime: &mut Runtime);
    fn after_event(&mut self, runtime: &mut Runtime);
    /// Called once after the native window exists, before the host reports the window as ready.
    fn window_created(&mut self) {}
    /// Called when the OS light/dark appearance is first read or changes.
    fn theme_changed(&mut self, _dark: bool) {}
    /// Called when the window's maximized state is first read or changes.
    fn window_state_changed(&mut self, _maximized: bool) {}
}

/// winit host: feeds window events to the Runtime and renders a frame on Redraw.
struct Runner {
    title: String,
    size: (f32, f32),
    decorations: bool,
    window: Option<Arc<Window>>,
    renderer: Option<Renderer>,
    runtime: Option<Runtime>,
    cursor: [f32; 2],
    mods: ModifiersState,
    ime_area: Option<[f32; 4]>,
    hooks: Option<Box<dyn HostHooks>>,
    proxy: EventLoopProxy<HostSignal>,
    a11y: Option<Adapter>,
    system_dark: Option<bool>,
    maximized: Option<bool>,
    shown: bool,
}

impl Runner {
    fn sync_system_theme(&mut self, theme: Theme) {
        let dark = theme == Theme::Dark;
        if self.system_dark == Some(dark) {
            return;
        }
        self.system_dark = Some(dark);
        if let Some(h) = &mut self.hooks {
            h.theme_changed(dark);
        }
    }

    fn after(&mut self) {
        let Some(runtime) = &mut self.runtime else {
            return;
        };
        let actions = runtime.take_window_actions();
        for action in actions {
            match action {
                WindowAction::Minimize => {
                    if let Some(w) = &self.window {
                        w.set_minimized(true);
                    }
                }
                WindowAction::ToggleMaximize => {
                    if let Some(w) = &self.window {
                        w.set_maximized(!w.is_maximized());
                    }
                }
                WindowAction::Close => {
                    let _ = self.proxy.send_event(HostSignal::Exit);
                }
                WindowAction::Drag => {
                    if let Some(w) = &self.window {
                        let _ = w.drag_window();
                    }
                }
            }
        }
        #[cfg(windows)]
        if self.window.is_some() {
            let scale = runtime.scale_factor();
            let regions = runtime.window_hit_regions();
            crate::platform_windows::set_hit_regions(regions, scale);
        }
        if let Some(w) = &self.window {
            let maximized = w.is_maximized();
            if self.maximized != Some(maximized) {
                self.maximized = Some(maximized);
                if let Some(h) = &mut self.hooks {
                    h.window_state_changed(maximized);
                }
            }
        }
        if let Some(h) = &mut self.hooks {
            h.after_event(runtime);
        }
        // Hidden windows get no reliable WM_PAINT on Windows, so paint here until the first
        // frame with content is on the surface, then reveal the window. Empty frames are
        // skipped entirely: presenting them just burns swapchain time nobody can see.
        if !self.shown {
            if runtime.has_content() {
                if let (Some(r), Some(w)) = (&mut self.renderer, &self.window) {
                    runtime.render(r);
                    w.set_visible(true);
                    self.shown = true;
                }
            }
        } else if runtime.needs_redraw() {
            if let Some(w) = &self.window {
                w.request_redraw();
            }
        }
        if let Some(area) = runtime.ime_area() {
            if self.ime_area != Some(area) {
                self.ime_area = Some(area);
                if let Some(w) = &self.window {
                    w.set_ime_cursor_area(
                        PhysicalPosition::new(area[0].round() as i32, area[1].round() as i32),
                        PhysicalSize::new(
                            area[2].max(1.0).round() as u32,
                            area[3].max(1.0).round() as u32,
                        ),
                    );
                }
            }
        }
    }
}

impl ApplicationHandler<HostSignal> for Runner {
    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        if self.window.is_some() {
            return;
        }
        #[cfg(windows)]
        crate::platform_windows::set_app_id();
        let icon = window_icon();
        let attrs = Window::default_attributes()
            .with_title(self.title.clone())
            .with_inner_size(LogicalSize::new(self.size.0, self.size.1))
            .with_decorations(self.decorations)
            .with_window_icon(icon.clone())
            .with_visible(false);
        // winit maps with_window_icon to ICON_SMALL only; the taskbar reads ICON_BIG.
        #[cfg(windows)]
        let attrs = attrs.with_taskbar_icon(icon);
        let window = Arc::new(event_loop.create_window(attrs).expect("create window"));
        #[cfg(windows)]
        crate::platform_windows::set_class_icon(&window);
        #[cfg(windows)]
        if !self.decorations {
            crate::platform_windows::install(&window, self.proxy.clone());
        }
        let adapter = Adapter::with_event_loop_proxy(event_loop, &window, self.proxy.clone());
        // The window stays hidden until the first frame with content is rendered (see `after`).
        window.set_ime_allowed(true);
        self.a11y = Some(adapter);
        let inner = window.inner_size();
        if let Some(runtime) = &mut self.runtime {
            runtime.set_scale(window.scale_factor() as f32);
            runtime.set_viewport([inner.width.max(1) as f32, inner.height.max(1) as f32]);
        }
        // Unblock the JS thread before GPU setup: surface configuration and pipeline
        // creation overlap with the JS-side render instead of delaying it. The window
        // is still invisible, so nothing looks half-initialized.
        self.window = Some(window.clone());
        if let Some(h) = &mut self.hooks {
            h.window_created();
        }
        let renderer = Renderer::new(window.clone());
        self.renderer = Some(renderer);
        if let Some(theme) = window.theme() {
            self.sync_system_theme(theme);
        }
        self.after();
    }

    fn user_event(&mut self, event_loop: &ActiveEventLoop, event: HostSignal) {
        let mut send_tree = false;
        match event {
            HostSignal::Exit => {
                event_loop.exit();
                return;
            }
            HostSignal::Wake => {}
            HostSignal::WindowHover { x, y, inside } => {
                if let Some(runtime) = &mut self.runtime {
                    if inside {
                        runtime.pointer_move([x, y]);
                    } else {
                        runtime.pointer_leave();
                    }
                }
            }
            HostSignal::A11y(ae) => match ae.window_event {
                A11yWindowEvent::InitialTreeRequested => {
                    send_tree = true;
                }
                A11yWindowEvent::ActionRequested(request) => {
                    if let Some(runtime) = &mut self.runtime {
                        runtime.handle_a11y_action(request);
                        send_tree = true;
                    }
                }
                A11yWindowEvent::AccessibilityDeactivated => {}
            },
        }
        if let Some(runtime) = &mut self.runtime {
            if let Some(h) = &mut self.hooks {
                h.user_event(runtime);
            }
            if send_tree {
                if let Some(adapter) = &mut self.a11y {
                    adapter.update_if_active(|| runtime.a11y_tree());
                }
            }
        }
        self.after();
    }

    fn window_event(&mut self, event_loop: &ActiveEventLoop, _id: WindowId, event: WindowEvent) {
        if let (Some(adapter), Some(window)) = (self.a11y.as_mut(), self.window.as_ref()) {
            adapter.process_event(window, &event);
        }
        if let WindowEvent::ThemeChanged(theme) = &event {
            self.sync_system_theme(*theme);
        }
        let Some(runtime) = &mut self.runtime else {
            return;
        };
        match event {
            WindowEvent::CloseRequested => {
                event_loop.exit();
                return;
            }
            WindowEvent::ScaleFactorChanged { scale_factor, .. } => {
                runtime.set_scale(scale_factor as f32);
                #[cfg(windows)]
                if self.window.is_some() {
                    let scale = runtime.scale_factor();
                    let regions = runtime.window_hit_regions();
                    crate::platform_windows::set_hit_regions(regions, scale);
                }
            }
            WindowEvent::Resized(size) => {
                if let Some(r) = &mut self.renderer {
                    r.resize(size.width, size.height);
                }
                let w = size.width.max(1) as f32;
                let h = size.height.max(1) as f32;
                runtime.set_viewport([w, h]);
            }
            WindowEvent::CursorMoved { position, .. } => {
                self.cursor = [position.x as f32, position.y as f32];
                runtime.pointer_move(self.cursor);
            }
            WindowEvent::MouseInput {
                state,
                button: MouseButton::Left,
                ..
            } => match state {
                ElementState::Pressed => runtime.pointer_down(self.cursor),
                ElementState::Released => runtime.pointer_up(self.cursor),
            },
            WindowEvent::MouseWheel { delta, .. } => {
                let d = match delta {
                    MouseScrollDelta::LineDelta(x, y) => {
                        let step = 48.0 * runtime.scale_factor();
                        [x * step, y * step]
                    }
                    MouseScrollDelta::PixelDelta(p) => [p.x as f32, p.y as f32],
                };
                runtime.wheel(self.cursor, d);
            }
            WindowEvent::ModifiersChanged(m) => {
                self.mods = m.state();
            }
            WindowEvent::Ime(ime) => match ime {
                Ime::Preedit(text, cursor) => runtime.ime_preedit(&text, cursor),
                Ime::Commit(text) => runtime.ime_commit(&text),
                Ime::Enabled => {}
                Ime::Disabled => runtime.ime_disabled(),
            },
            WindowEvent::KeyboardInput { event, .. } => {
                if event.state == ElementState::Pressed {
                    let mods = Modifiers {
                        shift: self.mods.shift_key(),
                        ctrl: self.mods.control_key(),
                    };
                    if let PhysicalKey::Code(code) = event.physical_key {
                        let key = match code {
                            KeyCode::Tab => Some(Key::Tab),
                            KeyCode::Enter | KeyCode::NumpadEnter => Some(Key::Enter),
                            KeyCode::Space => Some(Key::Space),
                            KeyCode::Escape => Some(Key::Escape),
                            KeyCode::ArrowLeft => Some(Key::Left),
                            KeyCode::ArrowRight => Some(Key::Right),
                            KeyCode::ArrowUp => Some(Key::Up),
                            KeyCode::ArrowDown => Some(Key::Down),
                            KeyCode::Home => Some(Key::Home),
                            KeyCode::End => Some(Key::End),
                            KeyCode::Backspace => Some(Key::Backspace),
                            KeyCode::Delete => Some(Key::Delete),
                            KeyCode::KeyA => Some(Key::Char('a')),
                            KeyCode::KeyC => Some(Key::Char('c')),
                            KeyCode::KeyV => Some(Key::Char('v')),
                            KeyCode::KeyX => Some(Key::Char('x')),
                            KeyCode::F12 => Some(Key::F12),
                            _ => None,
                        };
                        if let Some(k) = key {
                            runtime.key_down(k, mods);
                        }
                        if !mods.ctrl {
                            if let Some(text) = event.text.as_ref() {
                                runtime.text_input(text);
                            }
                        }
                    }
                }
            }
            WindowEvent::RedrawRequested => {
                if self.shown {
                    if let Some(r) = &mut self.renderer {
                        runtime.render(r);
                    }
                    if let Some(adapter) = &mut self.a11y {
                        adapter.update_if_active(|| runtime.a11y_tree());
                    }
                }
            }
            _ => {}
        }
        self.after();
    }
}

struct NoopHooks;

impl HostHooks for NoopHooks {
    fn started(&mut self, _: Box<dyn Fn() + Send + Sync>, _: Box<dyn Fn() + Send + Sync>) {}
    fn user_event(&mut self, _: &mut Runtime) {}
    fn after_event(&mut self, _: &mut Runtime) {}
}

/// Start a host event loop and run the given Runtime; returns after the window closes or an exit signal arrives.
pub fn run(
    options: WindowOptions,
    runtime: Runtime,
    mut hooks: Box<dyn HostHooks>,
) -> Result<(), String> {
    let WindowOptions {
        title,
        width,
        height,
        decorations,
    } = options;
    let event_loop = {
        let mut builder = EventLoop::<HostSignal>::with_user_event();
        // Windows / Linux allow creating the event loop on a non-main thread; Bun's JS owns the main thread, so the UI thread runs separately.
        // macOS requires the main thread, which the current threading model does not support (dui4-qjs refuses window creation on macOS).
        #[cfg(windows)]
        {
            use winit::platform::windows::EventLoopBuilderExtWindows;
            builder.with_any_thread(true);
        }
        builder.build().map_err(|e| e.to_string())?
    };
    let proxy = event_loop.create_proxy();
    let wake_proxy = proxy.clone();
    let exit_proxy = proxy.clone();
    hooks.started(
        Box::new(move || {
            let _ = wake_proxy.send_event(HostSignal::Wake);
        }),
        Box::new(move || {
            let _ = exit_proxy.send_event(HostSignal::Exit);
        }),
    );
    let mut runtime = runtime;
    runtime.window_title = title.clone();
    let mut runner = Runner {
        title,
        size: (width, height),
        decorations,
        window: None,
        renderer: None,
        runtime: Some(runtime),
        cursor: [0.0, 0.0],
        mods: ModifiersState::empty(),
        ime_area: None,
        hooks: Some(hooks),
        proxy,
        a11y: None,
        system_dark: None,
        maximized: None,
        shown: false,
    };
    event_loop.run_app(&mut runner).map_err(|e| e.to_string())
}

/// Launch a single-window dui4 app; the build closure describes the whole component tree.
pub fn launch(title: &str, width: f32, height: f32, build: impl Fn() -> Element + 'static) {
    let runtime = Runtime::new(build);
    run(
        WindowOptions::new(title, width, height),
        runtime,
        Box::new(NoopHooks),
    )
    .expect("run app");
}
