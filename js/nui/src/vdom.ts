// TS 面的虚拟节点与组件构造函数：把写起来顺手的 camelCase 属性规整成协议里的 spec。

import type {
  Axis,
  ButtonSpec,
  CrossAlign,
  Dim,
  InputSpec,
  Insets,
  LayerSide,
  MainAlign,
  NodeKind,
  OverlaySpec,
  Rgba,
  ScrollSpec,
  TextSpec,
  ViewSpec,
} from "./protocol";

export type Color = readonly [number, number, number, number];
export type DimInput = number | "auto" | `${number}%`;
export interface InsetsInput {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}
export type AxisInput = "row" | "row-reverse" | "column" | "column-reverse";
export type JustifyInput = "start" | "end" | "center" | "space-between" | "space-around" | "space-evenly";
export type AlignInput = "start" | "end" | "center" | "stretch";

export interface NodeRef {
  current: number | null;
}

export function createRef(): NodeRef {
  return { current: null };
}

const AXIS: Record<AxisInput, Axis> = {
  row: 0,
  "row-reverse": 1,
  column: 2,
  "column-reverse": 3,
};

const JUSTIFY: Record<JustifyInput, MainAlign> = {
  start: 0,
  end: 1,
  center: 2,
  "space-between": 3,
  "space-around": 4,
  "space-evenly": 5,
};

const ALIGN: Record<AlignInput, CrossAlign> = {
  start: 0,
  end: 1,
  center: 2,
  stretch: 3,
};

function toRgba(c: Color): Rgba {
  return { r: c[0], g: c[1], b: c[2], a: c[3] };
}

function toInsets(v: InsetsInput | number | undefined): Insets {
  if (v === undefined) return { top: 0, right: 0, bottom: 0, left: 0 };
  if (typeof v === "number") return { top: v, right: v, bottom: v, left: v };
  return { top: v.top ?? 0, right: v.right ?? 0, bottom: v.bottom ?? 0, left: v.left ?? 0 };
}

function toDim(v: DimInput | undefined): Dim {
  if (v === undefined || v === "auto") return { t: 0 };
  if (typeof v === "number") return { t: 1, v };
  const s = v.trim();
  if (s.endsWith("%")) return { t: 2, v: Number.parseFloat(s) / 100 };
  throw new Error(`不支持的尺寸写法：${v}`);
}

const DEFAULT_TEXT_COLOR: Rgba = { r: 235 / 255, g: 236 / 255, b: 244 / 255, a: 1 };
const DEFAULT_BUTTON_BACKGROUND: Rgba = { r: 0.25, g: 0.45, b: 0.9, a: 1 };
const DEFAULT_BUTTON_COLOR: Rgba = { r: 245 / 255, g: 245 / 255, b: 250 / 255, a: 1 };
const DEFAULT_BUTTON_PADDING: Insets = { top: 8, right: 16, bottom: 8, left: 16 };
const DEFAULT_INPUT_PLACEHOLDER_COLOR: Rgba = { r: 120 / 255, g: 126 / 255, b: 142 / 255, a: 1 };
const DEFAULT_INPUT_BACKGROUND: Rgba = { r: 0.11, g: 0.115, b: 0.14, a: 1 };
const DEFAULT_INPUT_CARET_COLOR: Rgba = { r: 0.72, g: 0.83, b: 1, a: 1 };
const DEFAULT_INPUT_SELECTION_COLOR: Rgba = { r: 0.3, g: 0.48, b: 0.9, a: 0.45 };
const DEFAULT_INPUT_PADDING: Insets = { top: 8, right: 10, bottom: 8, left: 10 };
const DEFAULT_OVERLAY_BACKGROUND: Rgba = { r: 0.17, g: 0.18, b: 0.22, a: 0.98 };

export type VKind = "view" | "text" | "button" | "input" | "scroll" | "overlay";

export interface VNode {
  kind: VKind;
  key: string | null;
  ref: NodeRef | null;
  children: VNode[];
  props: unknown;
  /** 运行时分配的内部字段 */
  _id?: number;
  _wire?: NodeKind;
}

export type RegisterFn = (
  nodeId: number,
  slot: number,
  handler: ((text: string) => void) | null,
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
}

export interface TextOptions extends BaseOptions {
  sizePx?: number;
  color?: Color;
}

export interface ButtonOptions extends BaseOptions {
  onPress?: () => void;
  background?: Color;
  color?: Color;
  sizePx?: number;
  padding?: InsetsInput | number;
  margin?: InsetsInput | number;
  width?: DimInput;
  justify?: JustifyInput;
}

export interface InputOptions extends BaseOptions {
  value: string;
  placeholder?: string;
  sizePx?: number;
  color?: Color;
  placeholderColor?: Color;
  background?: Color;
  caretColor?: Color;
  selectionColor?: Color;
  padding?: InsetsInput | number;
  margin?: InsetsInput | number;
  width?: DimInput;
  height?: DimInput;
  grow?: number;
  onChange?: (text: string) => void;
  onSubmit?: (text: string) => void;
}

export interface ScrollOptions extends BaseOptions {
  width?: DimInput;
  height?: DimInput;
  grow?: number;
  padding?: InsetsInput | number;
  gap?: number;
  background?: Color | null;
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
}

interface ButtonPropsN {
  background: Rgba;
  color: Rgba;
  size_px: number;
  padding: Insets;
  margin: Insets;
  width: Dim;
  justify: MainAlign;
  onPress: (() => void) | null;
}

