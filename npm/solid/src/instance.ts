import type { SolidRenderer } from "./renderer";

let active: SolidRenderer | null = null;

export function setActiveRenderer(renderer: SolidRenderer | null): void {
  active = renderer;
}

export function getActiveRenderer(): SolidRenderer {
  if (!active) throw new Error("[dui4] 渲染器尚未挂载：需要先调用 mount()");
  return active;
}
