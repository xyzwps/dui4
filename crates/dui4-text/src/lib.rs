use std::collections::BTreeSet;

use cosmic_text::{
    Attrs, Buffer, Color, Cursor, Family, FontSystem, Metrics, Shaping, Style as CosmicStyle,
    SwashCache, SwashContent as Content, UnderlineStyle, Weight,
};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub enum FontStyle {
    #[default]
    Normal,
    Italic,
    Oblique,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub enum TextDecoration {
    #[default]
    None,
    Underline,
    LineThrough,
    Overline,
}

#[derive(Clone, Debug, PartialEq)]
pub struct TextStyle {
    pub font_size: f32,
    pub line_height: f32,
    pub color: [u8; 4],
    pub max_width: Option<f32>,
    pub wrap: bool,
    pub font_weight: u16,
    pub font_family: Option<String>,
    pub font_style: FontStyle,
    /// Letter spacing in pixels; converted to EM when shaping.
    pub letter_spacing: f32,
    pub text_decoration: TextDecoration,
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

fn attrs(style: &TextStyle) -> Attrs<'_> {
    let family = match style.font_family.as_deref().map(str::trim) {
        None | Some("") | Some("sans-serif") => Family::SansSerif,
        Some("serif") => Family::Serif,
        Some("monospace") => Family::Monospace,
        Some("cursive") => Family::Cursive,
        Some("fantasy") => Family::Fantasy,
        Some(name) => Family::Name(name),
    };
    let mut attrs = Attrs::new()
        .family(family)
        .style(match style.font_style {
            FontStyle::Normal => CosmicStyle::Normal,
            FontStyle::Italic => CosmicStyle::Italic,
            FontStyle::Oblique => CosmicStyle::Oblique,
        })
        .weight(Weight(style.font_weight))
        .letter_spacing(if style.font_size > 0.0 {
            style.letter_spacing / style.font_size
        } else {
            0.0
        });
    attrs = match style.text_decoration {
        TextDecoration::None => attrs,
        TextDecoration::Underline => attrs.underline(UnderlineStyle::Single),
        TextDecoration::LineThrough => attrs.strikethrough(),
        TextDecoration::Overline => attrs.overline(),
    };
    attrs
}

/// Sorted, unique family names discovered in the system font database.
pub fn font_families() -> Vec<String> {
    let font_system = FontSystem::new();
    let mut families = BTreeSet::new();
    for face in font_system.db().faces() {
        let Some((name, _)) = face.families.first() else {
            continue;
        };
        let name = name.trim();
        if !name.is_empty() {
            families.insert(name.to_string());
        }
    }
    families.into_iter().collect()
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
        let metrics = Metrics::new(style.font_size, style.line_height);
        let mut buffer = Buffer::new(&mut self.font_system, metrics);
        let width = if style.wrap {
            max_width.or(style.max_width)
        } else {
            None
        };
        buffer.set_size(width, None);
        buffer.set_text(text, &attrs(style), Shaping::Advanced, None);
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

    /// Caret (x, line_top) in wrapped multi-line text.
    pub fn caret_pos(
        &mut self,
        text: &str,
        style: &TextStyle,
        max_width: Option<f32>,
        index: usize,
    ) -> [f32; 2] {
        let (line, col) = line_col(text, index);
        let buffer = self.shape_layout(text, style, max_width);
        let cursor = Cursor::new(line, col);
        if let Some((x, y)) = buffer.cursor_position(&cursor) {
            return [x, y];
        }
        let y = buffer
            .layout_runs()
            .find(|run| run.line_i == line)
            .map(|run| run.line_top)
            .unwrap_or(line as f32 * style.line_height);
        [0.0, y]
    }

    /// Global byte index in wrapped multi-line text closest to (x, y).
    pub fn hit_index_xy(
        &mut self,
        text: &str,
        style: &TextStyle,
        max_width: Option<f32>,
        x: f32,
        y: f32,
    ) -> usize {
        let buffer = self.shape_layout(text, style, max_width);
        match buffer.hit(x, y) {
            Some(cursor) => global_index(text, cursor.line, cursor.index),
            None if y < 0.0 => 0,
            None => text.len(),
        }
    }

    /// Selection rectangles (x, y, width) in wrapped multi-line text.
    pub fn selection_rects(
        &mut self,
        text: &str,
        style: &TextStyle,
        max_width: Option<f32>,
        start: usize,
        end: usize,
    ) -> Vec<(f32, f32, f32)> {
        let start = clamp_boundary(text, start);
        let end = clamp_boundary(text, end);
        let (start, end) = if start <= end { (start, end) } else { (end, start) };
        if start == end {
            return Vec::new();
        }
        let (start_line, start_col) = line_col(text, start);
        let (end_line, end_col) = line_col(text, end);
        let buffer = self.shape_layout(text, style, max_width);
        let mut rects = Vec::new();
        for run in buffer.layout_runs() {
            let li = run.line_i;
            if li < start_line || li > end_line {
                continue;
            }
            let line_len = run.text.len();
            let s = if li == start_line { start_col.min(line_len) } else { 0 };
            let e = if li == end_line { end_col.min(line_len) } else { line_len };
            if e <= s {
                continue;
            }
            for (x, w) in run.highlight(Cursor::new(li, s), Cursor::new(li, e)) {
                rects.push((x, run.line_top, w));
            }
        }
        rects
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
        self.shape_layout(text, style, None)
    }

    fn shape_layout(
        &mut self,
        text: &str,
        style: &TextStyle,
        max_width: Option<f32>,
    ) -> Buffer {
        let metrics = Metrics::new(style.font_size, style.line_height);
        let mut buffer = Buffer::new(&mut self.font_system, metrics);
        let width = if style.wrap {
            max_width.or(style.max_width)
        } else {
            None
        };
        buffer.set_size(width, None);
        buffer.set_text(text, &attrs(style), Shaping::Advanced, None);
        buffer.shape_until_scroll(&mut self.font_system, false);
        buffer
    }

    /// Shape and rasterize a piece of text into an RGBA image.
    /// Rough P0 approach: reshape and upload the whole image every time; P1 will switch to a glyph atlas.
    pub fn render(&mut self, text: &str, style: &TextStyle) -> TextImage {
        let metrics = Metrics::new(style.font_size, style.line_height);
        let mut buffer = Buffer::new(&mut self.font_system, metrics);
        buffer.set_size(if style.wrap { style.max_width } else { None }, None);
        buffer.set_text(text, &attrs(style), Shaping::Advanced, None);
        buffer.shape_until_scroll(&mut self.font_system, false);

        let color = Color::rgba(style.color[0], style.color[1], style.color[2], style.color[3]);
        let mut max_x: f32 = 1.0;
        let mut max_y: f32 = 1.0;

        for run in buffer.layout_runs() {
            max_x = max_x.max(run.line_w);
            max_y = max_y.max(run.line_top + run.line_height);
            for span in run.decorations {
                let deco = &span.data;
                let td = &deco.text_decoration;
                let fs = span.font_size;
                if !matches!(td.underline, UnderlineStyle::None) {
                    let thickness = (deco.underline_metrics.thickness * fs).max(1.0).ceil();
                    max_y = max_y
                        .max(run.line_y - deco.underline_metrics.offset * fs + thickness * 3.0);
                }
                if td.strikethrough {
                    let thickness = (deco.strikethrough_metrics.thickness * fs).max(1.0).ceil();
                    max_y = max_y
                        .max(run.line_y - deco.strikethrough_metrics.offset * fs + thickness);
                }
                if td.overline {
                    let thickness = (deco.underline_metrics.thickness * fs).max(1.0).ceil();
                    max_y = max_y
                        .max((run.line_y - deco.ascent * fs).max(run.line_top) + thickness);
                }
            }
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

        // Decorations are drawn after glyphs so strikethrough sits on top.
        let deco_color = [style.color[0], style.color[1], style.color[2], style.color[3]];
        for run in buffer.layout_runs() {
            for span in run.decorations {
                let glyphs = &run.glyphs[span.glyph_range.clone()];
                if glyphs.is_empty() {
                    continue;
                }
                let deco = &span.data;
                let td = &deco.text_decoration;
                let fs = span.font_size;
                let mut x_min = f32::INFINITY;
                let mut x_max = f32::NEG_INFINITY;
                for g in glyphs {
                    x_min = x_min.min(g.x);
                    x_max = x_max.max(g.x + g.w);
                }
                let span_width = x_max - x_min;
                if span_width <= 0.0 {
                    continue;
                }
                let rect_w = span_width as u32;
                if rect_w == 0 {
                    continue;
                }
                let x_start = x_min as i32;
                let underline_thickness =
                    (deco.underline_metrics.thickness * fs).max(1.0).ceil() as u32;
                match td.underline {
                    UnderlineStyle::None => {}
                    UnderlineStyle::Single => {
                        let y =
                            (run.line_y - deco.underline_metrics.offset * fs) as i32;
                        fill_rect(
                            &mut pixels,
                            width,
                            height,
                            x_start,
                            y,
                            rect_w,
                            underline_thickness,
                            deco_color,
                        );
                    }
                    UnderlineStyle::Double => {
                        let y =
                            (run.line_y - deco.underline_metrics.offset * fs) as i32;
                        fill_rect(
                            &mut pixels,
                            width,
                            height,
                            x_start,
                            y,
                            rect_w,
                            underline_thickness,
                            deco_color,
                        );
                        let gap = underline_thickness as i32;
                        fill_rect(
                            &mut pixels,
                            width,
                            height,
                            x_start,
                            y + gap * 2,
                            rect_w,
                            underline_thickness,
                            deco_color,
                        );
                    }
                }
                if td.strikethrough {
                    let thickness =
                        (deco.strikethrough_metrics.thickness * fs).max(1.0).ceil() as u32;
                    let y =
                        (run.line_y - deco.strikethrough_metrics.offset * fs) as i32;
                    fill_rect(
                        &mut pixels,
                        width,
                        height,
                        x_start,
                        y,
                        rect_w,
                        thickness,
                        deco_color,
                    );
                }
                if td.overline {
                    let y = (run.line_y - deco.ascent * fs).max(run.line_top) as i32;
                    fill_rect(
                        &mut pixels,
                        width,
                        height,
                        x_start,
                        y,
                        rect_w,
                        underline_thickness,
                        deco_color,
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

fn line_col(text: &str, index: usize) -> (usize, usize) {
    let index = clamp_boundary(text, index);
    let mut line = 0usize;
    let mut start = 0usize;
    for (i, b) in text.bytes().enumerate() {
        if i >= index {
            break;
        }
        if b == b'\n' {
            line += 1;
            start = i + 1;
        }
    }
    (line, index - start)
}

fn line_start(text: &str, line: usize) -> usize {
    if line == 0 {
        return 0;
    }
    let mut current = 0usize;
    for (i, b) in text.bytes().enumerate() {
        if b == b'\n' {
            current += 1;
            if current == line {
                return i + 1;
            }
        }
    }
    text.len()
}

fn global_index(text: &str, line: usize, index: usize) -> usize {
    let start = line_start(text, line);
    let line_end = text[start..]
        .find('\n')
        .map(|i| start + i)
        .unwrap_or(text.len());
    clamp_boundary(text, (start + index).min(line_end))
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

#[allow(clippy::too_many_arguments)]
fn fill_rect(
    pixels: &mut [u8],
    width: u32,
    height: u32,
    x: i32,
    y: i32,
    w: u32,
    h: u32,
    color: [u8; 4],
) {
    if w == 0 || h == 0 {
        return;
    }
    let x0 = x.max(0);
    let y0 = y.max(0);
    let x1 = (x + w as i32).min(width as i32);
    let y1 = (y + h as i32).min(height as i32);
    for dy in y0..y1 {
        for dx in x0..x1 {
            let di = ((dy as u32 * width + dx as u32) * 4) as usize;
            blend_over(&mut pixels[di..di + 4], color);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use cosmic_text::LetterSpacing;

    fn style(wrap: bool) -> TextStyle {
        TextStyle {
            font_size: 16.0,
            line_height: 22.0,
            color: [255, 255, 255, 255],
            max_width: Some(120.0),
            wrap,
            font_weight: 400,
            font_family: None,
            font_style: FontStyle::Normal,
            letter_spacing: 0.0,
            text_decoration: TextDecoration::None,
        }
    }

    #[test]
    fn multiline_metrics_follow_wrapped_lines() {
        let mut engine = TextEngine::new();
        let text = "第一行
第二行 abcdefghijklmnopqrstuvwxyz";
        let mut st = style(true);
        st.max_width = Some(100.0);
        let first = engine.caret_pos(text, &st, Some(100.0), 0);
        let second = engine.caret_pos(text, &st, Some(100.0), "第一行
".len());
        assert_eq!(first[1], 0.0);
        assert!(second[1] > first[1], "first={first:?} second={second:?}");
        let wrapped_end = engine.caret_pos(text, &st, Some(100.0), text.len());
        assert!(wrapped_end[1] > second[1], "second={second:?} end={wrapped_end:?}");

        let hit = engine.hit_index_xy(text, &st, Some(100.0), 0.0, second[1] + 1.0);
        assert!(hit >= "第一行
".len(), "hit={hit}");

        let rects = engine.selection_rects(
            text,
            &st,
            Some(100.0),
            0,
            "第一行
第二".len(),
        );
        assert!(rects.len() >= 2, "rects={rects:?}");
        assert!(rects.iter().any(|r| r.1 > 0.0), "rects={rects:?}");
    }

    #[test]
    fn wrap_flag_controls_width_constraint() {
        let mut engine = TextEngine::new();
        let text = "Lorem ipsum dolor sit amet consectetur adipiscing elit";
        let wrapped = engine.measure(text, &style(true), None);
        let nowrap = engine.measure(text, &style(false), None);
        assert!(wrapped[1] > nowrap[1], "wrapped={wrapped:?} nowrap={nowrap:?}");
        assert!(nowrap[0] > 120.0, "nowrap={nowrap:?}");

        let wrapped_image = engine.render(text, &style(true));
        let nowrap_image = engine.render(text, &style(false));
        assert!(wrapped_image.height > nowrap_image.height);
    }

    #[test]
    fn attrs_maps_font_fields() {
        let mut st = style(true);
        let default_attrs = attrs(&st);
        assert_eq!(default_attrs.family, Family::SansSerif);
        assert_eq!(default_attrs.style, CosmicStyle::Normal);
        assert_eq!(default_attrs.weight, Weight(400));
        assert_eq!(default_attrs.letter_spacing_opt, Some(LetterSpacing(0.0)));
        assert_eq!(default_attrs.text_decoration.underline, UnderlineStyle::None);
        assert!(!default_attrs.text_decoration.strikethrough);
        assert!(!default_attrs.text_decoration.overline);

        st.font_weight = 600;
        st.font_style = FontStyle::Italic;
        st.font_family = Some("serif".into());
        st.letter_spacing = 4.0;
        st.text_decoration = TextDecoration::Underline;
        let mapped = attrs(&st);
        assert_eq!(mapped.family, Family::Serif);
        assert_eq!(mapped.style, CosmicStyle::Italic);
        assert_eq!(mapped.weight, Weight(600));
        assert_eq!(mapped.letter_spacing_opt, Some(LetterSpacing(0.25)));
        assert_eq!(mapped.text_decoration.underline, UnderlineStyle::Single);
        assert!(!mapped.text_decoration.strikethrough);
        assert!(!mapped.text_decoration.overline);

        st.font_style = FontStyle::Oblique;
        st.text_decoration = TextDecoration::LineThrough;
        let mapped = attrs(&st);
        assert_eq!(mapped.style, CosmicStyle::Oblique);
        assert_eq!(mapped.text_decoration.underline, UnderlineStyle::None);
        assert!(mapped.text_decoration.strikethrough);

        st.text_decoration = TextDecoration::Overline;
        assert!(attrs(&st).text_decoration.overline);

        st.font_size = 0.0;
        assert_eq!(attrs(&st).letter_spacing_opt, Some(LetterSpacing(0.0)));
    }

    #[test]
    fn font_families_are_sorted_unique_and_non_empty() {
        let families = font_families();
        assert!(families.windows(2).all(|pair| pair[0] < pair[1]));
        assert!(families.iter().all(|name| !name.trim().is_empty()));
    }

    #[test]
    fn font_family_names_map_to_cosmic_families() {
        let mut st = style(true);
        for name in [None, Some(""), Some("  "), Some("sans-serif")] {
            st.font_family = name.map(str::to_string);
            assert_eq!(attrs(&st).family, Family::SansSerif, "name={name:?}");
        }
        for (name, expected) in [
            ("serif", Family::Serif),
            ("monospace", Family::Monospace),
            ("cursive", Family::Cursive),
            ("fantasy", Family::Fantasy),
        ] {
            st.font_family = Some(name.into());
            assert_eq!(attrs(&st).family, expected, "name={name}");
        }
        st.font_family = Some("  Inter  ".into());
        assert_eq!(attrs(&st).family, Family::Name("Inter"));
    }

    fn opaque_pixels(image: &TextImage) -> usize {
        image.pixels.chunks_exact(4).filter(|p| p[3] > 0).count()
    }

    #[test]
    fn letter_spacing_and_decorations_affect_rendering() {
        let mut engine = TextEngine::new();
        let mut base = style(false);
        base.font_size = 24.0;
        base.line_height = 32.0;
        base.max_width = None;

        let plain = opaque_pixels(&engine.render("MMMM", &base));
        for decoration in [
            TextDecoration::Underline,
            TextDecoration::LineThrough,
            TextDecoration::Overline,
        ] {
            let mut st = base.clone();
            st.text_decoration = decoration;
            let decorated = opaque_pixels(&engine.render("MMMM", &st));
            assert!(
                decorated > plain,
                "{decoration:?}: plain={plain} decorated={decorated}"
            );
        }

        let mut spaced = base.clone();
        spaced.letter_spacing = 3.0;
        let base_width = engine.measure("iiii", &base, None)[0];
        let spaced_width = engine.measure("iiii", &spaced, None)[0];
        assert!(
            spaced_width > base_width + 6.0,
            "base={base_width} spaced={spaced_width}"
        );
        let base_caret = engine.caret_x("iiii", &base, 4);
        let spaced_caret = engine.caret_x("iiii", &spaced, 4);
        assert!(
            spaced_caret > base_caret + 6.0,
            "base={base_caret} spaced={spaced_caret}"
        );
    }
}
