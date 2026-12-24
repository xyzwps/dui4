// Solid universal renderer adapter: translates compiled node primitives into dui4 TreeOp batches and maintains a JS-side tree mirror.

import type {
  ButtonSpec,
  ImageSpec,
  InputSpec,
  NodeKind,
  OverlaySpec,
  ScrollSpec,
  TextSpec,
  TreeOp,
  ViewSpec,
} from "@dui4/core/protocol";
import {
  ALIGN,
  type AlignInput,
  AXIS,
  type AxisInput,
  type Color,
  type DimInput,
  FIT,
  FOCUS_RING,
  FONT_STYLE,
  type FontStyleInput,
  type ImageFitInput,
  type InsetsInput,
  JUSTIFY,
  type JustifyInput,
  type StatefulColorInput,
  TEXT_DECORATION,
  type TextDecorationInput,
  toBorderWidth,
  toColorStates,
  toDim,
  toFontFamily,
  toInsets,
  toRgba,
  WINDOW_ROLE,
  type WindowRoleInput,
} from "@dui4/core/spec";
import type { Theme } from "@dui4/core/theme";
import type { Renderer } from "@solidjs/universal";
import { createRenderer } from "@solidjs/universal";
import { flush as flushSolid, untrack } from "solid-js";
import { setActiveRenderer } from "./instance";
import { theme } from "./theme";

export type HostKind = "view" | "text" | "image" | "button" | "input" | "scroll" | "overlay";

const HOST_KINDS = new Set<string>(["view", "text", "image", "button", "input", "scroll", "overlay"]);

export interface SolidNode {
  kind: HostKind;
  id: number;
  /** Plain text node produced by createTextNode; acts as a virtual fragment inside a text element and does not enter the dui4 tree */
  raw: boolean;
  props: Record<string, unknown>;
  children: SolidNode[];
  parent: SolidNode | null;
  container: boolean;
  /** Has entered the Rust-side tree as a real node */
  attached: boolean;
  wireKey: string;
}

export interface RendererSink {
  registerCallback(
    nodeId: number,
    slot: number,
    handler: ((text: string, x?: number, y?: number) => void) | null,
  ): number | null;
  releaseCallbacks(nodeId: number): void;
  patch(ops: TreeOp[]): void;
}

export interface SolidRenderer {
  renderer: Renderer<SolidNode>;
  root: SolidNode;
  flush(): void;
  markAllDirty(): void;
  dispose(): void;
}

function isTextEl(node: SolidNode): boolean {
  return !node.container && node.kind === "text";
}

function resolveAnchor(anchor: unknown): number | null {
  if (anchor == null) return null;
  if (typeof anchor === "number") return anchor;
  if (typeof anchor === "function") return resolveAnchor((anchor as () => unknown)());
  if (typeof anchor === "object") {
    const a = anchor as { id?: unknown; kind?: unknown };
    if (typeof a.id === "number" && typeof a.kind === "string") return a.id;
  }
  return null;
}

