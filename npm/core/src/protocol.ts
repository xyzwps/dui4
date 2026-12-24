// TS-side types for the L4 bridge protocol, matching crates/dui4-bridge/src/protocol.rs field by field.

export const PROTOCOL_VERSION = 13;

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** Per-state color slots; `normal` is theme-resolved TS-side, null state slots mean "derive/fall back Rust-side". */
export interface ColorStates {
  normal: Rgba;
  hover: Rgba | null;
  active: Rgba | null;
  focus: Rgba | null;
}

export type Axis = 0 | 1 | 2 | 3;
export type MainAlign = 0 | 1 | 2 | 3 | 4 | 5;
export type CrossAlign = 0 | 1 | 2 | 3;
export type LayerSide = 0 | 1;
export type ImageFit = 0 | 1 | 2;
export type FontStyle = 0 | 1 | 2;
export type TextDecoration = 0 | 1 | 2 | 3;

export type Dim = { t: 0 } | { t: 1; v: number } | { t: 2; v: number };

export type WindowRole = 0 | 1 | 2 | 3;
export type WindowAction = 0 | 1 | 2;

export interface ViewSpec {
  direction: Axis;
  justify: MainAlign;
  align: CrossAlign;
  gap: number;
  padding: Insets;
  margin: Insets;
  background: Rgba | null;
  grow: number;
  width: Dim;
  height: Dim;
  radius: number;
  border_width: number;
  border_color: Rgba | null;
  window_role: WindowRole | null;
}

export interface TextSpec {
  content: string;
  font_size: number;
  color: Rgba;
  wrap: boolean;
  font_weight: number;
  line_height: number;
  font_family: string | null;
  font_style: FontStyle;
  letter_spacing: number;
  text_decoration: TextDecoration;
}

export interface ButtonSpec {
  background: ColorStates;
  color: Rgba;
  font_size: number;
  padding: Insets;
  margin: Insets;
  width: Dim;
  justify: MainAlign;
  on_press: number | null;
  on_hover: number | null;
  on_focus: number | null;
  border_width: number;
  border_color: ColorStates | null;
  ring_width: number;
  ring_offset: number;
  ring_color: ColorStates | null;
  radius: number;
  height: Dim;
  grow: number;
  window_role: WindowRole | null;
}

export interface InputSpec {
  value: string;
  placeholder: string;
  font_size: number;
  color: Rgba;
  placeholder_color: Rgba;
  background: ColorStates;
  caret_color: Rgba;
  selection_color: Rgba;
  padding: Insets;
  margin: Insets;
  width: Dim;
  height: Dim;
  grow: number;
  wrap: boolean;
  on_change: number | null;
  on_submit: number | null;
  on_hover: number | null;
  on_focus: number | null;
  radius: number;
  border_width: number;
  border_color: ColorStates | null;
  ring_width: number;
  ring_offset: number;
  ring_color: ColorStates | null;
  font_weight: number;
  font_family: string | null;
  font_style: FontStyle;
  letter_spacing: number;
  text_decoration: TextDecoration;
}

export interface ScrollSpec {
  width: Dim;
  height: Dim;
  grow: number;
  padding: Insets;
  gap: number;
  background: Rgba | null;
  radius: number;
  border_width: number;
  border_color: Rgba | null;
  on_scroll: number | null;
}

export interface OverlaySpec {
  open: boolean;
  anchor: number | null;
  placement: LayerSide;
  offset: number;
  on_dismiss: number | null;
  background: Rgba | null;
  padding: Insets;
  gap: number;
  width: Dim;
  radius: number;
  border_width: number;
  border_color: Rgba | null;
}

export interface ImageSpec {
  src: string;
  width: Dim;
  height: Dim;
  fit: ImageFit;
}

export type NodeKind =
  | { type: "view"; spec: ViewSpec }
  | { type: "text"; spec: TextSpec }
  | { type: "button"; spec: ButtonSpec }
  | { type: "input"; spec: InputSpec }
  | { type: "scroll"; spec: ScrollSpec }
  | { type: "overlay"; spec: OverlaySpec }
  | { type: "image"; spec: ImageSpec };

export type TreeOp =
  | { type: "insert"; id: number; parent: number | null; index: number; node: NodeKind }
  | { type: "update"; id: number; node: NodeKind }
  | { type: "remove"; id: number }
  | { type: "move"; id: number; parent: number | null; index: number };

export type Command =
  | { type: "createWindow"; title: string; width: number; height: number; decorations: boolean }
  | { type: "patch"; window: number; ops: TreeOp[] }
  | { type: "focus"; node: number }
  | { type: "blur"; node: number }
  | { type: "eventReply"; callback: number; handled: boolean }
  | { type: "queryLayout"; node: number }
  | { type: "windowAction"; action: WindowAction };

export type Event =
  | { type: "callback"; id: number; text: string | null }
  | { type: "closed" }
  | { type: "themeChanged"; dark: boolean }
  | { type: "scroll"; id: number; x: number; y: number }
  | { type: "windowState"; maximized: boolean };

export interface EventBatch {
  window: number;
  events: Event[];
}

export interface LayoutResult {
  node: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Outgoing = { type: "eventBatch"; batch: EventBatch } | { type: "layoutResult"; layout: LayoutResult };
