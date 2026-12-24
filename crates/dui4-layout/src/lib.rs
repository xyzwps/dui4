use taffy::style_helpers::length;
use taffy::TaffyTree;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct LayoutId(taffy::NodeId);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Display {
    #[default]
    Visible,
    None,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Direction {
    #[default]
    Row,
    RowReverse,
    Column,
    ColumnReverse,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Justify {
    #[default]
    Start,
    End,
    Center,
    SpaceBetween,
    SpaceAround,
    SpaceEvenly,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Align {
    Start,
    End,
    Center,
    #[default]
    Stretch,
}

#[derive(Clone, Copy, Debug, PartialEq, Default)]
pub enum Length {
    #[default]
    Auto,
    Px(f32),
    /// 0.0..=1.0, where 1.0 is 100%
    Percent(f32),
}

#[derive(Clone, Copy, Debug, PartialEq, Default)]
pub struct Edges {
    pub top: f32,
    pub right: f32,
    pub bottom: f32,
    pub left: f32,
}

impl Edges {
    pub const ZERO: Self = Self {
        top: 0.0,
        right: 0.0,
        bottom: 0.0,
        left: 0.0,
    };

    pub fn all(v: f32) -> Self {
        Self {
            top: v,
            right: v,
            bottom: v,
            left: v,
        }
    }

    pub fn xy(x: f32, y: f32) -> Self {
        Self {
            top: y,
            right: x,
            bottom: y,
            left: x,
        }
    }
}

/// Covers only a subset of flex styles.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct FlexStyle {
    pub display: Display,
    pub direction: Direction,
    pub justify: Justify,
    pub align_items: Align,
    pub gap: f32,
    pub padding: Edges,
    pub margin: Edges,
    pub width: Length,
    pub height: Length,
    pub min_width: Length,
    pub min_height: Length,
    pub flex_grow: f32,
    pub flex_shrink: f32,
    pub flex_basis: Length,
}

impl Default for FlexStyle {
    fn default() -> Self {
        Self {
            display: Display::Visible,
            direction: Direction::Row,
            justify: Justify::Start,
            align_items: Align::Stretch,
            gap: 0.0,
            padding: Edges::ZERO,
            margin: Edges::ZERO,
            width: Length::Auto,
            height: Length::Auto,
            min_width: Length::Auto,
            min_height: Length::Auto,
            flex_grow: 0.0,
            flex_shrink: 1.0,
            flex_basis: Length::Auto,
        }
    }
}

fn to_dimension(l: Length) -> taffy::Dimension {
    match l {
        Length::Auto => taffy::Dimension::auto(),
        Length::Px(v) => taffy::Dimension::length(v),
        Length::Percent(v) => taffy::Dimension::percent(v),
    }
}

fn to_lpa(l: Length) -> taffy::LengthPercentageAuto {
    match l {
        Length::Auto => taffy::LengthPercentageAuto::auto(),
        Length::Px(v) => taffy::LengthPercentageAuto::length(v),
        Length::Percent(v) => taffy::LengthPercentageAuto::percent(v),
    }
}

fn to_taffy(s: &FlexStyle) -> taffy::Style {
    taffy::Style {
        display: match s.display {
            Display::Visible => taffy::Display::Flex,
            Display::None => taffy::Display::None,
        },
        flex_direction: match s.direction {
            Direction::Row => taffy::FlexDirection::Row,
            Direction::RowReverse => taffy::FlexDirection::RowReverse,
            Direction::Column => taffy::FlexDirection::Column,
            Direction::ColumnReverse => taffy::FlexDirection::ColumnReverse,
        },
        justify_content: match s.justify {
            Justify::Start => taffy::JustifyContent::FLEX_START,
            Justify::End => taffy::JustifyContent::FLEX_END,
            Justify::Center => taffy::JustifyContent::CENTER,
            Justify::SpaceBetween => taffy::JustifyContent::SPACE_BETWEEN,
            Justify::SpaceAround => taffy::JustifyContent::SPACE_AROUND,
            Justify::SpaceEvenly => taffy::JustifyContent::SPACE_EVENLY,
        },
        align_items: match s.align_items {
            Align::Start => taffy::AlignItems::START,
            Align::End => taffy::AlignItems::FLEX_END,
            Align::Center => taffy::AlignItems::CENTER,
            Align::Stretch => taffy::AlignItems::STRETCH,
        },
        gap: taffy::Size {
            width: length(s.gap),
            height: length(s.gap),
        },
        padding: taffy::Rect {
            left: length(s.padding.left),
            right: length(s.padding.right),
            top: length(s.padding.top),
            bottom: length(s.padding.bottom),
        },
        margin: taffy::Rect {
            left: to_lpa(Length::Px(s.margin.left)),
            right: to_lpa(Length::Px(s.margin.right)),
            top: to_lpa(Length::Px(s.margin.top)),
            bottom: to_lpa(Length::Px(s.margin.bottom)),
        },
        size: taffy::Size {
            width: to_dimension(s.width),
            height: to_dimension(s.height),
        },
        min_size: taffy::Size {
            width: to_lpa(s.min_width),
            height: to_lpa(s.min_height),
        },
        flex_basis: to_dimension(s.flex_basis),
        flex_grow: s.flex_grow,
        flex_shrink: s.flex_shrink,
        ..Default::default()
    }
}

pub struct FlexEngine {
    taffy: TaffyTree<()>,
}

impl FlexEngine {
    pub fn new() -> Self {
        Self {
            taffy: TaffyTree::new(),
        }
    }

    pub fn create(&mut self, style: &FlexStyle) -> LayoutId {
        LayoutId(self.taffy.new_leaf(to_taffy(style)).expect("taffy new_leaf"))
    }

    pub fn remove(&mut self, id: LayoutId) {
        let _ = self.taffy.remove(id.0);
    }

    pub fn set_style(&mut self, id: LayoutId, style: &FlexStyle) {
        self.taffy
            .set_style(id.0, to_taffy(style))
            .expect("taffy set_style");
    }

    pub fn set_children(&mut self, id: LayoutId, children: &[LayoutId]) {
        let kids: Vec<taffy::NodeId> = children.iter().map(|c| c.0).collect();
        self.taffy
            .set_children(id.0, &kids)
            .expect("taffy set_children");
    }

    pub fn mark_dirty(&mut self, id: LayoutId) {
        self.taffy.mark_dirty(id.0).expect("taffy mark_dirty");
    }

    /// Compute layout. `measure` is only called for leaf nodes with unknown dimensions (text and image nodes).
    /// It receives (known width, known height, available width) and returns the leaf's intrinsic size.
    pub fn compute(
        &mut self,
        root: LayoutId,
        avail: [f32; 2],
        mut measure: impl FnMut(LayoutId, Option<f32>, Option<f32>, Option<f32>) -> [f32; 2],
    ) {
        let available = taffy::Size {
            width: taffy::AvailableSpace::Definite(avail[0]),
            height: taffy::AvailableSpace::Definite(avail[1]),
        };
        self.taffy
            .compute_layout_with_measure(root.0, available, |inputs, node, _ctx, _style| {
                let known_w = inputs.known_dimensions.width;
                let known_h = inputs.known_dimensions.height;
                let avail_w = match inputs.available_space.width {
                    taffy::AvailableSpace::Definite(v) => Some(v),
                    // Wrapping at zero width yields the longest unbreakable unit, which is the min-content width.
                    taffy::AvailableSpace::MinContent => Some(0.0),
                    taffy::AvailableSpace::MaxContent => None,
                };
                let m = measure(LayoutId(node), known_w, known_h, avail_w);
                let width = match (known_w, avail_w) {
                    (Some(k), Some(a)) if a < k && m[0] > 0.0 => m[0],
                    (Some(k), _) => k,
                    (None, _) => m[0],
                };
                taffy::LayoutOutput {
                    size: taffy::Size {
                        width,
                        height: known_h.unwrap_or(m[1]),
                    },
                    baselines: taffy::Baselines::NONE,
                    top_margin: taffy::CollapsibleMarginSet::ZERO,
                    bottom_margin: taffy::CollapsibleMarginSet::ZERO,
                    margins_can_collapse_through: false,
                    oof_candidates: taffy::OofCandidates::new(),
                    oof_positioning_area: None,
                }
            })
            .expect("taffy compute");
    }

    /// Position relative to the parent node.
    pub fn location(&self, id: LayoutId) -> [f32; 2] {
        let l = self.taffy.layout(id.0).expect("taffy layout");
        [l.location.x, l.location.y]
    }

    pub fn size(&self, id: LayoutId) -> [f32; 2] {
        let l = self.taffy.layout(id.0).expect("taffy layout");
        [l.size.width, l.size.height]
    }
}

impl Default for FlexEngine {
    fn default() -> Self {
        Self::new()
    }
}
