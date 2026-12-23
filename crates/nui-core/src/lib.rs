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

#[derive(Clone, Debug, Default)]
pub struct Style {
    pub layout: FlexStyle,
    pub background: Option<[f32; 4]>,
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

    pub fn node(&self, id: NodeId) -> &Node {
        self.nodes[id.0].as_ref().expect("node exists")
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

    pub fn set_text(&mut self, id: NodeId, text: &str) {
        let node = self.node_mut(id);
        if let Some(t) = &mut node.text {
            t.text.clear();
            t.text.push_str(text);
        }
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

    pub fn append_child(&mut self, parent: NodeId, child: NodeId) {
        let mut children = self.node(parent).children.clone();
        children.push(child);
        self.set_children(parent, &children);
    }

    /// 跑一遍布局，把绝对坐标写回每个节点的 layout。
    pub fn layout(&mut self, root: NodeId, avail: [f32; 2], tp: &mut TextPainter) {
        let mut measures: HashMap<LayoutId, [f32; 2]> = HashMap::new();
        for node in self.nodes.iter().flatten() {
            if let Some(t) = &node.text {
                // P1 文本不折行：按不限宽取固有尺寸
                let m = tp.measure(&t.text, &t.style, None);
                measures.insert(node.layout_id, m);
            }
        }

        let root_layout = self.node(root).layout_id;
        self.engine
            .compute(root_layout, avail, |lid, known_w, _avail_w| {
                match measures.get(&lid) {
                    Some(m) => [known_w.unwrap_or(m[0]), m[1]],
                    None => [0.0, 0.0],
                }
            });
        Self::fill_layout(&mut self.nodes, &self.engine, root, [0.0, 0.0]);
    }

    fn fill_layout(
        nodes: &mut [Option<Node>],
        engine: &FlexEngine,
        id: NodeId,
        origin: [f32; 2],
    ) {
        let (layout_id, children) = {
            let n = nodes[id.0].as_ref().expect("node exists");
            (n.layout_id, n.children.clone())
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
        for c in children {
            Self::fill_layout(nodes, engine, c, [x, y]);
        }
    }

    /// 返回从 root 到命中节点的链路；没命中返回空。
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

    /// capture（root → 父）→ target → bubble（父 → root）。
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

    /// 把树画成绘制指令。文本图片先确保生成，再统一借出。
    pub fn paint<'a>(&self, root: NodeId, frame: &mut Vec<PaintOp<'a>>, tp: &'a mut TextPainter) {
        self.ensure_text(root, &mut *tp);
        let tp: &'a TextPainter = tp;
        self.emit_ops(root, frame, tp);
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

    fn emit_ops<'a>(&self, id: NodeId, frame: &mut Vec<PaintOp<'a>>, tp: &'a TextPainter) {
        let node = self.node(id);
        if node.style.layout.display == Display::None {
            return;
        }
        if let Some(bg) = node.style.background {
            let l = node.layout;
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
            let key = TextKey::new(&t.text, &t.style, Some(node.layout.w));
            frame.push(PaintOp::Text {
                pos: [node.layout.x, node.layout.y],
                image: tp.image(&key),
            });
        }
        for &c in &node.children {
            self.emit_ops(c, frame, tp);
        }
    }
}

impl Default for Tree {
    fn default() -> Self {
        Self::new()
    }
}
