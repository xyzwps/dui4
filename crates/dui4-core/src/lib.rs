use std::collections::HashMap;

use dui4_gfx::PaintOp;
use dui4_layout::{Direction, Display, FlexEngine, FlexStyle, Justify, LayoutId};
use dui4_text::TextStyle;

mod paint;
pub use paint::{TextKey, TextPainter};

mod image;
pub use image::ImageCache;
pub use dui4_gfx::{ImageData, ImageFit};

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

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Border {
    pub width: f32,
    pub color: [f32; 4],
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Style {
    pub layout: FlexStyle,
    pub background: Option<[f32; 4]>,
    pub clip: bool,
    pub outline: Option<Outline>,
    pub radius: f32,
    pub border: Option<Border>,
}

#[derive(Clone, Debug)]
pub struct TextContent {
    pub text: String,
    pub style: TextStyle,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ImageContent {
    pub src: String,
    pub fit: ImageFit,
    pub tint: Option<[f32; 4]>,
}

#[derive(Clone, Debug)]
pub struct Node {
    pub style: Style,
    pub text: Option<TextContent>,
    pub image: Option<ImageContent>,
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
    layout_scale: Option<f32>,
}

impl Tree {
    pub fn new() -> Self {
        Self {
            nodes: Vec::new(),
            free: Vec::new(),
            engine: FlexEngine::new(),
            layout_scale: None,
        }
    }

    pub fn create(&mut self, style: Style) -> NodeId {
        let layout_id = self.engine.create(&style.layout);
        let node = Node {
            style,
            text: None,
            image: None,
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

    pub fn create_image(
        &mut self,
        style: Style,
        src: &str,
        fit: ImageFit,
        tint: Option<[f32; 4]>,
    ) -> NodeId {
        let id = self.create(style);
        self.node_mut(id).image = Some(ImageContent {
            src: src.to_string(),
            fit,
            tint,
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

    pub fn set_image_node(&mut self, id: NodeId, src: &str, fit: ImageFit, tint: Option<[f32; 4]>) {
        {
            let node = self.node_mut(id);
            match &mut node.image {
                Some(img) => {
                    if img.src != src {
                        img.src.clear();
                        img.src.push_str(src);
                    }
                    img.fit = fit;
                    img.tint = tint;
                }
                None => {
                    node.image = Some(ImageContent {
                        src: src.to_string(),
                        fit,
                        tint,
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
        let pad = node.style.layout.padding;
        let mut max = [0.0f32; 2];
        for c in &node.children {
            let l = self.node(*c).layout;
            max[0] = max[0].max(l.w + pad.left + pad.right - node.layout.w);
            max[1] = max[1].max(l.h + pad.top + pad.bottom - node.layout.h);
        }
        max
    }

    /// Run layout and write absolute coordinates back to the root and the whole subtree's layout.
    pub fn layout(
        &mut self,
        root: NodeId,
        avail: [f32; 2],
        tp: &mut TextPainter,
        images: &mut ImageCache,
        scale: f32,
    ) {
        self.layout_at(root, avail, [0.0, 0.0], tp, images, scale);
    }

    /// Layout with origin as the root's top-left corner; used when laying out an overlay separately.
    /// `scale` converts logical intrinsic sizes (image pixels) into physical layout units.
    pub fn layout_at(
        &mut self,
        root: NodeId,
        avail: [f32; 2],
        origin: [f32; 2],
        tp: &mut TextPainter,
        images: &mut ImageCache,
        scale: f32,
    ) {
        let mut texts: HashMap<LayoutId, (String, TextStyle)> = HashMap::new();
        self.collect_texts(root, &mut texts);
        let mut image_srcs: HashMap<LayoutId, (String, Option<[f32; 4]>)> = HashMap::new();
        self.collect_images(root, &mut image_srcs);
        if self.layout_scale != Some(scale) {
            self.layout_scale = Some(scale);
            for lid in image_srcs.keys() {
                self.engine.mark_dirty(*lid);
            }
        }
        let mut image_sizes: HashMap<LayoutId, [f32; 2]> = HashMap::new();
        for (lid, (src, tint)) in &image_srcs {
            if let Some(data) = images.load(src, *tint) {
                image_sizes.insert(*lid, [data.width as f32 * scale, data.height as f32 * scale]);
            }
        }

        let mut measures: HashMap<(LayoutId, Option<u32>), [f32; 2]> = HashMap::new();
        let root_layout = self.node(root).layout_id;
        self.engine
            .compute(root_layout, avail, |lid, known_w, known_h, avail_w| {
                if let Some(&[iw, ih]) = image_sizes.get(&lid) {
                    let ratio = if ih > 0.0 { iw / ih } else { 0.0 };
                    return match (known_w, known_h) {
                        (Some(w), Some(h)) => [w, h],
                        (Some(w), None) => [w, if ratio > 0.0 { w / ratio } else { 0.0 }],
                        (None, Some(h)) => [h * ratio, h],
                        (None, None) => [iw, ih],
                    };
                }
                let Some((text, style)) = texts.get(&lid) else {
                    return [0.0, 0.0];
                };
                // A known width from flexing is the final content width and wins over the parent's available space.
                let width = known_w.or(avail_w);
                let wrap = if style.wrap {
                    match (width, style.max_width) {
                        (Some(a), Some(m)) => Some(a.min(m).max(0.0)),
                        (Some(a), None) => Some(a.max(0.0)),
                        (None, Some(m)) => Some(m.max(0.0)),
                        (None, None) => None,
                    }
                } else {
                    None
                };
                let key = (lid, wrap.map(f32::to_bits));
                if let Some(m) = measures.get(&key) {
                    return *m;
                }
                let m = tp.measure(text, style, wrap);
                measures.insert(key, m);
                m
            });
        Self::fill_layout(&mut self.nodes, &self.engine, root, origin, None);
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

    fn collect_images(&self, id: NodeId, out: &mut HashMap<LayoutId, (String, Option<[f32; 4]>)>) {
        let node = self.node(id);
        if let Some(img) = &node.image {
            out.insert(node.layout_id, (img.src.clone(), img.tint));
        }
        for &c in &node.children {
            self.collect_images(c, out);
        }
    }

    fn fill_layout(
        nodes: &mut [Option<Node>],
        engine: &FlexEngine,
        id: NodeId,
        origin: [f32; 2],
        parent: Option<NodeId>,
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
        let mut layout = LayoutBox {
            x: origin[0] + loc[0],
            y: origin[1] + loc[1],
            w: size[0],
            h: size[1],
        };
        let wrapped_text = nodes[id.0]
            .as_ref()
            .and_then(|n| n.text.as_ref())
            .is_some_and(|t| t.style.wrap);
        if wrapped_text {
            if let Some(pid) = parent {
                let p = nodes[pid.0].as_ref().expect("parent exists");
                if !p.scrollable
                    && p.children.len() == 1
                    && p.style.layout.direction == Direction::Row
                {
                    let pad = p.style.layout.padding;
                    let left = p.layout.x + pad.left;
                    let avail = (p.layout.w - pad.left - pad.right).max(0.0);
                    layout.x = match p.style.layout.justify {
                        Justify::Center => left + (avail - layout.w) / 2.0,
                        Justify::End => left + avail - layout.w,
                        _ => left,
                    };
                }
            }
        }
        let (x, y) = (layout.x, layout.y);
        nodes[id.0].as_mut().expect("node exists").layout = layout;
        let child_origin = if scrollable {
            [x - offset[0], y - offset[1]]
        } else {
            [x, y]
        };
        for c in children {
            Self::fill_layout(nodes, engine, c, child_origin, Some(id));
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

    /// Pre-load all image sources for multiple roots (main tree + overlays); afterwards `paint_roots` only borrows the cache immutably.
    pub fn prepare_images(&self, roots: &[NodeId], images: &mut ImageCache) {
        for &r in roots {
            self.ensure_image(r, images);
        }
    }

    /// Paint multiple roots (main tree + overlays) in order into paint ops. `prepare_texts` and `prepare_images` must be called first.
    /// `decorate` is called after the node background and before its children, letting upper layers inject custom content (e.g. input fields).
    pub fn paint_roots<'a>(
        &self,
        roots: &[NodeId],
        frame: &mut Vec<PaintOp<'a>>,
        tp: &'a TextPainter,
        images: &'a ImageCache,
        decorate: &mut dyn FnMut(NodeId, LayoutBox, &mut Vec<PaintOp<'a>>, &'a TextPainter),
    ) {
        for &r in roots {
            self.emit_ops(r, frame, tp, images, decorate);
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

    fn ensure_image(&self, id: NodeId, images: &mut ImageCache) {
        let node = self.node(id);
        if node.style.layout.display == Display::None {
            return;
        }
        if let Some(img) = &node.image {
            images.load(&img.src, img.tint);
        }
        for &c in &node.children {
            self.ensure_image(c, images);
        }
    }

    fn emit_ops<'a>(
        &self,
        id: NodeId,
        frame: &mut Vec<PaintOp<'a>>,
        tp: &'a TextPainter,
        images: &'a ImageCache,
        decorate: &mut dyn FnMut(NodeId, LayoutBox, &mut Vec<PaintOp<'a>>, &'a TextPainter),
    ) {
        let node = self.node(id);
        if node.style.layout.display == Display::None {
            return;
        }
        let l = node.layout;
        let bg = node.style.background;
        let border = node
            .style
            .border
            .filter(|b| b.width > 0.0 && b.color[3] > 0.0);
        if l.w > 0.0 && l.h > 0.0 && (bg.is_some() || border.is_some()) {
            let rect = dui4_gfx::Rect {
                x: l.x,
                y: l.y,
                w: l.w,
                h: l.h,
            };
            if node.style.radius > 0.0 || border.is_some() {
                frame.push(PaintOp::RoundedRect {
                    rect,
                    color: bg.unwrap_or([0.0; 4]),
                    radius: node.style.radius,
                    border: border.map(|b| (b.color, b.width)),
                });
            } else if let Some(bg) = bg {
                frame.push(PaintOp::Quad { rect, color: bg });
            }
        }
        if let Some(img) = &node.image {
            if l.w > 0.0 && l.h > 0.0 {
                if let Some(data) = images.get(&img.src, img.tint) {
                    frame.push(PaintOp::Image {
                        rect: dui4_gfx::Rect {
                            x: l.x,
                            y: l.y,
                            w: l.w,
                            h: l.h,
                        },
                        image: data,
                        fit: img.fit,
                    });
                }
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
            frame.push(PaintOp::PushClip(dui4_gfx::Rect {
                x: l.x,
                y: l.y,
                w: l.w,
                h: l.h,
            }));
        }
        decorate(id, l, frame, tp);
        for &c in &node.children {
            self.emit_ops(c, frame, tp, images, decorate);
        }
        if node.scrollable {
            self.emit_scrollbar(id, node, frame);
        }
        if node.style.clip {
            frame.push(PaintOp::PopClip);
        }
        if let Some(o) = node.style.outline {
            if node.style.radius > 0.0 {
                let grow = o.offset + o.width;
                frame.push(PaintOp::RoundedRect {
                    rect: dui4_gfx::Rect {
                        x: l.x - grow,
                        y: l.y - grow,
                        w: l.w + grow * 2.0,
                        h: l.h + grow * 2.0,
                    },
                    color: [0.0; 4],
                    radius: node.style.radius + grow,
                    border: Some((o.color, o.width)),
                });
            } else {
                emit_outline(frame, l, o);
            }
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
            rect: dui4_gfx::Rect {
                x: l.x + l.w - 8.0,
                y: thumb_y,
                w: 5.0,
                h: thumb_h,
            },
            color: [0.45, 0.45, 0.45, 0.5],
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
                rect: dui4_gfx::Rect { x, y, w, h },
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
    use dui4_layout::{Direction, Length};

    fn text_style(size: f32, wrap: bool) -> TextStyle {
        TextStyle {
            font_size: size,
            line_height: (size * 1.4).ceil(),
            color: [255, 255, 255, 255],
            max_width: None,
            wrap,
            font_weight: 400,
            font_family: None,
            font_style: dui4_text::FontStyle::Normal,
            letter_spacing: 0.0,
            text_decoration: dui4_text::TextDecoration::None,
        }
    }

    #[test]
    fn text_style_change_invalidates_layout() {
        let mut tree = Tree::new();
        let mut tp = TextPainter::new();
        let mut images = ImageCache::new();
        let root = tree.create(Style::default());
        let label = tree.create_text(Style::default(), "Hello 世界", text_style(16.0, true));
        tree.set_children(root, &[label]);
        tree.layout(root, [400.0, 200.0], &mut tp, &mut images, 1.0);
        let small = tree.node(label).layout;
        tree.set_text_node(label, "Hello 世界", text_style(32.0, true));
        tree.layout(root, [400.0, 200.0], &mut tp, &mut images, 1.0);
        let large = tree.node(label).layout;
        assert!(large.w > small.w, "small={small:?} large={large:?}");
        assert!(large.h > small.h, "small={small:?} large={large:?}");
    }

    #[test]
    fn text_key_tracks_font_fields() {
        let base = text_style(16.0, true);
        let key = TextKey::new("hello", &base, None);

        let mut weight = base.clone();
        weight.font_weight = 600;
        assert_ne!(TextKey::new("hello", &weight, None), key);

        let mut family = base.clone();
        family.font_family = Some("serif".into());
        assert_ne!(TextKey::new("hello", &family, None), key);

        let mut style = base.clone();
        style.font_style = dui4_text::FontStyle::Italic;
        assert_ne!(TextKey::new("hello", &style, None), key);

        let mut spacing = base.clone();
        spacing.letter_spacing = 1.5;
        assert_ne!(TextKey::new("hello", &spacing, None), key);

        let mut decoration = base.clone();
        decoration.text_decoration = dui4_text::TextDecoration::Underline;
        assert_ne!(TextKey::new("hello", &decoration, None), key);
    }

    #[test]
    fn scroll_max_includes_padding() {
        let mut tree = Tree::new();
        let mut tp = TextPainter::new();
        let mut images = ImageCache::new();
        let root = tree.create(Style::default());
        let viewport = tree.create(Style {
            layout: FlexStyle {
                direction: Direction::Column,
                width: Length::Px(200.0),
                height: Length::Px(100.0),
                padding: dui4_layout::Edges::all(10.0),
                ..Default::default()
            },
            ..Default::default()
        });
        tree.set_scrollable(viewport, true);
        let content = tree.create(Style {
            layout: FlexStyle {
                height: Length::Px(200.0),
                flex_shrink: 0.0,
                ..Default::default()
            },
            ..Default::default()
        });
        tree.set_children(viewport, &[content]);
        tree.set_children(root, &[viewport]);
        tree.layout(root, [200.0, 100.0], &mut tp, &mut images, 1.0);
        let max = tree.scroll_max(viewport);
        assert!((max[1] - 120.0).abs() < 0.01, "max={max:?}");
        assert!(max[0].abs() < 0.01, "max={max:?}");
    }

    #[test]
    fn wrapped_text_stays_inside_row_padding() {
        let mut tree = Tree::new();
        let mut tp = TextPainter::new();
        let mut images = ImageCache::new();
        let root = tree.create(Style {
            layout: FlexStyle {
                direction: Direction::Row,
                width: Length::Px(180.0),
                padding: dui4_layout::Edges::all(8.0),
                ..Default::default()
            },
            ..Default::default()
        });
        let content = "这是一段比较长的文本，默认会在窄容器里自动换行。";
        let label = tree.create_text(Style::default(), content, text_style(15.0, true));
        tree.set_children(root, &[label]);
        tree.layout(root, [900.0, 760.0], &mut tp, &mut images, 1.0);
        let child = tree.node(label).layout;
        assert!((child.x - 8.0).abs() < 0.01, "child={child:?}");
        assert!((child.w - 164.0).abs() < 0.01, "child={child:?}");
        assert!(child.h > 42.0, "child={child:?}");
        let ts = tree.node(label).text.as_ref().unwrap().style.clone();
        let key = tp.ensure(content, &ts, Some(child.w));
        let image = tp.image(&key);
        assert!(
            image.width as f32 <= child.w,
            "image={}x{} child={child:?}",
            image.width,
            image.height
        );
    }

    #[test]
    fn wrap_false_keeps_single_line_in_narrow_container() {
        let mut tree = Tree::new();
        let mut tp = TextPainter::new();
        let mut images = ImageCache::new();
        let root = tree.create(Style {
            layout: FlexStyle {
                direction: Direction::Column,
                width: Length::Px(100.0),
                ..Default::default()
            },
            ..Default::default()
        });
        let content = "Lorem ipsum dolor sit amet consectetur adipiscing elit";
        let label = tree.create_text(Style::default(), content, text_style(16.0, true));
        tree.set_children(root, &[label]);
        tree.layout(root, [400.0, 200.0], &mut tp, &mut images, 1.0);
        let wrapped = tree.node(label).layout;
        tree.set_text_node(label, content, text_style(16.0, false));
        tree.layout(root, [400.0, 200.0], &mut tp, &mut images, 1.0);
        let nowrap = tree.node(label).layout;
        assert!(wrapped.h > nowrap.h, "wrapped={wrapped:?} nowrap={nowrap:?}");
    }

    #[test]
    fn image_intrinsic_and_aspect_sizing() {
        let path = std::env::temp_dir().join(format!(
            "dui4-core-image-test-{}.png",
            std::process::id()
        ));
        let mut pixels = ::image::RgbaImage::new(40, 20);
        for px in pixels.pixels_mut() {
            *px = ::image::Rgba([255, 0, 0, 255]);
        }
        pixels.save(&path).unwrap();
        let src = path.to_string_lossy().to_string();

        let mut tree = Tree::new();
        let mut tp = TextPainter::new();
        let mut images = ImageCache::new();
        let root = tree.create(Style {
            layout: FlexStyle {
                direction: Direction::Column,
                align_items: dui4_layout::Align::Start,
                ..Default::default()
            },
            ..Default::default()
        });
        let auto = tree.create_image(Style::default(), &src, ImageFit::Contain, None);
        let fixed_w = tree.create_image(
            Style {
                layout: FlexStyle {
                    width: Length::Px(80.0),
                    ..Default::default()
                },
                ..Default::default()
            },
            &src,
            ImageFit::Cover,
            None,
        );
        let fixed_h = tree.create_image(
            Style {
                layout: FlexStyle {
                    height: Length::Px(10.0),
                    ..Default::default()
                },
                ..Default::default()
            },
            &src,
            ImageFit::Fill,
            None,
        );
        let missing = tree.create_image(
            Style::default(),
            &format!("{src}.missing"),
            ImageFit::Contain,
            None,
        );
        tree.set_children(root, &[auto, fixed_w, fixed_h, missing]);
        tree.layout(root, [400.0, 300.0], &mut tp, &mut images, 1.0);

        let l0 = tree.node(auto).layout;
        assert_eq!((l0.w, l0.h), (40.0, 20.0), "auto={l0:?}");
        let l1 = tree.node(fixed_w).layout;
        assert_eq!((l1.w, l1.h), (80.0, 40.0), "fixed_w={l1:?}");
        let l2 = tree.node(fixed_h).layout;
        assert_eq!((l2.w, l2.h), (20.0, 10.0), "fixed_h={l2:?}");
        let l3 = tree.node(missing).layout;
        assert_eq!((l3.w, l3.h), (0.0, 0.0), "missing={l3:?}");

        // Intrinsic pixels are logical units, so they follow the display scale; explicit styles are already physical
        tree.layout(root, [400.0, 300.0], &mut tp, &mut images, 2.0);
        let scaled = tree.node(auto).layout;
        assert_eq!((scaled.w, scaled.h), (80.0, 40.0), "scaled={scaled:?}");
        let scaled_w = tree.node(fixed_w).layout;
        assert_eq!((scaled_w.w, scaled_w.h), (80.0, 40.0), "scaled_w={scaled_w:?}");
        tree.layout(root, [400.0, 300.0], &mut tp, &mut images, 1.0);

        tree.prepare_images(&[root], &mut images);
        let mut ops = Vec::new();
        tree.paint_roots(&[root], &mut ops, &tp, &images, &mut |_, _, _, _| {});
        let painted: Vec<_> = ops
            .iter()
            .filter_map(|op| match op {
                PaintOp::Image {
                    rect,
                    image,
                    fit,
                } => Some((rect.w, rect.h, image.width, image.height, *fit)),
                _ => None,
            })
            .collect();
        assert_eq!(
            painted,
            vec![
                (40.0, 20.0, 40, 20, ImageFit::Contain),
                (80.0, 40.0, 40, 20, ImageFit::Cover),
                (20.0, 10.0, 40, 20, ImageFit::Fill),
            ]
        );
        let _ = std::fs::remove_file(&path);
    }
}
