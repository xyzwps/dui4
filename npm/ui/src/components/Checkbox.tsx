// Ant Design style Checkbox.

import type { Element as SolidElement } from "solid-js";
import { Show } from "solid-js";
import { Label, transparent } from "../internal";
import { antdTheme } from "../theme";

export interface CheckboxProps {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
  children?: SolidElement;
}

export function Checkbox(props: CheckboxProps): SolidElement {
  const t = () => antdTheme();
  const checked = () => Boolean(props.checked);

  const boxBg = () => {
    const theme = t();
    if (props.disabled) return checked() ? theme.fillSecondary : theme.bgContainerDisabled;
    return checked() ? theme.primary : theme.bgContainer;
  };
  const boxBorder = () => {
    const theme = t();
    if (checked()) return props.disabled ? theme.border : theme.primary;
    return theme.border;
  };
  const checkColor = () => (props.disabled ? t().textDisabled : t().white);

  const handlePress = () => {
    if (props.disabled) return;
    props.onChange?.(!checked());
  };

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
          radius={4}
          background={boxBg()}
          border={{ width: 1, color: boxBorder() }}
          justify="center"
          align="center"
        >
          <Show when={checked()}>
            <text fontSize={11} color={checkColor()} fontWeight={700} lineHeight={16} wrap={false}>
              ✓
            </text>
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
