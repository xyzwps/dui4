use std::cell::Cell;
use std::collections::{HashMap, HashSet};
use std::rc::Rc;

use nui_core::{NodeId, TextPainter, Tree};
use nui_gfx::{PaintOp, Renderer};

use crate::element::{ButtonProps, Callback, Element, NodeRef, Placement};
use crate::focus::FocusManager;
use crate::reconcile::MountedNode;
use crate::signal::{clear_dirty_hook, install_dirty_hook};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Key {
    Tab,
    Enter,
    Space,
    Escape,
}

#[derive(Clone)]
pub(crate) struct OverlayMeta {
    pub anchor: Option<NodeRef>,
    pub placement: Placement,
    pub offset: f32,
    pub on_dismiss: Option<Callback>,
}

/// L3 运行时：组件树 → reconcile → 布局 → 命中/手势/焦点/滚动/浮层 → 绘制。
pub struct Runtime {
    pub(crate) tree: Tree,
    pub(crate) painter: TextPainter,
    pub(crate) build: Box<dyn Fn() -> Element>,
    pub(crate) dirty: Rc<Cell<bool>>,
    pub(crate) viewport: [f32; 2],
    pub(crate) scale: f32,
    pub(crate) root: Option<NodeId>,
    pub(crate) mounted: Option<MountedNode>,
    pub(crate) overlays: Vec<MountedNode>,
    pub(crate) buttons: HashMap<NodeId, ButtonProps>,
    pub(crate) scrolls: HashSet<NodeId>,
    pub(crate) overlay_meta: HashMap<NodeId, OverlayMeta>,
    pub(crate) focus: FocusManager,
    pub(crate) hovered: Option<NodeId>,
    pub(crate) pressed: Option<NodeId>,
    pub(crate) cursor: [f32; 2],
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
            viewport: [1.0, 1.0],
            scale: 1.0,
            root: None,
            mounted: None,
            overlays: Vec::new(),
            buttons: HashMap::new(),
            scrolls: HashSet::new(),
            overlay_meta: HashMap::new(),
            focus: FocusManager::default(),
            hovered: None,
            pressed: None,
            cursor: [0.0, 0.0],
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
        self.dirty.get()
    }

    fn mark_dirty(&self) {
        self.dirty.set(true);
    }

    fn sync(&mut self) {
        if self.dirty.get() {
            self.rebuild_and_layout();
            self.dirty.set(false);
        }
    }

    fn rebuild_and_layout(&mut self) {
        self.rebuild_tree();
        let mut order = Vec::new();
        if let Some(m) = &self.mounted {
            collect_buttons(m, &mut order);
        }
        for m in &self.overlays {
            collect_buttons(m, &mut order);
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
            cb.call();
        }
    }

    pub fn pointer_move(&mut self, pos: [f32; 2]) {
        self.cursor = pos;
        self.sync();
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
        let btn = path
            .iter()
            .rev()
            .copied()
            .find(|n| self.buttons.contains_key(n));
        if let Some(b) = btn {
            self.pressed = Some(b);
            self.hovered = Some(b);
            self.focus.focus(b);
            self.mark_dirty();
        } else {
            let mut changed = self.pressed.take().is_some();
            if self.overlays.is_empty() {
                changed |= self.focus.blur();
            }
            if changed {
                self.mark_dirty();
            }
        }
    }

    pub fn pointer_up(&mut self, pos: [f32; 2]) {
        self.cursor = pos;
        self.sync();
        let btn = self.hover_at(pos);
        let pressed = self.pressed.take();
        let mut changed = pressed.is_some();
        if let Some(p) = pressed {
            if btn == Some(p) {
                let cb = self.buttons.get(&p).and_then(|b| b.on_press.clone());
                if let Some(cb) = cb {
                    cb.call();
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

    pub fn key_down(&mut self, key: Key, shift: bool) {
        self.sync();
        match key {
            Key::Tab => {
                if self.focus.step(!shift) {
                    self.mark_dirty();
                }
            }
            Key::Enter | Key::Space => {
                let Some(f) = self.focus.focused() else {
                    return;
                };
                let cb = self.buttons.get(&f).and_then(|b| b.on_press.clone());
                if let Some(cb) = cb {
                    cb.call();
                }
            }
            Key::Escape => {
                if !self.overlays.is_empty() {
                    self.dismiss_top();
                }
            }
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
        let mut ops: Vec<PaintOp> = Vec::new();
        self.tree.paint_roots(&roots, &mut ops, &mut self.painter);
        renderer.render(&ops);
    }
}

impl Drop for Runtime {
    fn drop(&mut self) {
        clear_dirty_hook(&self.dirty);
    }
}

fn collect_buttons(m: &MountedNode, out: &mut Vec<NodeId>) {
    if m.tag == crate::reconcile::Tag::Button {
        out.push(m.node);
    }
    for c in &m.children {
        collect_buttons(c, out);
    }
}
