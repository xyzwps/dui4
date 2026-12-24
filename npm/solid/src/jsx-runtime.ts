import type { Element as SolidElement } from "solid-js";
import type {
  ButtonProps,
  ImageProps,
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
    // biome-ignore lint/complexity/noBannedTypes: Solid JSX marker type convention
    children: {};
  }

  export interface IntrinsicElements {
    view: ViewProps;
    text: TextProps;
    image: ImageProps;
    button: ButtonProps;
    input: InputProps;
    scroll: ScrollProps;
    overlay: OverlayProps;
  }
}
