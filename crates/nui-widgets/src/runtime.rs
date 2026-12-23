use std::cell::Cell;
use std::collections::{HashMap, HashSet};
use std::rc::Rc;

use nui_core::{NodeId, TextPainter, Tree};
use nui_gfx::{PaintOp, Renderer};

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
    Char(char),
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

/// L3 运行时：组件树 → reconcile → 布局 → 命中/手势/焦点/滚动/浮层/文本编辑 → 绘制。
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

    fn mark_dirty(&self) {
        self.dirty.set(true);
        self.needs_paint.set(true);
    }

    /// 外部（桥接宿主）改了 build 闭包背后的数据源后调用，下一帧重新 reconcile。
    pub fn invalidate(&mut self) {
        self.mark_dirty();
    }

    /// 立即执行挂起的 rebuild + layout（不等下一次渲染）。
    pub fn sync(&mut self) {
        if self.dirty.get() {
            self.rebuild_and_layout();
            self.dirty.set(false);
            self.needs_paint.set(true);
        }
    }

    /// 节点当前的布局矩形（物理像素）；节点不存在返回 None。
    pub fn layout_of(&mut self, node: NodeId) -> Option<nui_core::LayoutBox> {
        self.sync();
        self.tree.try_node(node).map(|n| n.layout)
    }

    /// 程序化聚焦某个可聚焦节点（按钮/输入框）。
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

    /// 若该节点正持有焦点则取消聚焦。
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

    /// 输入框光标区域（物理像素，窗口客户区坐标），给 IME 候选窗定位用。
    pub fn ime_area(&mut self) -> Option<[f32; 4]> {
        self.sync();
        self.ime_area
    }

    fn rebuild_and_layout(&mut self) {
        self.rebuild_tree();
        let mut order = Vec::new();
        if let Some(m) = &self.mounted {
            collect_focusables(m, &mut order);
        }
        for m in &self.overlays {
            collect_focusables(m, &mut order);
        }
        self.focus.set_order(order);
        self.layout();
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

    /// 布局后调整输入框横向滚动，并刷新 IME 光标矩形。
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
        // IME 组字中：按键先归输入法处理，不直接编辑或提交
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

    /// 键盘直接输入的可打印文本（非 IME 路径）。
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

    pub fn render(&mut self, renderer: &mut Renderer) {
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
        let Runtime {
            tree,
            painter,
            inputs,
            ..
        } = self;
        let draws = build_input_draws(painter, inputs, focused, scale);
        let mut ops: Vec<PaintOp> = Vec::new();
        tree.paint_roots(&roots, &mut ops, painter, &mut |id, l, frame, tp| {
            if let Some(draw) = draws.get(&id) {
                draw.emit(l, frame, tp);
            }
        });
        renderer.render(&ops);
        self.needs_paint.set(false);
    }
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
