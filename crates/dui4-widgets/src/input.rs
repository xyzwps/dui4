use dui4_core::{LayoutBox, TextKey, TextPainter};
use dui4_gfx::{PaintOp, Rect};
use unicode_segmentation::UnicodeSegmentation;

use crate::element::InputProps;

fn boundary(text: &str, mut index: usize) -> usize {
    index = index.min(text.len());
    while index > 0 && !text.is_char_boundary(index) {
        index -= 1;
    }
    index
}

pub fn prev_boundary(text: &str, index: usize) -> usize {
    let index = boundary(text, index);
    text.grapheme_indices(true)
        .take_while(|(i, _)| *i < index)
        .last()
        .map(|(i, _)| i)
        .unwrap_or(0)
}

pub fn next_boundary(text: &str, index: usize) -> usize {
    let index = boundary(text, index);
    text.grapheme_indices(true)
        .find(|(i, _)| *i > index)
        .map(|(i, _)| i)
        .unwrap_or(text.len())
}

/// Text editing model: text, selection, preedit. Does not touch windows or drawing.
#[derive(Clone, Debug)]
pub struct TextEdit {
    pub text: String,
    pub cursor: usize,
    pub anchor: usize,
    pub preedit: String,
    pub preedit_cursor: Option<(usize, usize)>,
    pub multiline: bool,
}

impl TextEdit {
    pub fn new(text: String) -> Self {
        Self::new_with(text, false)
    }

    pub fn new_with(text: String, multiline: bool) -> Self {
        let end = text.len();
        Self {
            text,
            cursor: end,
            anchor: end,
            preedit: String::new(),
            preedit_cursor: None,
            multiline,
        }
    }

    pub fn selection(&self) -> Option<(usize, usize)> {
        if self.cursor == self.anchor {
            None
        } else if self.cursor < self.anchor {
            Some((self.cursor, self.anchor))
        } else {
            Some((self.anchor, self.cursor))
        }
    }

    pub fn selected_text(&self) -> &str {
        match self.selection() {
            Some((s, e)) => &self.text[s..e],
            None => "",
        }
    }

    /// External (props.value) change: replace everything and collapse the caret to the end.
    pub fn set_text_external(&mut self, text: String) {
        if self.text != text {
            self.text = text;
            self.cursor = self.text.len();
            self.anchor = self.cursor;
            self.preedit.clear();
            self.preedit_cursor = None;
        }
    }

    fn replace_range(&mut self, start: usize, end: usize, s: &str) -> bool {
        let start = boundary(&self.text, start);
        let end = boundary(&self.text, end.max(start));
        if start == end && s.is_empty() {
            self.cursor = start;
            self.anchor = start;
            return false;
        }
        let mut new = String::with_capacity(self.text.len() + s.len());
        new.push_str(&self.text[..start]);
        new.push_str(s);
        new.push_str(&self.text[end..]);
        let changed = new != self.text;
        self.text = new;
        self.cursor = start + s.len();
        self.anchor = self.cursor;
        self.preedit.clear();
        self.preedit_cursor = None;
        changed
    }

    /// Insert text (single-line drops control characters); replace the selection first if any.
    pub fn insert(&mut self, s: &str) -> bool {
        let clean: String = if self.multiline {
            s.replace("\r\n", "\n")
                .replace('\r', "\n")
                .chars()
                .filter(|c| *c == '\n' || !c.is_control())
                .collect()
        } else {
            s.chars().filter(|c| !c.is_control()).collect()
        };
        if clean.is_empty() {
            return false;
        }
        let (start, end) = self.selection().unwrap_or((self.cursor, self.cursor));
        self.replace_range(start, end, &clean)
    }

    pub fn delete_selection(&mut self) -> bool {
        match self.selection() {
            Some((s, e)) => self.replace_range(s, e, ""),
            None => false,
        }
    }

    pub fn backspace(&mut self) -> bool {
        if self.selection().is_some() {
            return self.delete_selection();
        }
        if self.cursor == 0 {
            return false;
        }
        let prev = prev_boundary(&self.text, self.cursor);
        self.replace_range(prev, self.cursor, "")
    }

