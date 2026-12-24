// Ant Design style Space spacing container.

import type { Element as SolidElement } from "solid-js";
import type { AlignInput, DimInput, InsetsInput } from "@dui4/core/spec";
import { resolveGap, type GapSize } from "../internal";

export interface SpaceProps {
  size?: number | GapSize;
  direction?: "horizontal" | "vertical";
  align?: "start" | "center" | "end" | "baseline";
  width?: DimInput;
  height?: DimInput;
  grow?: number;
  margin?: InsetsInput | number;
  children?: SolidElement;
}

export function Space(props: SpaceProps): SolidElement {
  const align = (): AlignInput => {
    const a = props.align ?? "center";
    return a === "baseline" ? "start" : a;
  };
  return (
    <view
      direction={props.direction === "vertical" ? "column" : "row"}
      align={align()}
      gap={resolveGap(props.size, 8)}
      width={props.width}
      height={props.height}
      grow={props.grow ?? 0}
      margin={props.margin}
    >
      {props.children}
    </view>
  );
}
