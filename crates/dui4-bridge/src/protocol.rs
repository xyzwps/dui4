//! L4 bridge protocol: TS → Rust commands and Rust → TS events, encoded as "varint version + postcard".
//! Not bound to any host (Bun / napi just consume the byte stream here).

use serde::{Deserialize, Serialize};

pub const PROTOCOL_VERSION: u32 = 13;

// ---------- Commands: TS → Rust ----------

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub enum Command {
    CreateWindow(CreateWindow),
    Patch(Patch),
    Focus { node: u32 },
    Blur { node: u32 },
    EventReply { callback: u32, handled: bool },
    QueryLayout { node: u32 },
    WindowAction(WindowAction),
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct CreateWindow {
    pub title: String,
    pub width: f32,
    pub height: f32,
    pub decorations: bool,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum WindowAction {
    Minimize,
    ToggleMaximize,
    Close,
}

/// Regions tagged in the app UI for native window hit testing (drag, caption buttons).
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum WindowRole {
    Drag,
    Minimize,
    Maximize,
    Close,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Patch {
    pub window: u32,
    pub ops: Vec<TreeOp>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub enum TreeOp {
    Insert {
        id: u32,
        parent: Option<u32>,
        index: u32,
        node: NodeKind,
    },
    Update {
        id: u32,
        node: NodeKind,
    },
    Remove {
        id: u32,
    },
    Move {
        id: u32,
        parent: Option<u32>,
        index: u32,
    },
}

// ---------- Events: Rust → TS ----------

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub enum Outgoing {
    EventBatch(EventBatch),
    LayoutResult(LayoutResult),
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct EventBatch {
    pub window: u32,
    pub events: Vec<Event>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub enum Event {
    /// Callbacks carry only the registration id; text payloads, when needed, go in `text`.
    Callback { id: u32, text: Option<String> },
    Closed,
    /// The OS light/dark appearance changed; `dark` is true for a dark system theme.
    ThemeChanged { dark: bool },
    /// A scroll node's offset changed; `id` is the `on_scroll` callback registration id.
    /// `x` and `y` are in logical pixels.
    Scroll { id: u32, x: f32, y: f32 },
    /// The window's maximized state changed (double click, snap, Win+Up, caption button, ...).
    WindowStateChanged { maximized: bool },
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct LayoutResult {
    pub node: u32,
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

// ---------- Node descriptions ----------

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub enum NodeKind {
    View(ViewSpec),
    Text(TextSpec),
    Button(ButtonSpec),
    Input(InputSpec),
    Scroll(ScrollSpec),
    Overlay(OverlaySpec),
    Image(ImageSpec),
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Default)]
pub struct Insets {
    pub top: f32,
    pub right: f32,
    pub bottom: f32,
    pub left: f32,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Rgba {
    pub r: f32,
    pub g: f32,
    pub b: f32,
    pub a: f32,
}

impl Rgba {
    pub const fn new(r: f32, g: f32, b: f32, a: f32) -> Self {
        Self { r, g, b, a }
    }
}

/// Per-state color slots; `normal` is resolved TS-side against the theme, null state slots mean "derive/fall back engine-side".
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct ColorStates {
    pub normal: Rgba,
    pub hover: Option<Rgba>,
    pub active: Option<Rgba>,
    pub focus: Option<Rgba>,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Default)]
pub enum Axis {
    #[default]
    Row,
    RowReverse,
    Column,
    ColumnReverse,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Default)]
pub enum MainAlign {
    #[default]
    Start,
    End,
    Center,
    SpaceBetween,
    SpaceAround,
    SpaceEvenly,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Default)]
pub enum CrossAlign {
    Start,
    End,
    Center,
    #[default]
    Stretch,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Default)]
pub enum Dim {
    #[default]
    Auto,
    Px(f32),
    Percent(f32),
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Default)]
pub enum LayerSide {
    #[default]
    Below,
    Above,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Default)]
pub enum ImageFit {
    #[default]
    Contain,
    Cover,
    Fill,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Default)]
pub enum FontStyle {
    #[default]
    Normal,
    Italic,
    Oblique,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Default)]
