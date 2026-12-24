use std::cell::RefCell;
use std::rc::Rc;

use dui4_core::{Border, NodeId};
use dui4_layout::{Align, Direction, Edges, Justify, Length};
use dui4_widgets::{
    button, image, input, overlay, scroll, text, view, ButtonProps, Callback, Element,
    FontStyle as WidgetFontStyle, ImageFit as WidgetImageFit, ImageProps, InputProps,
    OverlayProps, Placement, Runtime, ScrollProps, TextDecoration as WidgetTextDecoration,
    ViewProps, WindowAction as WidgetWindowAction, WindowRole as WidgetWindowRole,
};

use crate::protocol::{
    Axis, ButtonSpec, Command, CrossAlign, Dim, Event, FontStyle as ProtoFontStyle,
    ImageFit as ProtoImageFit, ImageSpec, InputSpec, Insets, LayerSide, LayoutResult, MainAlign,
    NodeKind, Outgoing, OverlaySpec, Rgba, ScrollSpec, TextDecoration as ProtoTextDecoration,
    ViewSpec, WindowAction as ProtoWindowAction, WindowRole as ProtoWindowRole,
};
use crate::tree::RemoteTree;

/// Bridge session: maintains the TS remote tree, translates commands into L3 Runtime operations, and collects interaction callbacks as events.
pub struct Bridge {
    inner: Rc<Inner>,
}

struct Inner {
    doc: RefCell<RemoteTree>,
    events: RefCell<Vec<Event>>,
}

impl Clone for Bridge {
    fn clone(&self) -> Self {
        Self {
            inner: Rc::clone(&self.inner),
        }
    }
}

impl Default for Bridge {
    fn default() -> Self {
        Self::new()
    }
}

impl Bridge {
    pub fn new() -> Self {
        Self {
            inner: Rc::new(Inner {
                doc: RefCell::new(RemoteTree::default()),
                events: RefCell::new(Vec::new()),
            }),
        }
    }

    /// Create an L3 Runtime bound to this bridge; the build closure rebuilds the Element tree from the remote tree on every reconcile.
    pub fn runtime(&self) -> Runtime {
        let bridge = self.clone();
        Runtime::new(move || bridge.build_element())
    }

    /// Take the collected interaction events (the host forwards them to TS in batches).
    pub fn take_events(&self) -> Vec<Event> {
        self.inner.events.borrow_mut().drain(..).collect()
    }

    /// TS node id → L3 node id (sync first so the mapping points to the current tree).
    pub fn node_id(&self, node: u32) -> Option<NodeId> {
        self.inner.doc.borrow().node_ref(node).and_then(|r| r.get())
    }

    /// Handle one command; messages that must be returned to TS immediately (e.g. LayoutResult) are returned as the result.
    pub fn handle_command(&self, runtime: &mut Runtime, cmd: Command) -> Vec<Outgoing> {
        let mut out = Vec::new();
        match cmd {
            Command::Patch(patch) => {
                let mut doc = self.inner.doc.borrow_mut();
                for op in patch.ops {
                    if let Err(err) = doc.apply(op) {
                        eprintln!("[dui4-bridge] 丢弃非法 TreeOp：{err}");
                    }
                }
                drop(doc);
                runtime.invalidate();
            }
            Command::Focus { node } => {
                if let Some(nid) = self.node_id(node) {
                    runtime.focus_node(nid);
                }
            }
            Command::Blur { node } => {
                if let Some(nid) = self.node_id(node) {
                    runtime.blur_node(nid);
                }
            }
            Command::QueryLayout { node } => {
                // Sync first so a pending rebuild does not leave the TS node → NodeId mapping stale or the layout outdated
                runtime.sync();
                if let Some(nid) = self.node_id(node) {
                    if let Some(r) = runtime.layout_of(nid) {
                        out.push(Outgoing::LayoutResult(LayoutResult {
                            node,
                            x: r.x,
                            y: r.y,
                            w: r.w,
                            h: r.h,
                        }));
                    }
                }
            }
            // Interaction callbacks are one-way notifications with no default behavior to intercept; leave this command variant untouched.
            Command::EventReply { .. } => {}
            Command::WindowAction(action) => {
                runtime.window_action(window_action(action));
            }
            // Window creation goes through the host's start entry point (needs a thread and event loop), not the command stream.
            Command::CreateWindow(_) => {}
        }
        out
    }

