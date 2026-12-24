// Ant Design style Divider.

import { Show } from "solid-js";
import type { Element as SolidElement } from "solid-js";
import type { Color, InsetsInput } from "@dui4/core/spec";
import { antdTheme } from "../theme";
import { Label } from "../internal";

export interface DividerProps {
  type?: "horizontal" | "vertical";
  vertical?: boolean;
  orientation?: "left" | "center" | "right";
  margin?: InsetsInput | number;
  height?: number;
  color?: Color;
  children?: SolidElement;
}

export function Divider(props: DividerProps): SolidElement {
  const isVertical = () => props.type === "vertical" || props.vertical === true;
  const lineColor = () => props.color ?? antdTheme().split;
  const horizontalMargin = (): InsetsInput | number =>
    props.margin ?? { top: 16, right: 0, bottom: 16, left: 0 };

  return (
    <Show
      when={isVertical()}
      fallback={
        <Show
          when={props.children !== undefined && props.children !== null}
          fallback={
            <view
              width="100%"
              height={1}
              background={lineColor()}
              margin={horizontalMargin()}
            />
          }
        >
          <view
            direction="row"
            align="center"
            gap={12}
            width="100%"
            margin={horizontalMargin()}
          >
            <Show when={(props.orientation ?? "center") !== "left"}>
              <view grow={1} height={1} background={lineColor()} />
            </Show>
            <Label
              sizePx={antdTheme().fontSize}
              color={antdTheme().text}
              lineHeight={antdTheme().lineHeight}
              wrap={false}
            >
              {props.children}
            </Label>
            <Show when={(props.orientation ?? "center") !== "right"}>
              <view grow={1} height={1} background={lineColor()} />
            </Show>
          </view>
        </Show>
      }
    >
      <view
        width={1}
        height={props.height ?? 14}
        background={lineColor()}
        margin={props.margin ?? { top: 0, right: 8, bottom: 0, left: 8 }}
      />
    </Show>
  );
}