pub enum TextDecoration {
    #[default]
    None,
    Underline,
    LineThrough,
    Overline,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ViewSpec {
    pub direction: Axis,
    pub justify: MainAlign,
    pub align: CrossAlign,
    pub gap: f32,
    pub padding: Insets,
    pub margin: Insets,
    pub background: Option<Rgba>,
    pub grow: f32,
    pub width: Dim,
    pub height: Dim,
    pub radius: f32,
    pub border_width: f32,
    pub border_color: Option<Rgba>,
    pub window_role: Option<WindowRole>,
}

impl Default for ViewSpec {
    fn default() -> Self {
        Self {
            direction: Axis::Row,
            justify: MainAlign::Start,
            align: CrossAlign::Stretch,
            gap: 0.0,
            padding: Insets::default(),
            margin: Insets::default(),
            background: None,
            grow: 0.0,
            width: Dim::Auto,
            height: Dim::Auto,
            radius: 0.0,
            border_width: 0.0,
            border_color: None,
            window_role: None,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct TextSpec {
    pub content: String,
    pub font_size: f32,
    pub color: Rgba,
    pub wrap: bool,
    pub font_weight: u16,
    pub line_height: f32,
    pub font_family: Option<String>,
    pub font_style: FontStyle,
    pub letter_spacing: f32,
    pub text_decoration: TextDecoration,
}

impl Default for TextSpec {
    fn default() -> Self {
        Self {
            content: String::new(),
            font_size: 15.0,
            color: Rgba::new(235.0 / 255.0, 236.0 / 255.0, 244.0 / 255.0, 1.0),
            wrap: true,
            font_weight: 400,
            line_height: 0.0,
            font_family: None,
            font_style: FontStyle::Normal,
            letter_spacing: 0.0,
            text_decoration: TextDecoration::None,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ButtonSpec {
    pub background: ColorStates,
    pub color: Rgba,
    pub font_size: f32,
    pub padding: Insets,
    pub margin: Insets,
    pub width: Dim,
    pub justify: MainAlign,
    pub on_press: Option<u32>,
    pub on_hover: Option<u32>,
    pub on_focus: Option<u32>,
    pub border_width: f32,
    pub border_color: Option<ColorStates>,
    pub ring_width: f32,
    pub ring_offset: f32,
    pub ring_color: Option<ColorStates>,
    pub radius: f32,
    pub height: Dim,
    pub grow: f32,
    pub window_role: Option<WindowRole>,
}

impl Default for ButtonSpec {
    fn default() -> Self {
        Self {
            background: ColorStates {
                normal: Rgba::new(0.25, 0.45, 0.9, 1.0),
                hover: None,
                active: None,
                focus: None,
            },
            color: Rgba::new(245.0 / 255.0, 245.0 / 255.0, 250.0 / 255.0, 1.0),
            font_size: 16.0,
            padding: Insets { top: 8.0, right: 16.0, bottom: 8.0, left: 16.0 },
            margin: Insets::default(),
            width: Dim::Auto,
            justify: MainAlign::Center,
            on_press: None,
            on_hover: None,
            on_focus: None,
            border_width: 0.0,
            border_color: None,
            ring_width: 2.0,
            ring_offset: 2.0,
            ring_color: None,
            radius: 0.0,
            height: Dim::Auto,
            grow: 0.0,
            window_role: None,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct InputSpec {
    pub value: String,
    pub placeholder: String,
    pub font_size: f32,
    pub color: Rgba,
    pub placeholder_color: Rgba,
    pub background: ColorStates,
    pub caret_color: Rgba,
    pub selection_color: Rgba,
    pub padding: Insets,
    pub margin: Insets,
    pub width: Dim,
    pub height: Dim,
    pub grow: f32,
    pub wrap: bool,
    pub on_change: Option<u32>,
    pub on_submit: Option<u32>,
    pub on_hover: Option<u32>,
    pub on_focus: Option<u32>,
    pub radius: f32,
    pub border_width: f32,
    pub border_color: Option<ColorStates>,
    pub ring_width: f32,
    pub ring_offset: f32,
    pub ring_color: Option<ColorStates>,
    pub font_weight: u16,
    pub font_family: Option<String>,
    pub font_style: FontStyle,
    pub letter_spacing: f32,
    pub text_decoration: TextDecoration,
}

impl Default for InputSpec {
    fn default() -> Self {
        Self {
            value: String::new(),
            placeholder: String::new(),
            font_size: 15.0,
            color: Rgba::new(235.0 / 255.0, 236.0 / 255.0, 244.0 / 255.0, 1.0),
            placeholder_color: Rgba::new(120.0 / 255.0, 126.0 / 255.0, 142.0 / 255.0, 1.0),
            background: ColorStates {
                normal: Rgba::new(0.11, 0.115, 0.14, 1.0),
                hover: None,
                active: None,
                focus: None,
            },
            caret_color: Rgba::new(0.72, 0.83, 1.0, 1.0),
            selection_color: Rgba::new(0.30, 0.48, 0.90, 0.45),
            padding: Insets { top: 8.0, right: 10.0, bottom: 8.0, left: 10.0 },
            margin: Insets::default(),
            width: Dim::Auto,
            height: Dim::Px(38.0),
            grow: 0.0,
            wrap: false,
            on_change: None,
            on_submit: None,
            on_hover: None,
            on_focus: None,
            radius: 0.0,
            border_width: 0.0,
            border_color: None,
            ring_width: 2.0,
            ring_offset: 2.0,
            ring_color: None,
            font_weight: 400,
            font_family: None,
            font_style: FontStyle::Normal,
            letter_spacing: 0.0,
            text_decoration: TextDecoration::None,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ScrollSpec {
    pub width: Dim,
    pub height: Dim,
    pub grow: f32,
    pub padding: Insets,
    pub gap: f32,
    pub background: Option<Rgba>,
    pub radius: f32,
    pub border_width: f32,
    pub border_color: Option<Rgba>,
    pub on_scroll: Option<u32>,
}

impl Default for ScrollSpec {
    fn default() -> Self {
        Self {
            width: Dim::Auto,
            height: Dim::Px(200.0),
            grow: 0.0,
            padding: Insets::default(),
            gap: 0.0,
            background: None,
            radius: 0.0,
            border_width: 0.0,
            border_color: None,
            on_scroll: None,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct OverlaySpec {
    pub open: bool,
    pub anchor: Option<u32>,
    pub placement: LayerSide,
    pub offset: f32,
    pub on_dismiss: Option<u32>,
    pub background: Option<Rgba>,
    pub padding: Insets,
    pub gap: f32,
    pub width: Dim,
    pub radius: f32,
    pub border_width: f32,
    pub border_color: Option<Rgba>,
}

impl Default for OverlaySpec {
    fn default() -> Self {
        Self {
            open: false,
            anchor: None,
            placement: LayerSide::Below,
            offset: 6.0,
            on_dismiss: None,
            background: Some(Rgba::new(0.17, 0.18, 0.22, 0.98)),
            padding: Insets { top: 8.0, right: 8.0, bottom: 8.0, left: 8.0 },
            gap: 4.0,
            width: Dim::Auto,
            radius: 0.0,
            border_width: 0.0,
            border_color: None,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ImageSpec {
    pub src: String,
    pub width: Dim,
    pub height: Dim,
    pub fit: ImageFit,
}

impl Default for ImageSpec {
    fn default() -> Self {
        Self {
            src: String::new(),
            width: Dim::Auto,
            height: Dim::Auto,
            fit: ImageFit::Contain,
        }
    }
}

// ---------- Codec ----------

fn encode_with_version<T: Serialize>(value: &T) -> Vec<u8> {
    let mut out = postcard::to_allocvec(&PROTOCOL_VERSION).expect("encode protocol version");
    out.extend_from_slice(&postcard::to_allocvec(value).expect("encode protocol message"));
    out
}

fn decode_with_version<T: for<'de> Deserialize<'de>>(bytes: &[u8]) -> Result<T, String> {
    let (version, rest): (u32, &[u8]) = postcard::take_from_bytes(bytes).map_err(|e| e.to_string())?;
    if version != PROTOCOL_VERSION {
        return Err(format!("协议版本不匹配：宿主 {PROTOCOL_VERSION}，对端 {version}"));
    }
    postcard::from_bytes(rest).map_err(|e| e.to_string())
}

pub fn encode_command(cmd: &Command) -> Vec<u8> {
    encode_with_version(cmd)
}

pub fn decode_command(bytes: &[u8]) -> Result<Command, String> {
    decode_with_version(bytes)
}

pub fn encode_outgoing(msg: &Outgoing) -> Vec<u8> {
    encode_with_version(msg)
}

pub fn decode_outgoing(bytes: &[u8]) -> Result<Outgoing, String> {
    decode_with_version(bytes)
}
