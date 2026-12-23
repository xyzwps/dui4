use std::cell::Cell;
use std::collections::{HashMap, HashSet};
use std::rc::Rc;
use std::time::Instant;

use nui_core::{NodeId, TextKey, TextPainter, Tree};
use nui_gfx::{PaintOp, Rect, Renderer};
use nui_text::TextStyle;

use crate::element::{ButtonProps, Callback, Element, InputProps, NodeRef, Placement};
use crate::focus::FocusManager;
use crate::input::{InputDraw, InputState};
use crate::reconcile::{MountedNode, Tag};
use crate::signal::{clear_dirty_hook, install_dirty_hook};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Key {
    Tab,
    Enter,
    Space,
    Escape,
    Left,
    Right,
    Up,
    Down,
    Home,
    End,
    Backspace,
    Delete,
    F12,
    Char(char),
}

/// Snapshot of runtime stats for the last frame (for the devtools panel and tests).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct FrameStats {
    pub nodes: usize,
    pub overlays: usize,
    pub layout_ms: f32,
    pub frame_ms: f32,
    pub paint_ops: usize,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Modifiers {
    pub shift: bool,
    pub ctrl: bool,
}

#[derive(Clone)]
pub(crate) struct OverlayMeta {
    pub anchor: Option<NodeRef>,
    pub placement: Placement,
    pub offset: f32,
    pub on_dismiss: Option<Callback>,
}

/// L3 runtime: component tree → reconcile → layout → hit testing/gestures/focus/scroll/overlays/text editing → paint.
pub struct Runtime {
    pub(crate) tree: Tree,
    pub(crate) painter: TextPainter,
    pub(crate) build: Box<dyn Fn() -> Element>,
    pub(crate) dirty: Rc<Cell<bool>>,
    needs_paint: Cell<bool>,
    pub(crate) viewport: [f32; 2],
    pub(crate) scale: f32,
    pub(crate) root: Option<NodeId>,
    pub(crate) mounted: Option<MountedNode>,
    pub(crate) overlays: Vec<MountedNode>,
    pub(crate) buttons: HashMap<NodeId, ButtonProps>,
    pub(crate) inputs: HashMap<NodeId, InputState>,
    pub(crate) scrolls: HashSet<NodeId>,
    pub(crate) overlay_meta: HashMap<NodeId, OverlayMeta>,
    pub(crate) focus: FocusManager,
    pub(crate) hovered: Option<NodeId>,
    pub(crate) pressed: Option<NodeId>,
    pub(crate) drag_input: Option<NodeId>,
    pub(crate) cursor: [f32; 2],
    pub(crate) ime_area: Option<[f32; 4]>,
    pub(crate) devtools_open: bool,
    pub(crate) devtools_panel: Option<[f32; 4]>,
    pub(crate) stats: FrameStats,
    pub(crate) window_title: String,
}

impl Runtime {
    pub fn new(build: impl Fn() -> Element + 'static) -> Self {
        let dirty = Rc::new(Cell::new(true));
        install_dirty_hook(Rc::clone(&dirty));
        Self {
            tree: Tree::new(),
            painter: TextPainter::new(),
            build: Box::new(build),
            dirty,
            needs_paint: Cell::new(true),
            viewport: [1.0, 1.0],
            scale: 1.0,
            root: None,
            mounted: None,
            overlays: Vec::new(),
            buttons: HashMap::new(),
            inputs: HashMap::new(),
            scrolls: HashSet::new(),
            overlay_meta: HashMap::new(),
            focus: FocusManager::default(),
            hovered: None,
            pressed: None,
            drag_input: None,
            cursor: [0.0, 0.0],
            ime_area: None,
            devtools_open: false,
            devtools_panel: None,
            stats: FrameStats::default(),
            window_title: "nui".to_string(),
        }
    }

    pub fn set_viewport(&mut self, size: [f32; 2]) {
        if size != self.viewport {
            self.viewport = size;
            self.mark_dirty();
        }
    }

    pub fn scale_factor(&self) -> f32 {
        self.scale
    }

    pub fn set_scale(&mut self, scale: f32) {
        let scale = scale.max(0.1);
        if (scale - self.scale).abs() > 0.001 {
            self.scale = scale;
            self.mark_dirty();
        }
    }

    pub fn needs_redraw(&self) -> bool {
        self.dirty.get() || self.needs_paint.get()
    }

    pub fn devtools_open(&self) -> bool {
        self.devtools_open
    }

