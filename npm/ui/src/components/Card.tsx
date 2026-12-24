// Ant Design style Card.

import { Show } from "solid-js";
import type { Element as SolidElement } from "solid-js";
import type { DimInput, InsetsInput } from "@dui4/core/spec";
import { antdTheme } from "../theme";
import { Label } from "../internal";

export interface CardProps {
  title?: SolidElement;
  extra?: SolidElement;
  bordered?: boolean;
  variant?: "outlined" | "borderless";
  size?: "default" | "small";
  width?: DimInput;
  grow?: number;
  margin?: InsetsInput | number;
  padding?: InsetsInput | number;
  children?: SolidElement;
}

export function Card(props: CardProps): SolidElement {
  const t = () => antdTheme();
  const small = () => props.size === "small";
  const outlined = () => props.bordered ?? props.variant !== "borderless";
  const hasTitle = () => props.title !== undefined && props.title !== null;
  const hasExtra = () => props.extra !== undefined && props.extra !== null;
  const hasHeader = () => hasTitle() || hasExtra();

  const headPadding = (): InsetsInput =>
    small()
      ? { top: 8, right: 12, bottom: 8, left: 12 }
      : { top: 16, right: 24, bottom: 16, left: 24 };
  const bodyPadding = (): InsetsInput | number => props.padding ?? (small() ? 12 : 24);

  return (
    <view
      direction="column"
      width={props.width}
      grow={props.grow ?? 0}
      margin={props.margin}
      background={t().bgContainer}
      radius={t().borderRadiusLG}
      border={outlined() ? { width: 1, color: t().borderSecondary } : undefined}
    >
      <Show when={hasHeader()}>
        <view
          direction="row"
          align="center"
          justify="space-between"
          gap={12}
          padding={headPadding()}
        >
          <view direction="row" align="center" grow={1}>
            <Show when={hasTitle()}>
              <Label
                sizePx={small() ? t().fontSize : t().fontSizeLG}
                color={t().heading}
                weight={t().fontWeightStrong}
                lineHeight={small() ? t().lineHeight : t().lineHeightLG}
                wrap={false}
              >
                {props.title}
              </Label>
            </Show>
          </view>
          <Show when={hasExtra()}>
            <Label
              sizePx={t().fontSize}
              color={t().textSecondary}
              lineHeight={t().lineHeight}
              wrap={false}
            >
              {props.extra}
            </Label>
          </Show>
        </view>
        <view width="100%" height={1} background={t().borderSecondary} />
      </Show>
      <view direction="column" padding={bodyPadding()}>
        {props.children}
      </view>
    </view>
  );
}
