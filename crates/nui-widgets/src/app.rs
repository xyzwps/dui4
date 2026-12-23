use std::sync::Arc;

use nui_gfx::Renderer;
use winit::application::ApplicationHandler;
use winit::dpi::LogicalSize;
use winit::event::{ElementState, MouseButton, MouseScrollDelta, WindowEvent};
use winit::event_loop::{ActiveEventLoop, EventLoop};
use winit::keyboard::{KeyCode, PhysicalKey};
use winit::window::{Window, WindowId};

use crate::element::Element;
use crate::runtime::{Key, Runtime};

/// winit 宿主：把窗口事件喂给 Runtime，Redraw 时渲染一帧。
struct Runner {
    title: String,
    size: (f32, f32),
    window: Option<Arc<Window>>,
    renderer: Option<Renderer>,
    runtime: Option<Runtime>,
    cursor: [f32; 2],
    shift: bool,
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
                self.shift = m.state().shift_key();
            }
            WindowEvent::KeyboardInput { event, .. } => {
                if event.state == ElementState::Pressed {
                    if let PhysicalKey::Code(code) = event.physical_key {
                        let key = match code {
                            KeyCode::Tab => Some(Key::Tab),
                            KeyCode::Enter | KeyCode::NumpadEnter => Some(Key::Enter),
                            KeyCode::Space => Some(Key::Space),
                            KeyCode::Escape => Some(Key::Escape),
                            _ => None,
                        };
                        if let Some(k) = key {
                            runtime.key_down(k, self.shift);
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
        shift: false,
    };
    event_loop.run_app(&mut runner).expect("run app");
}
