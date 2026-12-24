// TS-side virtual nodes and component constructors: normalize ergonomic camelCase props into protocol specs.

import type {
  ButtonSpec,
  ColorStates,
  Dim,
  FontStyle,
  ImageSpec,
  InputSpec,
  Insets,
  LayerSide,
  MainAlign,
  NodeKind,
  OverlaySpec,
  Rgba,
  ScrollSpec,
  TextDecoration,
  TextSpec,
  ViewSpec,
  WindowRole,
} from "./protocol";
import {
  ALIGN,
  type AlignInput,
  AXIS,
  type AxisInput,
  type Color,
  type ColorStatesInput,
  type DimInput,
  FIT,
  FOCUS_RING,
  FONT_STYLE,
  type FontStyleInput,
  type ImageFitInput,
  type InsetsInput,
  JUSTIFY,
  type JustifyInput,
  type StatefulColorInput,
  type StatesInput,
  type StatesValue,
  TEXT_DECORATION,
  type TextDecorationInput,
  toBorderWidth,
  toColorStates,
  toDim,
  toFontFamily,
  toInsets,
  toRgba,
  WINDOW_ROLE,
  type WindowRoleInput,
} from "./spec";
import { getTheme } from "./theme";

export type {
  AlignInput,
  AxisInput,
  Color,
  ColorStatesInput,
  DimInput,
  FontStyleInput,
  ImageFitInput,
  InsetsInput,
  JustifyInput,
  StatefulColorInput,
  StatesInput,
  StatesValue,
  TextDecorationInput,
  WindowRoleInput,
};

export interface NodeRef {
  current: number | null;
}

export function createRef(): NodeRef {
  return { current: null };
}

export type VKind = "view" | "text" | "image" | "button" | "input" | "scroll" | "overlay";

export interface VNode {
  kind: VKind;
  key: string | null;
  ref: NodeRef | null;
  children: VNode[];
  props: unknown;
  /** Internal fields assigned by the runtime */
  _id?: number;
  _wire?: NodeKind;
}

export type RegisterFn = (
  nodeId: number,
  slot: number,
  handler: ((text: string, x?: number, y?: number) => void) | null,
) => number | null;

interface BaseOptions {
  key?: string;
  ref?: NodeRef;
}

export interface ViewOptions extends BaseOptions {
  direction?: AxisInput;
  justify?: JustifyInput;
  align?: AlignInput;
  gap?: number;
  padding?: InsetsInput | number;
  margin?: InsetsInput | number;
  background?: Color | null;
  grow?: number;
  width?: DimInput;
  height?: DimInput;
  radius?: number;
  borderWidth?: number;
  borderColor?: Color;
  windowRole?: WindowRoleInput;
}

export interface TextOptions extends BaseOptions {
  fontSize?: number;
  color?: Color;
  wrap?: boolean;
  fontWeight?: number;
  lineHeight?: number;
  fontFamily?: string;
  fontStyle?: FontStyleInput;
  letterSpacing?: number;
  textDecoration?: TextDecorationInput;
}

export interface ImageOptions extends BaseOptions {
  src: string;
  width?: DimInput;
  height?: DimInput;
  fit?: ImageFitInput;
}

export interface ButtonOptions extends BaseOptions {
  onPress?: () => void;
  onHover?: (hovered: boolean) => void;
  onFocus?: (focused: boolean) => void;
  background?: StatefulColorInput;
  color?: Color;
  fontSize?: number;
  padding?: InsetsInput | number;
  margin?: InsetsInput | number;
  width?: DimInput;
  justify?: JustifyInput;
  borderWidth?: number;
  borderColor?: StatefulColorInput;
  ringWidth?: number;
  ringOffset?: number;
  ringColor?: StatefulColorInput;
  radius?: number;
  height?: DimInput;
  grow?: number;
  windowRole?: WindowRoleInput;
}

export interface InputOptions extends BaseOptions {
  value: string;
  placeholder?: string;
  fontSize?: number;
  color?: Color;
  placeholderColor?: Color;
  background?: StatefulColorInput;
  caretColor?: Color;
  selectionColor?: Color;
  padding?: InsetsInput | number;
  margin?: InsetsInput | number;
  width?: DimInput;
  height?: DimInput;
  grow?: number;
  wrap?: boolean;
  radius?: number;
  borderWidth?: number;
  borderColor?: StatefulColorInput;
  ringWidth?: number;
  ringOffset?: number;
  ringColor?: StatefulColorInput;
  fontWeight?: number;
  fontFamily?: string;
  fontStyle?: FontStyleInput;
  letterSpacing?: number;
  textDecoration?: TextDecorationInput;
  onChange?: (text: string) => void;
  onSubmit?: (text: string) => void;
  onHover?: (hovered: boolean) => void;
  onFocus?: (focused: boolean) => void;
}

