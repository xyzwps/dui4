use std::sync::Arc;

use accesskit_winit::{Adapter, Event as A11yEvent, WindowEvent as A11yWindowEvent};
use dui4_gfx::Renderer;
use winit::application::ApplicationHandler;
use winit::dpi::{LogicalSize, PhysicalPosition, PhysicalSize};
use winit::event::{ElementState, Ime, MouseButton, MouseScrollDelta, WindowEvent};
use winit::event_loop::{ActiveEventLoop, EventLoop, EventLoopProxy};
use winit::keyboard::{KeyCode, ModifiersState, PhysicalKey};
use winit::window::{Theme, Window, WindowId};

use crate::element::Element;
use crate::runtime::{Key, Modifiers, Runtime};

pub(crate) enum HostSignal {
    Wake,
    Exit,
    A11y(A11yEvent),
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
}

/// winit host: feeds window events to the Runtime and renders a frame on Redraw.
struct Runner {
    title: String,
    size: (f32, f32),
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
        if let Some(h) = &mut self.hooks {
            h.after_event(runtime);
        }
        if runtime.needs_redraw() {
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
        let attrs = Window::default_attributes()
            .with_title(self.title.clone())
            .with_inner_size(LogicalSize::new(self.size.0, self.size.1))
            .with_visible(false);
        let window = Arc::new(event_loop.create_window(attrs).expect("create window"));
        let adapter = Adapter::with_event_loop_proxy(event_loop, &window, self.proxy.clone());
        window.set_visible(true);
        window.set_ime_allowed(true);
        self.a11y = Some(adapter);
        let inner = window.inner_size();
        let renderer = Renderer::new(window.clone());
        if let Some(runtime) = &mut self.runtime {
            runtime.set_scale(window.scale_factor() as f32);
            runtime.set_viewport([inner.width.max(1) as f32, inner.height.max(1) as f32]);
        }
        window.request_redraw();
        let system_theme = window.theme();
        self.window = Some(window);
        self.renderer = Some(renderer);
        if let Some(theme) = system_theme {
            self.sync_system_theme(theme);
        }
        self.after();
        if let Some(h) = &mut self.hooks {
            h.window_created();
        }
    }

    fn user_event(&mut self, event_loop: &ActiveEventLoop, event: HostSignal) {
        let mut send_tree = false;
        match event {
            HostSignal::Exit => {
                event_loop.exit();
                return;
            }
            HostSignal::Wake => {}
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
                if let Some(r) = &mut self.renderer {
                    runtime.render(r);
                }
                if let Some(adapter) = &mut self.a11y {
                    adapter.update_if_active(|| runtime.a11y_tree());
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
    title: &str,
    width: f32,
    height: f32,
    runtime: Runtime,
    mut hooks: Box<dyn HostHooks>,
) -> Result<(), String> {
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
    runtime.window_title = title.to_string();
    let mut runner = Runner {
        title: title.to_string(),
        size: (width, height),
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
    };
    event_loop.run_app(&mut runner).map_err(|e| e.to_string())
}

/// Launch a single-window dui4 app; the build closure describes the whole component tree.
pub fn launch(title: &str, width: f32, height: f32, build: impl Fn() -> Element + 'static) {
    let runtime = Runtime::new(build);
    run(title, width, height, runtime, Box::new(NoopHooks)).expect("run app");
}
