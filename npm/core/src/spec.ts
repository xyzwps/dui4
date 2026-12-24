// Protocol spec conversion helpers: normalize ergonomic camelCase input into the protocol's enums/structs.

import { namedColorHex } from "./colors";
import type {
  Axis,
  ColorStates,
  CrossAlign,
  Dim,
  FontStyle,
  ImageFit,
  Insets,
  MainAlign,
  Rgba,
  TextDecoration,
  WindowRole,
} from "./protocol";
import type { Color } from "./theme";

export type { Color };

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
export type ImageFitInput = "contain" | "cover" | "fill";
export type FontStyleInput = "normal" | "italic" | "oblique";
export type TextDecorationInput = "none" | "underline" | "line-through" | "overline";
export type WindowRoleInput = "drag" | "minimize" | "maximize" | "close";

/** State-keyed style slots; `normal` falls back to the theme when omitted. */
export interface StatesInput<T> {
  normal?: T;
  hover?: T;
  active?: T;
  focus?: T;
}
/** Plain value, or per-state map: `background="red"` / `background={{ hover: "blue" }}` */
export type StatesValue<T> = T | StatesInput<T>;
export type ColorStatesInput = StatesInput<Color>;
export type StatefulColorInput = StatesValue<Color>;

export const AXIS: Record<AxisInput, Axis> = {
  row: 0,
  "row-reverse": 1,
  column: 2,
  "column-reverse": 3,
};

export const JUSTIFY: Record<JustifyInput, MainAlign> = {
  start: 0,
  end: 1,
  center: 2,
  "space-between": 3,
  "space-around": 4,
  "space-evenly": 5,
};

export const ALIGN: Record<AlignInput, CrossAlign> = {
  start: 0,
  end: 1,
  center: 2,
  stretch: 3,
};

export const FIT: Record<ImageFitInput, ImageFit> = {
  contain: 0,
  cover: 1,
  fill: 2,
};

export const FONT_STYLE: Record<FontStyleInput, FontStyle> = {
  normal: 0,
  italic: 1,
  oblique: 2,
};

export const TEXT_DECORATION: Record<TextDecorationInput, TextDecoration> = {
  none: 0,
  underline: 1,
  "line-through": 2,
  overline: 3,
};

export const WINDOW_ROLE: Record<WindowRoleInput, WindowRole> = {
  drag: 0,
  minimize: 1,
  maximize: 2,
  close: 3,
};

/** Default focus ring color; mirrors FOCUS_RING in crates/dui4-widgets/src/element.rs. */
export const FOCUS_RING: [number, number, number, number] = [0.5, 0.7, 1.0, 1];

export function toRgba(c: Color): Rgba {
  if (typeof c === "string") {
    const s = c.trim();
    const hex = s.startsWith("#") ? s : namedColorHex(s);
    const match = hex ? /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex) : null;
    if (!match) throw new Error(`不支持的颜色写法：${c}`);
    const value = match[1]!.length === 3 ? match[1]!.replace(/./g, (ch) => ch + ch) : match[1]!;
    return {
      r: Number.parseInt(value.slice(0, 2), 16) / 255,
      g: Number.parseInt(value.slice(2, 4), 16) / 255,
      b: Number.parseInt(value.slice(4, 6), 16) / 255,
      a: 1,
    };
  }
  return { r: c[0], g: c[1], b: c[2], a: c[3] };
}

export function toInsets(v: InsetsInput | number | undefined): Insets {
  if (v === undefined) return { top: 0, right: 0, bottom: 0, left: 0 };
  if (typeof v === "number") return { top: v, right: v, bottom: v, left: v };
  return { top: v.top ?? 0, right: v.right ?? 0, bottom: v.bottom ?? 0, left: v.left ?? 0 };
}

export function toDim(v: DimInput | undefined): Dim {
  if (v === undefined || v === "auto") return { t: 0 };
  if (typeof v === "number") return { t: 1, v };
  const s = v.trim();
  if (s.endsWith("%")) return { t: 2, v: Number.parseFloat(s) / 100 };
  throw new Error(`不支持的尺寸写法：${v}`);
}

export function toBorderWidth(width: number | undefined, hasColor: boolean): number {
  return width ?? (hasColor ? 1 : 0);
}

export function toFontFamily(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const trimmed = v.trim();
  return trimmed.length === 0 ? null : trimmed;
}

const STATE_KEYS = ["normal", "hover", "active", "focus"] as const;

function isStateMap(v: unknown): v is Record<(typeof STATE_KEYS)[number], unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v) && STATE_KEYS.some((k) => k in v);
}

export function toColorStates(v: StatefulColorInput | undefined, fallback: Color): ColorStates {
  const s: ColorStatesInput = isStateMap(v) ? (v as ColorStatesInput) : { normal: v as Color | undefined };
  return {
    normal: toRgba(s.normal ?? fallback),
    hover: s.hover ? toRgba(s.hover) : null,
    active: s.active ? toRgba(s.active) : null,
    focus: s.focus ? toRgba(s.focus) : null,
  };
}