interface InputPropsN {
  value: string;
  placeholder: string;
  size_px: number;
  color: Rgba;
  placeholder_color: Rgba;
  background: Rgba;
  caret_color: Rgba;
  selection_color: Rgba;
  padding: Insets;
  margin: Insets;
  width: Dim;
  height: Dim;
  grow: number;
  onChange: ((text: string) => void) | null;
  onSubmit: ((text: string) => void) | null;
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
  };
  return makeNode("view", props.key ?? null, props.ref ?? null, spec, normalizeChildren(children));
}

export function Text(content: string, props: TextOptions = {}): VNode {
  const spec: TextSpec = {
    content,
    size_px: props.sizePx ?? 15,
    color: props.color ? toRgba(props.color) : { ...DEFAULT_TEXT_COLOR },
  };
  return makeNode("text", props.key ?? null, props.ref ?? null, spec, []);
}

export function Button(props: ButtonOptions, label: string | number | VNode): VNode {
  const sizePx = props.sizePx ?? 16;
  const color = props.color ? toRgba(props.color) : { ...DEFAULT_BUTTON_COLOR };
  const norm: ButtonPropsN = {
    background: props.background ? toRgba(props.background) : { ...DEFAULT_BUTTON_BACKGROUND },
    color,
    size_px: sizePx,
    padding: toInsets(props.padding ?? DEFAULT_BUTTON_PADDING),
    margin: toInsets(props.margin),
    width: toDim(props.width),
    justify: JUSTIFY[props.justify ?? "center"],
    onPress: props.onPress ?? null,
  };
  const child = isVNode(label)
    ? label
    : Text(String(label), { sizePx, color: [color.r, color.g, color.b, color.a] });
  return makeNode("button", props.key ?? null, props.ref ?? null, norm, [child]);
}

export function Input(props: InputOptions): VNode {
  const norm: InputPropsN = {
    value: props.value,
    placeholder: props.placeholder ?? "",
    size_px: props.sizePx ?? 15,
    color: props.color ? toRgba(props.color) : { ...DEFAULT_TEXT_COLOR },
    placeholder_color: props.placeholderColor ? toRgba(props.placeholderColor) : { ...DEFAULT_INPUT_PLACEHOLDER_COLOR },
    background: props.background ? toRgba(props.background) : { ...DEFAULT_INPUT_BACKGROUND },
    caret_color: props.caretColor ? toRgba(props.caretColor) : { ...DEFAULT_INPUT_CARET_COLOR },
    selection_color: props.selectionColor ? toRgba(props.selectionColor) : { ...DEFAULT_INPUT_SELECTION_COLOR },
    padding: toInsets(props.padding ?? DEFAULT_INPUT_PADDING),
    margin: toInsets(props.margin),
    width: toDim(props.width),
    height: toDim(props.height ?? 38),
    grow: props.grow ?? 0,
    onChange: props.onChange ?? null,
    onSubmit: props.onSubmit ?? null,
  };
  return makeNode("input", props.key ?? null, props.ref ?? null, norm, []);
}

export function Scroll(props: ScrollOptions = {}, children?: Child | Child[]): VNode {
  const spec: ScrollSpec = {
    width: toDim(props.width),
    height: toDim(props.height ?? 200),
    grow: props.grow ?? 0,
    padding: toInsets(props.padding),
    gap: props.gap ?? 0,
    background: props.background === undefined || props.background === null ? null : toRgba(props.background),
  };
  return makeNode("scroll", props.key ?? null, props.ref ?? null, spec, normalizeChildren(children));
}

export function Overlay(props: OverlayOptions, children?: Child | Child[]): VNode {
  const norm: OverlayPropsN = {
    open: props.open,
    anchor: props.anchor ?? null,
    placement: props.placement === "above" ? 1 : 0,
    offset: props.offset ?? 6,
    onDismiss: props.onDismiss ?? null,
    background:
      props.background === undefined
        ? { ...DEFAULT_OVERLAY_BACKGROUND }
        : props.background === null
          ? null
          : toRgba(props.background),
    padding: toInsets(props.padding ?? 8),
    gap: props.gap ?? 4,
    width: toDim(props.width),
  };
  return makeNode("overlay", props.key ?? null, props.ref ?? null, norm, normalizeChildren(children));
}

export function buildNodeKind(node: VNode, id: number, register: RegisterFn): NodeKind {
  switch (node.kind) {
    case "view":
      return { type: "view", spec: node.props as ViewSpec };
    case "text":
      return { type: "text", spec: node.props as TextSpec };
    case "button": {
      const p = node.props as ButtonPropsN;
      const spec: ButtonSpec = {
        background: p.background,
        color: p.color,
        size_px: p.size_px,
        padding: p.padding,
        margin: p.margin,
        width: p.width,
        justify: p.justify,
        on_press: register(id, 0, p.onPress ? () => p.onPress!() : null),
      };
      return { type: "button", spec };
    }
    case "input": {
      const p = node.props as InputPropsN;
      const spec: InputSpec = {
        value: p.value,
        placeholder: p.placeholder,
        size_px: p.size_px,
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
        on_change: register(id, 1, p.onChange ? (text) => p.onChange!(text) : null),
        on_submit: register(id, 2, p.onSubmit ? (text) => p.onSubmit!(text) : null),
      };
      return { type: "input", spec };
    }
    case "scroll":
      return { type: "scroll", spec: node.props as ScrollSpec };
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
      };
      return { type: "overlay", spec };
    }
  }
}
