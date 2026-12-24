// Ant Design style Flex layout container.

import type { AlignInput, Color, DimInput, InsetsInput, JustifyInput } from "@dui4/core/spec";
import type { Element as SolidElement } from "solid-js";
import { type GapSize, resolveGap } from "../internal";

export type FlexJustify =
  "start" | "end" | "center" | "space-between" | "space-around" | "space-evenly" | "flex-start" | "flex-end";

export type FlexAlign = "start" | "end" | "center" | "baseline" | "stretch" | "flex-start" | "flex-end";

export interface FlexProps {
  vertical?: boolean;
  justify?: FlexJustify;
  align?: FlexAlign;
  gap?: number | GapSize;
  grow?: number;
  width?: DimInput;
  height?: DimInput;
  padding?: InsetsInput | number;
  margin?: InsetsInput | number;
  background?: Color | null;
  radius?: number;
  borderWidth?: number;
  borderColor?: Color;
  children?: SolidElement;
}

function mapJustify(value: FlexJustify | undefined): JustifyInput {
  if (value === "flex-start") return "start";
  if (value === "flex-end") return "end";
  return value ?? "start";
}

function mapAlign(value: FlexAlign | undefined): AlignInput {
  if (value === "flex-start" || value === "baseline") return "start";
  if (value === "flex-end") return "end";
  return value ?? "stretch";
}

export function Flex(props: FlexProps): SolidElement {
  return (
    <view
      direction={props.vertical ? "column" : "row"}
      justify={mapJustify(props.justify)}
      align={mapAlign(props.align)}
      gap={resolveGap(props.gap, 0)}
      grow={props.grow ?? 0}
      width={props.width}
      height={props.height}
      padding={props.padding}
      margin={props.margin}
      background={props.background}
      radius={props.radius ?? 0}
      borderWidth={props.borderWidth}
      borderColor={props.borderColor}
    >
      {props.children}
    </view>
  );
}
