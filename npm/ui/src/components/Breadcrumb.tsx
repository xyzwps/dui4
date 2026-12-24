// Ant Design style Breadcrumb.

import { For, Show } from "solid-js";
import type { Element as SolidElement } from "solid-js";
import type { DimInput, InsetsInput } from "@dui4/core/spec";
import { antdTheme } from "../theme";
import { transparent } from "../internal";

export interface BreadcrumbItem {
  title: string;
  onClick?: () => void;
}

export interface BreadcrumbProps {
  items: BreadcrumbItem[];
  separator?: string;
  width?: DimInput;
  margin?: InsetsInput | number;
}

export function Breadcrumb(props: BreadcrumbProps): SolidElement {
  const t = () => antdTheme();
  return (
    <view direction="row" align="center" width={props.width} margin={props.margin}>
      <For each={props.items}>
        {(item, index) => {
          const isLast = () => index() === props.items.length - 1;
          const color = () => (isLast() ? t().text : t().textTertiary);
          return (
            <view direction="row" align="center" gap={8}>
              <Show when={index() > 0}>
                <text
                  sizePx={t().fontSize}
                  color={t().textTertiary}
                  lineHeight={t().lineHeight}
                  wrap={false}
                >
                  {props.separator ?? "/"}
                </text>
              </Show>
              <Show
                when={item.onClick}
                fallback={
                  <text
                    sizePx={t().fontSize}
                    color={color()}
                    lineHeight={t().lineHeight}
                    wrap={false}
                  >
                    {item.title}
                  </text>
                }
              >
                <button
                  background={transparent}
                  hoverBackground={t().bgTextHover}
                  activeBackground={t().bgTextActive}
                  color={color()}
                  sizePx={t().fontSize}
                  padding={0}
                  margin={0}
                  width="auto"
                  height="auto"
                  radius={t().borderRadiusSM}
                  justify="start"
                  onPress={item.onClick}
                >
                  <text
                    sizePx={t().fontSize}
                    color={color()}
                    weight={400}
                    lineHeight={t().lineHeight}
                    wrap={false}
                  >
                    {item.title}
                  </text>
                </button>
              </Show>
            </view>
          );
        }}
      </For>
    </view>
  );
}
