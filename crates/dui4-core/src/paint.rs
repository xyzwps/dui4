use std::collections::HashMap;

use dui4_text::{FontStyle, TextDecoration, TextEngine, TextImage, TextStyle};

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct TextKey {
    text: String,
    font_size_bits: u32,
    line_height_bits: u32,
    color: [u8; 4],
    max_bits: Option<u32>,
    wrap: bool,
    font_weight: u16,
    font_family: Option<String>,
    font_style: FontStyle,
    letter_spacing_bits: u32,
    text_decoration: TextDecoration,
}

impl TextKey {
    pub fn new(text: &str, style: &TextStyle, max_width: Option<f32>) -> Self {
        let resolved = if style.wrap {
            max_width.or(style.max_width)
        } else {
            None
        };
        Self {
            text: text.to_string(),
            font_size_bits: style.font_size.to_bits(),
            line_height_bits: style.line_height.to_bits(),
            color: style.color,
            max_bits: resolved.map(f32::to_bits),
            wrap: style.wrap,
            font_weight: style.font_weight,
            font_family: style.font_family.clone(),
            font_style: style.font_style,
            letter_spacing_bits: style.letter_spacing.to_bits(),
            text_decoration: style.text_decoration,
        }
    }

    fn max_width(&self) -> Option<f32> {
        self.max_bits.map(f32::from_bits)
    }
}

/// Text shaping service + text image cache. P1 uses one image per text; a glyph atlas comes later.
pub struct TextPainter {
    engine: TextEngine,
    images: HashMap<TextKey, TextImage>,
}

impl TextPainter {
    pub fn new() -> Self {
        Self {
            engine: TextEngine::new(),
            images: HashMap::new(),
        }
    }

    pub fn measure(&mut self, text: &str, style: &TextStyle, max_width: Option<f32>) -> [f32; 2] {
        self.engine.measure(text, style, max_width)
    }

    pub fn caret_x(&mut self, text: &str, style: &TextStyle, index: usize) -> f32 {
        self.engine.caret_x(text, style, index)
    }

    pub fn hit_index(&mut self, text: &str, style: &TextStyle, x: f32) -> usize {
        self.engine.hit_index(text, style, x)
    }

    pub fn selection_spans(
        &mut self,
        text: &str,
        style: &TextStyle,
        start: usize,
        end: usize,
    ) -> Vec<(f32, f32)> {
        self.engine.selection_spans(text, style, start, end)
    }

    pub fn caret_pos(
        &mut self,
        text: &str,
        style: &TextStyle,
        max_width: Option<f32>,
        index: usize,
    ) -> [f32; 2] {
        self.engine.caret_pos(text, style, max_width, index)
    }

    pub fn hit_index_xy(
        &mut self,
        text: &str,
        style: &TextStyle,
        max_width: Option<f32>,
        x: f32,
        y: f32,
    ) -> usize {
        self.engine.hit_index_xy(text, style, max_width, x, y)
    }

    pub fn selection_rects(
        &mut self,
        text: &str,
        style: &TextStyle,
        max_width: Option<f32>,
        start: usize,
        end: usize,
    ) -> Vec<(f32, f32, f32)> {
        self.engine.selection_rects(text, style, max_width, start, end)
    }

    pub fn ensure(&mut self, text: &str, style: &TextStyle, max_width: Option<f32>) -> TextKey {
        let key = TextKey::new(text, style, max_width);
        if !self.images.contains_key(&key) {
            let mut st = style.clone();
            st.max_width = key.max_width();
            let image = self.engine.render(text, &st);
            self.images.insert(key.clone(), image);
        }
        key
    }

    pub fn image(&self, key: &TextKey) -> &TextImage {
        self.images.get(key).expect("text image must be ensured")
    }
}

impl Default for TextPainter {
    fn default() -> Self {
        Self::new()
    }
}
