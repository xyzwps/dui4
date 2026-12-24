// @dui4/solid public entry: mounts the runtime, theme, and the host primitives required by the Solid compiler; built-in components use lowercase JSX tags.

import type { RendererEffectOptions } from "@solidjs/universal";
import { createMemo, createRenderEffect, getOwner, untrack } from "solid-js";
import { getActiveRenderer } from "./instance";
import type { SolidNode } from "./renderer";

export { listFonts } from "@dui4/core/fonts";
export {
  createComponent,
  Errored,
  For,
  Loading,
  Match,
  merge as mergeProps,
  Repeat,
  Reveal,
  Show,
  Switch,
} from "solid-js";
export type {
  AnchorInput,
  ButtonProps,
  ImageProps,
  InputProps,
  OverlayProps,
  RefInput,
  ScrollProps,
  TextProps,
  ViewProps,
} from "./components";
export type { HostKind, SolidNode } from "./renderer";
export type { App, Component, MountOptions } from "./runtime";
export { mount } from "./runtime";
export type {
  Theme,
  ThemeColors,
  ThemeFont,
  ThemeInput,
  ThemeMode,
  ThemeName,
  ThemeOverrides,
  ThemeSpace,
} from "./theme";
export {
  createTheme,
  darkTheme,
  getSystemTheme,
  lightTheme,
  onSystemThemeChange,
  setTheme,
  theme,
} from "./theme";
export { closeWindow, minimizeWindow, toggleMaximizeWindow, windowMaximized } from "./window";

const effectOptions = { transparent: true, sync: true } as const;
const syncMemoOptions = { sync: true } as const;

export function effect<T>(
  fn: (prev?: T) => T,
  effectFn: (value: T, prev?: T) => void,
  options?: RendererEffectOptions,
): void {
  createRenderEffect(
    fn as (prev: undefined | T) => T,
    effectFn as (value: T, prev?: T) => void,
    options ? { sync: true, ...options, transparent: true } : effectOptions,
  );
}

export function memo<T>(fn: () => T): () => T {
  return getOwner() ? createMemo(() => fn(), syncMemoOptions) : fn;
}

type RefFn = (element: SolidNode) => void;

export function applyRef(r: RefFn | RefFn[], element: SolidNode): void {
  if (Array.isArray(r)) {
    (r as unknown[]).flat(Infinity).forEach((f) => {
      if (typeof f === "function") (f as RefFn)(element);
    });
  } else if (typeof r === "function") {
    r(element);
  }
}

export function ref(fn: () => RefFn | RefFn[], element: SolidNode): void {
  const resolved = untrack(fn);
  applyRef(resolved, element);
}

export function createElement(tag: string, staticProps?: Record<string, unknown>): SolidNode {
  return getActiveRenderer().renderer.createElement(tag, staticProps);
}

export function createTextNode(value: string): SolidNode {
  return getActiveRenderer().renderer.createTextNode(value);
}

export function insertNode(parent: SolidNode, node: SolidNode, anchor?: SolidNode): void {
  getActiveRenderer().renderer.insertNode(parent, node, anchor);
}

export function insert<T>(
  parent: SolidNode,
  accessor: (() => T) | T,
  marker?: SolidNode | null,
  initial?: unknown,
  options?: RendererEffectOptions,
): SolidNode {
  return getActiveRenderer().renderer.insert(parent, accessor, marker, initial, options);
}

export function spread<T extends object>(
  node: SolidNode,
  accessor: T | (() => T) | (T | (() => T) | null | undefined)[] | null | undefined,
  skipChildren?: boolean,
  options?: RendererEffectOptions,
): void {
  getActiveRenderer().renderer.spread(node, accessor, skipChildren, options);
}

export function setProp<T>(node: SolidNode, name: string, value: T, prev?: T): T {
  return getActiveRenderer().renderer.setProp(node, name, value, prev);
}
