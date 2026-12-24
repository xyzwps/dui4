use std::sync::Arc;

use dui4_text::TextImage;
use wgpu::util::DeviceExt;
use winit::window::Window;

#[derive(Clone, Copy, Debug)]
pub struct Rect {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

/// Decoded RGBA8 image pixels.
#[derive(Clone, Debug)]
pub struct ImageData {
    pub width: u32,
    pub height: u32,
    pub pixels: Vec<u8>,
}

/// How an image is fitted into its layout box.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum ImageFit {
    #[default]
    Contain,
    Cover,
    Fill,
}

/// Paint commands: [PushClip/PopClip supported since P2; other shapes are still a minimal set].
pub enum PaintOp<'a> {
    Quad {
        rect: Rect,
        color: [f32; 4],
    },
    RoundedRect {
        rect: Rect,
        color: [f32; 4],
        radius: f32,
        border: Option<([f32; 4], f32)>,
    },
    Text {
        pos: [f32; 2],
        image: &'a TextImage,
    },
    Image {
        rect: Rect,
        image: &'a ImageData,
        fit: ImageFit,
    },
    PushClip(Rect),
    PopClip,
}

const QUAD_WGSL: &str = r#"
struct VsOut {
    @builtin(position) pos: vec4<f32>,
    @location(0) color: vec4<f32>,
};
@vertex fn vs_main(@location(0) pos: vec2<f32>, @location(1) color: vec4<f32>) -> VsOut {
    var out: VsOut;
    out.pos = vec4<f32>(pos, 0.0, 1.0);
    out.color = color;
    return out;
}
@fragment fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
    return in.color;
}
"#;

const TEXT_WGSL: &str = r#"
struct VsOut {
    @builtin(position) pos: vec4<f32>,
    @location(0) uv: vec2<f32>,
};
@vertex fn vs_main(@location(0) pos: vec2<f32>, @location(1) uv: vec2<f32>) -> VsOut {
    var out: VsOut;
    out.pos = vec4<f32>(pos, 0.0, 1.0);
    out.uv = uv;
    return out;
}
@group(0) @binding(0) var tex_sampler: sampler;
@group(0) @binding(1) var tex: texture_2d<f32>;
@fragment fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
    return textureSample(tex, tex_sampler, in.uv);
}
"#;

