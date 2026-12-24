use std::cell::RefCell;
use std::rc::Rc;

use dui4_core::{Border, ImageFit, NodeId, Outline, Style};
use dui4_layout::{Align, Direction, Edges, FlexStyle, Justify, Length};
use dui4_text::{FontStyle, TextDecoration, TextStyle};

use crate::theme::{color_to_u8, Theme};

const FOCUS_RING: [f32; 4] = [0.50, 0.70, 1.0, 1.0];

/// Roles tagged on nodes so the platform layer can resolve native window hit testing (drag area, caption buttons).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WindowRole {
    Drag,
    Minimize,
    Maximize,
    Close,
}

pub struct Callback<T = ()>(Rc<dyn Fn(T)>);impl<T> Clone for Callback<T> {
    fn clone(&self) -> Self {
        Self(Rc::clone(&self.0))
    }
}

impl<T> Callback<T> {
    pub fn new(f: impl Fn(T) + 'static) -> Self {
        Self(Rc::new(f))
    }

    pub fn call(&self, arg: T) {
        (self.0)(arg);
    }
}

/// The only escape hatch in the declarative tree: obtain a node's NodeId in the node tree (used for overlay anchors).
#[derive(Clone, Default)]
pub struct NodeRef(Rc<RefCell<Option<NodeId>>>);

impl NodeRef {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn get(&self) -> Option<NodeId> {
        *self.0.borrow()
    }

    pub(crate) fn set(&self, id: Option<NodeId>) {
        *self.0.borrow_mut() = id;
    }

    pub(crate) fn ptr_eq(&self, other: &NodeRef) -> bool {
        Rc::ptr_eq(&self.0, &other.0)
    }
}

#[derive(Clone)]
pub struct Element {
    pub(crate) key: Option<String>,
    pub(crate) node_ref: Option<NodeRef>,
    pub(crate) kind: ElementKind,
}

#[derive(Clone)]
pub(crate) enum ElementKind {
    View {
        props: ViewProps,
        children: Vec<Element>,
    },
    Text(TextProps),
    Image(ImageProps),
    Input(InputProps),
    Button {
        props: ButtonProps,
        child: Box<Element>,
    },
    Scroll {
        props: ScrollProps,
        children: Vec<Element>,
    },
    Overlay {
        props: OverlayProps,
        children: Vec<Element>,
    },
}

impl Element {
    pub fn key(mut self, key: impl Into<String>) -> Self {
        self.key = Some(key.into());
        self
    }

    pub fn attach(mut self, handle: &NodeRef) -> Self {
        self.node_ref = Some(handle.clone());
        self
    }

    pub fn wrap(mut self, wrap: bool) -> Self {
        if let ElementKind::Text(props) = &mut self.kind {
            props.wrap = Some(wrap);
        }
        self
    }

    pub fn font_weight(mut self, weight: u16) -> Self {
        if let ElementKind::Text(props) = &mut self.kind {
            props.font_weight = weight;
        }
        self
    }

    pub fn font_family(mut self, family: impl Into<String>) -> Self {
        if let ElementKind::Text(props) = &mut self.kind {
            props.font_family = Some(family.into());
        }
        self
    }

    pub fn font_style(mut self, style: FontStyle) -> Self {
        if let ElementKind::Text(props) = &mut self.kind {
            props.font_style = style;
        }
        self
    }

    pub fn letter_spacing(mut self, px: f32) -> Self {
        if let ElementKind::Text(props) = &mut self.kind {
            props.letter_spacing = px;
        }
        self
    }

    pub fn text_decoration(mut self, decoration: TextDecoration) -> Self {
        if let ElementKind::Text(props) = &mut self.kind {
            props.text_decoration = decoration;
        }
        self
    }

    pub fn line_height(mut self, px: f32) -> Self {
        if let ElementKind::Text(props) = &mut self.kind {
            props.line_height = px;
        }
        self
    }
}

pub fn view(props: ViewProps, children: Vec<Element>) -> Element {
    Element {
        key: None,
        node_ref: None,
        kind: ElementKind::View { props, children },
    }
}

pub fn text(content: impl Into<String>, font_size: f32, color: [u8; 4]) -> Element {
    Element {
        key: None,
        node_ref: None,
        kind: ElementKind::Text(TextProps {
            content: content.into(),
            font_size,
            color,
            wrap: None,
            font_weight: 400,
            font_family: None,
            font_style: FontStyle::Normal,
            letter_spacing: 0.0,
            text_decoration: TextDecoration::None,
            line_height: 0.0,
        }),
    }
}

