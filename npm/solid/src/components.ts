// Solid 组件封装：View/Text/Button/Input/Scroll/Overlay 都是薄包装，把 JSX 属性原样落到 nui 宿主节点上。

import type { Element as SolidElement, Ref as SolidRef } from "solid-js";
import type { Renderer } from "@solidjs/universal";
import type {
  AlignInput,
  AxisInput,
  Color,
  DimInput,
  InsetsInput,
  JustifyInput,
} from "@nui/core/spec";
import { getActiveRenderer } from "./instance";
import type { HostKind, SolidNode } from "./renderer";

export type RefInput = SolidRef<SolidNode>;

export type AnchorInput =
  | SolidNode
  | number
  | null
  | undefined
  | (() => SolidNode | number | null | undefined);

interface BaseProps {
  ref?: RefInput;
  children?: SolidElement;
}

export interface ViewProps extends BaseProps {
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

export interface TextProps extends BaseProps {
  sizePx?: number;
  color?: Color;
}

export interface ButtonProps extends BaseProps {
  onPress?: () => void;
  background?: Color;
  color?: Color;
  sizePx?: number;
  padding?: InsetsInput | number;
  margin?: InsetsInput | number;
  width?: DimInput;
  justify?: JustifyInput;
}

export interface InputProps extends BaseProps {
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

export interface ScrollProps extends BaseProps {
  width?: DimInput;
  height?: DimInput;
  grow?: number;
  padding?: InsetsInput | number;
  gap?: number;
  background?: Color | null;
}

export interface OverlayProps extends BaseProps {
  open: boolean;
  anchor?: AnchorInput;
  placement?: "below" | "above";
  offset?: number;
  onDismiss?: () => void;
  background?: Color | null;
  padding?: InsetsInput | number;
  gap?: number;
  width?: DimInput;
}

type AnyProps = Record<string, unknown> & BaseProps;

function createHost(kind: HostKind, props: AnyProps): SolidNode {
  const renderer: Renderer<SolidNode> = getActiveRenderer().renderer;
  const el = renderer.createElement(kind);

  renderer.effect(
    () => props.ref,
    (r) => {
      if (typeof r === "function" || Array.isArray(r)) {
        renderer.ref(() => r as ((element: SolidNode) => void) | ((element: SolidNode) => void)[], el);
      }
    },
  );

  renderer.spread(
    el,
    () => {
      const out: Record<string, unknown> = {};
      for (const k in props) {
        if (k === "ref" || k === "children") continue;
        const v = (props as Record<string, unknown>)[k];
        if (v !== undefined) out[k] = v;
      }
      return out;
    },
    true,
  );

  renderer.insert(el, () => props.children, undefined, undefined);
  return el;
}

export function View(props: ViewProps): SolidElement {
  return createHost("view", props as unknown as AnyProps) as unknown as SolidElement;
}

export function Text(props: TextProps): SolidElement {
  return createHost("text", props as unknown as AnyProps) as unknown as SolidElement;
}

export function Button(props: ButtonProps): SolidElement {
  return createHost("button", props as unknown as AnyProps) as unknown as SolidElement;
}

export function Input(props: InputProps): SolidElement {
  return createHost("input", props as unknown as AnyProps) as unknown as SolidElement;
}

export function Scroll(props: ScrollProps): SolidElement {
  return createHost("scroll", props as unknown as AnyProps) as unknown as SolidElement;
}

export function Overlay(props: OverlayProps): SolidElement {
  return createHost("overlay", props as unknown as AnyProps) as unknown as SolidElement;
}
