// Ant Design style Radio and Radio.Group.

import type { DimInput, InsetsInput } from "@dui4/core/spec";
import type { Element as SolidElement } from "solid-js";
import { For, Show } from "solid-js";
import { Label, transparent } from "../internal";
import { antdTheme } from "../theme";

export interface RadioProps {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
  children?: SolidElement;
}

export interface RadioOption {
  label: string;
  value: string | number;
  disabled?: boolean;
}

export interface RadioGroupProps {
  value?: string | number;
  options?: RadioOption[];
  onChange?: (value: string | number) => void;
  disabled?: boolean;
  direction?: "horizontal" | "vertical";
  gap?: number;
  width?: DimInput;
  margin?: InsetsInput | number;
  children?: SolidElement;
}

function RadioRoot(props: RadioProps): SolidElement {
  const t = () => antdTheme();
  const checked = () => Boolean(props.checked);

  const handlePress = () => {
    if (props.disabled) return;
    props.onChange?.(!checked());
  };

  const border = () => {
    const theme = t();
    if (props.disabled) return theme.border;
    return checked() ? theme.primary : theme.border;
  };
  const dot = () => {
    const theme = t();
    if (!checked()) return transparent;
    return props.disabled ? theme.textDisabled : theme.primary;
  };
  const bg = () => (props.disabled ? t().bgContainerDisabled : t().bgContainer);

  return (
    <button
      background={transparent}
      hoverBackground={transparent}
      activeBackground={transparent}
      padding={0}
      margin={0}
      width="auto"
      height="auto"
      justify="start"
      radius={0}
      onPress={props.disabled ? undefined : handlePress}
    >
      <view direction="row" align="center" gap={8}>
        <view
          width={16}
          height={16}
          radius={8}
          background={bg()}
          border={{ width: 1, color: border() }}
          justify="center"
          align="center"
        >
          <Show when={checked()}>
            <view width={8} height={8} radius={4} background={dot()} />
          </Show>
        </view>
        <Show when={props.children !== undefined && props.children !== null}>
          <Label
            fontSize={t().fontSize}
            color={props.disabled ? t().textDisabled : t().text}
            lineHeight={t().lineHeight}
            wrap={false}
          >
            {props.children}
          </Label>
        </Show>
      </view>
    </button>
  );
}

function RadioGroup(props: RadioGroupProps): SolidElement {
  const vertical = () => props.direction === "vertical";
  return (
    <view
      direction={vertical() ? "column" : "row"}
      align={vertical() ? "start" : "center"}
      gap={props.gap ?? (vertical() ? 8 : 16)}
      width={props.width}
      margin={props.margin}
    >
      <Show when={props.options} fallback={props.children}>
        <For each={props.options}>
          {(option) => (
            <RadioRoot
              checked={props.value === option.value}
              disabled={Boolean(props.disabled) || Boolean(option.disabled)}
              onChange={() => props.onChange?.(option.value)}
            >
              {option.label}
            </RadioRoot>
          )}
        </For>
      </Show>
    </view>
  );
}

export const Radio = Object.assign(RadioRoot, { Group: RadioGroup });
