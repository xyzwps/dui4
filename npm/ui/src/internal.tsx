// Shared internal helpers for @dui4/ui components.

import { type Color, type FontStyleInput, type TextDecorationInput, toRgba } from "@dui4/core/spec";
import type { Element as SolidElement } from "solid-js";
import { Show } from "solid-js";
import dui4Logo from "./assets/dui4-logo.png";
import blackCheckIcon from "./assets/icons/black/check.png";
import blackCloseIcon from "./assets/icons/black/close.png";
import blackDownIcon from "./assets/icons/black/down.png";
import blackMaximizeIcon from "./assets/icons/black/maximize.png";
import blackMinimizeIcon from "./assets/icons/black/minimize.png";
import blackMoonIcon from "./assets/icons/black/moon.png";
import blackRestoreIcon from "./assets/icons/black/restore.png";
import blackSunIcon from "./assets/icons/black/sun.png";
import blackSunMoonIcon from "./assets/icons/black/sun-moon.png";
import whiteCheckIcon from "./assets/icons/white/check.png";
import whiteCloseIcon from "./assets/icons/white/close.png";
import whiteDownIcon from "./assets/icons/white/down.png";
import whiteErrorIcon from "./assets/icons/white/error.png";
import whiteInfoIcon from "./assets/icons/white/info.png";
import whiteMaximizeIcon from "./assets/icons/white/maximize.png";
import whiteMinimizeIcon from "./assets/icons/white/minimize.png";
import whiteMoonIcon from "./assets/icons/white/moon.png";
import whiteRestoreIcon from "./assets/icons/white/restore.png";
import whiteSuccessIcon from "./assets/icons/white/success.png";
import whiteSunIcon from "./assets/icons/white/sun.png";
import whiteSunMoonIcon from "./assets/icons/white/sun-moon.png";
import whiteWarningIcon from "./assets/icons/white/warning.png";
import { antdTheme } from "./theme";

export const transparent: Color = [0, 0, 0, 0];

// Brand logo src, resolved relative to the bundled dist entry like other assets.
export const DUI4_LOGO_SRC = dui4Logo;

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

export type IconName =
  | "info"
  | "success"
  | "warning"
  | "error"
  | "check"
  | "down"
  | "close"
  | "minimize"
  | "maximize"
  | "restore"
  | "sun"
  | "moon"
  | "sun-moon";

export type IconTone = "theme" | "black" | "white";

export interface IconProps {
  name: IconName;
  size: number;
  tone?: IconTone;
}

// Status glyphs only ship in white because they always sit on a semantic-colored circle.
const BLACK_ICON_SRC: Partial<Record<IconName, string>> = {
  check: blackCheckIcon,
  down: blackDownIcon,
  close: blackCloseIcon,
  minimize: blackMinimizeIcon,
  maximize: blackMaximizeIcon,
  restore: blackRestoreIcon,
  sun: blackSunIcon,
  moon: blackMoonIcon,
  "sun-moon": blackSunMoonIcon,
};

const WHITE_ICON_SRC: Record<IconName, string> = {
  info: whiteInfoIcon,
  success: whiteSuccessIcon,
  warning: whiteWarningIcon,
  error: whiteErrorIcon,
  check: whiteCheckIcon,
  down: whiteDownIcon,
  close: whiteCloseIcon,
  minimize: whiteMinimizeIcon,
  maximize: whiteMaximizeIcon,
  restore: whiteRestoreIcon,
  sun: whiteSunIcon,
  moon: whiteMoonIcon,
  "sun-moon": whiteSunMoonIcon,
};

// Icons ship as black and white PNG sets so glyph geometry stays consistent across platforms
// without runtime tinting; the theme picks the matching color.
export function Icon(props: IconProps): SolidElement {
  const tone = () => {
    if (props.tone && props.tone !== "theme") return props.tone;
    return antdTheme().mode === "dark" ? "white" : "black";
  };
  const src = () => {
    if (tone() === "black") return BLACK_ICON_SRC[props.name] ?? WHITE_ICON_SRC[props.name];
    return WHITE_ICON_SRC[props.name];
  };
  return <image src={src()} width={props.size} height={props.size} fit="contain" />;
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