    /// Queue an OS light/dark appearance change for the JS side.
    pub fn theme_changed(&self, dark: bool) {
        self.inner
            .events
            .borrow_mut()
            .push(Event::ThemeChanged { dark });
    }

    /// Queue a window maximized-state change for the JS side.
    pub fn window_state_changed(&self, maximized: bool) {
        self.inner
            .events
            .borrow_mut()
            .push(Event::WindowStateChanged { maximized });
    }

    fn emit_unit(&self, id: u32) {
        self.inner
            .events
            .borrow_mut()
            .push(Event::Callback { id, text: None });
    }

    fn emit_text(&self, id: u32, text: String) {
        self.inner
            .events
            .borrow_mut()
            .push(Event::Callback { id, text: Some(text) });
    }

    fn emit_scroll(&self, id: u32, x: f32, y: f32) {
        self.inner
            .events
            .borrow_mut()
            .push(Event::Scroll { id, x, y });
    }

    fn unit_cb(&self, id: u32) -> Callback {
        let bridge = self.clone();
        Callback::new(move |_: ()| bridge.emit_unit(id))
    }

    fn text_cb(&self, id: u32) -> Callback<String> {
        let bridge = self.clone();
        Callback::new(move |text: String| bridge.emit_text(id, text))
    }

    /// Boolean state callbacks (hover/focus) ride the text channel as "1"/"0".
    fn bool_cb(&self, id: u32) -> Callback<bool> {
        let bridge = self.clone();
        Callback::new(move |on: bool| bridge.emit_text(id, if on { "1".to_string() } else { "0".to_string() }))
    }

    fn scroll_cb(&self, id: u32) -> Callback<[f32; 2]> {
        let bridge = self.clone();
        Callback::new(move |offset: [f32; 2]| bridge.emit_scroll(id, offset[0], offset[1]))
    }

    fn build_element(&self) -> Element {
        let doc = self.inner.doc.borrow();
        let Some(root) = doc.root() else {
            return view(ViewProps::row(), Vec::new());
        };
        self.build_node(root, &doc)
    }

    fn build_node(&self, id: u32, doc: &RemoteTree) -> Element {
        let Some(node) = doc.get(id) else {
            return view(ViewProps::row(), Vec::new());
        };
        let children: Vec<Element> = node
            .children
            .iter()
            .map(|c| self.build_node(*c, doc))
            .collect();
        let el = match &node.spec {
            NodeKind::View(spec) => view(view_props(spec), children),
            NodeKind::Text(spec) => {
                let mut el = text(spec.content.clone(), spec.font_size, rgba_u8(spec.color))
                    .wrap(spec.wrap)
                    .font_weight(spec.font_weight)
                    .font_style(widget_font_style(spec.font_style))
                    .letter_spacing(spec.letter_spacing)
                    .text_decoration(widget_text_decoration(spec.text_decoration))
                    .line_height(spec.line_height);
                if let Some(family) = &spec.font_family {
                    el = el.font_family(family.clone());
                }
                el
            }
            NodeKind::Button(spec) => {
                let child = match children.into_iter().next() {
                    Some(c) => c,
                    None => text("", spec.font_size, rgba_u8(spec.color)).wrap(false),
                };
                button(button_props(spec, self), child)
            }
            NodeKind::Input(spec) => input(input_props(spec, self)),
            NodeKind::Scroll(spec) => scroll(scroll_props(spec, self), children),
            NodeKind::Overlay(spec) => {
                let mut props = overlay_props(spec, self);
                if let Some(anchor) = spec.anchor {
                    props.anchor = doc.node_ref(anchor);
                }
                overlay(props, children)
            }
            NodeKind::Image(spec) => image(image_props(spec)),
        };
        el.key(id.to_string()).attach(&node.handle)
    }
}

fn rgba_f32(c: Rgba) -> [f32; 4] {
    [c.r, c.g, c.b, c.a]
}

fn rgba_u8(c: Rgba) -> [u8; 4] {
    let ch = |v: f32| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
    [ch(c.r), ch(c.g), ch(c.b), ch(c.a)]
}

fn insets(i: Insets) -> Edges {
    Edges {
        top: i.top,
        right: i.right,
        bottom: i.bottom,
        left: i.left,
    }
}

fn length(d: Dim) -> Length {
    match d {
        Dim::Auto => Length::Auto,
        Dim::Px(v) => Length::Px(v),
        Dim::Percent(v) => Length::Percent(v),
    }
}