    pub fn set_devtools(&mut self, open: bool) {
        if self.devtools_open != open {
            self.devtools_open = open;
            self.devtools_panel = None;
            self.mark_dirty();
        }
    }

    pub fn toggle_devtools(&mut self) {
        self.set_devtools(!self.devtools_open);
    }

    pub fn stats(&self) -> FrameStats {
        self.stats
    }

    fn devtools_contains(&self, pos: [f32; 2]) -> bool {
        self.devtools_open
            && self.devtools_panel.is_some_and(|r| {
                pos[0] >= r[0] && pos[1] >= r[1] && pos[0] < r[0] + r[2] && pos[1] < r[1] + r[3]
            })
    }

    pub(crate) fn mark_dirty(&self) {
        self.dirty.set(true);
        self.needs_paint.set(true);
    }

    /// Called after an external actor (bridge host) changes the data source behind the build closure; reconciles again next frame.
    pub fn invalidate(&mut self) {
        self.mark_dirty();
    }

    /// Immediately run pending rebuild + layout (without waiting for the next render).
    pub fn sync(&mut self) {
        if self.dirty.get() {
            self.rebuild_and_layout();
            self.dirty.set(false);
            self.needs_paint.set(true);
        }
    }

    /// Current layout box of a node (physical pixels); returns None if the node does not exist.
    pub fn layout_of(&mut self, node: NodeId) -> Option<nui_core::LayoutBox> {
        self.sync();
        self.tree.try_node(node).map(|n| n.layout)
    }

    /// Programmatically focus a focusable node (button/input).
    pub fn focus_node(&mut self, node: NodeId) -> bool {
        self.sync();
        if !self.focus.can_focus(node) {
            return false;
        }
        if self.focus.focus(node) {
            self.mark_dirty();
            true
        } else {
            false
        }
    }

    /// Remove focus if the node currently holds it.
    pub fn blur_node(&mut self, node: NodeId) -> bool {
        self.sync();
        if self.focus.focused() == Some(node) {
            self.focus.blur();
            self.mark_dirty();
            true
        } else {
            false
        }
    }

    /// Input caret area (physical pixels, window client coordinates) used to position the IME candidate window.
    pub fn ime_area(&mut self) -> Option<[f32; 4]> {
        self.sync();
        self.ime_area
    }

    fn rebuild_and_layout(&mut self) {
        let t0 = Instant::now();
        self.rebuild_tree();
        let root_nodes = self.mounted.as_ref().map(count_mounted).unwrap_or(0);
        let overlay_nodes: usize = self.overlays.iter().map(count_mounted).sum();
        self.stats.nodes = root_nodes + overlay_nodes;
        self.stats.overlays = self.overlays.len();
        let mut order = Vec::new();
        if let Some(m) = &self.mounted {
            collect_focusables(m, &mut order);
        }
        for m in &self.overlays {
            collect_focusables(m, &mut order);
        }
        self.focus.set_order(order);
        self.layout();
        self.stats.layout_ms = t0.elapsed().as_secs_f32() * 1000.0;
    }

    fn layout(&mut self) {
        if let Some(root) = self.root {
            self.tree.layout(root, self.viewport, &mut self.painter);
        }
        let metas: Vec<(NodeId, OverlayMeta)> = self
            .overlays
            .iter()
            .filter_map(|m| {
                self.overlay_meta
                    .get(&m.node)
                    .map(|meta| (m.node, meta.clone()))
            })
            .collect();
        let vp = self.viewport;
        for (node, meta) in metas {
            self.tree
                .layout_at(node, vp, [0.0, 0.0], &mut self.painter);
            let size = {
                let l = self.tree.node(node).layout;
                [l.w, l.h]
            };
            let pos = meta
                .anchor
                .as_ref()
                .and_then(|r| r.get())
                .map(|anchor| {
                    let al = self.tree.node(anchor).layout;
                    let pad = 8.0 * self.scale;
                    let (x, y) = match meta.placement {
                        Placement::Below => (al.x, al.y + al.h + meta.offset * self.scale),
                        Placement::Above => (al.x, al.y - size[1] - meta.offset * self.scale),
                    };
                    let max_x = (vp[0] - size[0] - pad).max(pad);
                    let max_y = (vp[1] - size[1] - pad).max(pad);
                    [x.clamp(pad, max_x), y.clamp(pad, max_y)]
                })
                .unwrap_or([8.0 * self.scale, 8.0 * self.scale]);
            self.tree.translate_subtree(node, pos[0], pos[1]);
        }
        self.update_input_layout();
    }