const SHAPE_WGSL: &str = r#"
struct VsOut {
    @builtin(position) pos: vec4<f32>,
    @location(0) local: vec2<f32>,
    @location(1) size: vec2<f32>,
    @location(2) radius: f32,
    @location(3) color: vec4<f32>,
    @location(4) border_color: vec4<f32>,
    @location(5) border_width: f32,
};
@vertex fn vs_main(
    @location(0) pos: vec2<f32>,
    @location(1) local: vec2<f32>,
    @location(2) size: vec2<f32>,
    @location(3) radius: f32,
    @location(4) color: vec4<f32>,
    @location(5) border_color: vec4<f32>,
    @location(6) border_width: f32,
) -> VsOut {
    var out: VsOut;
    out.pos = vec4<f32>(pos, 0.0, 1.0);
    out.local = local;
    out.size = size;
    out.radius = radius;
    out.color = color;
    out.border_color = border_color;
    out.border_width = border_width;
    return out;
}
fn sd_round_box(p: vec2<f32>, half_size: vec2<f32>, radius: f32) -> f32 {
    let r = min(radius, min(half_size.x, half_size.y));
    let q = abs(p) - half_size + vec2<f32>(r, r);
    return length(max(q, vec2<f32>(0.0))) + min(max(q.x, q.y), 0.0) - r;
}
@fragment fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
    let half_size = in.size * 0.5;
    let d = sd_round_box(in.local - half_size, half_size, in.radius);
    let outer = clamp(0.5 - d, 0.0, 1.0);
    if outer <= 0.0 {
        return vec4<f32>(0.0);
    }
    let fill = clamp(0.5 - d - in.border_width, 0.0, 1.0);
    let fill_a = in.color.a * fill;
    let border_a = in.border_color.a * (outer - fill);
    let total_a = fill_a + border_a;
    if total_a <= 0.0 {
        return vec4<f32>(0.0);
    }
    let rgb = (in.color.rgb * fill_a + in.border_color.rgb * border_a) / total_a;
    return vec4<f32>(rgb, total_a);
}
"#;

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct ShapeVertex {
    pos: [f32; 2],
    local: [f32; 2],
    size: [f32; 2],
    radius: f32,
    color: [f32; 4],
    border_color: [f32; 4],
    border_width: f32,
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct ColorVertex {
    pos: [f32; 2],
    color: [f32; 4],
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct TextureVertex {
    pos: [f32; 2],
    uv: [f32; 2],
}

enum Step {
    Quad {
        first: u32,
        count: u32,
    },
    Shape {
        first: u32,
        count: u32,
    },
    Texture {
        buffer: wgpu::Buffer,
        bind_group: wgpu::BindGroup,
        count: u32,
    },
    Clip([u32; 4]),
}

fn fit_geometry(dst: Rect, image: &ImageData, fit: ImageFit) -> Option<(Rect, [[f32; 2]; 4])> {
    if dst.w <= 0.0 || dst.h <= 0.0 || image.width == 0 || image.height == 0 {
        return None;
    }
    let iw = image.width as f32;
    let ih = image.height as f32;
    let full = [[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]];
    match fit {
        ImageFit::Fill => Some((dst, full)),
        ImageFit::Contain => {
            let scale = (dst.w / iw).min(dst.h / ih);
            let w = iw * scale;
            let h = ih * scale;
            Some((
                Rect {
                    x: dst.x + (dst.w - w) * 0.5,
                    y: dst.y + (dst.h - h) * 0.5,
                    w,
                    h,
                },
                full,
            ))
        }
        ImageFit::Cover => {
            let scale = (dst.w / iw).max(dst.h / ih);
            let src_w = dst.w / scale;
            let src_h = dst.h / scale;
            let u0 = (iw - src_w) * 0.5 / iw;
            let v0 = (ih - src_h) * 0.5 / ih;
            let u1 = 1.0 - u0;
            let v1 = 1.0 - v0;
            Some((dst, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]))
        }
    }
}

fn intersect(a: Rect, b: Rect) -> Rect {
    let x0 = a.x.max(b.x);
    let y0 = a.y.max(b.y);
    let x1 = (a.x + a.w).min(b.x + b.w);
    let y1 = (a.y + a.h).min(b.y + b.h);
    Rect {
        x: x0,
        y: y0,
        w: (x1 - x0).max(0.0),
        h: (y1 - y0).max(0.0),
    }
}

fn to_scissor(rect: Rect, size: [f32; 2]) -> Option<[u32; 4]> {
    let x0 = rect.x.max(0.0).floor() as i64;
    let y0 = rect.y.max(0.0).floor() as i64;
    let x1 = (rect.x + rect.w).min(size[0]).ceil() as i64;
    let y1 = (rect.y + rect.h).min(size[1]).ceil() as i64;
    if x1 <= x0 || y1 <= y0 {
        None
    } else {
        Some([x0 as u32, y0 as u32, (x1 - x0) as u32, (y1 - y0) as u32])
    }
}

pub struct Renderer {
    surface: wgpu::Surface<'static>,
    device: wgpu::Device,
    queue: wgpu::Queue,
    config: wgpu::SurfaceConfiguration,
    quad_pipeline: wgpu::RenderPipeline,
    shape_pipeline: wgpu::RenderPipeline,
    text_pipeline: wgpu::RenderPipeline,
    text_bgl: wgpu::BindGroupLayout,
    sampler: wgpu::Sampler,
    image_sampler: wgpu::Sampler,
    size: [f32; 2],
    /// DX12 `configure` costs ~70–90 ms and winit fires duplicate `Resized` events at
    /// startup; defer it to the first render so one configure covers all size changes.
    needs_config: bool,
}

/// GPU handles that do not need a window: instance, adapter, device and queue.
/// Building these takes hundreds of ms on Windows; a host can warm them on a
/// background thread (`start_prewarm`) so `Renderer::new` only pays for the
/// surface, configuration and pipelines.
pub struct GfxCore {
    instance: wgpu::Instance,
    adapter: wgpu::Adapter,
    device: wgpu::Device,
    queue: wgpu::Queue,
}

fn build_core() -> GfxCore {
    // Windows presents through D3D12 only; skipping the Vulkan/GL backend probing
    // removes most of the instance-creation cost at startup.
    #[cfg(windows)]
    let instance = {
        let mut desc = wgpu::InstanceDescriptor::new_without_display_handle();
        desc.backends = wgpu::Backends::DX12;
        wgpu::Instance::new(desc)
    };
    #[cfg(not(windows))]
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
        power_preference: wgpu::PowerPreference::HighPerformance,
        compatible_surface: None,
        force_fallback_adapter: false,
        ..Default::default()
    }))
    .expect("no suitable GPU adapter");
    let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
        label: Some("dui4 device"),
        ..Default::default()
    }))
    .expect("request device");
    GfxCore {
        instance,
        adapter,
        device,
        queue,
    }
}

