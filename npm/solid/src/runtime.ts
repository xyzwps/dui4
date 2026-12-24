// Solid binding runtime: mounts the component tree into a dui4 native window and syncs theme changes to the renderer.

import { Host } from "@dui4/core/host";
import type { ThemeInput } from "@dui4/core/theme";
import { createComponent, createRoot, type Component as SolidComponent } from "solid-js";
import { createSolidRenderer, type SolidNode, type SolidRenderer } from "./renderer";
import { theme } from "./theme";

export type Component = SolidComponent;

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

export function mount(App: Component, options: MountOptions): App {
  let inst: SolidRenderer | null = null;
  let disposeApp: (() => void) | null = null;
  let disposeTheme: (() => void) | null = null;
  let closed = false;
  let mounted = false;

  function cleanup(): void {
    if (closed) return;
    closed = true;
    try {
      disposeApp?.();
    } catch (err) {
      console.error("[dui4] 卸载组件树失败：", err);
    }
    try {
      disposeTheme?.();
    } catch (err) {
      console.error("[dui4] 清理主题监听失败：", err);
    }
    disposeApp = null;
    disposeTheme = null;
    inst?.dispose();
    inst = null;
    if (mounted) {
      try {
        options.onClose?.();
      } catch (err) {
        console.error("[dui4] onClose 回调失败：", err);
      }
    }
  }

  const host = Host.open({
    title: options.title,
    width: options.width,
    height: options.height,
    decorations: options.decorations,
    theme: options.theme,
    onClose: cleanup,
  });

  const app: App = {
    close(): void {
      host.close();
    },
    get closed(): boolean {
      return host.closed;
    },
  };

  try {
    const instance = createSolidRenderer({ sink: host });
    inst = instance;
    disposeApp = instance.renderer.render(() => createComponent(App, {}) as unknown as SolidNode, instance.root);
    disposeTheme = createRoot((dispose) => {
      instance.renderer.effect(
        () => theme(),
        () => {
          instance.markAllDirty();
        },
      );
      return dispose;
    });
    instance.flush();
    mounted = true;
  } catch (err) {
    host.close();
    throw err;
  }

  return app;
}
