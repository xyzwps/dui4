use std::sync::Arc;

use nui_text::TextImage;
use wgpu::util::DeviceExt;
use winit::window::Window;

#[derive(Clone, Copy, Debug)]
pub struct Rect {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

/// Paint commands: [PushClip/PopClip supported since P2; other shapes are still a minimal set].
pub enum PaintOp<'a> {
    Quad {
        rect: Rect,
        color: [f32; 4],
    },
    Text {
        pos: [f32; 2],
        image: &'a TextImage,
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

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct ColorVertex {
    pos: [f32; 2],
    color: [f32; 4],
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct TextVertex {
    pos: [f32; 2],
    uv: [f32; 2],
}

enum Step {
    Quad {
        first: u32,
        count: u32,
    },
    Text {
        buffer: wgpu::Buffer,
        bind_group: wgpu::BindGroup,
        count: u32,
    },
    Clip([u32; 4]),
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
    text_pipeline: wgpu::RenderPipeline,
    text_bgl: wgpu::BindGroupLayout,
    sampler: wgpu::Sampler,
    size: [f32; 2],
}

impl Renderer {
    pub fn new(window: Arc<Window>) -> Self {
        let instance = wgpu::Instance::default();
        let size = window.inner_size();
        let surface = instance
            .create_surface(window)
            .expect("create surface");
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::HighPerformance,
            compatible_surface: Some(&surface),
            force_fallback_adapter: false,
            ..Default::default()
        }))
        .expect("no suitable GPU adapter");
        let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
            label: Some("nui device"),
            ..Default::default()
        }))
        .expect("request device");

        let w = size.width.max(1);
        let h = size.height.max(1);
        let config = surface
            .get_default_config(&adapter, w, h)
            .expect("surface not supported by adapter");
        surface.configure(&device, &config);

        let quad_shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("nui quad shader"),
            source: wgpu::ShaderSource::Wgsl(QUAD_WGSL.into()),
        });
        let text_shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("nui text shader"),
            source: wgpu::ShaderSource::Wgsl(TEXT_WGSL.into()),
        });

        let quad_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("nui quad pipeline"),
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

        let text_bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("nui text bgl"),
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
                label: Some("nui text pipeline layout"),
                bind_group_layouts: &[Some(&text_bgl)],
                immediate_size: 0,
            });
        let text_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("nui text pipeline"),
            layout: Some(&text_pipeline_layout),
            vertex: wgpu::VertexState {
                module: &text_shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[Some(wgpu::VertexBufferLayout {
                    array_stride: std::mem::size_of::<TextVertex>() as u64,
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
            label: Some("nui text sampler"),
            mag_filter: wgpu::FilterMode::Nearest,
            min_filter: wgpu::FilterMode::Nearest,
            ..Default::default()
        });

        Self {
            surface,
            device,
            queue,
            config,
            quad_pipeline,
            text_pipeline,
            text_bgl,
            sampler,
            size: [w as f32, h as f32],
        }
    }

    pub fn resize(&mut self, width: u32, height: u32) {
        if width == 0 || height == 0 {
            return;
        }
        self.config.width = width;
        self.config.height = height;
        self.surface.configure(&self.device, &self.config);
        self.size = [width as f32, height as f32];
    }

    fn clip(&self, x: f32, y: f32) -> [f32; 2] {
        [
            x / self.size[0] * 2.0 - 1.0,
            1.0 - y / self.size[1] * 2.0,
        ]
    }

    pub fn render(&mut self, ops: &[PaintOp]) {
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
                    let texture = self.device.create_texture(&wgpu::TextureDescriptor {
                        label: Some("nui text image"),
                        size: wgpu::Extent3d {
                            width: image.width,
                            height: image.height,
                            depth_or_array_layers: 1,
                        },
                        mip_level_count: 1,
                        sample_count: 1,
                        dimension: wgpu::TextureDimension::D2,
                        format: wgpu::TextureFormat::Rgba8Unorm,
                        usage: wgpu::TextureUsages::TEXTURE_BINDING
                            | wgpu::TextureUsages::COPY_DST,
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
                        &image.pixels,
                        wgpu::TexelCopyBufferLayout {
                            offset: 0,
                            bytes_per_row: Some(image.width * 4),
                            rows_per_image: Some(image.height),
                        },
                        wgpu::Extent3d {
                            width: image.width,
                            height: image.height,
                            depth_or_array_layers: 1,
                        },
                    );
                    let tex_view = texture.create_view(&wgpu::TextureViewDescriptor::default());
                    let bind_group = self.device.create_bind_group(&wgpu::BindGroupDescriptor {
                        label: Some("nui text bind group"),
                        layout: &self.text_bgl,
                        entries: &[
                            wgpu::BindGroupEntry {
                                binding: 0,
                                resource: wgpu::BindingResource::Sampler(&self.sampler),
                            },
                            wgpu::BindGroupEntry {
                                binding: 1,
                                resource: wgpu::BindingResource::TextureView(&tex_view),
                            },
                        ],
                    });

                    let x0 = pos[0];
                    let y0 = pos[1];
                    let x1 = x0 + image.width as f32;
                    let y1 = y0 + image.height as f32;
                    let p0 = self.clip(x0, y0);
                    let p1 = self.clip(x1, y0);
                    let p2 = self.clip(x1, y1);
                    let p3 = self.clip(x0, y1);
                    let verts = [
                        TextVertex { pos: p0, uv: [0.0, 0.0] },
                        TextVertex { pos: p1, uv: [1.0, 0.0] },
                        TextVertex { pos: p2, uv: [1.0, 1.0] },
                        TextVertex { pos: p0, uv: [0.0, 0.0] },
                        TextVertex { pos: p2, uv: [1.0, 1.0] },
                        TextVertex { pos: p3, uv: [0.0, 1.0] },
                    ];
                    let buffer = self
                        .device
                        .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                            label: Some("nui text vertices"),
                            contents: bytemuck::cast_slice(&verts),
                            usage: wgpu::BufferUsages::VERTEX,
                        });
                    steps.push(Step::Text {
                        buffer,
                        bind_group,
                        count: 6,
                    });
                }
            }
        }

        let quad_buffer = (!quad_verts.is_empty()).then(|| {
            self.device
                .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                    label: Some("nui quad vertices"),
                    contents: bytemuck::cast_slice(&quad_verts),
                    usage: wgpu::BufferUsages::VERTEX,
                })
        });

        let mut encoder = self
            .device
            .create_command_encoder(&wgpu::CommandEncoderDescriptor {
                label: Some("nui encoder"),
            });
        {
            let mut rpass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("nui main pass"),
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
                    Step::Text {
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