    /// After layout, adjust input horizontal scrolling and refresh the IME caret rectangle.
    fn update_input_layout(&mut self) {
        let scale = self.scale;
        let ids: Vec<NodeId> = self.inputs.keys().copied().collect();
        let mut ime = None;
        let focused = self.focus.focused();
        for node in ids {
            let l = self.tree.node(node).layout;
            let Some((props, text, cursor, preedit, pcur, old_scroll)) = self
                .inputs
                .get(&node)
                .map(|s| {
                    (
                        s.props.clone(),
                        s.edit.text.clone(),
                        s.edit.cursor,
                        s.edit.preedit.clone(),
                        s.edit.preedit_cursor_byte(),
                        s.scroll_x,
                    )
                })
            else {
                continue;
            };
            let ts = props.text_style(scale);
            let pad_l = props.padding.left * scale;
            let pad_r = props.padding.right * scale;
            let inner_w = (l.w - pad_l - pad_r).max(0.0);
            let text_x = l.x + pad_l;
            let text_y = l.y + ((l.h - ts.line_height_px) * 0.5).max(0.0);

            let text_w = if text.is_empty() {
                0.0
            } else {
                self.painter.measure(&text, &ts, None)[0]
            };
            let preedit_w = if preedit.is_empty() {
                0.0
            } else {
                self.painter.measure(&preedit, &ts, None)[0]
            };
            let base_caret = self.painter.caret_x(&text, &ts, cursor);
            let caret_x = if preedit.is_empty() {
                base_caret
            } else {
                base_caret + self.painter.caret_x(&preedit, &ts, pcur)
            };
            let total_w = text_w + preedit_w;
            let margin = 2.0 * scale;
            let mut scroll = old_scroll;
            if total_w <= inner_w {
                scroll = 0.0;
            } else {
                if caret_x > scroll + inner_w - margin {
                    scroll = caret_x - inner_w + margin;
                }
                if caret_x < scroll + margin {
                    scroll = (caret_x - margin).max(0.0);
                }
                scroll = scroll.clamp(0.0, (total_w - inner_w).max(0.0));
            }
            if let Some(state) = self.inputs.get_mut(&node) {
                state.scroll_x = scroll;
            }
            if focused == Some(node) {
                ime = Some([
                    text_x - scroll + caret_x,
                    text_y,
                    (2.0 * scale).max(1.0),
                    ts.line_height_px,
                ]);
            }
        }
        self.ime_area = ime;
    }

    fn hit_path(&self, pos: [f32; 2]) -> Vec<NodeId> {
        if !self.overlays.is_empty() {
            for m in self.overlays.iter().rev() {
                let path = self.tree.hit_test(m.node, pos);
                if !path.is_empty() {
                    return path;
                }
            }
            return Vec::new();
        }
        match self.root {
            Some(r) => self.tree.hit_test(r, pos),
            None => Vec::new(),
        }
    }

    fn hover_at(&self, pos: [f32; 2]) -> Option<NodeId> {
        let path = self.hit_path(pos);
        path.iter()
            .rev()
            .copied()
            .find(|n| self.buttons.contains_key(n))
    }

    fn dismiss_top(&mut self) {
        let Some(top) = self.overlays.last() else {
            return;
        };
        let cb = self
            .overlay_meta
            .get(&top.node)
            .and_then(|m| m.on_dismiss.clone());
        if let Some(cb) = cb {
            cb.call(());
        }
    }

    fn input_metrics(&self, node: NodeId) -> Option<(nui_core::LayoutBox, InputProps, nui_text::TextStyle, f32, f32)> {
        let state = self.inputs.get(&node)?;
        let l = self.tree.node(node).layout;
        let props = state.props.clone();
        let ts = props.text_style(self.scale);
        let pad_l = props.padding.left * self.scale;
        let pad_r = props.padding.right * self.scale;
        Some((l, props, ts, pad_l, pad_r))
    }

    fn set_input_caret(&mut self, node: NodeId, pos: [f32; 2], extend: bool) -> bool {
        let Some((l, _props, ts, pad_l, _pad_r)) = self.input_metrics(node) else {
            return false;
        };
        let Some((text, scroll_x)) = self
            .inputs
            .get(&node)
            .map(|s| (s.edit.text.clone(), s.scroll_x))
        else {
            return false;
        };
        let local_x = pos[0] - (l.x + pad_l) + scroll_x;
        let idx = self.painter.hit_index(&text, &ts, local_x);
        let Some(state) = self.inputs.get_mut(&node) else {
            return false;
        };
        state.edit.set_caret(idx, extend)
    }

