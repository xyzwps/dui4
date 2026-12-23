use cosmic_text::{
    Attrs, Buffer, Color, Cursor, FontSystem, Metrics, Shaping, SwashCache, SwashContent as Content,
};

#[derive(Clone, Debug, PartialEq)]
pub struct TextStyle {
    pub size_px: f32,
    pub line_height_px: f32,
    pub color: [u8; 4],
    pub max_width: Option<f32>,
}

#[derive(Clone, Debug)]
pub struct TextImage {
    pub width: u32,
    pub height: u32,
    /// RGBA8, straight alpha
    pub pixels: Vec<u8>,
}

pub struct TextEngine {
    font_system: FontSystem,
    swash: SwashCache,
}

impl TextEngine {
    pub fn new() -> Self {
        Self {
            font_system: FontSystem::new(),
            swash: SwashCache::new(),
        }
    }

    /// Measure only, no pixels: gives the layout engine intrinsic dimensions.
    pub fn measure(&mut self, text: &str, style: &TextStyle, max_width: Option<f32>) -> [f32; 2] {
        let metrics = Metrics::new(style.size_px, style.line_height_px);
        let mut buffer = Buffer::new(&mut self.font_system, metrics);
        buffer.set_size(max_width.or(style.max_width), None);
        buffer.set_text(text, &Attrs::new(), Shaping::Advanced, None);
        buffer.shape_until_scroll(&mut self.font_system, false);

        let mut w: f32 = 1.0;
        let mut h: f32 = 1.0;
        for run in buffer.layout_runs() {
            w = w.max(run.line_w);
            h = h.max(run.line_top + run.line_height);
        }
        [w.ceil(), h.ceil()]
    }

    /// Caret x coordinate in single-line text (byte index, automatically aligned to a char boundary).
    pub fn caret_x(&mut self, text: &str, style: &TextStyle, index: usize) -> f32 {
        let index = clamp_boundary(text, index);
        let buffer = self.shape_line(text, style);
        let Some(run) = buffer.layout_runs().next() else {
            return 0.0;
        };
        run.cursor_position(&Cursor::new(0, index)).unwrap_or(0.0)
    }

    /// Byte index in single-line text closest to the click x coordinate.
    pub fn hit_index(&mut self, text: &str, style: &TextStyle, x: f32) -> usize {
        let buffer = self.shape_line(text, style);
        let Some(run) = buffer.layout_runs().next() else {
            return 0;
        };
        let mut best = 0usize;
        let mut best_d = f32::INFINITY;
        for (i, _) in text.char_indices().chain(std::iter::once((text.len(), ' '))) {
            let cx = run.cursor_position(&Cursor::new(0, i)).unwrap_or(0.0);
            let d = (cx - x).abs();
            if d < best_d {
                best_d = d;
                best = i;
            }
        }
        best
    }

    /// Selection rectangles (x, width) for the [start, end) byte range in single-line text.
    pub fn selection_spans(
        &mut self,
        text: &str,
        style: &TextStyle,
        start: usize,
        end: usize,
    ) -> Vec<(f32, f32)> {
        let start = clamp_boundary(text, start);
        let end = clamp_boundary(text, end);
        let (start, end) = if start <= end { (start, end) } else { (end, start) };
        if start == end {
            return Vec::new();
        }
        let buffer = self.shape_line(text, style);
        let Some(run) = buffer.layout_runs().next() else {
            return Vec::new();
        };
        run.highlight(Cursor::new(0, start), Cursor::new(0, end))
            .collect()
    }

    fn shape_line(&mut self, text: &str, style: &TextStyle) -> Buffer {
        let metrics = Metrics::new(style.size_px, style.line_height_px);
        let mut buffer = Buffer::new(&mut self.font_system, metrics);
        buffer.set_size(None, None);
        buffer.set_text(text, &Attrs::new(), Shaping::Advanced, None);
        buffer.shape_until_scroll(&mut self.font_system, false);
        buffer
    }