pub fn input(props: InputProps) -> Element {
    Element {
        key: None,
        node_ref: None,
        kind: ElementKind::Input(props),
    }
}

pub fn image(props: ImageProps) -> Element {
    Element {
        key: None,
        node_ref: None,
        kind: ElementKind::Image(props),
    }
}

pub fn button(props: ButtonProps, child: Element) -> Element {
    Element {
        key: None,
        node_ref: None,
        kind: ElementKind::Button {
            props,
            child: Box::new(child),
        },
    }
}

pub fn scroll(props: ScrollProps, children: Vec<Element>) -> Element {
    Element {
        key: None,
        node_ref: None,
        kind: ElementKind::Scroll { props, children },
    }
}

pub fn overlay(props: OverlayProps, children: Vec<Element>) -> Element {
    Element {
        key: None,
        node_ref: None,
        kind: ElementKind::Overlay { props, children },
    }
}

// ---------- View ----------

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
    pub radius: f32,
    pub border: Option<Border>,
    pub window_role: Option<WindowRole>,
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
            radius: 0.0,
            border: None,
            window_role: None,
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

    pub fn radius(mut self, v: f32) -> Self {
        self.radius = v;
        self
    }

    pub fn border(mut self, width: f32, color: [f32; 4]) -> Self {
        self.border = Some(Border { width, color });
        self
    }

    pub fn window_role(mut self, role: WindowRole) -> Self {
        self.window_role = Some(role);
        self
    }
}

fn edges(e: Edges, s: f32) -> Edges {
    Edges {
        top: e.top * s,
        right: e.right * s,
        bottom: e.bottom * s,
        left: e.left * s,
    }
}

fn len(l: Length, s: f32) -> Length {
    match l {
        Length::Px(v) => Length::Px(v * s),
        other => other,
    }
}

fn border(b: Option<Border>, s: f32) -> Option<Border> {
    b.map(|b| Border {
        width: b.width * s,
        color: b.color,
    })
}

pub(crate) fn view_style(props: &ViewProps, s: f32) -> Style {
    Style {
        layout: FlexStyle {
            direction: props.direction,
            justify: props.justify,
            align_items: props.align_items,
            gap: props.gap * s,
            padding: edges(props.padding, s),
            margin: edges(props.margin, s),
            width: len(props.width, s),
            height: len(props.height, s),
            flex_grow: props.grow,
            ..Default::default()
        },
        background: props.background,
        clip: false,
        outline: None,
        radius: props.radius * s,
        border: border(props.border, s),
    }
}

// ---------- Text ----------

#[derive(Clone, Debug)]
pub struct TextProps {
    pub content: String,
    pub font_size: f32,
    pub color: [u8; 4],
    pub wrap: Option<bool>,
    pub font_weight: u16,
    pub font_family: Option<String>,
    pub font_style: FontStyle,
    pub letter_spacing: f32,
    pub text_decoration: TextDecoration,
    pub line_height: f32,
}

impl TextProps {
    pub(crate) fn text_style(&self, s: f32, inherited_wrap: bool) -> TextStyle {
        let size = self.font_size * s;
        let line_height = if self.line_height > 0.0 {
            self.line_height * s
        } else {
            (size * 1.4).ceil()
        };
        TextStyle {
            font_size: size,
            line_height,
            color: self.color,
            max_width: None,
            wrap: self.wrap.unwrap_or(inherited_wrap),
            font_weight: self.font_weight,
            font_family: self.font_family.clone(),
            font_style: self.font_style,
            letter_spacing: self.letter_spacing * s,
            text_decoration: self.text_decoration,
        }
    }
}

// ---------- Image ----------

#[derive(Clone, Debug, PartialEq)]
pub struct ImageProps {
    pub src: String,
    pub width: Length,
    pub height: Length,
    pub fit: ImageFit,
}

impl Default for ImageProps {
    fn default() -> Self {
        Self {
            src: String::new(),
            width: Length::Auto,
            height: Length::Auto,
            fit: ImageFit::Contain,
        }
    }
}

