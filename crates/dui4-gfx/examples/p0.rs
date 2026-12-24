use std::sync::Arc;

use dui4_gfx::{PaintOp, Rect, Renderer};
use dui4_text::{TextEngine, TextImage, TextStyle};
use winit::application::ApplicationHandler;
use winit::dpi::LogicalSize;
use winit::event::WindowEvent;
use winit::event_loop::{ActiveEventLoop, EventLoop};
use winit::window::{Window, WindowId};

struct App {
    window: Option<Arc<Window>>,
    renderer: Option<Renderer>,
    text_engine: TextEngine,
    text_image: Option<TextImage>,
    scale: f32,
}

impl ApplicationHandler for App {
    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        if self.window.is_some() {
            return;
        }
        let attrs = Window::default_attributes()
            .with_title("dui4 P0")
            .with_inner_size(LogicalSize::new(900.0, 520.0));
        let window = Arc::new(event_loop.create_window(attrs).expect("create window"));
        let renderer = Renderer::new(window.clone());
        self.scale = window.scale_factor() as f32;

        let image = self.text_engine.render(
            "dui4 P0 · 你好，世界\nwinit 窗口 + wgpu 矩形 + cosmic-text 文字",
            &TextStyle {
                font_size: 20.0 * self.scale,
                line_height: 32.0 * self.scale,
                color: [240, 240, 245, 255],
                max_width: Some(800.0 * self.scale),
                wrap: true,
                font_weight: 400,
                font_family: None,
                font_style: dui4_text::FontStyle::Normal,
                letter_spacing: 0.0,
                text_decoration: dui4_text::TextDecoration::None,
            },
        );

        window.request_redraw();
        self.window = Some(window);
        self.renderer = Some(renderer);
        self.text_image = Some(image);
    }

    fn window_event(
        &mut self,
        event_loop: &ActiveEventLoop,
        _window_id: WindowId,
        event: WindowEvent,
    ) {
        match event {
            WindowEvent::CloseRequested => event_loop.exit(),
            WindowEvent::Resized(size) => {
                if let Some(renderer) = &mut self.renderer {
                    renderer.resize(size.width, size.height);
                }
            }
            WindowEvent::RedrawRequested => {
                let (Some(renderer), Some(image)) = (&mut self.renderer, &self.text_image)
                else {
                    return;
                };
                let s = self.scale;
                let ops = [
                    PaintOp::Quad {
                        rect: Rect {
                            x: 40.0 * s,
                            y: 40.0 * s,
                            w: 320.0 * s,
                            h: 140.0 * s,
                        },
                        color: [0.25, 0.45, 0.9, 1.0],
                    },
                    PaintOp::Quad {
                        rect: Rect {
                            x: 380.0 * s,
                            y: 40.0 * s,
                            w: 320.0 * s,
                            h: 140.0 * s,
                        },
                        color: [0.2, 0.7, 0.45, 1.0],
                    },
                    PaintOp::Text {
                        pos: [40.0 * s, 230.0 * s],
                        image,
                    },
                ];
                renderer.render(&ops);
            }
            _ => {}
        }
    }
}

fn main() {
    let event_loop = EventLoop::new().expect("create event loop");
    let mut app = App {
        window: None,
        renderer: None,
        text_engine: TextEngine::new(),
        text_image: None,
        scale: 1.0,
    };
    event_loop.run_app(&mut app).expect("run app");
}
