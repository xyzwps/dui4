// Ant Design style Tabs.

import { For, Show, createSignal } from "solid-js";
import type { Element as SolidElement } from "solid-js";
import type { DimInput, InsetsInput } from "@dui4/core/spec";
import { antdTheme } from "../theme";
import { Label, transparent } from "../internal";

export interface TabItem {
  key: string;
  label: SolidElement;
  children?: SolidElement;
  disabled?: boolean;
}

export interface TabsProps {
  items: TabItem[];
  activeKey?: string;
  defaultActiveKey?: string;
  onChange?: (key: string) => void;
  width?: DimInput;
  grow?: number;
  margin?: InsetsInput | number;
}

export function Tabs(props: TabsProps): SolidElement {
  const [innerKey, setInnerKey] = createSignal(props.defaultActiveKey ?? props.items[0]?.key ?? "");
  const t = () => antdTheme();
  const currentKey = () => props.activeKey ?? innerKey();
  const activeItem = () => props.items.find((item) => item.key === currentKey());

  const choose = (item: TabItem) => {
    if (item.disabled) return;
    if (props.activeKey === undefined) setInnerKey(item.key);
    props.onChange?.(item.key);
  };

  return (
    <view direction="column" width={props.width} grow={props.grow ?? 0} margin={props.margin}>
      <view direction="row" align="center" gap={32}>
        <For each={props.items}>
          {(item) => {
            const isActive = () => item.key === currentKey();
            const labelColor = () => {
              const theme = t();
              if (item.disabled) return theme.textDisabled;
              return isActive() ? theme.primary : theme.text;
            };
            return (
              <button
                background={transparent}
                hoverBackground={transparent}
                activeBackground={transparent}
                padding={0}
                margin={0}
                width="auto"
                height={46}
                radius={0}
                justify="center"
                onPress={item.disabled ? undefined : () => choose(item)}
              >
                <view
                  direction="column"
                  align="center"
                  justify="space-between"
                  height={46}
                  padding={{ top: 12, right: 0, bottom: 0, left: 0 }}
                >
                  <Label
                    sizePx={t().fontSize}
                    color={labelColor()}
                    weight={400}
                    lineHeight={t().lineHeight}
                    wrap={false}
                  >
                    {item.label}
                  </Label>
                  <view
                    width="100%"
                    height={2}
                    radius={1}
                    background={isActive() ? t().primary : transparent}
                  />
                </view>
              </button>
            );
          }}
        </For>
      </view>
      <view width="100%" height={1} background={t().borderSecondary} />
      <Show when={activeItem()?.children !== undefined}>
        <view direction="column" padding={{ top: 16, right: 0, bottom: 0, left: 0 }}>
          {activeItem()?.children}
        </view>
      </Show>
    </view>
  );
}
