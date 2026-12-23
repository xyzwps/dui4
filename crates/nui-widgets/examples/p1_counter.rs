use std::sync::Arc;

use nui_core::{NodeId, Phase, TextPainter, Tree};
use nui_gfx::{PaintOp, Renderer};
use nui_layout::{Align, Edges, Justify, Length};
use nui_widgets::{ButtonProps, ViewProps, button, text, view};
use winit::application::ApplicationHandler;
use winit::dpi::LogicalSize;
use winit::event::{ElementState, MouseButton, WindowEvent};
use winit::event_loop::{ActiveEventLoop, EventLoop};
use winit::window::{Window, WindowId};

const BTN_NORMAL: [f32; 4] = [0.25, 0.45, 0.9, 1.0];
const BTN_HOVER: [f32; 4] = [0.33, 0.54, 0.96, 1.0];
const BTN_ACTIVE: [f32; 4] = [0.18, 0.34, 0.74, 1.0];

struct Scene {
    tree: Tree,
    painter: TextPainter,
    root: NodeId,
    label: NodeId,
    button: NodeId,
    count: i32,
    hovered: bool,
    pressed: bool,
}

impl Scene {
    fn build(scale: f32) -> Self {
        let s = scale;
        let mut tree = Tree::new();
        let root = view(
            &mut tree,
            None,
            ViewProps::column()
                .justify(Justify::Center)
                .align_items(Align::Center)
                .gap(18.0 * s)
                .background([0.11, 0.11, 0.13, 1.0])
                .width(Length::Percent(1.0))
                .height(Length::Percent(1.0)),
        );
        let label = text(
            &mut tree,
            Some(root),
            "点击 0 次",
            22.0 * s,
            [232, 232, 240, 255],
        );
        let (button, _) = button(
            &mut tree,
            Some(root),
            "点我 +1",
            &ButtonProps {
                size_px: 18.0 * s,
                padding: Edges::xy(22.0 * s, 12.0 * s),
                ..Default::default()
            },
        );
        Self {
            tree,
            painter: TextPainter::new(),
            root,
            label,
            button,
            count: 0,
            hovered: false,
            pressed: false,
        }
    }

    fn relayout(&mut self, size: [f32; 2]) {
        self.tree.layout(self.root, size, &mut self.painter);
    }

    fn hit_button(&mut self, pos: [f32; 2], size: [f32; 2]) -> bool {
        self.relayout(size);
        let path = self.tree.hit_test(self.root, pos);
        let mut hit = false;
        self.tree.dispatch(&path, |node, phase| {
            if phase != Phase::Capture && node == self.button {
                hit = true;
            }
        });
        hit
    }

    fn refresh_button(&mut self) {
        let color = if self.pressed && self.hovered {
            BTN_ACTIVE
        } else if self.hovered {
            BTN_HOVER
        } else {
            BTN_NORMAL
        };
        self.tree.set_background(self.button, Some(color));
    }
}

struct App {
    window: Option<Arc<Window>>,
    renderer: Option<Renderer>,
    scene: Option<Scene>,
    size: [f32; 2],
    cursor: [f32; 2],
}

impl ApplicationHandler for App {
    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        if self.window.is_some() {
            return;
        }
        let attrs = Window::default_attributes()
            .with_title("nui P1 · 计数器")
            .with_inner_size(LogicalSize::new(900.0, 520.0));
        let window = Arc::new(event_loop.create_window(attrs).expect("create window"));
        let size = window.inner_size();
        self.size = [size.width as f32, size.height as f32];
        let renderer = Renderer::new(window.clone());
        let mut scene = Scene::build(window.scale_factor() as f32);
        scene.relayout(self.size);
        window.request_redraw();
        self.window = Some(window);
        self.renderer = Some(renderer);
        self.scene = Some(scene);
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
                self.size = [size.width as f32, size.height as f32];
                if let Some(renderer) = &mut self.renderer {
                    renderer.resize(size.width, size.height);
                }
                if let Some(scene) = &mut self.scene {
                    scene.relayout(self.size);
                }
                if let Some(window) = &self.window {
                    window.request_redraw();
                }
            }
            WindowEvent::CursorMoved { position, .. } => {
                self.cursor = [position.x as f32, position.y as f32];
                let size = self.size;
                let cursor = self.cursor;
                if let Some(scene) = &mut self.scene {
                    let hovered = scene.hit_button(cursor, size);
                    if hovered != scene.hovered {
                        scene.hovered = hovered;
                        scene.refresh_button();
                        if let Some(window) = &self.window {
                            window.request_redraw();
                        }
                    }
                }
            }
            WindowEvent::MouseInput { state, button, .. } => {
                if button != MouseButton::Left {
                    return;
                }
                let size = self.size;
                let cursor = self.cursor;
                if let Some(scene) = &mut self.scene {
                    match state {
                        ElementState::Pressed => {
                            scene.pressed = scene.hit_button(cursor, size);
                            scene.hovered = scene.pressed;
                            scene.refresh_button();
                        }
                        ElementState::Released => {
                            let was_pressed = scene.pressed;
                            scene.pressed = false;
                            let hovered = scene.hit_button(cursor, size);
                            scene.hovered = hovered;
                            if was_pressed && hovered {
                                scene.count += 1;
                                let label = format!("点击 {} 次", scene.count);
                                scene.tree.set_text(scene.label, &label);
                            }
                            scene.refresh_button();
                        }
                    }
                    if let Some(window) = &self.window {
                        window.request_redraw();
                    }
                }
            }
            WindowEvent::RedrawRequested => {
                let size = self.size;
                let (Some(scene), Some(renderer)) = (&mut self.scene, &mut self.renderer)
                else {
                    return;
                };
                scene.relayout(size);
                let mut ops: Vec<PaintOp> = Vec::new();
                scene.tree.paint(scene.root, &mut ops, &mut scene.painter);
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
        scene: None,
        size: [1.0, 1.0],
        cursor: [0.0, 0.0],
    };
    event_loop.run_app(&mut app).expect("run app");
}
