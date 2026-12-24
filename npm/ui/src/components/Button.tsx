// Ant Design style Button built on the dui4 button primitive.

import type { Color, ColorStatesInput, DimInput, InsetsInput } from "@dui4/core/spec";
import type { Element as SolidElement } from "solid-js";
import { createMemo, Show } from "solid-js";
import { transparent } from "../internal";
import { type AntdTheme, antdTheme } from "../theme";

export type ButtonType = "primary" | "default" | "dashed" | "text" | "link";
export type ButtonSize = "small" | "middle" | "large";

export interface ButtonProps {
  type?: ButtonType;
  variant?: ButtonType;
  danger?: boolean;
  size?: ButtonSize;
  disabled?: boolean;
  block?: boolean;
  icon?: SolidElement;
  onClick?: () => void;
  onPress?: () => void;
  children?: SolidElement;
  width?: DimInput;
  height?: DimInput;
  grow?: number;
  radius?: number;
  padding?: InsetsInput | number;
  margin?: InsetsInput | number;
}

interface ButtonPalette {
  background: ColorStatesInput;
  color: Color;
  border?: ColorStatesInput;
}

function paletteFor(t: AntdTheme, type: ButtonType, danger: boolean, disabled: boolean): ButtonPalette {
  if (type === "primary") {
    if (disabled) {
      return {
        background: {
          normal: t.bgContainerDisabled,
          hover: t.bgContainerDisabled,
          active: t.bgContainerDisabled,
        },
        color: t.textDisabled,
      };
    }
    return {
      background: {
        normal: danger ? t.error : t.primary,
        hover: danger ? t.errorHover : t.primaryHover,
        active: danger ? t.errorActive : t.primaryActive,
      },
      color: t.white,
    };
  }

  if (type === "text" || type === "link") {
    if (disabled) {
      return {
        background: { normal: transparent, hover: transparent, active: transparent },
        color: t.textDisabled,
      };
    }
    const color = type === "link" ? (danger ? t.error : t.link) : danger ? t.error : t.text;
    return {
      background: {
        normal: transparent,
        hover: type === "text" ? t.bgTextHover : transparent,
        active: type === "text" ? t.bgTextActive : transparent,
      },
      color,
    };
  }

  if (disabled) {
    return {
      background: { normal: t.bgContainerDisabled, hover: t.bgContainerDisabled, active: t.bgContainerDisabled },
      color: t.textDisabled,
      border: { normal: t.border, hover: t.border, active: t.border },
    };
  }
  return {
    background: { normal: t.bgContainer, hover: t.bgContainer, active: t.bgContainer },
    color: danger ? t.error : t.text,
    border: {
      normal: danger ? t.error : t.border,
      hover: danger ? t.errorHover : t.primaryHover,
      active: danger ? t.errorActive : t.primaryActive,
    },
  };
}

function metricsFor(size: ButtonSize | undefined): {
  height: number;
  paddingX: number;
  fontSize: number;
  radius: number;
  lineHeight: number;
} {
  switch (size) {
    case "small":
      return { height: 24, paddingX: 7, fontSize: 14, radius: 4, lineHeight: 20 };
    case "large":
      return { height: 40, paddingX: 15, fontSize: 16, radius: 8, lineHeight: 24 };
    default:
      return { height: 32, paddingX: 15, fontSize: 14, radius: 6, lineHeight: 22 };
  }
}

export function Button(props: ButtonProps): SolidElement {
  const type = () => props.variant ?? props.type ?? "default";
  const palette = createMemo(() => paletteFor(antdTheme(), type(), Boolean(props.danger), Boolean(props.disabled)));
  const metrics = () => metricsFor(props.size);
  const isRaw = () => typeof props.children === "string" || typeof props.children === "number";

  const handlePress = () => {
    if (props.disabled) return;
    (props.onClick ?? props.onPress)?.();
  };

  return (
    <button
      background={palette().background}
      color={palette().color}
      fontSize={metrics().fontSize}
      padding={props.padding ?? { top: 0, right: metrics().paddingX, bottom: 0, left: metrics().paddingX }}
      margin={props.margin}
      width={props.block ? "100%" : props.width}
      height={props.height ?? metrics().height}
      grow={props.grow ?? (props.block ? 1 : 0)}
      justify="center"
      radius={props.radius ?? metrics().radius}
      borderWidth={palette().border ? 1 : undefined}
      borderColor={palette().border}
      onPress={props.disabled ? undefined : handlePress}
    >
      <view direction="row" align="center" justify="center" gap={6}>
        <Show when={props.icon}>{props.icon}</Show>
        <Show when={isRaw()} fallback={props.children}>
          <text
            fontSize={metrics().fontSize}
            color={palette().color}
            fontWeight={400}
            lineHeight={metrics().lineHeight}
            wrap={false}
          >
            {String(props.children ?? "")}
          </text>
        </Show>
      </view>
    </button>
  );
}
