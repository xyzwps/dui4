// Ant Design v6 design tokens (light and dark) exposed as a reactive Solid signal.

import type { Color } from "@dui4/core/spec";
import { getSystemTheme, onSystemThemeChange } from "@dui4/core/theme";
import { createSignal } from "solid-js";

export type AntdThemeMode = "light" | "dark";
export type AntdThemeSetting = AntdThemeMode | "system";

export interface AntdTheme {
  mode: AntdThemeMode;

  primary: Color;
  primaryHover: Color;
  primaryActive: Color;
  primaryBg: Color;
  primaryBgHover: Color;
  primaryBorder: Color;
  primaryBorderHover: Color;
  primaryText: Color;

  success: Color;
  successHover: Color;
  successActive: Color;
  successBg: Color;
  successBorder: Color;
  successText: Color;

  warning: Color;
  warningHover: Color;
  warningActive: Color;
  warningBg: Color;
  warningBorder: Color;
  warningText: Color;

  error: Color;
  errorHover: Color;
  errorActive: Color;
  errorBg: Color;
  errorBorder: Color;
  errorText: Color;

  info: Color;
  infoBg: Color;
  infoBorder: Color;
  infoText: Color;

  link: Color;
  linkHover: Color;
  linkActive: Color;

  text: Color;
  textSecondary: Color;
  textTertiary: Color;
  textQuaternary: Color;
  textDisabled: Color;
  textPlaceholder: Color;
  heading: Color;

  icon: Color;
  iconHover: Color;

  bgContainer: Color;
  bgContainerDisabled: Color;
  bgElevated: Color;
  bgLayout: Color;
  bgSpotlight: Color;
  bgMask: Color;
  bgTextHover: Color;
  bgTextActive: Color;

  fillAlter: Color;
  fillSecondary: Color;
  fillTertiary: Color;
  fillQuaternary: Color;

  border: Color;
  borderSecondary: Color;
  split: Color;
  white: Color;

  fontSize: number;
  fontSizeSM: number;
  fontSizeLG: number;
  fontSizeHeading1: number;
  fontSizeHeading2: number;
  fontSizeHeading3: number;
  fontSizeHeading4: number;
  fontSizeHeading5: number;

  lineHeight: number;
  lineHeightSM: number;
  lineHeightLG: number;
  lineHeightHeading1: number;
  lineHeightHeading2: number;
  lineHeightHeading3: number;
  lineHeightHeading4: number;
  lineHeightHeading5: number;
  fontWeightStrong: number;

  borderRadiusXS: number;
  borderRadiusSM: number;
  borderRadius: number;
  borderRadiusLG: number;
  borderRadiusXL: number;
  borderRadiusFull: number;

  controlHeight: number;
  controlHeightSM: number;
  controlHeightLG: number;

  paddingXXS: number;
  paddingXS: number;
  paddingSM: number;
  padding: number;
  paddingMD: number;
  paddingLG: number;
  paddingXL: number;
}

const typography = {
  fontSize: 14,
  fontSizeSM: 12,
  fontSizeLG: 16,
  fontSizeHeading1: 38,
  fontSizeHeading2: 30,
  fontSizeHeading3: 24,
  fontSizeHeading4: 20,
  fontSizeHeading5: 16,
  lineHeight: 22,
  lineHeightSM: 20,
  lineHeightLG: 24,
  lineHeightHeading1: 46,
  lineHeightHeading2: 38,
  lineHeightHeading3: 32,
  lineHeightHeading4: 28,
  lineHeightHeading5: 24,
  fontWeightStrong: 600,
};

const shape = {
  borderRadiusXS: 2,
  borderRadiusSM: 4,
  borderRadius: 6,
  borderRadiusLG: 8,
  borderRadiusXL: 16,
  borderRadiusFull: 9999,
  controlHeight: 32,
  controlHeightSM: 24,
  controlHeightLG: 40,
  paddingXXS: 4,
  paddingXS: 8,
  paddingSM: 12,
  padding: 16,
  paddingMD: 20,
  paddingLG: 24,
  paddingXL: 32,
};