    pub fn delete_forward(&mut self) -> bool {
        if self.selection().is_some() {
            return self.delete_selection();
        }
        if self.cursor >= self.text.len() {
            return false;
        }
        let next = next_boundary(&self.text, self.cursor);
        self.replace_range(self.cursor, next, "")
    }

    pub fn move_horizontal(&mut self, forward: bool, extend: bool) -> bool {
        if !extend {
            if let Some((s, e)) = self.selection() {
                let target = if forward { e } else { s };
                let changed = self.cursor != target || self.anchor != target;
                self.cursor = target;
                self.anchor = target;
                return changed;
            }
        }
        let target = if forward {
            next_boundary(&self.text, self.cursor)
        } else {
            prev_boundary(&self.text, self.cursor)
        };
        if target == self.cursor {
            return false;
        }
        self.cursor = target;
        if !extend {
            self.anchor = target;
        }
        true
    }

    pub fn move_home(&mut self, extend: bool) -> bool {
        self.move_to(0, extend)
    }

    pub fn move_end(&mut self, extend: bool) -> bool {
        let end = self.text.len();
        self.move_to(end, extend)
    }

    fn move_to(&mut self, target: usize, extend: bool) -> bool {
        if !extend {
            let changed = self.cursor != target || self.anchor != target;
            self.cursor = target;
            self.anchor = target;
            return changed;
        }
        if self.cursor == target {
            return false;
        }
        self.cursor = target;
        true
    }

    pub fn select_all(&mut self) -> bool {
        let changed = self.anchor != 0 || self.cursor != self.text.len();
        self.anchor = 0;
        self.cursor = self.text.len();
        changed
    }

    pub fn set_caret(&mut self, index: usize, extend: bool) -> bool {
        let target = boundary(&self.text, index);
        if extend {
            if self.cursor == target {
                return false;
            }
            self.cursor = target;
            true
        } else {
            let changed = self.cursor != target || self.anchor != target;
            self.cursor = target;
            self.anchor = target;
            changed
        }
    }

    pub fn set_preedit(&mut self, text: String, cursor: Option<(usize, usize)>) {
        self.preedit = text;
        self.preedit_cursor = cursor;
    }

    pub fn clear_preedit(&mut self) -> bool {
        let had = !self.preedit.is_empty() || self.preedit_cursor.is_some();
        self.preedit.clear();
        self.preedit_cursor = None;
        had
    }

    pub fn preedit_cursor_byte(&self) -> usize {
        match self.preedit_cursor {
            Some((a, _)) => boundary(&self.preedit, a),
            None => self.preedit.len(),
        }
    }
}

pub(crate) struct InputState {
    pub edit: TextEdit,
    pub props: InputProps,
    pub scroll_x: f32,
    pub scroll_y: f32,
    pub inner_w: f32,
    pub inner_h: f32,
}

impl InputState {
    pub fn new(props: InputProps) -> Self {
        let edit = TextEdit::new_with(props.value.clone(), props.wrap);
        Self {
            edit,
            props,
            scroll_x: 0.0,
            scroll_y: 0.0,
            inner_w: 0.0,
            inner_h: 0.0,
        }
    }
}

/// Per-frame input drawing data (coordinates are relative to the text box's top-left corner).
pub(crate) struct InputDraw {
    pub text_x: f32,
    pub pad_top: f32,
    pub line_h: f32,
    pub scale: f32,
    pub focused: bool,
    pub wrap: bool,
    pub scroll_x: f32,
    pub scroll_y: f32,
    pub text_key: Option<TextKey>,
    pub placeholder_key: Option<TextKey>,
    pub preedit: Option<(TextKey, f32, f32, f32)>,
    pub selection: Vec<(f32, f32, f32)>,
    pub caret: Option<(f32, f32)>,
    pub caret_color: [f32; 4],
    pub selection_color: [f32; 4],
}

impl InputDraw {
    pub fn emit<'a>(&self, l: LayoutBox, frame: &mut Vec<PaintOp<'a>>, tp: &'a TextPainter) {
        let inner_x = l.x + self.text_x;
        let origin_x = inner_x - self.scroll_x;
        let origin_y = if self.wrap {
            l.y + self.pad_top - self.scroll_y
        } else {
            l.y + ((l.h - self.line_h) * 0.5).max(0.0)
        };

