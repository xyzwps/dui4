// Design tokens: colors/font sizes/spacing not explicitly set by a component default to the active theme; switching themes triggers a re-render.

import type { NamedColor } from "./colors";

export type Color = readonly [number, number, number, number] | `#${string}` | NamedColor;

export interface ThemeColors {
  background: Color;
  surface: Color;
  surfaceAlt: Color;
  text: Color;
  textMuted: Color;
  primary: Color;
  primaryText: Color;
  inputBackground: Color;
  placeholder: Color;
  caret: Color;
  selection: Color;
  overlayBackground: Color;
}

export interface ThemeFont {
  small: number;
  base: number;
  button: number;
  input: number;
  large: number;
}

export interface ThemeSpace {
  xs: number;
  sm: number;
  md: number;
  lg: number;
  xl: number;
}

export interface Theme {
  colors: ThemeColors;
  font: ThemeFont;
  space: ThemeSpace;
}

export interface ThemeOverrides {
  colors?: Partial<ThemeColors>;
  font?: Partial<ThemeFont>;
  space?: Partial<ThemeSpace>;
}

export type ThemeName = "dark" | "light";
export type ThemeMode = ThemeName | "system";
export type ThemeInput = Theme | ThemeMode;

export const darkTheme: Theme = {
  colors: {
    background: [0.11, 0.11, 0.13, 1],
    surface: [0.15, 0.155, 0.185, 1],
    surfaceAlt: [0.24, 0.26, 0.33, 1],
    text: [235 / 255, 236 / 255, 244 / 255, 1],
    textMuted: [150 / 255, 156 / 255, 172 / 255, 1],
    primary: [0.25, 0.45, 0.9, 1],
    primaryText: [245 / 255, 245 / 255, 250 / 255, 1],
    inputBackground: [0.11, 0.115, 0.14, 1],
    placeholder: [120 / 255, 126 / 255, 142 / 255, 1],
    caret: [0.72, 0.83, 1, 1],
    selection: [0.3, 0.48, 0.9, 0.45],
    overlayBackground: [0.17, 0.18, 0.22, 0.98],
  },
  font: { small: 13, base: 15, button: 16, input: 15, large: 22 },
  space: { xs: 4, sm: 8, md: 10, lg: 16, xl: 24 },
};

export const lightTheme: Theme = {
  colors: {
    background: [0.96, 0.965, 0.98, 1],
    surface: [1, 1, 1, 1],
    surfaceAlt: [0.9, 0.91, 0.94, 1],
    text: [0.09, 0.1, 0.13, 1],
    textMuted: [0.37, 0.4, 0.46, 1],
    primary: [0.2, 0.42, 0.88, 1],
    primaryText: [1, 1, 1, 1],
    inputBackground: [1, 1, 1, 1],
    placeholder: [0.52, 0.55, 0.61, 1],
    caret: [0.2, 0.42, 0.88, 1],
    selection: [0.2, 0.42, 0.88, 0.3],
    overlayBackground: [1, 1, 1, 0.98],
  },
  font: { ...darkTheme.font },
  space: { ...darkTheme.space },
};

let activeTheme: Theme = darkTheme;
let selectedTheme: ThemeInput = darkTheme;
let systemTheme: ThemeName = "dark";
const listeners = new Set<() => void>();
const systemListeners = new Set<() => void>();

export function createTheme(overrides: ThemeOverrides = {}): Theme {
  return {
    colors: { ...darkTheme.colors, ...overrides.colors },
    font: { ...darkTheme.font, ...overrides.font },
    space: { ...darkTheme.space, ...overrides.space },
  };
}

export function resolveTheme(theme: ThemeInput): Theme {
  if (theme === "system") return systemTheme === "dark" ? darkTheme : lightTheme;
  return theme === "dark" ? darkTheme : theme === "light" ? lightTheme : theme;
}

export function getTheme(): Theme {
  return activeTheme;
}

export function setTheme(theme: ThemeInput): void {
  selectedTheme = theme;
  const next = resolveTheme(theme);
  if (next === activeTheme) return;
  activeTheme = next;
  for (const fn of [...listeners]) fn();
}

export function onThemeChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function getSystemTheme(): ThemeName {
  return systemTheme;
}

export function onSystemThemeChange(fn: () => void): () => void {
  systemListeners.add(fn);
  return () => {
    systemListeners.delete(fn);
  };
}

// Host-driven: reflects the OS appearance; only changes the active theme while "system" is selected.
export function setSystemTheme(mode: ThemeName): void {
  if (systemTheme === mode) return;
  systemTheme = mode;
  for (const fn of [...systemListeners]) fn();
  if (selectedTheme !== "system") return;
  const next = resolveTheme("system");
  if (next === activeTheme) return;
  activeTheme = next;
  for (const fn of [...listeners]) fn();
}