    pub fn pointer_move(&mut self, pos: [f32; 2]) {
        self.cursor = pos;
        self.sync();
        if self.devtools_contains(pos) {
            if self.hovered.take().is_some() {
                self.mark_dirty();
            }
            return;
        }
        if let Some(inp) = self.drag_input {
            if self.set_input_caret(inp, pos, true) {
                self.mark_dirty();
            }
        }
        let target = self.hover_at(pos);
        if target != self.hovered {
            self.hovered = target;
            self.mark_dirty();
        }
    }

    pub fn pointer_down(&mut self, pos: [f32; 2]) {
        self.cursor = pos;
        self.sync();
        if self.devtools_contains(pos) {
            return;
        }
        let path = self.hit_path(pos);
        if !self.overlays.is_empty() && path.is_empty() {
            self.dismiss_top();
            return;
        }
        if let Some(b) = path
            .iter()
            .rev()
            .copied()
            .find(|n| self.buttons.contains_key(n))
        {
            self.drag_input = None;
            self.pressed = Some(b);
            self.hovered = Some(b);
            self.focus.focus(b);
            self.mark_dirty();
            return;
        }
        if let Some(inp) = path
            .iter()
            .rev()
            .copied()
            .find(|n| self.inputs.contains_key(n))
        {
            self.pressed = None;
            self.drag_input = Some(inp);
            self.focus.focus(inp);
            self.set_input_caret(inp, pos, false);
            self.mark_dirty();
            return;
        }
        self.drag_input = None;
        let mut changed = self.pressed.take().is_some();
        if self.overlays.is_empty() {
            changed |= self.focus.blur();
        }
        if changed {
            self.mark_dirty();
        }
    }

    pub fn pointer_up(&mut self, pos: [f32; 2]) {
        self.cursor = pos;
        self.sync();
        if self.devtools_contains(pos) {
            self.drag_input = None;
            if self.pressed.take().is_some() {
                self.mark_dirty();
            }
            return;
        }
        if let Some(inp) = self.drag_input.take() {
            if self.set_input_caret(inp, pos, true) {
                self.mark_dirty();
            }
        }
        let btn = self.hover_at(pos);
        let pressed = self.pressed.take();
        let mut changed = pressed.is_some();
        if let Some(p) = pressed {
            if btn == Some(p) {
                let cb = self.buttons.get(&p).and_then(|b| b.on_press.clone());
                if let Some(cb) = cb {
                    cb.call(());
                }
            }
        }
        if btn != self.hovered {
            self.hovered = btn;
            changed = true;
        }
        if changed {
            self.mark_dirty();
        }
    }

    pub fn wheel(&mut self, pos: [f32; 2], delta: [f32; 2]) {
        self.cursor = pos;
        self.sync();
        if self.devtools_contains(pos) {
            return;
        }
        let path = self.hit_path(pos);
        let Some(scroll_node) = path.iter().rev().copied().find(|n| self.scrolls.contains(n)) else {
            return;
        };
        let max = self.tree.scroll_max(scroll_node);
        let old = self.tree.scroll_offset(scroll_node);
        let ny = (old[1] - delta[1]).clamp(0.0, max[1]);
        if (ny - old[1]).abs() > 0.001 {
            self.tree.set_scroll_offset(scroll_node, [old[0], ny]);
            self.layout();
            self.hovered = self.hover_at(pos);
            self.mark_dirty();
        }
    }