export interface ScrollOptions extends BaseOptions {
  width?: DimInput;
  height?: DimInput;
  grow?: number;
  padding?: InsetsInput | number;
  gap?: number;
  background?: Color | null;
  radius?: number;
  borderWidth?: number;
  borderColor?: Color;
  onScroll?: (x: number, y: number) => void;
}

export interface OverlayOptions extends BaseOptions {
  open: boolean;
  anchor?: NodeRef;
  placement?: "below" | "above";
  offset?: number;
  onDismiss?: () => void;
  background?: Color | null;
  padding?: InsetsInput | number;
  gap?: number;
  width?: DimInput;
  radius?: number;
  borderWidth?: number;
  borderColor?: Color;
}

interface ButtonPropsN {
  background: ColorStates;
  color: Rgba;
  font_size: number;
  padding: Insets;
  margin: Insets;
  width: Dim;
  justify: MainAlign;
  border_width: number;
  border_color: ColorStates | null;
  ring_width: number;
  ring_offset: number;
  ring_color: ColorStates | null;
  radius: number;
  height: Dim;
  grow: number;
  onPress: (() => void) | null;
  onHover: ((hovered: boolean) => void) | null;
  onFocus: ((focused: boolean) => void) | null;
  windowRole: WindowRole | null;
}

interface InputPropsN {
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
  onChange: ((text: string) => void) | null;
  onSubmit: ((text: string) => void) | null;
  onHover: ((hovered: boolean) => void) | null;
  onFocus: ((focused: boolean) => void) | null;
}

interface ScrollPropsN {
  width: Dim;
  height: Dim;
  grow: number;
  padding: Insets;
  gap: number;
  background: Rgba | null;
  radius: number;
  border_width: number;
  border_color: Rgba | null;
  onScroll: ((x: number, y: number) => void) | null;
}

interface OverlayPropsN {
  open: boolean;
  anchor: NodeRef | null;
  placement: LayerSide;
  offset: number;
  onDismiss: (() => void) | null;
  background: Rgba | null;
  padding: Insets;
  gap: number;
  width: Dim;
  radius: number;
  border_width: number;
  border_color: Rgba | null;
}

export type Child = VNode | string | number | null | undefined | false | Child[];

function isVNode(v: unknown): v is VNode {
  return typeof v === "object" && v !== null && typeof (v as { kind?: unknown }).kind === "string";
}

function makeNode(kind: VKind, key: string | null, ref: NodeRef | null, props: unknown, children: VNode[]): VNode {
  return { kind, key, ref, children, props };
}

function pushChild(child: Child, out: VNode[]): void {
  if (child === null || child === undefined || child === false) return;
  if (Array.isArray(child)) {
    for (const c of child) pushChild(c, out);
    return;
  }
  if (typeof child === "string" || typeof child === "number") {
    out.push(Text(String(child)));
    return;
  }
  out.push(child);
}

function normalizeChildren(children: Child | Child[] | undefined): VNode[] {
  const out: VNode[] = [];
  if (children !== undefined) pushChild(children, out);
  return out;
}

export function View(props: ViewOptions = {}, children?: Child | Child[]): VNode {
  const spec: ViewSpec = {
    direction: AXIS[props.direction ?? "row"],
    justify: JUSTIFY[props.justify ?? "start"],
    align: ALIGN[props.align ?? "stretch"],
    gap: props.gap ?? 0,
    padding: toInsets(props.padding),
    margin: toInsets(props.margin),
    background: props.background === undefined || props.background === null ? null : toRgba(props.background),
    grow: props.grow ?? 0,
    width: toDim(props.width),
    height: toDim(props.height),
    radius: props.radius ?? 0,
    border_width: toBorderWidth(props.borderWidth, props.borderColor !== undefined),
    border_color: props.borderColor ? toRgba(props.borderColor) : null,
    window_role: props.windowRole ? WINDOW_ROLE[props.windowRole] : null,
  };
  return makeNode("view", props.key ?? null, props.ref ?? null, spec, normalizeChildren(children));
}

export function Text(content: string, props: TextOptions = {}): VNode {
  const theme = getTheme();
  const spec: TextSpec = {
    content,
    font_size: props.fontSize ?? theme.font.base,
    color: props.color ? toRgba(props.color) : toRgba(theme.colors.text),
    wrap: props.wrap ?? true,
    font_weight: props.fontWeight ?? 400,
    line_height: props.lineHeight ?? 0,
    font_family: toFontFamily(props.fontFamily),
    font_style: FONT_STYLE[props.fontStyle ?? "normal"],
    letter_spacing: props.letterSpacing ?? 0,
    text_decoration: TEXT_DECORATION[props.textDecoration ?? "none"],
  };
  return makeNode("text", props.key ?? null, props.ref ?? null, spec, []);
}

