import {
  createTheme,
  darkTheme,
  getSystemTheme,
  getTheme,
  lightTheme,
  onSystemThemeChange,
  onThemeChange,
  setTheme as setCoreTheme,
  type Theme,
  type ThemeColors,
  type ThemeFont,
  type ThemeInput,
  type ThemeMode,
  type ThemeName,
  type ThemeOverrides,
  type ThemeSpace,
} from "@dui4/core/theme";
import { createSignal } from "solid-js";

const [theme, applyTheme] = createSignal<Theme>(getTheme());
onThemeChange(() => applyTheme(getTheme()));

export type { Theme, ThemeColors, ThemeFont, ThemeInput, ThemeMode, ThemeName, ThemeOverrides, ThemeSpace };
export { createTheme, darkTheme, getSystemTheme, lightTheme, onSystemThemeChange, theme };

export function setTheme(input: ThemeInput): void {
  setCoreTheme(input);
}
