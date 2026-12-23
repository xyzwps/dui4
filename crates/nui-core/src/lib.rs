use std::collections::HashMap;

use nui_gfx::PaintOp;
use nui_layout::{Display, FlexEngine, FlexStyle, LayoutId};
use nui_text::TextStyle;

mod paint;
pub use paint::{TextKey, TextPainter};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct NodeId(pub usize);

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct LayoutBox {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Outline {
    pub width: f32,
    pub offset: f32,
    pub color: [f32; 4],
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Style {
    pub layout: FlexStyle,
    pub background: Option<[f32; 4]>,
    pub clip: bool,
    pub outline: Option<Outline>,
}

#[derive(Clone, Debug)]
pub struct TextContent {
    pub text: String,
    pub style: TextStyle,
}

#[derive(Clone, Debug)]
pub struct Node {
    pub style: Style,
    pub text: Option<TextContent>,
    pub children: Vec<NodeId>,
    pub layout: LayoutBox,
    pub(crate) layout_id: LayoutId,
    pub(crate) scrollable: bool,
    pub(crate) scroll_offset: [f32; 2],
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    Capture,
    Target,
    Bubble,
}

pub struct Tree {
    nodes: Vec<Option<Node>>,
    free: Vec<usize>,
    engine: FlexEngine,
}

impl Tree {
    pub fn new() -> Self {
        Self {
            nodes: Vec::new(),
            free: Vec::new(),
            engine: FlexEngine::new(),
        }
    }

    pub fn create(&mut self, style: Style) -> NodeId {
        let layout_id = self.engine.create(&style.layout);
        let node = Node {
            style,
            text: None,
            children: Vec::new(),
            layout: LayoutBox::default(),
            layout_id,
            scrollable: false,
            scroll_offset: [0.0, 0.0],
        };
        self.insert(node)
    }

    pub fn create_text(&mut self, style: Style, text: &str, text_style: TextStyle) -> NodeId {
        let id = self.create(style);
        self.node_mut(id).text = Some(TextContent {
            text: text.to_string(),
            style: text_style,
        });
        id
    }

    fn insert(&mut self, node: Node) -> NodeId {
        if let Some(i) = self.free.pop() {
            self.nodes[i] = Some(node);
            NodeId(i)
        } else {
            self.nodes.push(Some(node));
            NodeId(self.nodes.len() - 1)
        }
    }

    pub fn remove(&mut self, id: NodeId) {
        if let Some(node) = self.nodes[id.0].take() {
            self.engine.remove(node.layout_id);
            self.free.push(id.0);
        }
    }

    pub fn remove_subtree(&mut self, id: NodeId) {
        let children = self.node(id).children.clone();
        for c in children {
            self.remove_subtree(c);
        }
        self.remove(id);
    }

    pub fn node(&self, id: NodeId) -> &Node {
        self.nodes[id.0].as_ref().expect("node exists")
    }

    pub fn try_node(&self, id: NodeId) -> Option<&Node> {
        self.nodes.get(id.0).and_then(|n| n.as_ref())
    }

    fn node_mut(&mut self, id: NodeId) -> &mut Node {
        self.nodes[id.0].as_mut().expect("node exists")
    }

    pub fn update_style(&mut self, id: NodeId, style: Style) {
        self.engine.set_style(self.node(id).layout_id, &style.layout);
        self.node_mut(id).style = style;
    }

    pub fn set_background(&mut self, id: NodeId, color: Option<[f32; 4]>) {
        self.node_mut(id).style.background = color;
    }

    pub fn set_text_node(&mut self, id: NodeId, text: &str, style: TextStyle) {
        {
            let node = self.node_mut(id);
            match &mut node.text {
                Some(t) => {
                    if t.text != text {
                        t.text.clear();
                        t.text.push_str(text);
                    }
                    t.style = style;
                }
                None => {
                    node.text = Some(TextContent {
                        text: text.to_string(),
                        style,
                    })
                }
            }
        }
        let layout_id = self.node(id).layout_id;
        self.engine.mark_dirty(layout_id);
    }

    pub fn set_children(&mut self, id: NodeId, children: &[NodeId]) {
        {
            let node = self.node_mut(id);
            node.children = children.to_vec();
        }
        let layout_id = self.node(id).layout_id;
        let child_layouts: Vec<LayoutId> = children
            .iter()
            .map(|c| self.node(*c).layout_id)
            .collect();
        self.engine.set_children(layout_id, &child_layouts);
    }

    pub fn set_scrollable(&mut self, id: NodeId, scrollable: bool) {
        let node = self.node_mut(id);
        if node.scrollable != scrollable {
            node.scrollable = scrollable;
            if !scrollable {
                node.scroll_offset = [0.0, 0.0];
            }
        }
    }

    pub fn set_scroll_offset(&mut self, id: NodeId, offset: [f32; 2]) {
        self.node_mut(id).scroll_offset = offset;
    }

    pub fn scroll_offset(&self, id: NodeId) -> [f32; 2] {
        self.node(id).scroll_offset
    }

    /// How far scrollable node content overflows the viewport; used by wheel/scrollbar.
    pub fn scroll_max(&self, id: NodeId) -> [f32; 2] {
        let node = self.node(id);
        if !node.scrollable {
            return [0.0, 0.0];
        }
        let mut max = [0.0f32; 2];
        for c in &node.children {
            let l = self.node(*c).layout;
            max[0] = max[0].max(l.w - node.layout.w);
            max[1] = max[1].max(l.h - node.layout.h);
        }
        max
    }

    /// Run layout and write absolute coordinates back to the root and the whole subtree's layout.
    pub fn layout(&mut self, root: NodeId, avail: [f32; 2], tp: &mut TextPainter) {
        self.layout_at(root, avail, [0.0, 0.0], tp);
    }

    /// Layout with origin as the root's top-left corner; used when laying out an overlay separately.
    pub fn layout_at(
        &mut self,
        root: NodeId,
        avail: [f32; 2],
        origin: [f32; 2],
        tp: &mut TextPainter,
    ) {
        let mut texts: HashMap<LayoutId, (String, TextStyle)> = HashMap::new();
        self.collect_texts(root, &mut texts);

        let mut measures: HashMap<(LayoutId, Option<u32>), [f32; 2]> = HashMap::new();
        let root_layout = self.node(root).layout_id;
        self.engine
            .compute(root_layout, avail, |lid, known_w, _avail_w| {
                let Some((text, style)) = texts.get(&lid) else {
                    return [0.0, 0.0];
                };
                let key = (lid, known_w.map(f32::to_bits));
                if let Some(m) = measures.get(&key) {
                    return *m;
                }
                let wrap = known_w.map(|w| w.max(0.0)).or(style.max_width);
                let m = tp.measure(text, style, wrap);
                measures.insert(key, m);
                m
            });
        Self::fill_layout(&mut self.nodes, &self.engine, root, origin);
    }

    fn collect_texts(&self, id: NodeId, out: &mut HashMap<LayoutId, (String, TextStyle)>) {
        let node = self.node(id);
        if let Some(t) = &node.text {
            out.insert(node.layout_id, (t.text.clone(), t.style.clone()));
        }
        for &c in &node.children {
            self.collect_texts(c, out);
        }
    }

    fn fill_layout(
        nodes: &mut [Option<Node>],
        engine: &FlexEngine,
        id: NodeId,
        origin: [f32; 2],
    ) {
        let (layout_id, children, scrollable, offset) = {
            let n = nodes[id.0].as_ref().expect("node exists");
            (
                n.layout_id,
                n.children.clone(),
                n.scrollable,
                n.scroll_offset,
            )
        };
        let loc = engine.location(layout_id);
        let size = engine.size(layout_id);
        let x = origin[0] + loc[0];
        let y = origin[1] + loc[1];
        nodes[id.0].as_mut().expect("node exists").layout = LayoutBox {
            x,
            y,
            w: size[0],
            h: size[1],
        };
        let child_origin = if scrollable {
            [x - offset[0], y - offset[1]]
        } else {
            [x, y]
        };
        for c in children {
            Self::fill_layout(nodes, engine, c, child_origin);
        }
    }

    /// Translate the whole subtree (called after positioning an overlay).
    pub fn translate_subtree(&mut self, id: NodeId, dx: f32, dy: f32) {
        if dx == 0.0 && dy == 0.0 {
            return;
        }
        let children = {
            let n = self.node_mut(id);
            n.layout.x += dx;
            n.layout.y += dy;
            n.children.clone()
        };
        for c in children {
            self.translate_subtree(c, dx, dy);
        }
    }

    /// Return the path from root to the hit node; returns empty if nothing is hit.
    pub fn hit_test(&self, root: NodeId, pos: [f32; 2]) -> Vec<NodeId> {
        let mut path = Vec::new();
        if self.hit_rec(root, pos, &mut path) {
            path
        } else {
            Vec::new()
        }
    }

    fn hit_rec(&self, id: NodeId, pos: [f32; 2], path: &mut Vec<NodeId>) -> bool {
        let node = self.node(id);
        if node.style.layout.display == Display::None {
            return false;
        }
        let l = node.layout;
        if pos[0] < l.x || pos[1] < l.y || pos[0] >= l.x + l.w || pos[1] >= l.y + l.h {
            return false;
        }
        path.push(id);
        for &c in node.children.iter().rev() {
            if self.hit_rec(c, pos, path) {
                return true;
            }
        }
        true
    }

    /// capture (root → parent) → target → bubble (parent → root).
    pub fn dispatch(&self, path: &[NodeId], mut handler: impl FnMut(NodeId, Phase)) {
        let Some((&target, ancestors)) = path.split_last() else {
            return;
        };
        for &n in ancestors {
            handler(n, Phase::Capture);
        }
        handler(target, Phase::Target);
        for &n in ancestors.iter().rev() {
            handler(n, Phase::Bubble);
        }
    }

    /// Pre-generate all text images for multiple roots (main tree + overlays); afterwards `paint_roots` only borrows the painter immutably.
    pub fn prepare_texts(&self, roots: &[NodeId], tp: &mut TextPainter) {
        for &r in roots {
            self.ensure_text(r, tp);
        }
    }

    /// Paint multiple roots (main tree + overlays) in order into paint ops. `prepare_texts` must be called first.
    /// `decorate` is called after the node background and before its children, letting upper layers inject custom content (e.g. input fields).
    pub fn paint_roots<'a>(
        &self,
        roots: &[NodeId],
        frame: &mut Vec<PaintOp<'a>>,
        tp: &'a TextPainter,
        decorate: &mut dyn FnMut(NodeId, LayoutBox, &mut Vec<PaintOp<'a>>, &'a TextPainter),
    ) {
        for &r in roots {
            self.emit_ops(r, frame, tp, decorate);
        }
    }

    fn ensure_text(&self, id: NodeId, tp: &mut TextPainter) {
        let node = self.node(id);
        if node.style.layout.display == Display::None {
            return;
        }
        if let Some(t) = &node.text {
            tp.ensure(&t.text, &t.style, Some(node.layout.w));
        }
        for &c in &node.children {
            self.ensure_text(c, tp);
        }
    }

    fn emit_ops<'a>(
        &self,
        id: NodeId,
        frame: &mut Vec<PaintOp<'a>>,
        tp: &'a TextPainter,
        decorate: &mut dyn FnMut(NodeId, LayoutBox, &mut Vec<PaintOp<'a>>, &'a TextPainter),
    ) {
        let node = self.node(id);
        if node.style.layout.display == Display::None {
            return;
        }
        let l = node.layout;
        if let Some(bg) = node.style.background {
            if l.w > 0.0 && l.h > 0.0 {
                frame.push(PaintOp::Quad {
                    rect: nui_gfx::Rect {
                        x: l.x,
                        y: l.y,
                        w: l.w,
                        h: l.h,
                    },
                    color: bg,
                });
            }
        }
        if let Some(t) = &node.text {
            let key = TextKey::new(&t.text, &t.style, Some(l.w));
            frame.push(PaintOp::Text {
                pos: [l.x, l.y],
                image: tp.image(&key),
            });
        }
        if node.style.clip {
            frame.push(PaintOp::PushClip(nui_gfx::Rect {
                x: l.x,
                y: l.y,
                w: l.w,
                h: l.h,
            }));
        }
        decorate(id, l, frame, tp);
        for &c in &node.children {
            self.emit_ops(c, frame, tp, decorate);
        }
        if node.scrollable {
            self.emit_scrollbar(id, node, frame);
        }
        if node.style.clip {
            frame.push(PaintOp::PopClip);
        }
        if let Some(o) = node.style.outline {
            emit_outline(frame, l, o);
        }
    }

    fn emit_scrollbar<'a>(&self, id: NodeId, node: &Node, frame: &mut Vec<PaintOp<'a>>) {
        let max = self.scroll_max(id);
        let l = node.layout;
        if max[1] <= 0.0 || l.h <= 4.0 {
            return;
        }
        let pad = 2.0;
        let track_h = l.h - pad * 2.0;
        let thumb_h = (l.h * l.h / (l.h + max[1])).max(16.0).min(track_h);
        if thumb_h <= 0.0 {
            return;
        }
        let frac = (node.scroll_offset[1] / max[1]).clamp(0.0, 1.0);
        let thumb_y = l.y + pad + (track_h - thumb_h) * frac;
        frame.push(PaintOp::Quad {
            rect: nui_gfx::Rect {
                x: l.x + l.w - 8.0,
                y: thumb_y,
                w: 5.0,
                h: thumb_h,
            },
            color: [1.0, 1.0, 1.0, 0.30],
        });
    }
}

