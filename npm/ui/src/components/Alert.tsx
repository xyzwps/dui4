// Ant Design style Alert.

import type { Color, DimInput, InsetsInput } from "@dui4/core/spec";
import type { Element as SolidElement } from "solid-js";
import { Show } from "solid-js";
import { Icon, Label } from "../internal";
import { type AntdTheme, antdTheme } from "../theme";

export type AlertType = "info" | "success" | "warning" | "error";

export interface AlertProps {
  type?: AlertType;
  message?: SolidElement;
  description?: SolidElement;
  showIcon?: boolean;
  width?: DimInput;
  grow?: number;
  margin?: InsetsInput | number;
  padding?: InsetsInput | number;
}

interface AlertPalette {
  background: Color;
  border: Color;
  icon: Color;
}

function paletteFor(t: AntdTheme, type: AlertType): AlertPalette {
  switch (type) {
    case "success":
      return { background: t.successBg, border: t.successBorder, icon: t.success };
    case "warning":
      return { background: t.warningBg, border: t.warningBorder, icon: t.warning };
    case "error":
      return { background: t.errorBg, border: t.errorBorder, icon: t.error };
    default:
      return { background: t.infoBg, border: t.infoBorder, icon: t.info };
  }
}

export function Alert(props: AlertProps): SolidElement {
  const t = () => antdTheme();
  const type = () => props.type ?? "info";
  const palette = () => paletteFor(t(), type());

  return (
    <view
      direction="row"
      align="start"
      gap={8}
      width={props.width ?? "100%"}
      grow={props.grow ?? 0}
      margin={props.margin}
      padding={props.padding ?? { top: 8, right: 12, bottom: 8, left: 12 }}
      radius={t().borderRadiusLG}
      background={palette().background}
      borderWidth={1}
      borderColor={palette().border}
    >
      <Show when={props.showIcon}>
        <view height={t().lineHeight} justify="center" align="center">
          <view
            width={16}
            height={16}
            radius={t().borderRadiusFull}
            background={palette().icon}
            justify="center"
            align="center"
          >
            <Icon name={type()} size={16} tone="white" />
          </view>
        </view>
      </Show>
      <view direction="column" grow={1} gap={4}>
        <Show when={props.message !== undefined && props.message !== null}>
          <Label fontSize={t().fontSize} color={t().text} lineHeight={t().lineHeight} wrap={true}>
            {props.message}
          </Label>
        </Show>
        <Show when={props.description !== undefined && props.description !== null}>
          <Label fontSize={t().fontSize} color={t().textSecondary} lineHeight={t().lineHeight} wrap={true}>
            {props.description}
          </Label>
        </Show>
      </view>
    </view>
  );
}