export const lightAntdTheme: AntdTheme = {
  mode: "light",

  primary: "#1677ff",
  primaryHover: "#4096ff",
  primaryActive: "#0958d9",
  primaryBg: "#e6f4ff",
  primaryBgHover: "#bae0ff",
  primaryBorder: "#91caff",
  primaryBorderHover: "#69b1ff",
  primaryText: "#1677ff",

  success: "#52c41a",
  successHover: "#73d13d",
  successActive: "#389e0d",
  successBg: "#f6ffed",
  successBorder: "#b7eb8f",
  successText: "#389e0d",

  warning: "#faad14",
  warningHover: "#ffc53d",
  warningActive: "#d48806",
  warningBg: "#fffbe6",
  warningBorder: "#ffe58f",
  warningText: "#d48806",

  error: "#ff4d4f",
  errorHover: "#ff7875",
  errorActive: "#d9363e",
  errorBg: "#fff2f0",
  errorBorder: "#ffccc7",
  errorText: "#cf1322",

  info: "#1677ff",
  infoBg: "#e6f4ff",
  infoBorder: "#91caff",
  infoText: "#1677ff",

  link: "#1677ff",
  linkHover: "#4096ff",
  linkActive: "#0958d9",

  text: [0, 0, 0, 0.88],
  textSecondary: [0, 0, 0, 0.65],
  textTertiary: [0, 0, 0, 0.45],
  textQuaternary: [0, 0, 0, 0.25],
  textDisabled: [0, 0, 0, 0.25],
  textPlaceholder: [0, 0, 0, 0.25],
  heading: [0, 0, 0, 0.88],

  icon: [0, 0, 0, 0.45],
  iconHover: [0, 0, 0, 0.88],

  bgContainer: "#ffffff",
  bgContainerDisabled: [0, 0, 0, 0.04],
  bgElevated: "#ffffff",
  bgLayout: "#f5f5f5",
  bgSpotlight: "#ffffff",
  bgMask: [0, 0, 0, 0.45],
  bgTextHover: [0, 0, 0, 0.06],
  bgTextActive: [0, 0, 0, 0.15],

  fillAlter: [0, 0, 0, 0.02],
  fillSecondary: [0, 0, 0, 0.06],
  fillTertiary: [0, 0, 0, 0.04],
  fillQuaternary: [0, 0, 0, 0.02],

  border: "#d9d9d9",
  borderSecondary: "#f0f0f0",
  split: [0, 0, 0, 0.06],
  white: "#ffffff",

  ...typography,
  ...shape,
};

export const darkAntdTheme: AntdTheme = {
  mode: "dark",

  primary: "#1668dc",
  primaryHover: "#3c89e8",
  primaryActive: "#1554ad",
  primaryBg: "#111a2c",
  primaryBgHover: "#112545",
  primaryBorder: "#15325b",
  primaryBorderHover: "#15417e",
  primaryText: "#3c89e8",

  success: "#49aa19",
  successHover: "#6abe39",
  successActive: "#3c8f16",
  successBg: "#162312",
  successBorder: "#274916",
  successText: "#6abe39",

  warning: "#d89614",
  warningHover: "#e8b339",
  warningActive: "#b37f14",
  warningBg: "#2b2111",
  warningBorder: "#594214",
  warningText: "#e8b339",

  error: "#dc4446",
  errorHover: "#e86e6b",
  errorActive: "#ad393a",
  errorBg: "#2c1618",
  errorBorder: "#5b2526",
  errorText: "#e86e6b",

  info: "#1668dc",
  infoBg: "#111a2c",
  infoBorder: "#15325b",
  infoText: "#3c89e8",

  link: "#3c89e8",
  linkHover: "#5c9ce8",
  linkActive: "#1554ad",

  text: [1, 1, 1, 0.85],
  textSecondary: [1, 1, 1, 0.65],
  textTertiary: [1, 1, 1, 0.45],
  textQuaternary: [1, 1, 1, 0.25],
  textDisabled: [1, 1, 1, 0.25],
  textPlaceholder: [1, 1, 1, 0.25],
  heading: [1, 1, 1, 0.85],

  icon: [1, 1, 1, 0.45],
  iconHover: [1, 1, 1, 0.85],

  bgContainer: "#141414",
  bgContainerDisabled: [1, 1, 1, 0.08],
  bgElevated: "#1f1f1f",
  bgLayout: "#000000",
  bgSpotlight: "#424242",
  bgMask: [0, 0, 0, 0.45],
  bgTextHover: [1, 1, 1, 0.06],
  bgTextActive: [1, 1, 1, 0.15],

  fillAlter: [1, 1, 1, 0.04],
  fillSecondary: [1, 1, 1, 0.08],
  fillTertiary: [1, 1, 1, 0.04],
  fillQuaternary: [1, 1, 1, 0.02],

  border: "#424242",
  borderSecondary: "#303030",
  split: [1, 1, 1, 0.12],
  white: "#ffffff",

  ...typography,
  ...shape,
};

export function createAntdTheme(mode: AntdThemeMode = "light", overrides: Partial<AntdTheme> = {}): AntdTheme {
  return { ...(mode === "dark" ? darkAntdTheme : lightAntdTheme), ...overrides, mode };
}

const [antdTheme, setSignal] = createSignal<AntdTheme>(lightAntdTheme);
let followSystem = false;

export { antdTheme };

function paletteFor(mode: AntdThemeMode): AntdTheme {
  return mode === "dark" ? darkAntdTheme : lightAntdTheme;
}

export function setAntdTheme(input: AntdThemeSetting | Partial<AntdTheme>): void {
  if (typeof input === "string") {
    followSystem = input === "system";
    setSignal(paletteFor(input === "system" ? getSystemTheme() : input));
  } else {
    setSignal(createAntdTheme(antdTheme().mode, input));
  }
}

onSystemThemeChange(() => {
  if (followSystem) setSignal(paletteFor(getSystemTheme()));
});
