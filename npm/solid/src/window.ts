import {
  closeWindow,
  isWindowMaximized,
  minimizeWindow,
  onWindowStateChange,
  toggleMaximizeWindow,
} from "@dui4/core/window";
import { createSignal } from "solid-js";

const [windowMaximized, apply] = createSignal(isWindowMaximized());
onWindowStateChange(() => apply(isWindowMaximized()));

export { closeWindow, minimizeWindow, toggleMaximizeWindow, windowMaximized };
