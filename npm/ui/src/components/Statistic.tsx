// Ant Design style Statistic.

import { Show } from "solid-js";
import type { Element as SolidElement } from "solid-js";
import type { Color, DimInput, InsetsInput } from "@dui4/core/spec";
import { antdTheme } from "../theme";
import { Label } from "../internal";

export interface StatisticProps {
  title?: SolidElement;
  value: number | string;
  precision?: number;
  prefix?: SolidElement;
  suffix?: SolidElement;
  valueColor?: Color;
  width?: DimInput;
  grow?: number;
  margin?: InsetsInput | number;
}

export function formatStatisticValue(value: number | string, precision?: number): string {
  if (typeof value !== "string") {
    if (typeof value === "number" && precision !== undefined) {
      return value.toLocaleString("en-US", {
        minimumFractionDigits: precision,
        maximumFractionDigits: precision,
      });
    }
    return value.toLocaleString("en-US");
  }
  return value;
}

export function Statistic(props: StatisticProps): SolidElement {
  const t = () => antdTheme();
  const formatted = () => formatStatisticValue(props.value, props.precision);
  const valueColor = () => props.valueColor ?? t().heading;

  return (
    <view direction="column" gap={4} width={props.width} grow={props.grow ?? 0} margin={props.margin}>
      <Show when={props.title !== undefined && props.title !== null}>
        <Label
          sizePx={t().fontSize}
          color={t().textSecondary}
          lineHeight={t().lineHeight}
          wrap={false}
        >
          {props.title}
        </Label>
      </Show>
      <view direction="row" align="center" gap={4}>
        <Show when={props.prefix !== undefined && props.prefix !== null}>
          <Label
            sizePx={t().fontSizeHeading3}
            color={valueColor()}
            weight={t().fontWeightStrong}
            lineHeight={t().lineHeightHeading3}
            wrap={false}
          >
            {props.prefix}
          </Label>
        </Show>
        <Label
          sizePx={t().fontSizeHeading3}
          color={valueColor()}
          weight={t().fontWeightStrong}
          lineHeight={t().lineHeightHeading3}
          wrap={false}
        >
          {formatted()}
        </Label>
        <Show when={props.suffix !== undefined && props.suffix !== null}>
          <Label
            sizePx={t().fontSize}
            color={t().text}
            lineHeight={t().lineHeight}
            wrap={false}
          >
            {props.suffix}
          </Label>
        </Show>
      </view>
    </view>
  );
}