impl ImageProps {
    pub fn src(mut self, v: impl Into<String>) -> Self {
        self.src = v.into();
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

    pub fn fit(mut self, v: ImageFit) -> Self {
        self.fit = v;
        self
    }
}

pub(crate) fn image_style(props: &ImageProps, s: f32) -> Style {
    Style {
        layout: FlexStyle {
            width: len(props.width, s),
            height: len(props.height, s),
            ..Default::default()
        },
        background: None,
        clip: false,
        outline: None,
        ..Default::default()
    }
}

// ---------- Button ----------

#[derive(Clone)]
pub struct ButtonProps {
    pub background: [f32; 4],
    pub hover_background: [f32; 4],
    pub active_background: [f32; 4],
    pub focus_background: Option<[f32; 4]>,
    pub color: [u8; 4],
    pub font_size: f32,
    pub padding: Edges,
    pub margin: Edges,
    pub width: Length,
    pub height: Length,
    pub grow: f32,
    pub justify: Justify,
    pub radius: f32,
    pub border: Option<Border>,
    pub hover_border: Option<[f32; 4]>,
    pub active_border: Option<[f32; 4]>,
    pub focus_border: Option<[f32; 4]>,
    pub ring_width: f32,
    pub ring_offset: f32,
    pub ring_color: Option<[f32; 4]>,
    pub ring_hover: Option<[f32; 4]>,
    pub ring_active: Option<[f32; 4]>,
    pub ring_focus: Option<[f32; 4]>,
    pub on_press: Option<Callback>,
    pub on_hover: Option<Callback<bool>>,
    pub on_focus: Option<Callback<bool>>,
    pub window_role: Option<WindowRole>,
}

fn hover_of(c: [f32; 4]) -> [f32; 4] {
    [
        (c[0] * 1.15 + 0.03).min(1.0),
        (c[1] * 1.15 + 0.03).min(1.0),
        (c[2] * 1.15 + 0.03).min(1.0),
        c[3],
    ]
}

fn active_of(c: [f32; 4]) -> [f32; 4] {
    [c[0] * 0.75, c[1] * 0.75, c[2] * 0.75, c[3]]
}

impl Default for ButtonProps {
    fn default() -> Self {
        Self::themed(&Theme::dark())
    }
}

impl ButtonProps {
    pub fn themed(theme: &Theme) -> Self {
        Self {
            background: theme.colors.primary,
            hover_background: hover_of(theme.colors.primary),
            active_background: active_of(theme.colors.primary),
            focus_background: None,
            color: color_to_u8(theme.colors.primary_text),
            font_size: theme.font.button,
            padding: Edges::xy(theme.space.lg, theme.space.sm),
            margin: Edges::ZERO,
            width: Length::Auto,
            height: Length::Auto,
            grow: 0.0,
            justify: Justify::Center,
            radius: 0.0,
            border: None,
            hover_border: None,
            active_border: None,
            focus_border: None,
            ring_width: 2.0,
            ring_offset: 2.0,
            ring_color: None,
            ring_hover: None,
            ring_active: None,
            ring_focus: None,
            on_press: None,
            on_hover: None,
            on_focus: None,
            window_role: None,
        }
    }

    pub fn background(mut self, c: [f32; 4]) -> Self {
        self.background = c;
        self.hover_background = hover_of(c);
        self.active_background = active_of(c);
        self
    }

    pub fn hover_background(mut self, c: [f32; 4]) -> Self {
        self.hover_background = c;
        self
    }

    pub fn active_background(mut self, c: [f32; 4]) -> Self {
        self.active_background = c;
        self
    }

    pub fn radius(mut self, v: f32) -> Self {
        self.radius = v;
        self
    }

    pub fn border(mut self, width: f32, color: [f32; 4]) -> Self {
        self.border = Some(Border { width, color });
        self
    }

    pub fn hover_border(mut self, color: [f32; 4]) -> Self {
        self.hover_border = Some(color);
        self
    }

    pub fn active_border(mut self, color: [f32; 4]) -> Self {
        self.active_border = Some(color);
        self
    }

    pub fn focus_background(mut self, c: [f32; 4]) -> Self {
        self.focus_background = Some(c);
        self
    }

    pub fn focus_border(mut self, color: [f32; 4]) -> Self {
        self.focus_border = Some(color);
        self
    }

    pub fn ring(mut self, width: f32, offset: f32) -> Self {
        self.ring_width = width;
        self.ring_offset = offset;
        self
    }

    pub fn ring_color(mut self, c: [f32; 4]) -> Self {
        self.ring_color = Some(c);
        self
    }

