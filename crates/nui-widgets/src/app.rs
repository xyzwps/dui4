use std::sync::Arc;

use accesskit_winit::{Adapter, Event as A11yEvent, WindowEvent as A11yWindowEvent};
use nui_gfx::Renderer;
use winit::application::ApplicationHandler;
use winit::dpi::{LogicalSize, PhysicalPosition, PhysicalSize};
use winit::event::{ElementState, Ime, MouseButton, MouseScrollDelta, WindowEvent};
use winit::event_loop::{ActiveEventLoop, EventLoop, EventLoopProxy};
use winit::keyboard::{KeyCode, ModifiersState, PhysicalKey};
use winit::window::{Window, WindowId};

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

/// 宿主钩子：桥接宿主借此接入自己的命令通道与事件汇聚；普通 launch 用空实现。
pub trait HostHooks {
    fn started(&mut self, wake: Box<dyn Fn() + Send + Sync>, exit: Box<dyn Fn() + Send + Sync>);
    fn user_event(&mut self, runtime: &mut Runtime);
    fn after_event(&mut self, runtime: &mut Runtime);
}

/// winit 宿主：把窗口事件喂给 Runtime，Redraw 时渲染一帧。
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
}

impl Runner {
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
        self.window = Some(window);
        self.renderer = Some(renderer);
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

/// 起一个宿主事件循环并运行给定的 Runtime；窗口关闭或退出信号后返回。
pub fn run(
    title: &str,
    width: f32,
    height: f32,
    runtime: Runtime,
    mut hooks: Box<dyn HostHooks>,
) -> Result<(), String> {
    let event_loop = {
        let mut builder = EventLoop::<HostSignal>::with_user_event();
        // Windows / Linux 允许在非主线程建事件循环；Bun 的 JS 占着主线程，UI 线程单独跑。
        // macOS 必须在主线程，当前线程模型不支持（nui-ffi 在 macOS 上会直接拒绝建窗）。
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
    };
    event_loop.run_app(&mut runner).map_err(|e| e.to_string())
}

/// 启动一个单窗口 nui 应用；build 闭包就是整棵组件树的描述。
pub fn launch(title: &str, width: f32, height: f32, build: impl Fn() -> Element + 'static) {
    let runtime = Runtime::new(build);
    run(title, width, height, runtime, Box::new(NoopHooks)).expect("run app");
}
