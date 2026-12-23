use nui_core::{NodeId, Style, Tree};
use nui_layout::{Align, Direction, Edges, FlexStyle, Justify, Length};
use nui_text::TextStyle;

#[derive(Clone, Debug)]
pub struct ViewProps {
    pub direction: Direction,
    pub justify: Justify,
    pub align_items: Align,
    pub gap: f32,
    pub padding: Edges,
    pub margin: Edges,
    pub background: Option<[f32; 4]>,
    pub grow: f32,
    pub width: Length,
    pub height: Length,
}

impl Default for ViewProps {
    fn default() -> Self {
        Self {
            direction: Direction::Row,
            justify: Justify::Start,
            align_items: Align::Stretch,
            gap: 0.0,
            padding: Edges::ZERO,
            margin: Edges::ZERO,
            background: None,
            grow: 0.0,
            width: Length::Auto,
            height: Length::Auto,
        }
    }
}

impl ViewProps {
    pub fn row() -> Self {
        Self::default()
    }

    pub fn column() -> Self {
        Self {
            direction: Direction::Column,
            ..Self::default()
        }
    }

    pub fn gap(mut self, v: f32) -> Self {
        self.gap = v;
        self
    }

    pub fn padding(mut self, v: Edges) -> Self {
        self.padding = v;
        self
    }

    pub fn margin(mut self, v: Edges) -> Self {
        self.margin = v;
        self
    }

    pub fn background(mut self, color: [f32; 4]) -> Self {
        self.background = Some(color);
        self
    }

    pub fn justify(mut self, v: Justify) -> Self {
        self.justify = v;
        self
    }

    pub fn align_items(mut self, v: Align) -> Self {
        self.align_items = v;
        self
    }

    pub fn grow(mut self, v: f32) -> Self {
        self.grow = v;
        self
    }

    pub fn width(mut self, v: Length) -> Self {
        self.width = v;
        self
    }

    pub fn height(mut self, v: Length) -> Self {
        self.height = v;
        self
    }
}

pub fn view(tree: &mut Tree, parent: Option<NodeId>, props: ViewProps) -> NodeId {
    let style = Style {
        layout: FlexStyle {
            direction: props.direction,
            justify: props.justify,
            align_items: props.align_items,
            gap: props.gap,
            padding: props.padding,
            margin: props.margin,
            width: props.width,
            height: props.height,
            flex_grow: props.grow,
            ..Default::default()
        },
        background: props.background,
    };
    let id = tree.create(style);
    if let Some(p) = parent {
        tree.append_child(p, id);
    }
    id
}

pub fn text(
    tree: &mut Tree,
    parent: Option<NodeId>,
    content: &str,
    size_px: f32,
    color: [u8; 4],
) -> NodeId {
    let style = Style::default();
    let text_style = TextStyle {
        size_px,
        line_height_px: (size_px * 1.4).ceil(),
        color,
        max_width: None,
    };
    let id = tree.create_text(style, content, text_style);
    if let Some(p) = parent {
        tree.append_child(p, id);
    }
    id
}

#[derive(Clone, Debug)]
pub struct ButtonProps {
    pub background: [f32; 4],
    pub color: [u8; 4],
    pub size_px: f32,
    pub padding: Edges,
    pub margin: Edges,
}

impl Default for ButtonProps {
    fn default() -> Self {
        Self {
            background: [0.25, 0.45, 0.9, 1.0],
            color: [245, 245, 250, 255],
            size_px: 16.0,
            padding: Edges::xy(16.0, 8.0),
            margin: Edges::ZERO,
        }
    }
}

/// 返回 (按钮节点, 文字节点)。
pub fn button(
    tree: &mut Tree,
    parent: Option<NodeId>,
    label: &str,
    props: &ButtonProps,
) -> (NodeId, NodeId) {
    let node = view(
        tree,
        parent,
        ViewProps::row()
            .justify(Justify::Center)
            .align_items(Align::Center)
            .padding(props.padding)
            .margin(props.margin)
            .background(props.background),
    );
    let label_node = text(tree, Some(node), label, props.size_px, props.color);
    (node, label_node)
}