    pub fn hover_ring(mut self, c: [f32; 4]) -> Self {
        self.ring_hover = Some(c);
        self
    }

    pub fn active_ring(mut self, c: [f32; 4]) -> Self {
        self.ring_active = Some(c);
        self
    }

    pub fn focus_ring(mut self, c: [f32; 4]) -> Self {
        self.ring_focus = Some(c);
        self
    }

    pub fn on_hover(mut self, f: impl Fn(bool) + 'static) -> Self {
        self.on_hover = Some(Callback::new(f));
        self
    }

    pub fn on_focus(mut self, f: impl Fn(bool) + 'static) -> Self {
        self.on_focus = Some(Callback::new(f));
        self
    }

    pub fn height(mut self, v: Length) -> Self {
        self.height = v;
        self
    }

    pub fn grow(mut self, v: f32) -> Self {
        self.grow = v;
        self
    }

    pub fn color(mut self, c: [u8; 4]) -> Self {
        self.color = c;
        self
    }

    pub fn font_size(mut self, v: f32) -> Self {
        self.font_size = v;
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

    pub fn width(mut self, v: Length) -> Self {
        self.width = v;
        self
    }

    pub fn justify(mut self, v: Justify) -> Self {
        self.justify = v;
        self
    }

    pub fn on_press(mut self, f: impl Fn() + 'static) -> Self {
        self.on_press = Some(Callback::new(move |_: ()| f()));
        self
    }

    pub fn window_role(mut self, role: WindowRole) -> Self {
        self.window_role = Some(role);
        self
    }
}

/// Resolve the focus-ring outline: state colors win in active > hover > focus order,
/// then the normal ring color, then the built-in FOCUS_RING fallback; zero width means no ring.
fn ring_outline(
    width: f32,
    offset: f32,
    color: Option<[f32; 4]>,
    hover: Option<[f32; 4]>,
    active: Option<[f32; 4]>,
    focus: Option<[f32; 4]>,
    hovered: bool,
    pressed: bool,
    focused: bool,
    s: f32,
) -> Option<Outline> {
    (width > 0.0).then(|| {
        let color = active
            .filter(|_| pressed && hovered)
            .or_else(|| hover.filter(|_| hovered))
            .or_else(|| focus.filter(|_| focused))
            .or(color)
            .unwrap_or(FOCUS_RING);
        Outline {
            width: width * s,
            offset: offset * s,
            color,
        }
    })
}

pub(crate) fn button_style(
    props: &ButtonProps,
    hovered: bool,
    pressed: bool,
    focused: bool,
    ring: bool,
    s: f32,
) -> Style {
    let bg = if pressed && hovered {
        props.active_background
    } else if hovered {
        props.hover_background
    } else if focused {
        props.focus_background.unwrap_or(props.background)
    } else {
        props.background
    };
    let border = props.border.map(|b| Border {
        width: b.width * s,
        color: if pressed && hovered {
            props.active_border.unwrap_or(b.color)
        } else if hovered {
            props.hover_border.unwrap_or(b.color)
        } else if focused {
            props.focus_border.unwrap_or(b.color)
        } else {
            b.color
        },
    });
    Style {
        layout: FlexStyle {
            direction: Direction::Row,
            justify: props.justify,
            align_items: Align::Center,
            padding: edges(props.padding, s),
            margin: edges(props.margin, s),
            width: len(props.width, s),
            height: len(props.height, s),
            flex_grow: props.grow,
            ..Default::default()
        },
        background: Some(bg),
        clip: true,
        outline: ring
            .then(|| {
                ring_outline(
                    props.ring_width,
                    props.ring_offset,
                    props.ring_color,
                    props.ring_hover,
                    props.ring_active,
                    props.ring_focus,
                    hovered,
                    pressed,
                    focused,
                    s,
                )
            })
            .flatten(),
        radius: props.radius * s,
        border,
    }
}

// ---------- Input ----------

#[derive(Clone)]
pub struct InputProps {
    pub value: String,
    pub placeholder: String,
    pub font_size: f32,
    pub color: [u8; 4],
    pub placeholder_color: [u8; 4],
    pub background: [f32; 4],
    pub hover_background: Option<[f32; 4]>,
    pub focus_background: Option<[f32; 4]>,
    pub caret_color: [f32; 4],
    pub selection_color: [f32; 4],
    pub padding: Edges,
    pub margin: Edges,
    pub width: Length,
    pub height: Length,
    pub grow: f32,
    pub wrap: bool,
    pub radius: f32,
    pub border: Option<Border>,
    pub hover_border: Option<[f32; 4]>,
    pub focus_border: Option<[f32; 4]>,
    pub ring_width: f32,
    pub ring_offset: f32,
    pub ring_color: Option<[f32; 4]>,
    pub ring_hover: Option<[f32; 4]>,
    pub ring_focus: Option<[f32; 4]>,
    pub font_weight: u16,
    pub font_family: Option<String>,
    pub font_style: FontStyle,
    pub letter_spacing: f32,
    pub text_decoration: TextDecoration,
    pub on_change: Option<Callback<String>>,
    pub on_submit: Option<Callback<String>>,
    pub on_hover: Option<Callback<bool>>,
    pub on_focus: Option<Callback<bool>>,
}

impl Default for InputProps {
    fn default() -> Self {
        Self::themed(&Theme::dark())
    }
}

impl InputProps {
    pub fn themed(theme: &Theme) -> Self {
        Self {
            value: String::new(),
            placeholder: String::new(),
            font_size: theme.font.input,
            color: color_to_u8(theme.colors.text),
            placeholder_color: color_to_u8(theme.colors.placeholder),
            background: theme.colors.input_background,
            hover_background: None,
            focus_background: None,
            caret_color: theme.colors.caret,
            selection_color: theme.colors.selection,
            padding: Edges::xy(theme.space.md, theme.space.sm),
            margin: Edges::ZERO,
            width: Length::Auto,
            height: Length::Px(38.0),
            grow: 0.0,
            wrap: false,
            radius: 0.0,
            border: None,
            hover_border: None,
            focus_border: None,
            ring_width: 2.0,
            ring_offset: 2.0,
            ring_color: None,
            ring_hover: None,
            ring_focus: None,
            font_weight: 400,
            font_family: None,
            font_style: FontStyle::Normal,
            letter_spacing: 0.0,
            text_decoration: TextDecoration::None,
            on_change: None,
            on_submit: None,
            on_hover: None,
            on_focus: None,
        }
    }
    pub fn value(mut self, v: impl Into<String>) -> Self {
        self.value = v.into();
        self
    }

