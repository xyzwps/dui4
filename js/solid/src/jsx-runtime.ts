import type { Element as SolidElement } from "solid-js";
import type {
  ButtonProps,
  InputProps,
  OverlayProps,
  ScrollProps,
  TextProps,
  ViewProps,
} from "./components";

export namespace JSX {
  export type Element = SolidElement | ArrayElement;

  export interface ArrayElement extends Array<Element> {}

  export interface ElementChildrenAttribute {
    children: {};
  }

  export interface IntrinsicElements {
    view: ViewProps;
    text: TextProps;
    button: ButtonProps;
    input: InputProps;
    scroll: ScrollProps;
    overlay: OverlayProps;
  }
}