fn direction(a: Axis) -> Direction {
    match a {
        Axis::Row => Direction::Row,
        Axis::RowReverse => Direction::RowReverse,
        Axis::Column => Direction::Column,
        Axis::ColumnReverse => Direction::ColumnReverse,
    }
}

fn justify(j: MainAlign) -> Justify {
    match j {
        MainAlign::Start => Justify::Start,
        MainAlign::End => Justify::End,
        MainAlign::Center => Justify::Center,
        MainAlign::SpaceBetween => Justify::SpaceBetween,
        MainAlign::SpaceAround => Justify::SpaceAround,
        MainAlign::SpaceEvenly => Justify::SpaceEvenly,
    }
}

fn align(a: CrossAlign) -> Align {
    match a {
        CrossAlign::Start => Align::Start,
        CrossAlign::End => Align::End,
        CrossAlign::Center => Align::Center,
        CrossAlign::Stretch => Align::Stretch,
    }
}

fn placement(p: LayerSide) -> Placement {
    match p {
        LayerSide::Below => Placement::Below,
        LayerSide::Above => Placement::Above,
    }
}

fn view_props(s: &ViewSpec) -> ViewProps {
    ViewProps {
        direction: direction(s.direction),
        justify: justify(s.justify),
        align_items: align(s.align),
        gap: s.gap,
        padding: insets(s.padding),
        margin: insets(s.margin),
        background: s.background.map(rgba_f32),
        grow: s.grow,
        width: length(s.width),
        height: length(s.height),
        radius: s.radius,
        border: s
            .border_color
            .map(|c| Border { width: s.border_width, color: rgba_f32(c) }),
        window_role: s.window_role.map(window_role),
    }
}

fn window_role(role: ProtoWindowRole) -> WidgetWindowRole {
    match role {
        ProtoWindowRole::Drag => WidgetWindowRole::Drag,
        ProtoWindowRole::Minimize => WidgetWindowRole::Minimize,
        ProtoWindowRole::Maximize => WidgetWindowRole::Maximize,
        ProtoWindowRole::Close => WidgetWindowRole::Close,
    }
}

fn window_action(action: ProtoWindowAction) -> WidgetWindowAction {
    match action {
        ProtoWindowAction::Minimize => WidgetWindowAction::Minimize,
        ProtoWindowAction::ToggleMaximize => WidgetWindowAction::ToggleMaximize,
        ProtoWindowAction::Close => WidgetWindowAction::Close,
    }
}

fn button_props(s: &ButtonSpec, bridge: &Bridge) -> ButtonProps {
    let mut props = ButtonProps::default()
        .background(rgba_f32(s.background.normal))
        .color(rgba_u8(s.color))
        .font_size(s.font_size)
        .padding(insets(s.padding))
        .margin(insets(s.margin))
        .width(length(s.width))
        .height(length(s.height))
        .grow(s.grow)
        .justify(justify(s.justify))
        .radius(s.radius);
    if let Some(c) = s.background.hover {
        props = props.hover_background(rgba_f32(c));
    }
    if let Some(c) = s.background.active {
        props = props.active_background(rgba_f32(c));
    }
    if let Some(c) = s.background.focus {
        props = props.focus_background(rgba_f32(c));
    }
    if let Some(bc) = s.border_color {
        props = props.border(s.border_width, rgba_f32(bc.normal));
        if let Some(c) = bc.hover {
            props = props.hover_border(rgba_f32(c));
        }
        if let Some(c) = bc.active {
            props = props.active_border(rgba_f32(c));
        }
        if let Some(c) = bc.focus {
            props = props.focus_border(rgba_f32(c));
        }
    }
    props = props.ring(s.ring_width, s.ring_offset);
    if let Some(rc) = s.ring_color {
        props = props.ring_color(rgba_f32(rc.normal));
        if let Some(c) = rc.hover {
            props = props.hover_ring(rgba_f32(c));
        }
        if let Some(c) = rc.active {
            props = props.active_ring(rgba_f32(c));
        }
        if let Some(c) = rc.focus {
            props = props.focus_ring(rgba_f32(c));
        }
    }
    if let Some(role) = s.window_role {
        props = props.window_role(window_role(role));
    }
    props.on_press = s.on_press.map(|id| bridge.unit_cb(id));
    props.on_hover = s.on_hover.map(|id| bridge.bool_cb(id));
    props.on_focus = s.on_focus.map(|id| bridge.bool_cb(id));
    props
}