fn emit_outline<'a>(frame: &mut Vec<PaintOp<'a>>, l: LayoutBox, o: Outline) {
    let w = o.width;
    if w <= 0.0 {
        return;
    }
    let ix0 = l.x - o.offset;
    let iy0 = l.y - o.offset;
    let ix1 = l.x + l.w + o.offset;
    let iy1 = l.y + l.h + o.offset;
    let ox0 = ix0 - w;
    let oy0 = iy0 - w;
    let ox1 = ix1 + w;
    let mut push = |x: f32, y: f32, w: f32, h: f32| {
        if w > 0.0 && h > 0.0 {
            frame.push(PaintOp::Quad {
                rect: nui_gfx::Rect { x, y, w, h },
                color: o.color,
            });
        }
    };
    push(ox0, oy0, ox1 - ox0, w);
    push(ox0, iy1, ox1 - ox0, w);
    push(ox0, iy0, w, iy1 - iy0);
    push(ix1, iy0, w, iy1 - iy0);
}

impl Default for Tree {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn text_style_change_invalidates_layout() {
        let mut tree = Tree::new();
        let mut tp = TextPainter::new();
        let root = tree.create(Style::default());
        let style = |size: f32| TextStyle {
            size_px: size,
            line_height_px: (size * 1.4).ceil(),
            color: [255, 255, 255, 255],
            max_width: None,
        };
        let label = tree.create_text(Style::default(), "Hello 世界", style(16.0));
        tree.set_children(root, &[label]);
        tree.layout(root, [400.0, 200.0], &mut tp);
        let small = tree.node(label).layout;
        tree.set_text_node(label, "Hello 世界", style(32.0));
        tree.layout(root, [400.0, 200.0], &mut tp);
        let large = tree.node(label).layout;
        assert!(large.w > small.w, "small={small:?} large={large:?}");
        assert!(large.h > small.h, "small={small:?} large={large:?}");
    }
}