export function Image(props: ImageOptions): VNode {
  const spec: ImageSpec = {
    src: props.src,
    width: toDim(props.width),
    height: toDim(props.height),
    fit: FIT[props.fit ?? "contain"],
  };
  return makeNode("image", props.key ?? null, props.ref ?? null, spec, []);
}

export function Button(props: ButtonOptions, label: string | number | VNode): VNode {
  const theme = getTheme();
  const fontSize = props.fontSize ?? theme.font.button;
  const color = props.color ? toRgba(props.color) : toRgba(theme.colors.primaryText);
  const norm: ButtonPropsN = {
    background: toColorStates(props.background, theme.colors.primary),
    color,
    font_size: fontSize,
    padding: toInsets(
      props.padding ?? {
        top: theme.space.sm,
        right: theme.space.lg,
        bottom: theme.space.sm,
        left: theme.space.lg,
      },
    ),
    margin: toInsets(props.margin),
    width: toDim(props.width),
    justify: JUSTIFY[props.justify ?? "center"],
    border_width: toBorderWidth(props.borderWidth, props.borderColor !== undefined),
    border_color: props.borderColor === undefined ? null : toColorStates(props.borderColor, [0, 0, 0, 0]),
    ring_width: props.ringWidth ?? 2,
    ring_offset: props.ringOffset ?? 2,
    ring_color: props.ringColor === undefined ? null : toColorStates(props.ringColor, FOCUS_RING),
    radius: props.radius ?? 0,
    height: toDim(props.height),
    grow: props.grow ?? 0,
    onPress: props.onPress ?? null,
    onHover: props.onHover ?? null,
    onFocus: props.onFocus ?? null,
    windowRole: props.windowRole ? WINDOW_ROLE[props.windowRole] : null,
  };
  const child = isVNode(label)
    ? label
    : Text(String(label), { fontSize, color: [color.r, color.g, color.b, color.a], wrap: false });
  return makeNode("button", props.key ?? null, props.ref ?? null, norm, [child]);
}

export function Input(props: InputOptions): VNode {
  const theme = getTheme();
  const norm: InputPropsN = {
    value: props.value,
    placeholder: props.placeholder ?? "",
    font_size: props.fontSize ?? theme.font.input,
    color: props.color ? toRgba(props.color) : toRgba(theme.colors.text),
    placeholder_color: props.placeholderColor ? toRgba(props.placeholderColor) : toRgba(theme.colors.placeholder),
    background: toColorStates(props.background, theme.colors.inputBackground),
    caret_color: props.caretColor ? toRgba(props.caretColor) : toRgba(theme.colors.caret),
    selection_color: props.selectionColor ? toRgba(props.selectionColor) : toRgba(theme.colors.selection),
    padding: toInsets(
      props.padding ?? {
        top: theme.space.sm,
        right: theme.space.md,
        bottom: theme.space.sm,
        left: theme.space.md,
      },
    ),
    margin: toInsets(props.margin),
    width: toDim(props.width),
    height: toDim(props.height ?? 38),
    grow: props.grow ?? 0,
    wrap: props.wrap ?? false,
    radius: props.radius ?? 0,
    border_width: toBorderWidth(props.borderWidth, props.borderColor !== undefined),
    border_color: props.borderColor === undefined ? null : toColorStates(props.borderColor, [0, 0, 0, 0]),
    ring_width: props.ringWidth ?? 2,
    ring_offset: props.ringOffset ?? 2,
    ring_color: props.ringColor === undefined ? null : toColorStates(props.ringColor, FOCUS_RING),
    font_weight: props.fontWeight ?? 400,
    font_family: toFontFamily(props.fontFamily),
    font_style: FONT_STYLE[props.fontStyle ?? "normal"],
    letter_spacing: props.letterSpacing ?? 0,
    text_decoration: TEXT_DECORATION[props.textDecoration ?? "none"],
    onChange: props.onChange ?? null,
    onSubmit: props.onSubmit ?? null,
    onHover: props.onHover ?? null,
    onFocus: props.onFocus ?? null,
  };
  return makeNode("input", props.key ?? null, props.ref ?? null, norm, []);
}

export function Scroll(props: ScrollOptions = {}, children?: Child | Child[]): VNode {
  const norm: ScrollPropsN = {
    width: toDim(props.width),
    height: toDim(props.height ?? 200),
    grow: props.grow ?? 0,
    padding: toInsets(props.padding),
    gap: props.gap ?? 0,
    background: props.background === undefined || props.background === null ? null : toRgba(props.background),
    radius: props.radius ?? 0,
    border_width: toBorderWidth(props.borderWidth, props.borderColor !== undefined),
    border_color: props.borderColor ? toRgba(props.borderColor) : null,
    onScroll: props.onScroll ?? null,
  };
  return makeNode("scroll", props.key ?? null, props.ref ?? null, norm, normalizeChildren(children));
}