    pub fn placeholder(mut self, v: impl Into<String>) -> Self {
        self.placeholder = v.into();
        self
    }

    pub fn font_size(mut self, v: f32) -> Self {
        self.font_size = v;
        self
    }

    pub fn font_weight(mut self, v: u16) -> Self {
        self.font_weight = v;
        self
    }

    pub fn font_family(mut self, v: impl Into<String>) -> Self {
        self.font_family = Some(v.into());
        self
    }

    pub fn font_style(mut self, v: FontStyle) -> Self {
        self.font_style = v;
        self
    }

    pub fn letter_spacing(mut self, v: f32) -> Self {
        self.letter_spacing = v;
        self
    }

    pub fn text_decoration(mut self, v: TextDecoration) -> Self {
        self.text_decoration = v;
        self
    }

    pub fn color(mut self, c: [u8; 4]) -> Self {
        self.color = c;
        self
    }

    pub fn background(mut self, c: [f32; 4]) -> Self {
        self.background = c;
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

    pub fn width(mut self, v: Length) -> Self {
        self.width = v;
        self
    }

    pub fn height(mut self, v: Length) -> Self {
        self.height = v;
        self
    }

    pub fn grow(mut self, v: f32) -> Self {
        self.grow = v;
        self
    }

    pub fn wrap(mut self, v: bool) -> Self {
        self.wrap = v;
        self
    }

    pub fn radius(mut self, v: f32) -> Self {
        self.radius = v;
        self
    }

    pub fn border(mut self, width: f32, color: [f32; 4]) -> Self {
        self.border = Some(Border { width, color });
        self
    }

    pub fn hover_background(mut self, c: [f32; 4]) -> Self {
        self.hover_background = Some(c);
        self
    }

    pub fn focus_background(mut self, c: [f32; 4]) -> Self {
        self.focus_background = Some(c);
        self
    }

    pub fn hover_border(mut self, color: [f32; 4]) -> Self {
        self.hover_border = Some(color);
        self
    }

    pub fn focus_border(mut self, color: [f32; 4]) -> Self {
        self.focus_border = Some(color);
        self
    }

    pub fn ring(mut self, width: f32, offset: f32) -> Self {
        self.ring_width = width;
        self.ring_offset = offset;
        self
    }

    pub fn ring_color(mut self, c: [f32; 4]) -> Self {
        self.ring_color = Some(c);
        self
    }

    pub fn hover_ring(mut self, c: [f32; 4]) -> Self {
        self.ring_hover = Some(c);
        self
    }

    pub fn focus_ring(mut self, c: [f32; 4]) -> Self {
        self.ring_focus = Some(c);
        self
    }

    pub fn on_hover(mut self, f: impl Fn(bool) + 'static) -> Self {
        self.on_hover = Some(Callback::new(f));
        self
    }

    pub fn on_focus(mut self, f: impl Fn(bool) + 'static) -> Self {
        self.on_focus = Some(Callback::new(f));
        self
    }

    pub fn on_change(mut self, f: impl Fn(String) + 'static) -> Self {
        self.on_change = Some(Callback::new(f));
        self
    }

    pub fn on_submit(mut self, f: impl Fn(String) + 'static) -> Self {
        self.on_submit = Some(Callback::new(f));
        self
    }

    pub(crate) fn text_style(&self, s: f32) -> TextStyle {
        let size = self.font_size * s;
        TextStyle {
            font_size: size,
            line_height: (size * 1.4).ceil(),
            color: self.color,
            max_width: None,
            wrap: self.wrap,
            font_weight: self.font_weight,
            font_family: self.font_family.clone(),
            font_style: self.font_style,
            letter_spacing: self.letter_spacing * s,
            text_decoration: self.text_decoration,
        }
    }

    pub(crate) fn placeholder_style(&self, s: f32) -> TextStyle {
        TextStyle {
            color: self.placeholder_color,
            ..self.text_style(s)
        }
    }
}

pub(crate) fn input_style(props: &InputProps, hovered: bool, focused: bool, s: f32) -> Style {
    let has_border = props.border.is_some_and(|b| b.width > 0.0);
    let border = props.border.map(|b| Border {
        width: b.width * s,
        color: if focused {
            props.focus_border.unwrap_or(b.color)
        } else if hovered {
            props.hover_border.unwrap_or(b.color)
        } else {
            b.color
        },
    });
    let bg = if focused {
        props.focus_background.unwrap_or(props.background)
    } else if hovered {
        props.hover_background.unwrap_or(props.background)
    } else {
        props.background
    };
    Style {
        layout: FlexStyle {
            direction: Direction::Row,
            justify: Justify::Start,
            align_items: Align::Center,
            padding: edges(props.padding, s),
            margin: edges(props.margin, s),
            width: len(props.width, s),
            height: len(props.height, s),
            flex_grow: props.grow,
            ..Default::default()
        },
        background: Some(bg),
        clip: true,
        outline: (focused && !has_border)
            .then(|| {
                ring_outline(
                    props.ring_width,
                    props.ring_offset,
                    props.ring_color,
                    props.ring_hover,
                    None,
                    props.ring_focus,
                    hovered,
                    false,
                    focused,
                    s,
                )
            })
            .flatten(),
        radius: props.radius * s,
        border,
    }
}

// ---------- Scroll ----------

#[derive(Clone)]
pub struct ScrollProps {
    pub width: Length,
    pub height: Length,
    pub grow: f32,
    pub padding: Edges,
    pub gap: f32,
    pub background: Option<[f32; 4]>,
    pub radius: f32,
    pub border: Option<Border>,
    pub on_scroll: Option<Callback<[f32; 2]>>,
}

impl Default for ScrollProps {
    fn default() -> Self {
        Self {
            width: Length::Auto,
            height: Length::Px(200.0),
            grow: 0.0,
            padding: Edges::ZERO,
            gap: 0.0,
            background: None,
            radius: 0.0,
            border: None,
            on_scroll: None,
        }
    }
}

impl ScrollProps {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn width(mut self, v: Length) -> Self {
        self.width = v;
        self
    }

