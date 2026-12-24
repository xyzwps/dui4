// Shared internal helpers for @dui4/ui components.

import { type Color, type FontStyleInput, type TextDecorationInput, toRgba } from "@dui4/core/spec";
import type { Element as SolidElement } from "solid-js";
import { Show } from "solid-js";
import checkIcon from "./assets/icons/check.png";
import closeIcon from "./assets/icons/close.png";
import downIcon from "./assets/icons/down.png";
import errorIcon from "./assets/icons/error.png";
import infoIcon from "./assets/icons/info.png";
import successIcon from "./assets/icons/success.png";
import warningIcon from "./assets/icons/warning.png";
import { antdTheme } from "./theme";

export const transparent: Color = [0, 0, 0, 0];

export function withAlpha(color: Color, alpha: number): Color {
  const c = toRgba(color);
  return [c.r, c.g, c.b, alpha];
}

export type GapSize = "small" | "middle" | "large";

export function resolveGap(gap: number | GapSize | undefined, fallback: number): number {
  if (gap === undefined) return fallback;
  if (typeof gap === "number") return gap;
  const t = antdTheme();
  return gap === "small" ? t.paddingXS : gap === "middle" ? t.padding : t.paddingLG;
}

export type IconName = "info" | "success" | "warning" | "error" | "check" | "down" | "close";

export interface IconProps {
  name: IconName;
  size: number;
  color: Color;
}

const ICON_SRC: Record<IconName, string> = {
  info: infoIcon,
  success: successIcon,
  warning: warningIcon,
  error: errorIcon,
  check: checkIcon,
  down: downIcon,
  close: closeIcon,
};

// Icons are monochrome PNG masks tinted at render time so their geometry stays consistent
// across platforms instead of depending on fallback symbol fonts.
export function Icon(props: IconProps): SolidElement {
  const size = () => props.size;
  const src = () => ICON_SRC[props.name];
  return <image src={src()} width={size()} height={size()} fit="contain" tint={props.color} />;
}

export interface LabelProps {
  children?: SolidElement;
  fontSize: number;
  color: Color;
  fontWeight?: number;
  lineHeight?: number;
  wrap?: boolean;
  fontFamily?: string;
  fontStyle?: FontStyleInput;
  letterSpacing?: number;
  textDecoration?: TextDecorationInput;
}

// Renders raw text with explicit typography, while passing JSX children through untouched.
export function Label(props: LabelProps): SolidElement {
  const isRaw = () => typeof props.children === "string" || typeof props.children === "number";
  return (
    <Show when={isRaw()} fallback={props.children}>
      <text
        fontSize={props.fontSize}
        color={props.color}
        fontWeight={props.fontWeight ?? 400}
        lineHeight={props.lineHeight ?? 0}
        wrap={props.wrap ?? false}
        fontFamily={props.fontFamily}
        fontStyle={props.fontStyle}
        letterSpacing={props.letterSpacing}
        textDecoration={props.textDecoration}
      >
        {props.children}
      </text>
    </Show>
  );
}
