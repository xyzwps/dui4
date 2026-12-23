use std::sync::Arc;

use nui_gfx::Renderer;
use winit::application::ApplicationHandler;
use winit::dpi::{LogicalSize, PhysicalPosition, PhysicalSize};
use winit::event::{ElementState, Ime, MouseButton, MouseScrollDelta, WindowEvent};
use winit::event_loop::{ActiveEventLoop, EventLoop};
use winit::keyboard::{KeyCode, ModifiersState, PhysicalKey};
use winit::window::{Window, WindowId};

use crate::element::Element;
use crate::runtime::{Key, Modifiers, Runtime};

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
}

impl ApplicationHandler for Runner {
    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        if self.window.is_some() {
            return;
        }
        let attrs = Window::default_attributes()
            .with_title(self.title.clone())
            .with_inner_size(LogicalSize::new(self.size.0, self.size.1));
        let window = Arc::new(event_loop.create_window(attrs).expect("create window"));
        window.set_ime_allowed(true);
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

    fn window_event(&mut self, event_loop: &ActiveEventLoop, _id: WindowId, event: WindowEvent) {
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
            }
            _ => {}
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
                        PhysicalSize::new(area[2].max(1.0).round() as u32, area[3].max(1.0).round() as u32),
                    );
                }
            }
        }
    }
}

/// 启动一个单窗口 nui 应用；build 闭包就是整棵组件树的描述。
pub fn launch(title: &str, width: f32, height: f32, build: impl Fn() -> Element + 'static) {
    let event_loop = EventLoop::new().expect("create event loop");
    let mut runner = Runner {
        title: title.to_string(),
        size: (width, height),
        window: None,
        renderer: None,
        runtime: Some(Runtime::new(build)),
        cursor: [0.0, 0.0],
        mods: ModifiersState::empty(),
        ime_area: None,
    };
    event_loop.run_app(&mut runner).expect("run app");
}