        if self.focused {
            for &(x0, y0, w) in &self.selection {
                frame.push(PaintOp::Quad {
                    rect: Rect {
                        x: origin_x + x0,
                        y: origin_y + y0,
                        w: w.max(0.0),
                        h: self.line_h,
                    },
                    color: self.selection_color,
                });
            }
        }
        if let Some(key) = &self.placeholder_key {
            frame.push(PaintOp::Text {
                pos: [inner_x, origin_y],
                image: tp.image(key),
            });
        }
        if let Some(key) = &self.text_key {
            frame.push(PaintOp::Text {
                pos: [origin_x, origin_y],
                image: tp.image(key),
            });
        }
        if let Some((key, px, py, pw)) = &self.preedit {
            frame.push(PaintOp::Text {
                pos: [origin_x + px, origin_y + py],
                image: tp.image(key),
            });
            let underline_h = (1.5 * self.scale).max(1.0);
            frame.push(PaintOp::Quad {
                rect: Rect {
                    x: origin_x + px,
                    y: origin_y + py + self.line_h - underline_h,
                    w: *pw,
                    h: underline_h,
                },
                color: self.caret_color,
            });
        }
        if self.focused {
            if let Some((cx, cy)) = self.caret {
                frame.push(PaintOp::Quad {
                    rect: Rect {
                        x: origin_x + cx,
                        y: origin_y + cy,
                        w: (2.0 * self.scale).max(1.0),
                        h: self.line_h,
                    },
                    color: self.caret_color,
                });
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn insert_backspace_graphemes() {
        let mut e = TextEdit::new(String::new());
        assert!(e.insert("ab"));
        assert!(e.insert("中文"));
        assert_eq!(e.text, "ab中文");
        assert_eq!(e.cursor, e.text.len());
        assert!(e.backspace());
        assert_eq!(e.text, "ab中");
        assert!(e.backspace());
        assert_eq!(e.text, "ab");
        assert!(e.move_home(false));
        assert!(!e.backspace());
        assert!(e.delete_forward());
        assert_eq!(e.text, "b");
    }

    #[test]
    fn selection_shift_and_replace() {
        let mut e = TextEdit::new("hello 世界".to_string());
        assert!(e.move_home(false));
        assert!(e.move_horizontal(true, true));
        assert!(e.move_horizontal(true, true));
        assert_eq!(e.selected_text(), "he");
        assert!(e.insert("X"));
        assert_eq!(e.text, "Xllo 世界");
        assert_eq!(e.selection(), None);
        assert!(e.select_all());
        assert_eq!(e.selected_text(), "Xllo 世界");
        assert!(e.backspace());
        assert_eq!(e.text, "");
        assert!(!e.select_all());
    }

    #[test]
    fn collapse_selection_without_shift() {
        let mut e = TextEdit::new("abcd".to_string());
        e.set_caret(1, false);
        e.set_caret(3, true);
        assert_eq!(e.selection(), Some((1, 3)));
        assert!(e.move_horizontal(true, false));
        assert_eq!(e.cursor, 3);
        assert_eq!(e.selection(), None);
        assert!(e.move_home(false));
        e.set_caret(2, true);
        assert!(e.move_horizontal(false, false));
        assert_eq!(e.cursor, 0);
        assert_eq!(e.selection(), None);
    }

    #[test]
    fn multiline_keeps_newlines_and_normalizes_crlf() {
        let mut e = TextEdit::new_with(String::new(), true);
        assert!(e.insert("a\r\nb\rc"));
        assert_eq!(e.text, "a\nb\nc");
        assert!(e.insert("\n下一行"));
        assert_eq!(e.text, "a\nb\nc\n下一行");
    }

    #[test]
    fn sanitize_single_line() {
        let mut e = TextEdit::new("a".to_string());
        assert!(e.insert("b\nc\rd"));
        assert_eq!(e.text, "abcd");
        assert!(!e.insert("\n\r"));
    }
}