    pub fn key_down(&mut self, key: Key, mods: Modifiers) {
        self.sync();
        if key == Key::F12 {
            self.toggle_devtools();
            return;
        }
        let focused = self.focus.focused();
        if key == Key::Tab {
            if let Some(f) = focused {
                if let Some(state) = self.inputs.get_mut(&f) {
                    state.edit.clear_preedit();
                }
            }
            if self.focus.step(!mods.shift) {
                self.mark_dirty();
            }
            return;
        }
        if key == Key::Escape {
            if !self.overlays.is_empty() {
                self.dismiss_top();
                return;
            }
        }
        // IME composition in progress: keys go to the IME first, no direct editing or submission
        if let Some(f) = focused {
            if self.inputs.get(&f).is_some_and(|s| !s.edit.preedit.is_empty()) {
                return;
            }
        }
        if key == Key::Escape {
            let mut changed = false;
            if let Some(f) = focused {
                if let Some(state) = self.inputs.get_mut(&f) {
                    changed |= state.edit.clear_preedit();
                    if let Some((s, _)) = state.edit.selection() {
                        changed |= state.edit.set_caret(s, false);
                    }
                }
            }
            if changed {
                self.mark_dirty();
            }
            return;
        }
        if let Some(f) = focused {
            if self.inputs.contains_key(&f) {
                self.input_key(f, key, mods);
                return;
            }
        }
        match key {
            Key::Enter | Key::Space => {
                let Some(f) = focused else {
                    return;
                };
                let cb = self.buttons.get(&f).and_then(|b| b.on_press.clone());
                if let Some(cb) = cb {
                    cb.call(());
                }
            }
            _ => {}
        }
    }

    fn input_key(&mut self, node: NodeId, key: Key, mods: Modifiers) {
        let cb_change = self.inputs.get(&node).and_then(|s| s.props.on_change.clone());
        let cb_submit = self.inputs.get(&node).and_then(|s| s.props.on_submit.clone());
        let mut changed_text = false;
        let mut changed_ui = false;
        let mut submit = false;
        {
            let Some(state) = self.inputs.get_mut(&node) else {
                return;
            };
            match key {
                Key::Backspace => changed_text = state.edit.backspace(),
                Key::Delete => changed_text = state.edit.delete_forward(),
                Key::Left => changed_ui = state.edit.move_horizontal(false, mods.shift),
                Key::Right => changed_ui = state.edit.move_horizontal(true, mods.shift),
                Key::Home | Key::Up => changed_ui = state.edit.move_home(mods.shift),
                Key::End | Key::Down => changed_ui = state.edit.move_end(mods.shift),
                Key::Enter => {
                    changed_ui = state.edit.clear_preedit();
                    submit = true;
                }
                Key::Char(c) if mods.ctrl => match c.to_ascii_lowercase() {
                    'a' => changed_ui = state.edit.select_all(),
                    'c' => {
                        let sel = state.edit.selected_text().to_string();
                        if !sel.is_empty() {
                            clipboard_set(&sel);
                        }
                    }
                    'x' => {
                        let sel = state.edit.selected_text().to_string();
                        if !sel.is_empty() {
                            clipboard_set(&sel);
                            changed_text = state.edit.delete_selection();
                        }
                    }
                    'v' => {
                        if let Some(text) = clipboard_get() {
                            changed_text = state.edit.insert(&text);
                        }
                    }
                    _ => {}
                },
                _ => {}
            }
        }
        if changed_text {
            let text = self
                .inputs
                .get(&node)
                .map(|s| s.edit.text.clone())
                .unwrap_or_default();
            if let Some(cb) = cb_change {
                cb.call(text);
            }
        }
        if submit {
            let text = self
                .inputs
                .get(&node)
                .map(|s| s.edit.text.clone())
                .unwrap_or_default();
            if let Some(cb) = cb_submit {
                cb.call(text);
            }
        }
        if changed_text || changed_ui {
            self.mark_dirty();
        }
    }

    /// Printable text typed directly on the keyboard (non-IME path).
    pub fn text_input(&mut self, text: &str) {
        self.sync();
        let Some(f) = self.focus.focused() else {
            return;
        };
        if !self.inputs.contains_key(&f) {
            return;
        }
        if self
            .inputs
            .get(&f)
            .is_some_and(|s| !s.edit.preedit.is_empty())
        {
            return;
        }
        let cb = self.inputs.get(&f).and_then(|s| s.props.on_change.clone());
        let changed = self
            .inputs
            .get_mut(&f)
            .map(|s| s.edit.insert(text))
            .unwrap_or(false);
        if changed {
            if let Some(cb) = cb {
                let t = self.inputs.get(&f).map(|s| s.edit.text.clone()).unwrap_or_default();
                cb.call(t);
            }
            self.mark_dirty();
        }
    }

