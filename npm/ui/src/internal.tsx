// Shared internal helpers for @dui4/ui components.

import { type Color, type FontStyleInput, type TextDecorationInput, toRgba } from "@dui4/core/spec";
import type { Element as SolidElement } from "solid-js";
import { Show } from "solid-js";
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