export function createSolidRenderer(options: { sink: RendererSink }): SolidRenderer {
  const { sink } = options;
  let nextNodeId = 1;
  let pendingOps: TreeOp[] = [];
  const dirty = new Set<SolidNode>();
  let scheduled = false;
  let disposed = false;

  const root: SolidNode = {
    kind: "view",
    id: 0,
    raw: false,
    props: {},
    children: [],
    parent: null,
    container: true,
    attached: true,
    wireKey: "",
  };

  function schedule(): void {
    if (scheduled || disposed) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      flush();
    });
  }

  function markDirty(node: SolidNode): void {
    if (!node.attached) return;
    dirty.add(node);
    schedule();
  }

  function newNode(kind: HostKind, raw: boolean): SolidNode {
    return {
      kind,
      id: nextNodeId++,
      raw,
      props: {},
      children: [],
      parent: null,
      container: false,
      attached: false,
      wireKey: "",
    };
  }

  function getTextContent(node: SolidNode): string {
    if (node.children.length > 0) {
      return node.children.map((c) => (c.raw ? String(c.props.content ?? "") : "")).join("");
    }
    return node.props.content == null ? "" : String(node.props.content);
  }

  function syncTextContent(parent: SolidNode): void {
    parent.props.content = getTextContent(parent);
    markDirty(parent);
  }

  function clearAttachedFlags(node: SolidNode): void {
    node.attached = false;
    sink.releaseCallbacks(node.id);
    for (const c of node.children) clearAttachedFlags(c);
  }

  function removeFromRust(node: SolidNode): void {
    if (!node.attached) {
      clearAttachedFlags(node);
      return;
    }
    pendingOps.push({ type: "remove", id: node.id });
    schedule();
    clearAttachedFlags(node);
  }

  function isRustChild(parent: SolidNode, node: SolidNode): boolean {
    if (sentinels.has(node)) return false;
    return !(isTextEl(parent) && node.raw);
  }

  function rustChildIndex(parent: SolidNode, node: SolidNode): number {
    let index = 0;
    for (const c of parent.children) {
      if (c === node) break;
      if (isRustChild(parent, c)) index++;
    }
    return index;
  }

  function attachSubtree(node: SolidNode, parent: SolidNode): void {
    if (sentinels.has(node)) {
      node.attached = false;
      return;
    }
    const wire = buildWire(node);
    node.wireKey = JSON.stringify(wire);
    node.attached = true;
    pendingOps.push({
      type: "insert",
      id: node.id,
      parent: parent.container ? null : parent.id,
      index: parent.container ? 0 : rustChildIndex(parent, node),
      node: wire,
    });
    schedule();
    for (const c of node.children) {
      if (!isRustChild(node, c)) continue;
      attachSubtree(c, node);
    }
  }

  function removeFromChildren(parent: SolidNode, node: SolidNode): void {
    const i = parent.children.indexOf(node);
    if (i >= 0) parent.children.splice(i, 1);
  }

  function createElement(tag: string, staticProps?: Record<string, unknown>): SolidNode {
    if (!HOST_KINDS.has(tag)) throw new Error(`[dui4] 不支持的标签：<${tag}>`);
    const node = newNode(tag as HostKind, false);
    if (staticProps) {
      for (const k in staticProps) {
        if (k === "ref" || k === "children") continue;
        node.props[k] = staticProps[k];
      }
    }
    return node;
  }

  function createTextNode(value: string): SolidNode {
    const node = newNode("text", true);
    node.props.content = String(value);
    return node;
  }

  const sentinels = new WeakSet<SolidNode>();

  function createSentinel(): SolidNode {
    const node = createTextNode("");
    sentinels.add(node);
    return node;
  }

  function replaceText(node: SolidNode, value: string): void {
    node.props.content = String(value);
    if (node.parent && isTextEl(node.parent)) {
      syncTextContent(node.parent);
    } else {
      markDirty(node);
    }
  }

  function setProperty(node: SolidNode, name: string, value: unknown): void {
    if (name === "children" || name === "ref") return;
    node.props[name] = value;
    if (node.raw && node.parent && isTextEl(node.parent)) {
      syncTextContent(node.parent);
    } else {
      markDirty(node);
    }
  }

  function insertNode(parent: SolidNode, node: SolidNode, anchor?: SolidNode | null): void {
    if (disposed || parent === node) return;

    if (isTextEl(parent)) {
      if (!node.raw) {
        console.error("[dui4] Text 只能包含文本内容");
        return;
      }
      const oldParent = node.parent;
      if (oldParent) {
        removeFromChildren(oldParent, node);
        if (isTextEl(oldParent)) syncTextContent(oldParent);
        if (node.attached) removeFromRust(node);
      }
      let at = anchor ? parent.children.indexOf(anchor) : -1;
      if (at < 0) at = parent.children.length;
      parent.children.splice(at, 0, node);
      node.parent = parent;
      node.attached = false;
      syncTextContent(parent);
      return;
    }

    const oldParent = node.parent;
    if (oldParent === parent) {
      const from = parent.children.indexOf(node);
      if (from >= 0) parent.children.splice(from, 1);
      let to = anchor ? parent.children.indexOf(anchor) : -1;
      if (to < 0) to = parent.children.length;
      parent.children.splice(to, 0, node);
      if (!parent.container && from !== to && node.attached && parent.attached) {
        pendingOps.push({ type: "move", id: node.id, parent: parent.id, index: rustChildIndex(parent, node) });
        schedule();
      }
      return;
    }

    let moveFromAttached = false;
    if (oldParent) {
      removeFromChildren(oldParent, node);
      if (isTextEl(oldParent)) syncTextContent(oldParent);
      if (node.attached) {
        const oldInRust = oldParent.container || oldParent.attached;
        const newInRust = parent.container || parent.attached;
        if (oldInRust && newInRust) {
          moveFromAttached = true;
        } else {
          removeFromRust(node);
        }
      }
    }

    if (parent.container) {
      if (parent.children.length > 0) {
        if (anchor && parent.children.includes(anchor)) {
          const olds = parent.children.slice();
          parent.children.length = 0;
          for (const old of olds) {
            old.parent = null;
            if (old.attached) removeFromRust(old);
          }
        } else {
          console.error("[dui4] 根节点只能有一个");
          return;
        }
      }
      parent.children.push(node);
      node.parent = parent;
      if (moveFromAttached) {
        pendingOps.push({ type: "move", id: node.id, parent: null, index: 0 });
        schedule();
      } else {
        node.attached = false;
        attachSubtree(node, parent);
      }
      return;
    }

    let at = anchor ? parent.children.indexOf(anchor) : -1;
    if (at < 0) at = parent.children.length;
    parent.children.splice(at, 0, node);
    node.parent = parent;
    if (moveFromAttached) {
      pendingOps.push({ type: "move", id: node.id, parent: parent.id, index: rustChildIndex(parent, node) });
      schedule();
    } else {
      node.attached = false;
      if (parent.attached) attachSubtree(node, parent);
    }
    if (node.raw) markDirty(node);
  }

  function removeNode(parent: SolidNode, node: SolidNode): void {
    if (disposed) return;
    const idx = parent.children.indexOf(node);
    if (idx < 0) return;
    parent.children.splice(idx, 1);
    if (isTextEl(parent)) {
      node.parent = null;
      node.attached = false;
      syncTextContent(parent);
      return;
    }
    node.parent = null;
    if (node.attached) removeFromRust(node);
    else clearAttachedFlags(node);
  }

  function getParentNode(node: SolidNode): SolidNode | undefined {
    return node.parent ?? undefined;
  }

  function getFirstChild(node: SolidNode): SolidNode | undefined {
    return node.children[0];
  }

  function getNextSibling(node: SolidNode): SolidNode | undefined {
    const parent = node.parent;
    if (!parent) return undefined;
    const i = parent.children.indexOf(node);
    return i >= 0 ? parent.children[i + 1] : undefined;
  }

  function buildWire(node: SolidNode): NodeKind {
    // Theme changes are marked dirty centrally by mount's listener; just take the current snapshot here
    const t: Theme = untrack(theme);
    const p = node.props;

    switch (node.kind) {
      case "view": {
        const spec: ViewSpec = {
          direction: AXIS[(p.direction as AxisInput | undefined) ?? "row"],
          justify: JUSTIFY[(p.justify as JustifyInput | undefined) ?? "start"],
          align: ALIGN[(p.align as AlignInput | undefined) ?? "stretch"],
          gap: (p.gap as number | undefined) ?? 0,
          padding: toInsets(p.padding as InsetsInput | number | undefined),
          margin: toInsets(p.margin as InsetsInput | number | undefined),
          background: p.background == null ? null : toRgba(p.background as Color),
          grow: (p.grow as number | undefined) ?? 0,
          width: toDim(p.width as DimInput | undefined),
          height: toDim(p.height as DimInput | undefined),
          radius: (p.radius as number | undefined) ?? 0,
          border_width: toBorderWidth(p.borderWidth as number | undefined, p.borderColor !== undefined),
          border_color: p.borderColor ? toRgba(p.borderColor as Color) : null,
          window_role: p.windowRole ? WINDOW_ROLE[p.windowRole as WindowRoleInput] : null,
        };
        return { type: "view", spec };
      }
      case "text": {
        const parent = node.parent;
        const underButton = parent !== null && parent.kind === "button" && !parent.container;
        const wrap = (p.wrap as boolean | undefined) ?? !underButton;
        const fontWeight = (p.fontWeight as number | undefined) ?? 400;
        const lineHeight = (p.lineHeight as number | undefined) ?? 0;
        const fontFamily = toFontFamily(p.fontFamily as string | undefined);
        const fontStyle = FONT_STYLE[(p.fontStyle as FontStyleInput | undefined) ?? "normal"];
        const letterSpacing = (p.letterSpacing as number | undefined) ?? 0;
        const textDecoration = TEXT_DECORATION[(p.textDecoration as TextDecorationInput | undefined) ?? "none"];
        if (node.raw) {
          const bp = underButton ? parent!.props : {};
          const spec: TextSpec = {
            content: String(p.content ?? ""),
            font_size:
              (p.fontSize as number | undefined) ??
              (bp.fontSize as number | undefined) ??
              (underButton ? t.font.button : t.font.base),
            color: toRgba(
              (p.color as Color | undefined) ??
                (bp.color as Color | undefined) ??
                (underButton ? t.colors.primaryText : t.colors.text),
            ),
            wrap,
            font_weight: fontWeight,
            line_height: lineHeight,
            font_family: fontFamily,
            font_style: fontStyle,
            letter_spacing: letterSpacing,
            text_decoration: textDecoration,
          };
          return { type: "text", spec };
        }
        const spec: TextSpec = {
          content: getTextContent(node),
          font_size: (p.fontSize as number | undefined) ?? t.font.base,
          color: toRgba((p.color as Color | undefined) ?? t.colors.text),
          wrap,
          font_weight: fontWeight,
          line_height: lineHeight,
          font_family: fontFamily,
          font_style: fontStyle,
          letter_spacing: letterSpacing,
          text_decoration: textDecoration,
        };
        return { type: "text", spec };
      }
      case "image": {
        const spec: ImageSpec = {
          src: String((p.src as string | undefined) ?? ""),
          width: toDim(p.width as DimInput | undefined),
          height: toDim(p.height as DimInput | undefined),
          fit: FIT[(p.fit as ImageFitInput | undefined) ?? "contain"],
        };
        return { type: "image", spec };
      }
      case "button": {
        const onPress = typeof p.onPress === "function" ? (p.onPress as () => void) : null;
        const onHover = typeof p.onHover === "function" ? (p.onHover as (hovered: boolean) => void) : null;
        const onFocus = typeof p.onFocus === "function" ? (p.onFocus as (focused: boolean) => void) : null;
        const spec: ButtonSpec = {
          background: toColorStates(p.background as StatefulColorInput | undefined, t.colors.primary),
          color: toRgba((p.color as Color | undefined) ?? t.colors.primaryText),
          font_size: (p.fontSize as number | undefined) ?? t.font.button,
          padding: toInsets(
            (p.padding as InsetsInput | number | undefined) ?? {
              top: t.space.sm,
              right: t.space.lg,
              bottom: t.space.sm,
              left: t.space.lg,
            },
          ),
          margin: toInsets(p.margin as InsetsInput | number | undefined),
          width: toDim(p.width as DimInput | undefined),
          justify: JUSTIFY[(p.justify as JustifyInput | undefined) ?? "center"],
          on_press: sink.registerCallback(node.id, 0, onPress ? () => onPress() : null),
          on_hover: sink.registerCallback(node.id, 1, onHover ? (text) => onHover(text === "1") : null),
          on_focus: sink.registerCallback(node.id, 2, onFocus ? (text) => onFocus(text === "1") : null),
          border_width: toBorderWidth(p.borderWidth as number | undefined, p.borderColor !== undefined),
          border_color:
            p.borderColor === undefined ? null : toColorStates(p.borderColor as StatefulColorInput, [0, 0, 0, 0]),
          ring_width: (p.ringWidth as number | undefined) ?? 2,
          ring_offset: (p.ringOffset as number | undefined) ?? 2,
          ring_color: p.ringColor === undefined ? null : toColorStates(p.ringColor as StatefulColorInput, FOCUS_RING),
          radius: (p.radius as number | undefined) ?? 0,
          height: toDim(p.height as DimInput | undefined),
          grow: (p.grow as number | undefined) ?? 0,
          window_role: p.windowRole ? WINDOW_ROLE[p.windowRole as WindowRoleInput] : null,
        };
        return { type: "button", spec };
      }
      case "input": {
        const onChange = typeof p.onChange === "function" ? (p.onChange as (text: string) => void) : null;
        const onSubmit = typeof p.onSubmit === "function" ? (p.onSubmit as (text: string) => void) : null;
        const onHover = typeof p.onHover === "function" ? (p.onHover as (hovered: boolean) => void) : null;
        const onFocus = typeof p.onFocus === "function" ? (p.onFocus as (focused: boolean) => void) : null;
        const spec: InputSpec = {
          value: String((p.value as string | undefined) ?? ""),
          placeholder: String((p.placeholder as string | undefined) ?? ""),
          font_size: (p.fontSize as number | undefined) ?? t.font.input,
          color: toRgba((p.color as Color | undefined) ?? t.colors.text),
          placeholder_color: toRgba((p.placeholderColor as Color | undefined) ?? t.colors.placeholder),
          background: toColorStates(p.background as StatefulColorInput | undefined, t.colors.inputBackground),
          caret_color: toRgba((p.caretColor as Color | undefined) ?? t.colors.caret),
          selection_color: toRgba((p.selectionColor as Color | undefined) ?? t.colors.selection),
          padding: toInsets(
            (p.padding as InsetsInput | number | undefined) ?? {
              top: t.space.sm,
              right: t.space.md,
              bottom: t.space.sm,
              left: t.space.md,
            },
          ),
          margin: toInsets(p.margin as InsetsInput | number | undefined),
          width: toDim(p.width as DimInput | undefined),
          height: toDim((p.height as DimInput | undefined) ?? 38),
          grow: (p.grow as number | undefined) ?? 0,
          wrap: Boolean((p.wrap as boolean | undefined) ?? false),
          on_change: sink.registerCallback(node.id, 1, onChange ? (text) => onChange(text) : null),
          on_submit: sink.registerCallback(node.id, 2, onSubmit ? (text) => onSubmit(text) : null),
          on_hover: sink.registerCallback(node.id, 3, onHover ? (text) => onHover(text === "1") : null),
          on_focus: sink.registerCallback(node.id, 4, onFocus ? (text) => onFocus(text === "1") : null),
          radius: (p.radius as number | undefined) ?? 0,
          border_width: toBorderWidth(p.borderWidth as number | undefined, p.borderColor !== undefined),
          border_color:
            p.borderColor === undefined ? null : toColorStates(p.borderColor as StatefulColorInput, [0, 0, 0, 0]),
          ring_width: (p.ringWidth as number | undefined) ?? 2,
          ring_offset: (p.ringOffset as number | undefined) ?? 2,
          ring_color: p.ringColor === undefined ? null : toColorStates(p.ringColor as StatefulColorInput, FOCUS_RING),
          font_weight: (p.fontWeight as number | undefined) ?? 400,
          font_family: toFontFamily(p.fontFamily as string | undefined),
          font_style: FONT_STYLE[(p.fontStyle as FontStyleInput | undefined) ?? "normal"],
          letter_spacing: (p.letterSpacing as number | undefined) ?? 0,
          text_decoration: TEXT_DECORATION[(p.textDecoration as TextDecorationInput | undefined) ?? "none"],
        };
        return { type: "input", spec };
      }
      case "scroll": {
        const onScroll = typeof p.onScroll === "function" ? (p.onScroll as (x: number, y: number) => void) : null;
        const spec: ScrollSpec = {
          width: toDim(p.width as DimInput | undefined),
          height: toDim((p.height as DimInput | undefined) ?? 200),
          grow: (p.grow as number | undefined) ?? 0,
          padding: toInsets(p.padding as InsetsInput | number | undefined),
          gap: (p.gap as number | undefined) ?? 0,
          background: p.background == null ? null : toRgba(p.background as Color),
          radius: (p.radius as number | undefined) ?? 0,
          border_width: toBorderWidth(p.borderWidth as number | undefined, p.borderColor !== undefined),
          border_color: p.borderColor ? toRgba(p.borderColor as Color) : null,
          on_scroll: sink.registerCallback(node.id, 0, onScroll ? (_text, x = 0, y = 0) => onScroll(x, y) : null),
        };
        return { type: "scroll", spec };
      }
      case "overlay": {
        const onDismiss = typeof p.onDismiss === "function" ? (p.onDismiss as () => void) : null;
        const spec: OverlaySpec = {
          open: Boolean(p.open),
          anchor: resolveAnchor(p.anchor),
          placement: p.placement === "above" ? 1 : 0,
          offset: (p.offset as number | undefined) ?? 6,
          on_dismiss: sink.registerCallback(node.id, 0, onDismiss ? () => onDismiss() : null),
          background:
            p.background === undefined
              ? toRgba(t.colors.overlayBackground)
              : p.background === null
                ? null
                : toRgba(p.background as Color),
          padding: toInsets((p.padding as InsetsInput | number | undefined) ?? t.space.sm),
          gap: (p.gap as number | undefined) ?? t.space.xs,
          width: toDim(p.width as DimInput | undefined),
          radius: (p.radius as number | undefined) ?? 0,
          border_width: toBorderWidth(p.borderWidth as number | undefined, p.borderColor !== undefined),
          border_color: p.borderColor ? toRgba(p.borderColor as Color) : null,
        };
        return { type: "overlay", spec };
      }
    }
  }

  function flush(): void {
    if (disposed) {
      pendingOps = [];
      dirty.clear();
      return;
    }
    flushSolid();
    if (disposed) {
      pendingOps = [];
      dirty.clear();
      return;
    }
    if (pendingOps.length === 0 && dirty.size === 0) return;
    const ops = pendingOps;
    pendingOps = [];
    const queue = Array.from(dirty);
    dirty.clear();
    const queued = new Set(queue);
    for (let i = 0; i < queue.length; i++) {
      const node = queue[i]!;
      if (!node.attached) continue;
      const wire = buildWire(node);
      if (node.kind === "button") {
        for (const c of node.children) {
          if (c.raw && !queued.has(c)) {
            queued.add(c);
            queue.push(c);
          }
        }
      }
      const key = JSON.stringify(wire);
      if (key === node.wireKey) continue;
      node.wireKey = key;
      ops.push({ type: "update", id: node.id, node: wire });
    }
    if (ops.length > 0) sink.patch(ops);
  }

  function markAllDirty(): void {
    const visit = (node: SolidNode): void => {
      if (node !== root && node.attached) dirty.add(node);
      for (const c of node.children) visit(c);
    };
    visit(root);
    if (dirty.size > 0) schedule();
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    pendingOps = [];
    dirty.clear();
    setActiveRenderer(null);
  }

  const renderer = createRenderer<SolidNode>({
    createElement,
    createTextNode,
    createSentinel,
    isTextNode: (node) => node.raw,
    replaceText,
    insertNode,
    removeNode,
    setProperty,
    getParentNode,
    getFirstChild,
    getNextSibling,
  });

  const instance: SolidRenderer = {
    renderer,
    root,
    flush,
    markAllDirty,
    dispose,
  };
  setActiveRenderer(instance);
  return instance;
}