    pub fn ime_preedit(&mut self, text: &str, cursor: Option<(usize, usize)>) {
        self.sync();
        let Some(f) = self.focus.focused() else {
            return;
        };
        if !self.inputs.contains_key(&f) {
            return;
        }
        let cb = self.inputs.get(&f).and_then(|s| s.props.on_change.clone());
        let mut changed_text = false;
        {
            let Some(state) = self.inputs.get_mut(&f) else {
                return;
            };
            if !text.is_empty() && state.edit.selection().is_some() {
                changed_text = state.edit.delete_selection();
            }
            state.edit.set_preedit(text.to_string(), cursor);
        }
        if changed_text {
            if let Some(cb) = cb {
                let t = self.inputs.get(&f).map(|s| s.edit.text.clone()).unwrap_or_default();
                cb.call(t);
            }
        }
        self.mark_dirty();
    }

    pub fn ime_commit(&mut self, text: &str) {
        self.sync();
        let target = match self.focus.focused() {
            Some(f) if self.inputs.contains_key(&f) => {
                if self.inputs.get(&f).is_some_and(|s| !s.edit.preedit.is_empty()) {
                    Some(f)
                } else {
                    self.inputs
                        .iter()
                        .find(|(_, s)| !s.edit.preedit.is_empty())
                        .map(|(n, _)| *n)
                        .or(Some(f))
                }
            }
            _ => self
                .inputs
                .iter()
                .find(|(_, s)| !s.edit.preedit.is_empty())
                .map(|(n, _)| *n),
        };
        let Some(f) = target else {
            return;
        };
        let cb = self.inputs.get(&f).and_then(|s| s.props.on_change.clone());
        let changed = {
            let Some(state) = self.inputs.get_mut(&f) else {
                return;
            };
            state.edit.clear_preedit();
            state.edit.insert(text)
        };
        if changed {
            if let Some(cb) = cb {
                let t = self.inputs.get(&f).map(|s| s.edit.text.clone()).unwrap_or_default();
                cb.call(t);
            }
        }
        self.mark_dirty();
    }

    pub fn ime_disabled(&mut self) {
        self.sync();
        let mut changed = false;
        for state in self.inputs.values_mut() {
            changed |= state.edit.clear_preedit();
        }
        if changed {
            self.mark_dirty();
        }
    }

    fn build_devtools_panel(&self) -> DevPanel {
        let s = self.scale;
        let vp = self.viewport;
        let font_size = 12.0 * s;
        let line_h = (font_size * 1.5).ceil();
        let pad = 10.0 * s;
        let w = (380.0 * s).min((vp[0] - 16.0 * s).max(140.0 * s));
        let h = (vp[1] - 16.0 * s).max(90.0 * s);
        let x = (vp[0] - w - 8.0 * s).max(8.0 * s);
        let y = 8.0 * s;
        let rect = [x, y, w, h];
        let white = [235, 236, 244, 255];
        let muted = [150, 156, 172, 255];
        let accent = [130, 190, 255, 255];
        let header = vec![
            DevLine {
                text: "nui devtools  ·  F12 切换".to_string(),
                color: accent,
            },
            DevLine {
                text: format!(
                    "视口 {:.0}×{:.0} @{:.2}x  节点 {}  浮层 {}",
                    vp[0].round(),
                    vp[1].round(),
                    s,
                    self.stats.nodes,
                    self.stats.overlays
                ),
                color: white,
            },
            DevLine {
                text: format!(
                    "布局 {:.2}ms  帧 {:.2}ms  指令 {}",
                    self.stats.layout_ms, self.stats.frame_ms, self.stats.paint_ops
                ),
                color: muted,
            },
            DevLine {
                text: match self.focus.focused() {
                    Some(f) => format!("焦点 #{}", f.0),
                    None => "焦点 无".to_string(),
                },
                color: muted,
            },
        ];
        let divider_y = y + pad + header.len() as f32 * line_h + 2.0 * s;
        let nodes_y = divider_y + 4.0 * s;
        let max_nodes = (((y + h - pad - nodes_y) / line_h).floor().max(0.0)) as usize;
        let mut nodes = Vec::new();
        if let Some(m) = &self.mounted {
            self.collect_dev_lines(m, 0, &mut nodes);
        }
        for m in &self.overlays {
            self.collect_dev_lines(m, 0, &mut nodes);
        }
        nodes.truncate(max_nodes);
        DevPanel {
            rect,
            font_size,
            line_h,
            pad,
            header,
            nodes,
            divider_y,
            nodes_y,
        }
    }

