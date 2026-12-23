// JSX prop types for built-in components; built-in tags are lowercase in TSX (<view>, <text>, etc.), while custom components are capitalized.

import type { Element as SolidElement, Ref as SolidRef } from "solid-js";
import type {
  AlignInput,
  AxisInput,
  Color,
  DimInput,
  ImageFitInput,
  InsetsInput,
  JustifyInput,
} from "@nui/core/spec";
import type { SolidNode } from "./renderer";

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
  wrap?: boolean;
}

export interface ImageProps extends BaseProps {
  src: string;
  width?: DimInput;
  height?: DimInput;
  fit?: ImageFitInput;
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
  wrap?: boolean;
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