static PREWARM: std::sync::OnceLock<
    std::sync::Mutex<Option<std::sync::mpsc::Receiver<GfxCore>>>,
> = std::sync::OnceLock::new();

/// Kick off GPU init (instance + adapter + device) on a background thread; call once at process start.
pub fn start_prewarm() {
    let (tx, rx) = std::sync::mpsc::channel();
    *PREWARM
        .get_or_init(|| std::sync::Mutex::new(None))
        .lock()
        .unwrap() = Some(rx);
    let _ = std::thread::Builder::new()
        .name("dui4-gfx-prewarm".into())
        .spawn(move || {
            let core = build_core();
            let _ = tx.send(core);
        });
}

fn take_core() -> GfxCore {
    if let Some(rx) = PREWARM.get().and_then(|m| m.lock().unwrap().take()) {
        if let Ok(core) = rx.recv_timeout(std::time::Duration::from_secs(5)) {
            return core;
        }
    }
    build_core()
}

impl Renderer {
    pub fn new(window: Arc<Window>) -> Self {
        let size = window.inner_size();
        let GfxCore {
            instance,
            adapter,
            device,
            queue,
        } = take_core();
        let surface = instance
            .create_surface(window)
            .expect("create surface");

        let w = size.width.max(1);
        let h = size.height.max(1);
        let mut config = surface
            .get_default_config(&adapter, w, h)
            .expect("surface not supported by adapter");
        // Shader and texture colors are already sRGB-encoded; writing them to an sRGB
        // target would gamma-encode them a second time and wash every color out.
        config.format = config.format.remove_srgb_suffix();

        let quad_shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("dui4 quad shader"),
            source: wgpu::ShaderSource::Wgsl(QUAD_WGSL.into()),
        });
        let shape_shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("dui4 shape shader"),
            source: wgpu::ShaderSource::Wgsl(SHAPE_WGSL.into()),
        });
        let text_shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("dui4 text shader"),
            source: wgpu::ShaderSource::Wgsl(TEXT_WGSL.into()),
        });

        let quad_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("dui4 quad pipeline"),
            layout: None,
            vertex: wgpu::VertexState {
                module: &quad_shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[Some(wgpu::VertexBufferLayout {
                    array_stride: std::mem::size_of::<ColorVertex>() as u64,
                    step_mode: wgpu::VertexStepMode::Vertex,
                    attributes: &wgpu::vertex_attr_array![0 => Float32x2, 1 => Float32x4],
                })],
            },
            fragment: Some(wgpu::FragmentState {
                module: &quad_shader,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format: config.format,
                    blend: Some(wgpu::BlendState::ALPHA_BLENDING),
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: None,
            multisample: wgpu::MultisampleState::default(),
            multiview_mask: None,
            cache: None,
        });

        let shape_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("dui4 shape pipeline"),
            layout: None,
            vertex: wgpu::VertexState {
                module: &shape_shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[Some(wgpu::VertexBufferLayout {
                    array_stride: std::mem::size_of::<ShapeVertex>() as u64,
                    step_mode: wgpu::VertexStepMode::Vertex,
                    attributes: &wgpu::vertex_attr_array![
                        0 => Float32x2,
                        1 => Float32x2,
                        2 => Float32x2,
                        3 => Float32,
                        4 => Float32x4,
                        5 => Float32x4,
                        6 => Float32
                    ],
                })],
            },
            fragment: Some(wgpu::FragmentState {
                module: &shape_shader,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format: config.format,
                    blend: Some(wgpu::BlendState::ALPHA_BLENDING),
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: None,
            multisample: wgpu::MultisampleState::default(),
            multiview_mask: None,
            cache: None,
        });

        let text_bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("dui4 text bgl"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Float { filterable: true },
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
            ],
        });
        let text_pipeline_layout =
            device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some("dui4 text pipeline layout"),
                bind_group_layouts: &[Some(&text_bgl)],
                immediate_size: 0,
            });
        let text_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("dui4 text pipeline"),
            layout: Some(&text_pipeline_layout),
            vertex: wgpu::VertexState {
                module: &text_shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[Some(wgpu::VertexBufferLayout {
                    array_stride: std::mem::size_of::<TextureVertex>() as u64,
                    step_mode: wgpu::VertexStepMode::Vertex,
                    attributes: &wgpu::vertex_attr_array![0 => Float32x2, 1 => Float32x2],
                })],
            },
            fragment: Some(wgpu::FragmentState {
                module: &text_shader,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format: config.format,
                    blend: Some(wgpu::BlendState::ALPHA_BLENDING),
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: None,
            multisample: wgpu::MultisampleState::default(),
            multiview_mask: None,
            cache: None,
        });

        let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("dui4 text sampler"),
            mag_filter: wgpu::FilterMode::Nearest,
            min_filter: wgpu::FilterMode::Nearest,
            ..Default::default()
        });
        let image_sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("dui4 image sampler"),
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            ..Default::default()
        });

        Self {
            surface,
            device,
            queue,
            config,
            quad_pipeline,
            shape_pipeline,
            text_pipeline,
            text_bgl,
            sampler,
            image_sampler,
            size: [w as f32, h as f32],
            needs_config: true,
        }
    }

    pub fn resize(&mut self, width: u32, height: u32) {
        if width == 0 || height == 0 {
            return;
        }
        // Reconfiguring the swapchain costs ~100 ms on DX12; winit fires duplicate
        // `Resized` events at startup, so skip when the size is unchanged.
        if self.size == [width as f32, height as f32] && !self.needs_config {
            return;
        }
        self.config.width = width;
        self.config.height = height;
        self.size = [width as f32, height as f32];
        self.needs_config = true;
    }

    fn clip(&self, x: f32, y: f32) -> [f32; 2] {
        [
            x / self.size[0] * 2.0 - 1.0,
            1.0 - y / self.size[1] * 2.0,
        ]
    }

    /// Upload an RGBA8 texture and append a textured-quad step drawing it into `dst` with `uv` corners.
    fn push_texture(
        &self,
        steps: &mut Vec<Step>,
        width: u32,
        height: u32,
        pixels: &[u8],
        sampler: &wgpu::Sampler,
        dst: Rect,
        uv: [[f32; 2]; 4],
    ) {
        let texture = self.device.create_texture(&wgpu::TextureDescriptor {
            label: Some("dui4 texture image"),
            size: wgpu::Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
            texture_binding_view_dimension: None,
        });
        self.queue.write_texture(
            wgpu::TexelCopyTextureInfo {
                texture: &texture,
                mip_level: 0,
                origin: wgpu::Origin3d::ZERO,
                aspect: wgpu::TextureAspect::All,
            },
            pixels,
            wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(width * 4),
                rows_per_image: Some(height),
            },
            wgpu::Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
        );
        let tex_view = texture.create_view(&wgpu::TextureViewDescriptor::default());
        let bind_group = self.device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("dui4 texture bind group"),
            layout: &self.text_bgl,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: wgpu::BindingResource::Sampler(sampler),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::TextureView(&tex_view),
                },
            ],
        });

        let x0 = dst.x;
        let y0 = dst.y;
        let x1 = x0 + dst.w;
        let y1 = y0 + dst.h;
        let p0 = self.clip(x0, y0);
        let p1 = self.clip(x1, y0);
        let p2 = self.clip(x1, y1);
        let p3 = self.clip(x0, y1);
        let verts = [
            TextureVertex { pos: p0, uv: uv[0] },
            TextureVertex { pos: p1, uv: uv[1] },
            TextureVertex { pos: p2, uv: uv[2] },
            TextureVertex { pos: p0, uv: uv[0] },
            TextureVertex { pos: p2, uv: uv[2] },
            TextureVertex { pos: p3, uv: uv[3] },
        ];
        let buffer = self
            .device
            .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("dui4 texture vertices"),
                contents: bytemuck::cast_slice(&verts),
                usage: wgpu::BufferUsages::VERTEX,
            });
        steps.push(Step::Texture {
            buffer,
            bind_group,
            count: 6,
        });
    }

    pub fn render(&mut self, ops: &[PaintOp]) {
        if self.needs_config {
            self.surface.configure(&self.device, &self.config);
            self.needs_config = false;
        }
        let frame = match self.surface.get_current_texture() {
            wgpu::CurrentSurfaceTexture::Success(frame)
            | wgpu::CurrentSurfaceTexture::Suboptimal(frame) => frame,
            wgpu::CurrentSurfaceTexture::Lost | wgpu::CurrentSurfaceTexture::Outdated => {
                self.surface.configure(&self.device, &self.config);
                match self.surface.get_current_texture() {
                    wgpu::CurrentSurfaceTexture::Success(frame)
                    | wgpu::CurrentSurfaceTexture::Suboptimal(frame) => frame,
                    _ => return,
                }
            }
            _ => return,
        };
        let view = frame
            .texture
            .create_view(&wgpu::TextureViewDescriptor::default());

        let mut quad_verts: Vec<ColorVertex> = Vec::new();
        let mut shape_verts: Vec<ShapeVertex> = Vec::new();
        let mut steps: Vec<Step> = Vec::new();

        let full = Rect {
            x: 0.0,
            y: 0.0,
            w: self.size[0],
            h: self.size[1],
        };
        let mut clip_stack: Vec<Rect> = Vec::new();
        let mut eff = full;
        let mut last_sc: Option<[u32; 4]> = None;

        for op in ops {
            match op {
                PaintOp::PushClip(r) => {
                    clip_stack.push(eff);
                    eff = intersect(eff, *r);
                }
                PaintOp::PopClip => {
                    eff = clip_stack.pop().unwrap_or(full);
                }
                PaintOp::Quad { rect, color } => {
                    let Some(sc) = to_scissor(eff, self.size) else {
                        continue;
                    };
                    if last_sc != Some(sc) {
                        steps.push(Step::Clip(sc));
                        last_sc = Some(sc);
                    }
                    let first = quad_verts.len() as u32;
                    let p0 = self.clip(rect.x, rect.y);
                    let p1 = self.clip(rect.x + rect.w, rect.y);
                    let p2 = self.clip(rect.x + rect.w, rect.y + rect.h);
                    let p3 = self.clip(rect.x, rect.y + rect.h);
                    for p in [p0, p1, p2, p0, p2, p3] {
                        quad_verts.push(ColorVertex {
                            pos: p,
                            color: *color,
                        });
                    }
                    steps.push(Step::Quad { first, count: 6 });
                }
                PaintOp::RoundedRect {
                    rect,
                    color,
                    radius,
                    border,
                } => {
                    if rect.w <= 0.0 || rect.h <= 0.0 {
                        continue;
                    }
                    let Some(sc) = to_scissor(eff, self.size) else {
                        continue;
                    };
                    if last_sc != Some(sc) {
                        steps.push(Step::Clip(sc));
                        last_sc = Some(sc);
                    }
                    let (border_color, border_width) = border.unwrap_or(([0.0; 4], 0.0));
                    let first = shape_verts.len() as u32;
                    let x0 = rect.x;
                    let y0 = rect.y;
                    let x1 = x0 + rect.w;
                    let y1 = y0 + rect.h;
                    let corners = [
                        (x0, y0, 0.0, 0.0),
                        (x1, y0, rect.w, 0.0),
                        (x1, y1, rect.w, rect.h),
                        (x0, y0, 0.0, 0.0),
                        (x1, y1, rect.w, rect.h),
                        (x0, y1, 0.0, rect.h),
                    ];
                    for (x, y, lx, ly) in corners {
                        shape_verts.push(ShapeVertex {
                            pos: self.clip(x, y),
                            local: [lx, ly],
                            size: [rect.w, rect.h],
                            radius: *radius,
                            color: *color,
                            border_color,
                            border_width,
                        });
                    }
                    steps.push(Step::Shape { first, count: 6 });
                }
                PaintOp::Text { pos, image } => {
                    if image.width == 0 || image.height == 0 {
                        continue;
                    }
                    let Some(sc) = to_scissor(eff, self.size) else {
                        continue;
                    };
                    if last_sc != Some(sc) {
                        steps.push(Step::Clip(sc));
                        last_sc = Some(sc);
                    }
                    let dst = Rect {
                        x: pos[0],
                        y: pos[1],
                        w: image.width as f32,
                        h: image.height as f32,
                    };
                    let full = [[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]];
                    self.push_texture(
                        &mut steps,
                        image.width,
                        image.height,
                        &image.pixels,
                        &self.sampler,
                        dst,
                        full,
                    );
                }
                PaintOp::Image { rect, image, fit } => {
                    let Some((dst, uv)) = fit_geometry(*rect, image, *fit) else {
                        continue;
                    };
                    let Some(sc) = to_scissor(eff, self.size) else {
                        continue;
                    };
                    if last_sc != Some(sc) {
                        steps.push(Step::Clip(sc));
                        last_sc = Some(sc);
                    }
                    self.push_texture(
                        &mut steps,
                        image.width,
                        image.height,
                        &image.pixels,
                        &self.image_sampler,
                        dst,
                        uv,
                    );
                }
            }
        }

        let quad_buffer = (!quad_verts.is_empty()).then(|| {
            self.device
                .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                    label: Some("dui4 quad vertices"),
                    contents: bytemuck::cast_slice(&quad_verts),
                    usage: wgpu::BufferUsages::VERTEX,
                })
        });
        let shape_buffer = (!shape_verts.is_empty()).then(|| {
            self.device
                .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                    label: Some("dui4 shape vertices"),
                    contents: bytemuck::cast_slice(&shape_verts),
                    usage: wgpu::BufferUsages::VERTEX,
                })
        });

        let mut encoder = self
            .device
            .create_command_encoder(&wgpu::CommandEncoderDescriptor {
                label: Some("dui4 encoder"),
            });
        {
            let mut rpass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("dui4 main pass"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &view,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color {
                            r: 0.08,
                            g: 0.08,
                            b: 0.10,
                            a: 1.0,
                        }),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
                ..Default::default()
            });
            for step in &steps {
                match step {
                    Step::Clip(sc) => {
                        rpass.set_scissor_rect(sc[0], sc[1], sc[2], sc[3]);
                    }
                    Step::Quad { first, count } => {
                        rpass.set_pipeline(&self.quad_pipeline);
                        rpass.set_vertex_buffer(0, quad_buffer.as_ref().unwrap().slice(..));
                        rpass.draw(*first..*first + *count, 0..1);
                    }
                    Step::Shape { first, count } => {
                        rpass.set_pipeline(&self.shape_pipeline);
                        rpass.set_vertex_buffer(0, shape_buffer.as_ref().unwrap().slice(..));
                        rpass.draw(*first..*first + *count, 0..1);
                    }
                    Step::Texture {
                        buffer,
                        bind_group,
                        count,
                    } => {
                        rpass.set_pipeline(&self.text_pipeline);
                        rpass.set_bind_group(0, bind_group, &[]);
                        rpass.set_vertex_buffer(0, buffer.slice(..));
                        rpass.draw(0..*count, 0..1);
                    }
                }
            }
        }

        self.queue.submit(Some(encoder.finish()));
        self.queue.present(frame);
    }
}
