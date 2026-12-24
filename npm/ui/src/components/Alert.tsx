// Ant Design style Alert.

import { Show } from "solid-js";
import type { Element as SolidElement } from "solid-js";
import type { Color, DimInput, InsetsInput } from "@dui4/core/spec";
import { antdTheme, type AntdTheme } from "../theme";
import { Label } from "../internal";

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
  glyph: string;
}

function paletteFor(t: AntdTheme, type: AlertType): AlertPalette {
  switch (type) {
    case "success":
      return { background: t.successBg, border: t.successBorder, icon: t.success, glyph: "✓" };
    case "warning":
      return { background: t.warningBg, border: t.warningBorder, icon: t.warning, glyph: "!" };
    case "error":
      return { background: t.errorBg, border: t.errorBorder, icon: t.error, glyph: "×" };
    default:
      return { background: t.infoBg, border: t.infoBorder, icon: t.info, glyph: "i" };
  }
}

export function Alert(props: AlertProps): SolidElement {
  const t = () => antdTheme();
  const palette = () => paletteFor(t(), props.type ?? "info");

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
      border={{ width: 1, color: palette().border }}
    >
      <Show when={props.showIcon}>
        <view height={t().lineHeight} justify="center" align="center">
          <view
            width={16}
            height={16}
            radius={8}
            background={palette().icon}
            justify="center"
            align="center"
          >
            <text
              sizePx={11}
              color={t().white}
              weight={700}
              lineHeight={16}
              wrap={false}
            >
              {palette().glyph}
            </text>
          </view>
        </view>
      </Show>
      <view direction="column" grow={1} gap={4}>
        <Show when={props.message !== undefined && props.message !== null}>
          <Label
            sizePx={t().fontSize}
            color={t().text}
            lineHeight={t().lineHeight}
            wrap={true}
          >
            {props.message}
          </Label>
        </Show>
        <Show when={props.description !== undefined && props.description !== null}>
          <Label
            sizePx={t().fontSize}
            color={t().textSecondary}
            lineHeight={t().lineHeight}
            wrap={true}
          >
            {props.description}
          </Label>
        </Show>
      </view>
    </view>
  );
}