    /// Shape and rasterize a piece of text into an RGBA image.
    /// Rough P0 approach: reshape and upload the whole image every time; P1 will switch to a glyph atlas.
    pub fn render(&mut self, text: &str, style: &TextStyle) -> TextImage {
        let metrics = Metrics::new(style.size_px, style.line_height_px);
        let mut buffer = Buffer::new(&mut self.font_system, metrics);
        buffer.set_size(style.max_width, None);
        buffer.set_text(text, &Attrs::new(), Shaping::Advanced, None);
        buffer.shape_until_scroll(&mut self.font_system, false);

        let color = Color::rgba(style.color[0], style.color[1], style.color[2], style.color[3]);
        let mut max_x: f32 = 1.0;
        let mut max_y: f32 = 1.0;

        for run in buffer.layout_runs() {
            max_x = max_x.max(run.line_w);
            max_y = max_y.max(run.line_top + run.line_height);
            for glyph in run.glyphs {
                let pg = glyph.physical((0.0, run.line_y), 1.0);
                if let Some(image) = self.swash.get_image(&mut self.font_system, pg.cache_key) {
                    let px = pg.x + image.placement.left;
                    let py = pg.y - image.placement.top;
                    max_x = max_x.max((px + image.placement.width as i32) as f32);
                    max_y = max_y.max((py + image.placement.height as i32) as f32);
                }
            }
        }

        let width = max_x.ceil() as u32;
        let height = max_y.ceil() as u32;
        let mut pixels = vec![0u8; (width * height * 4) as usize];

        let mut draw_glyph = |px: i32, py: i32, gw: u32, gh: u32, data: &[u8], content: Content| {
            for gy in 0..gh as i32 {
                for gx in 0..gw as i32 {
                    let dx = px + gx;
                    let dy = py + gy;
                    if dx < 0 || dy < 0 || dx >= width as i32 || dy >= height as i32 {
                        continue;
                    }
                    let src = match content {
                        Content::Mask => {
                            let coverage = data[(gy * gw as i32 + gx) as usize] as u32;
                            let alpha = (coverage * color.a() as u32 + 127) / 255;
                            [color.r(), color.g(), color.b(), alpha as u8]
                        }
                        Content::Color => {
                            let i = ((gy * gw as i32 + gx) * 4) as usize;
                            [data[i], data[i + 1], data[i + 2], data[i + 3]]
                        }
                        Content::SubpixelMask => continue,
                    };
                    let di = ((dy as u32 * width + dx as u32) * 4) as usize;
                    blend_over(&mut pixels[di..di + 4], src);
                }
            }
        };

        for run in buffer.layout_runs() {
            for glyph in run.glyphs {
                let pg = glyph.physical((0.0, run.line_y), 1.0);
                if let Some(image) = self.swash.get_image(&mut self.font_system, pg.cache_key) {
                    if image.placement.width == 0 || image.placement.height == 0 {
                        continue;
                    }
                    let px = pg.x + image.placement.left;
                    let py = pg.y - image.placement.top;
                    draw_glyph(
                        px,
                        py,
                        image.placement.width,
                        image.placement.height,
                        &image.data,
                        image.content,
                    );
                }
            }
        }

        TextImage {
            width,
            height,
            pixels,
        }
    }
}

impl Default for TextEngine {
    fn default() -> Self {
        Self::new()
    }
}

fn clamp_boundary(text: &str, mut index: usize) -> usize {
    index = index.min(text.len());
    while index > 0 && !text.is_char_boundary(index) {
        index -= 1;
    }
    index
}

/// Src-over blending with straight alpha.
fn blend_over(dst: &mut [u8], src: [u8; 4]) {
    let sa = src[3] as u32;
    if sa == 0 {
        return;
    }
    let da = dst[3] as u32;
    let out_a = sa + da * (255 - sa) / 255;
    if out_a == 0 {
        return;
    }
    for c in 0..3 {
        let s = src[c] as u32 * sa;
        let d = dst[c] as u32 * da * (255 - sa) / 255;
        dst[c] = ((s + d) / out_a).min(255) as u8;
    }
    dst[3] = out_a as u8;
}
