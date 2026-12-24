// Ant Design style Tag.

import { Show } from "solid-js";
import type { Element as SolidElement } from "solid-js";
import type { Color, InsetsInput } from "@dui4/core/spec";
import { antdTheme, type AntdTheme } from "../theme";
import { Label, transparent } from "../internal";

export type TagColor = "default" | "primary" | "success" | "warning" | "error" | "info";

export interface TagProps {
  color?: TagColor;
  closable?: boolean;
  onClose?: () => void;
  children?: SolidElement;
  margin?: InsetsInput | number;
}

interface TagPalette {
  background: Color;
  border: Color;
  text: Color;
}

function paletteFor(t: AntdTheme, color: TagColor | undefined): TagPalette {
  switch (color) {
    case "primary":
      return { background: t.primaryBg, border: t.primaryBorder, text: t.primaryText };
    case "success":
      return { background: t.successBg, border: t.successBorder, text: t.successText };
    case "warning":
      return { background: t.warningBg, border: t.warningBorder, text: t.warningText };
    case "error":
      return { background: t.errorBg, border: t.errorBorder, text: t.errorText };
    case "info":
      return { background: t.infoBg, border: t.infoBorder, text: t.infoText };
    default:
      return { background: t.fillQuaternary, border: t.border, text: t.text };
  }
}

export function Tag(props: TagProps): SolidElement {
  const t = () => antdTheme();
  const palette = () => paletteFor(t(), props.color);

  return (
    <view
      direction="row"
      align="center"
      gap={4}
      height={22}
      padding={{ top: 0, right: props.closable ? 4 : 8, bottom: 0, left: 8 }}
      radius={t().borderRadiusSM}
      background={palette().background}
      border={{ width: 1, color: palette().border }}
      margin={props.margin}
    >
      <Label
        sizePx={t().fontSizeSM}
        color={palette().text}
        lineHeight={t().lineHeightSM}
        wrap={false}
      >
        {props.children}
      </Label>
      <Show when={props.closable}>
        <button
          background={transparent}
          hoverBackground={t().bgTextHover}
          activeBackground={t().bgTextActive}
          padding={0}
          margin={0}
          width={16}
          height={16}
          radius={t().borderRadiusSM}
          justify="center"
          onPress={props.onClose}
        >
          <text sizePx={t().fontSizeSM} color={palette().text} lineHeight={16} wrap={false}>
            ×
          </text>
        </button>
      </Show>
    </view>
  );
}