    fn collect_dev_lines(&self, m: &MountedNode, depth: usize, out: &mut Vec<DevLine>) {
        let node = self.tree.node(m.node);
        let l = node.layout;
        let s = self.scale;
        let tag = match m.tag {
            Tag::View => "View",
            Tag::Text => "Text",
            Tag::Input => "Input",
            Tag::Button => "Button",
            Tag::Scroll => "Scroll",
            Tag::ScrollContent => "Content",
            Tag::Overlay => "Overlay",
        };
        let focused = self.focus.focused() == Some(m.node);
        let mut line = format!(
            "{}{} #{} [{:.0},{:.0} {:.0}×{:.0}]",
            "  ".repeat(depth),
            tag,
            m.node.0,
            l.x / s,
            l.y / s,
            l.w / s,
            l.h / s
        );
        if focused {
            line.push_str(" *focus");
        }
        if self.hovered == Some(m.node) {
            line.push_str(" *hover");
        }
        if self.pressed == Some(m.node) {
            line.push_str(" *press");
        }
        if m.tag == Tag::Text {
            if let Some(t) = &node.text {
                line.push_str(&format!(" @{:.0}px", t.style.size_px / s));
            }
        }
        let label = match m.tag {
            Tag::Text => node.text.as_ref().map(|t| t.text.clone()),
            Tag::Input => self.inputs.get(&m.node).map(|st| {
                if st.edit.text.is_empty() {
                    st.props.placeholder.clone()
                } else {
                    st.edit.text.clone()
                }
            }),
            Tag::Button => first_text(m, &self.tree),
            _ => None,
        };
        if let Some(label) = label {
            if !label.is_empty() {
                line.push_str(" \"");
                line.push_str(&label.replace('\n', " "));
                line.push('"');
            }
        }
        let color = if focused {
            [130, 190, 255, 255]
        } else if m.tag == Tag::Text {
            [190, 197, 212, 255]
        } else {
            [225, 229, 240, 255]
        };
        out.push(DevLine {
            text: truncate_chars(&line, 46),
            color,
        });
        for c in &m.children {
            self.collect_dev_lines(c, depth + 1, out);
        }
    }

    pub fn render(&mut self, renderer: &mut Renderer) {
        let frame_t0 = Instant::now();
        if self.dirty.get() {
            self.rebuild_and_layout();
            self.dirty.set(false);
        }
        let mut roots: Vec<NodeId> = Vec::new();
        if let Some(root) = self.root {
            roots.push(root);
        }
        roots.extend(self.overlays.iter().map(|m| m.node));

        let focused = self.focus.focused();
        let scale = self.scale;
        let panel = if self.devtools_open {
            Some(self.build_devtools_panel())
        } else {
            None
        };
        let Runtime {
            tree,
            painter,
            inputs,
            ..
        } = self;
        tree.prepare_texts(&roots, painter);
        let mut dev_text: Vec<(TextKey, [f32; 2])> = Vec::new();
        if let Some(p) = &panel {
            let make_style = |color: [u8; 4]| TextStyle {
                size_px: p.font_size,
                line_height_px: p.line_h,
                color,
                max_width: None,
            };
            for (i, line) in p.header.iter().enumerate() {
                let key = painter.ensure(&line.text, &make_style(line.color), None);
                dev_text.push((
                    key,
                    [p.rect[0] + p.pad, p.rect[1] + p.pad + i as f32 * p.line_h],
                ));
            }
            for (i, line) in p.nodes.iter().enumerate() {
                let y = p.nodes_y + i as f32 * p.line_h;
                if y + p.line_h > p.rect[1] + p.rect[3] - p.pad * 0.5 {
                    break;
                }
                let key = painter.ensure(&line.text, &make_style(line.color), None);
                dev_text.push((key, [p.rect[0] + p.pad, y]));
            }
        }
        let draws = build_input_draws(painter, inputs, focused, scale);
        let tp: &TextPainter = painter;
        let mut ops: Vec<PaintOp> = Vec::new();
        tree.paint_roots(&roots, &mut ops, tp, &mut |id, l, frame, tp| {
            if let Some(draw) = draws.get(&id) {
                draw.emit(l, frame, tp);
            }
        });
        let base_ops = ops.len();
        if let Some(p) = &panel {
            ops.push(PaintOp::Quad {
                rect: Rect {
                    x: p.rect[0],
                    y: p.rect[1],
                    w: p.rect[2],
                    h: p.rect[3],
                },
                color: [0.06, 0.07, 0.09, 0.94],
            });
            ops.push(PaintOp::Quad {
                rect: Rect {
                    x: p.rect[0],
                    y: p.rect[1],
                    w: p.rect[2],
                    h: (2.0 * scale).max(1.0),
                },
                color: [0.25, 0.45, 0.9, 0.95],
            });
            ops.push(PaintOp::Quad {
                rect: Rect {
                    x: p.rect[0] + p.pad,
                    y: p.divider_y,
                    w: (p.rect[2] - p.pad * 2.0).max(0.0),
                    h: (1.0 * scale).max(1.0),
                },
                color: [1.0, 1.0, 1.0, 0.16],
            });
            for (key, pos) in &dev_text {
                ops.push(PaintOp::Text {
                    pos: *pos,
                    image: tp.image(key),
                });
            }
        }
        renderer.render(&ops);
        self.needs_paint.set(false);
        self.stats.paint_ops = base_ops;
        self.stats.frame_ms = frame_t0.elapsed().as_secs_f32() * 1000.0;
        self.devtools_panel = panel.map(|p| p.rect);
    }
}

