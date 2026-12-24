// TS runtime: signals stored in hook slots, virtual tree diffing, and lifecycle integration with the native window.

import { Host } from "./host";
import type { TreeOp } from "./protocol";
import { onThemeChange, type ThemeInput } from "./theme";
import { buildNodeKind, type VNode } from "./vdom";

export type Component = () => VNode;

export interface Signal<T> {
  (): T;
  (value: T | ((prev: T) => T)): T;
}

export interface MountOptions {
  title: string;
  width: number;
  height: number;
  decorations?: boolean;
  theme?: ThemeInput;
  onClose?: () => void;
}

export interface App {
  close(): void;
  readonly closed: boolean;
}

interface SignalSlot {
  value: unknown;
  fn: Signal<unknown>;
}

let currentSlots: SignalSlot[] = [];
let currentIndex = 0;
let activeDirty: () => void = () => {};

// Claim slots in call order (like hooks): the same slot yields the same signal on subsequent renders.
export function signal<T>(initial: T): Signal<T> {
  const index = currentIndex++;
  const existing = currentSlots[index];
  if (existing) return existing.fn as Signal<T>;
  const rec = { value: initial as unknown } as { value: unknown; fn: Signal<unknown> };
  const dirty = activeDirty;
  rec.fn = ((...args: unknown[]): unknown => {
    if (args.length === 0) return rec.value;
    const input = args[0];
    const next = typeof input === "function" ? (input as (prev: unknown) => unknown)(rec.value) : input;
    if (!Object.is(next, rec.value)) {
      rec.value = next;
      dirty();
    }
    return next;
  }) as Signal<unknown>;
  currentSlots[index] = rec;
  return rec.fn as Signal<T>;
}

export function mount(component: Component, options: MountOptions): App {
  const slots: SignalSlot[] = [];
  let prevRoot: VNode | null = null;
  let nextNodeId = 1;
  let scheduled = false;
  let stopTheme: (() => void) | null = null;

  const host = Host.open({
    title: options.title,
    width: options.width,
    height: options.height,
    decorations: options.decorations,
    theme: options.theme,
    onClose: () => {
      stopTheme?.();
      stopTheme = null;
      options.onClose?.();
    },
  });

  const requestRender = (): void => {
    if (host.closed || scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      if (!host.closed) renderNow();
    });
  };

  function register(
    nodeId: number,
    slot: number,
    handler: ((text: string, x?: number, y?: number) => void) | null,
  ): number | null {
    return host.registerCallback(nodeId, slot, handler);
  }

  function insertNewNode(parent: number | null, child: VNode, index: number, ops: TreeOp[]): void {
    const id = nextNodeId++;
    child._id = id;
    if (child.ref) child.ref.current = id;
    const wire = buildNodeKind(child, id, register);
    child._wire = wire;
    ops.push({ type: "insert", id, parent, index, node: wire });
    child.children.forEach((c, i) => {
      insertNewNode(id, c, i, ops);
    });
  }

  function releaseSubtree(node: VNode): void {
    const id = node._id;
    if (id !== undefined) {
      host.releaseCallbacks(id);
      if (node.ref && node.ref.current === id) node.ref.current = null;
    }
    for (const c of node.children) releaseSubtree(c);
  }

  function removeSubtree(node: VNode, ops: TreeOp[]): void {
    if (node._id !== undefined) ops.push({ type: "remove", id: node._id });
    releaseSubtree(node);
  }

  function reconcileMatched(prev: VNode, next: VNode, ops: TreeOp[]): VNode {
    const id = prev._id!;
    next._id = id;
    if (next.ref) next.ref.current = id;
    const wire = buildNodeKind(next, id, register);
    next._wire = wire;
    if (JSON.stringify(wire) !== JSON.stringify(prev._wire)) {
      ops.push({ type: "update", id, node: wire });
    }
    next.children = reconcileChildren(id, prev.children, next.children, ops);
    return next;
  }

  function reconcileChildren(parentId: number, prev: VNode[], next: VNode[], ops: TreeOp[]): VNode[] {
    const used = new Set<VNode>();
    const prevByKey = new Map<string, VNode>();
    for (const p of prev) if (p.key !== null) prevByKey.set(p.key, p);

    const matched: (VNode | null)[] = next.map((n, i) => {
      let old: VNode | null = null;
      if (n.key !== null) {
        const cand = prevByKey.get(n.key);
        if (cand && !used.has(cand) && cand.kind === n.kind) old = cand;
      } else {
        const cand = prev[i];
        if (cand && !used.has(cand) && cand.key === null && cand.kind === n.kind) old = cand;
      }
      if (old) used.add(old);
      return old;
    });

    for (const p of prev) if (!used.has(p)) removeSubtree(p, ops);

    // Emulate the remote's current child order so the indices of emitted Insert/Move ops stay valid as Rust applies them one by one
    const list: number[] = [];
    for (const p of prev) if (used.has(p)) list.push(p._id!);

    const result: VNode[] = [];
    for (let i = 0; i < next.length; i++) {
      const old = matched[i]!;
      const n = next[i]!;
      if (old) {
        const id = old._id!;
        const cur = list.indexOf(id);
        if (cur !== i) {
          list.splice(cur, 1);
          list.splice(i, 0, id);
          ops.push({ type: "move", id, parent: parentId, index: i });
        }
        result.push(reconcileMatched(old, n, ops));
      } else {
        const id = nextNodeId++;
        n._id = id;
        if (n.ref) n.ref.current = id;
        const wire = buildNodeKind(n, id, register);
        n._wire = wire;
        list.splice(i, 0, id);
        ops.push({ type: "insert", id, parent: parentId, index: i, node: wire });
        n.children.forEach((c, j) => {
          insertNewNode(id, c, j, ops);
        });
        result.push(n);
      }
    }
    return result;
  }

  function reconcileRoot(prev: VNode | null, next: VNode, ops: TreeOp[]): VNode {
    if (prev && prev.kind === next.kind && prev.key === next.key) {
      return reconcileMatched(prev, next, ops);
    }
    if (prev) removeSubtree(prev, ops);
    const id = nextNodeId++;
    next._id = id;
    if (next.ref) next.ref.current = id;
    const wire = buildNodeKind(next, id, register);
    next._wire = wire;
    ops.push({ type: "insert", id, parent: null, index: 0, node: wire });
    next.children.forEach((c, i) => {
      insertNewNode(id, c, i, ops);
    });
    return next;
  }

  function renderNow(): void {
    currentSlots = slots;
    currentIndex = 0;
    activeDirty = requestRender;
    let root: VNode;
    try {
      root = component();
    } catch (err) {
      console.error("[dui4] 组件渲染失败：", err);
      return;
    } finally {
      activeDirty = () => {};
    }
    if (!root || typeof root !== "object" || typeof (root as { kind?: unknown }).kind !== "string") {
      console.error("[dui4] 组件必须返回一个 VNode");
      return;
    }
    const ops: TreeOp[] = [];
    prevRoot = reconcileRoot(prevRoot, root, ops);
    if (ops.length > 0) host.patch(ops);
  }

  const app: App = {
    close(): void {
      host.close();
    },
    get closed(): boolean {
      return host.closed;
    },
  };

  stopTheme = onThemeChange(requestRender);
  renderNow();
  return app;
}
