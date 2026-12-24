// Shared internal helpers for @dui4/ui components.

import { type Color, toRgba } from "@dui4/core/spec";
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
  sizePx: number;
  color: Color;
  weight?: number;
  lineHeight?: number;
  wrap?: boolean;
}

// Renders raw text with explicit typography, while passing JSX children through untouched.
export function Label(props: LabelProps): SolidElement {
  const isRaw = () => typeof props.children === "string" || typeof props.children === "number";
  return (
    <Show when={isRaw()} fallback={props.children}>
      <text
        sizePx={props.sizePx}
        color={props.color}
        weight={props.weight ?? 400}
        lineHeight={props.lineHeight ?? 0}
        wrap={props.wrap ?? false}
      >
        {props.children}
      </text>
    </Show>
  );
}