struct DevLine {
    text: String,
    color: [u8; 4],
}

struct DevPanel {
    rect: [f32; 4],
    font_size: f32,
    line_h: f32,
    pad: f32,
    header: Vec<DevLine>,
    nodes: Vec<DevLine>,
    divider_y: f32,
    nodes_y: f32,
}

fn count_mounted(m: &MountedNode) -> usize {
    1 + m.children.iter().map(count_mounted).sum::<usize>()
}

fn first_text(m: &MountedNode, tree: &Tree) -> Option<String> {
    if m.tag == Tag::Text {
        return tree.node(m.node).text.as_ref().map(|t| t.text.clone());
    }
    m.children.iter().find_map(|c| first_text(c, tree))
}

fn truncate_chars(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        return s.to_string();
    }
    let mut out: String = s.chars().take(max.saturating_sub(1)).collect();
    out.push('…');
    out
}

impl Drop for Runtime {
    fn drop(&mut self) {
        clear_dirty_hook(&self.dirty);
    }
}

fn clipboard_set(text: &str) {
    if let Ok(mut cb) = arboard::Clipboard::new() {
        let _ = cb.set_text(text.to_string());
    }
}

fn clipboard_get() -> Option<String> {
    let mut cb = arboard::Clipboard::new().ok()?;
    cb.get_text().ok()
}

fn build_input_draws(
    painter: &mut TextPainter,
    inputs: &HashMap<NodeId, InputState>,
    focused: Option<NodeId>,
    scale: f32,
) -> HashMap<NodeId, InputDraw> {
    let mut draws = HashMap::new();
    for (&node, state) in inputs {
        let props = &state.props;
        let edit = &state.edit;
        let ts = props.text_style(scale);
        let ph_ts = props.placeholder_style(scale);
        let pad_l = props.padding.left * scale;
        let is_focused = focused == Some(node);

        let text_key = if edit.text.is_empty() {
            None
        } else {
            Some(painter.ensure(&edit.text, &ts, None))
        };
        let placeholder_key =
            if edit.text.is_empty() && edit.preedit.is_empty() && !props.placeholder.is_empty() {
                Some(painter.ensure(&props.placeholder, &ph_ts, None))
            } else {
                None
            };
        let base_x = painter.caret_x(&edit.text, &ts, edit.cursor);
        let mut preedit = None;
        let mut caret_x = base_x;
        if !edit.preedit.is_empty() {
            let key = painter.ensure(&edit.preedit, &ts, None);
            let pw = painter.measure(&edit.preedit, &ts, None)[0];
            let px = base_x;
            caret_x = base_x + painter.caret_x(&edit.preedit, &ts, edit.preedit_cursor_byte());
            preedit = Some((key, px, pw));
        }
        let selection = if is_focused && edit.preedit.is_empty() {
            match edit.selection() {
                Some((s, e)) => painter.selection_spans(&edit.text, &ts, s, e),
                None => Vec::new(),
            }
        } else {
            Vec::new()
        };
        draws.insert(
            node,
            InputDraw {
                text_x: pad_l,
                line_h: ts.line_height_px,
                scale,
                focused: is_focused,
                scroll_x: state.scroll_x,
                text_key,
                placeholder_key,
                preedit,
                selection,
                caret_x: Some(caret_x),
                caret_color: props.caret_color,
                selection_color: props.selection_color,
            },
        );
    }
    draws
}

fn collect_focusables(m: &MountedNode, out: &mut Vec<NodeId>) {
    if m.tag == Tag::Button || m.tag == Tag::Input {
        out.push(m.node);
    }
    for c in &m.children {
        collect_focusables(c, out);
    }
}