    pub fn height(mut self, v: Length) -> Self {
        self.height = v;
        self
    }

    pub fn grow(mut self, v: f32) -> Self {
        self.grow = v;
        self
    }

    pub fn padding(mut self, v: Edges) -> Self {
        self.padding = v;
        self
    }

    pub fn gap(mut self, v: f32) -> Self {
        self.gap = v;
        self
    }

    pub fn background(mut self, color: [f32; 4]) -> Self {
        self.background = Some(color);
        self
    }

    pub fn radius(mut self, v: f32) -> Self {
        self.radius = v;
        self
    }

    pub fn border(mut self, width: f32, color: [f32; 4]) -> Self {
        self.border = Some(Border { width, color });
        self
    }

    pub fn on_scroll(mut self, cb: impl Fn([f32; 2]) + 'static) -> Self {
        self.on_scroll = Some(Callback::new(cb));
        self
    }
}

pub(crate) fn scroll_outer_style(props: &ScrollProps, s: f32) -> Style {
    let auto_height = matches!(props.height, Length::Auto);
    Style {
        layout: FlexStyle {
            direction: Direction::Column,
            justify: Justify::Start,
            align_items: Align::Stretch,
            padding: edges(props.padding, s),
            width: len(props.width, s),
            height: len(props.height, s),
            min_width: Length::Px(0.0),
            min_height: Length::Px(0.0),
            flex_grow: props.grow,
            flex_basis: if auto_height && props.grow > 0.0 {
                Length::Px(0.0)
            } else {
                Length::Auto
            },
            ..Default::default()
        },
        background: props.background,
        clip: true,
        outline: None,
        radius: props.radius * s,
        border: border(props.border, s),
    }
}

pub(crate) fn scroll_content_style(props: &ScrollProps, s: f32) -> Style {
    Style {
        layout: FlexStyle {
            direction: Direction::Column,
            justify: Justify::Start,
            align_items: Align::Stretch,
            gap: props.gap * s,
            flex_grow: 0.0,
            flex_shrink: 0.0,
            ..Default::default()
        },
        background: None,
        clip: false,
        outline: None,
        ..Default::default()
    }
}

// ---------- Overlay ----------

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Placement {
    Below,
    Above,
}

#[derive(Clone)]
pub struct OverlayProps {
    pub open: bool,
    pub anchor: Option<NodeRef>,
    pub placement: Placement,
    pub offset: f32,
    pub on_dismiss: Option<Callback>,
    pub background: Option<[f32; 4]>,
    pub padding: Edges,
    pub gap: f32,
    pub width: Length,
    pub radius: f32,
    pub border: Option<Border>,
}

impl Default for OverlayProps {
    fn default() -> Self {
        Self::themed(&Theme::dark())
    }
}

impl OverlayProps {
    pub fn themed(theme: &Theme) -> Self {
        Self {
            open: false,
            anchor: None,
            placement: Placement::Below,
            offset: 6.0,
            on_dismiss: None,
            background: Some(theme.colors.overlay_background),
            padding: Edges::all(theme.space.sm),
            gap: theme.space.xs,
            width: Length::Auto,
            radius: 0.0,
            border: None,
        }
    }
    pub fn open(mut self, v: bool) -> Self {
        self.open = v;
        self
    }

