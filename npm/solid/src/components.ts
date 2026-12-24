// JSX prop types for built-in components; built-in tags are lowercase in TSX (<view>, <text>, etc.), while custom components are capitalized.

import type {
  AlignInput,
  AxisInput,
  Color,
  DimInput,
  FontStyleInput,
  ImageFitInput,
  InsetsInput,
  JustifyInput,
  StatefulColorInput,
  TextDecorationInput,
  WindowRoleInput,
} from "@dui4/core/spec";
import type { Element as SolidElement, Ref as SolidRef } from "solid-js";
import type { SolidNode } from "./renderer";

export type RefInput = SolidRef<SolidNode>;

export type AnchorInput = SolidNode | number | null | undefined | (() => SolidNode | number | null | undefined);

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
  radius?: number;
  borderWidth?: number;
  borderColor?: Color;
  windowRole?: WindowRoleInput;
}

export interface TextProps extends BaseProps {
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

export interface ImageProps extends BaseProps {
  src: string;
  width?: DimInput;
  height?: DimInput;
  fit?: ImageFitInput;
}

export interface ButtonProps extends BaseProps {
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

export interface InputProps extends BaseProps {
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

export interface ScrollProps extends BaseProps {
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
  radius?: number;
  borderWidth?: number;
  borderColor?: Color;
}
