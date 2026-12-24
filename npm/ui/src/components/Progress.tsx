// Ant Design style line Progress.

import type { Color, DimInput, InsetsInput } from "@dui4/core/spec";
import type { Element as SolidElement } from "solid-js";
import { Show } from "solid-js";
import { Icon } from "../internal";
import { antdTheme } from "../theme";

export type ProgressStatus = "normal" | "active" | "success" | "exception";

export interface ProgressProps {
  percent?: number;
  status?: ProgressStatus;
  showInfo?: boolean;
  size?: "default" | "small" | number;
  strokeColor?: Color;
  trailColor?: Color;
  width?: DimInput;
  grow?: number;
  margin?: InsetsInput | number;
}

export function Progress(props: ProgressProps): SolidElement {
  const t = () => antdTheme();
  const clamped = () => Math.max(0, Math.min(100, props.percent ?? 0));
  const status = () => props.status ?? "normal";
  const barHeight = () => {
    if (props.size === "small") return 6;
    if (typeof props.size === "number") return props.size;
    return 8;
  };
  const barColor = () => {
    if (props.strokeColor) return props.strokeColor;
    if (status() === "success") return t().success;
    if (status() === "exception") return t().error;
    return t().primary;
  };
  const infoColor = () => (status() === "success" ? t().success : status() === "exception" ? t().error : t().text);
  const showStatusIcon = () => status() === "success" || status() === "exception";

  return (
    <view
      direction="row"
      align="center"
      gap={8}
      width={props.width ?? "100%"}
      grow={props.grow ?? 0}
      margin={props.margin}
    >
      <view
        direction="row"
        grow={1}
        height={barHeight()}
        radius={t().borderRadiusFull}
        background={props.trailColor ?? t().fillSecondary}
      >
        <Show when={clamped() > 0}>
          <view width={`${clamped()}%`} height={barHeight()} radius={t().borderRadiusFull} background={barColor()} />
        </Show>
      </view>
      <Show when={props.showInfo ?? true}>
        <Show
          when={showStatusIcon()}
          fallback={
            <text fontSize={t().fontSize} color={infoColor()} lineHeight={t().lineHeight} wrap={false}>
              {`${Math.round(clamped())}%`}
            </text>
          }
        >
          <view
            width={16}
            height={16}
            radius={t().borderRadiusFull}
            background={infoColor()}
            justify="center"
            align="center"
          >
            <Icon name={status() === "success" ? "success" : "error"} size={16} tone="white" />
          </view>
        </Show>
      </Show>
    </view>
  );
}