fn input_props(s: &InputSpec, bridge: &Bridge) -> InputProps {
    let mut props = InputProps::default()
        .value(s.value.clone())
        .placeholder(s.placeholder.clone())
        .font_size(s.font_size)
        .font_weight(s.font_weight)
        .font_style(widget_font_style(s.font_style))
        .letter_spacing(s.letter_spacing)
        .text_decoration(widget_text_decoration(s.text_decoration))
        .color(rgba_u8(s.color))
        .background(rgba_f32(s.background.normal))
        .padding(insets(s.padding))
        .margin(insets(s.margin))
        .width(length(s.width))
        .height(length(s.height))
        .grow(s.grow)
        .wrap(s.wrap)
        .radius(s.radius);
    if let Some(c) = s.background.hover {
        props = props.hover_background(rgba_f32(c));
    }
    if let Some(c) = s.background.focus {
        props = props.focus_background(rgba_f32(c));
    }
    if let Some(family) = &s.font_family {
        props = props.font_family(family.clone());
    }
    if let Some(bc) = s.border_color {
        props = props.border(s.border_width, rgba_f32(bc.normal));
        if let Some(c) = bc.hover {
            props = props.hover_border(rgba_f32(c));
        }
        if let Some(c) = bc.focus {
            props = props.focus_border(rgba_f32(c));
        }
    }
    props = props.ring(s.ring_width, s.ring_offset);
    if let Some(rc) = s.ring_color {
        props = props.ring_color(rgba_f32(rc.normal));
        if let Some(c) = rc.hover {
            props = props.hover_ring(rgba_f32(c));
        }
        if let Some(c) = rc.focus {
            props = props.focus_ring(rgba_f32(c));
        }
    }
    props.placeholder_color = rgba_u8(s.placeholder_color);
    props.caret_color = rgba_f32(s.caret_color);
    props.selection_color = rgba_f32(s.selection_color);
    props.on_change = s.on_change.map(|id| bridge.text_cb(id));
    props.on_submit = s.on_submit.map(|id| bridge.text_cb(id));
    props.on_hover = s.on_hover.map(|id| bridge.bool_cb(id));
    props.on_focus = s.on_focus.map(|id| bridge.bool_cb(id));
    props
}

fn scroll_props(s: &ScrollSpec, bridge: &Bridge) -> ScrollProps {
    let mut props = ScrollProps::new()
        .width(length(s.width))
        .height(length(s.height))
        .grow(s.grow)
        .padding(insets(s.padding))
        .gap(s.gap)
        .radius(s.radius);
    props.background = s.background.map(rgba_f32);
    if let Some(c) = s.border_color {
        props = props.border(s.border_width, rgba_f32(c));
    }
    props.on_scroll = s.on_scroll.map(|id| bridge.scroll_cb(id));
    props
}

fn overlay_props(s: &OverlaySpec, bridge: &Bridge) -> OverlayProps {
    let mut props = OverlayProps::default()
        .open(s.open)
        .placement(placement(s.placement))
        .offset(s.offset)
        .padding(insets(s.padding))
        .gap(s.gap)
        .width(length(s.width))
        .radius(s.radius);
    props.background = s.background.map(rgba_f32);
    if let Some(c) = s.border_color {
        props = props.border(s.border_width, rgba_f32(c));
    }
    props.on_dismiss = s.on_dismiss.map(|id| bridge.unit_cb(id));
    props
}

fn image_props(s: &ImageSpec) -> ImageProps {
    ImageProps::default()
        .src(s.src.clone())
        .width(length(s.width))
        .height(length(s.height))
        .fit(match s.fit {
            ProtoImageFit::Contain => WidgetImageFit::Contain,
            ProtoImageFit::Cover => WidgetImageFit::Cover,
            ProtoImageFit::Fill => WidgetImageFit::Fill,
        })
}

fn widget_font_style(s: ProtoFontStyle) -> WidgetFontStyle {
    match s {
        ProtoFontStyle::Normal => WidgetFontStyle::Normal,
        ProtoFontStyle::Italic => WidgetFontStyle::Italic,
        ProtoFontStyle::Oblique => WidgetFontStyle::Oblique,
    }
}

fn widget_text_decoration(d: ProtoTextDecoration) -> WidgetTextDecoration {
    match d {
        ProtoTextDecoration::None => WidgetTextDecoration::None,
        ProtoTextDecoration::Underline => WidgetTextDecoration::Underline,
        ProtoTextDecoration::LineThrough => WidgetTextDecoration::LineThrough,
        ProtoTextDecoration::Overline => WidgetTextDecoration::Overline,
    }
}