    pub fn anchor(mut self, handle: &NodeRef) -> Self {
        self.anchor = Some(handle.clone());
        self
    }

    pub fn placement(mut self, v: Placement) -> Self {
        self.placement = v;
        self
    }

    pub fn offset(mut self, v: f32) -> Self {
        self.offset = v;
        self
    }

    pub fn on_dismiss(mut self, f: impl Fn() + 'static) -> Self {
        self.on_dismiss = Some(Callback::new(move |_: ()| f()));
        self
    }

    pub fn background(mut self, color: [f32; 4]) -> Self {
        self.background = Some(color);
        self
    }

    pub fn padding(mut self, v: Edges) -> Self {
        self.padding = v;
        self
    }

    pub fn gap(mut self, v: f32) -> Self {
        self.gap = v;
        self
    }

    pub fn width(mut self, v: Length) -> Self {
        self.width = v;
        self
    }

    pub fn radius(mut self, v: f32) -> Self {
        self.radius = v;
        self
    }

    pub fn border(mut self, width: f32, color: [f32; 4]) -> Self {
        self.border = Some(Border { width, color });
        self
    }
}

pub(crate) fn overlay_style(props: &OverlayProps, s: f32) -> Style {
    Style {
        layout: FlexStyle {
            direction: Direction::Column,
            justify: Justify::Start,
            align_items: Align::Stretch,
            gap: props.gap * s,
            padding: edges(props.padding, s),
            width: len(props.width, s),
            ..Default::default()
        },
        background: props.background,
        clip: false,
        outline: None,
        radius: props.radius * s,
        border: border(props.border, s),
    }
}