export function Overlay(props: OverlayOptions, children?: Child | Child[]): VNode {
  const theme = getTheme();
  const norm: OverlayPropsN = {
    open: props.open,
    anchor: props.anchor ?? null,
    placement: props.placement === "above" ? 1 : 0,
    offset: props.offset ?? 6,
    onDismiss: props.onDismiss ?? null,
    background:
      props.background === undefined
        ? toRgba(theme.colors.overlayBackground)
        : props.background === null
          ? null
          : toRgba(props.background),
    padding: toInsets(props.padding ?? theme.space.sm),
    gap: props.gap ?? theme.space.xs,
    width: toDim(props.width),
    radius: props.radius ?? 0,
    border_width: toBorderWidth(props.borderWidth, props.borderColor !== undefined),
    border_color: props.borderColor ? toRgba(props.borderColor) : null,
  };
  return makeNode("overlay", props.key ?? null, props.ref ?? null, norm, normalizeChildren(children));
}

export function buildNodeKind(node: VNode, id: number, register: RegisterFn): NodeKind {
  switch (node.kind) {
    case "view":
      return { type: "view", spec: node.props as ViewSpec };
    case "text":
      return { type: "text", spec: node.props as TextSpec };
    case "image":
      return { type: "image", spec: node.props as ImageSpec };
    case "button": {
      const p = node.props as ButtonPropsN;
      const spec: ButtonSpec = {
        background: p.background,
        color: p.color,
        font_size: p.font_size,
        padding: p.padding,
        margin: p.margin,
        width: p.width,
        justify: p.justify,
        on_press: register(id, 0, p.onPress ? () => p.onPress!() : null),
        on_hover: register(id, 1, p.onHover ? (text) => p.onHover!(text === "1") : null),
        on_focus: register(id, 2, p.onFocus ? (text) => p.onFocus!(text === "1") : null),
        border_width: p.border_width,
        border_color: p.border_color,
        ring_width: p.ring_width,
        ring_offset: p.ring_offset,
        ring_color: p.ring_color,
        radius: p.radius,
        height: p.height,
        grow: p.grow,
        window_role: p.windowRole,
      };
      return { type: "button", spec };
    }
    case "input": {
      const p = node.props as InputPropsN;
      const spec: InputSpec = {
        value: p.value,
        placeholder: p.placeholder,
        font_size: p.font_size,
        color: p.color,
        placeholder_color: p.placeholder_color,
        background: p.background,
        caret_color: p.caret_color,
        selection_color: p.selection_color,
        padding: p.padding,
        margin: p.margin,
        width: p.width,
        height: p.height,
        grow: p.grow,
        wrap: p.wrap,
        on_change: register(id, 1, p.onChange ? (text) => p.onChange!(text) : null),
        on_submit: register(id, 2, p.onSubmit ? (text) => p.onSubmit!(text) : null),
        on_hover: register(id, 3, p.onHover ? (text) => p.onHover!(text === "1") : null),
        on_focus: register(id, 4, p.onFocus ? (text) => p.onFocus!(text === "1") : null),
        radius: p.radius,
        border_width: p.border_width,
        border_color: p.border_color,
        ring_width: p.ring_width,
        ring_offset: p.ring_offset,
        ring_color: p.ring_color,
        font_weight: p.font_weight,
        font_family: p.font_family,
        font_style: p.font_style,
        letter_spacing: p.letter_spacing,
        text_decoration: p.text_decoration,
      };
      return { type: "input", spec };
    }
    case "scroll": {
      const p = node.props as ScrollPropsN;
      const spec: ScrollSpec = {
        width: p.width,
        height: p.height,
        grow: p.grow,
        padding: p.padding,
        gap: p.gap,
        background: p.background,
        radius: p.radius,
        border_width: p.border_width,
        border_color: p.border_color,
        on_scroll: register(id, 0, p.onScroll ? (_text, x = 0, y = 0) => p.onScroll!(x, y) : null),
      };
      return { type: "scroll", spec };
    }
    case "overlay": {
      const p = node.props as OverlayPropsN;
      const spec: OverlaySpec = {
        open: p.open,
        anchor: p.anchor ? p.anchor.current : null,
        placement: p.placement,
        offset: p.offset,
        on_dismiss: register(id, 0, p.onDismiss ? () => p.onDismiss!() : null),
        background: p.background,
        padding: p.padding,
        gap: p.gap,
        width: p.width,
        radius: p.radius,
        border_width: p.border_width,
        border_color: p.border_color,
      };
      return { type: "overlay", spec };
    }
  }
}
