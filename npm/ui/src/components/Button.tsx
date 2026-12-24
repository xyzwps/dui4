// Ant Design style Button built on the dui4 button primitive.

import type { Color, DimInput, InsetsInput } from "@dui4/core/spec";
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
  background: Color;
  hoverBackground: Color;
  activeBackground: Color;
  color: Color;
  border: Color | null;
  hoverBorder: Color | null;
  activeBorder: Color | null;
}

function paletteFor(t: AntdTheme, type: ButtonType, danger: boolean, disabled: boolean): ButtonPalette {
  if (type === "primary") {
    if (disabled) {
      return {
        background: t.bgContainerDisabled,
        hoverBackground: t.bgContainerDisabled,
        activeBackground: t.bgContainerDisabled,
        color: t.textDisabled,
        border: null,
        hoverBorder: null,
        activeBorder: null,
      };
    }
    return {
      background: danger ? t.error : t.primary,
      hoverBackground: danger ? t.errorHover : t.primaryHover,
      activeBackground: danger ? t.errorActive : t.primaryActive,
      color: t.white,
      border: null,
      hoverBorder: null,
      activeBorder: null,
    };
  }

  if (type === "text" || type === "link") {
    if (disabled) {
      return {
        background: transparent,
        hoverBackground: transparent,
        activeBackground: transparent,
        color: t.textDisabled,
        border: null,
        hoverBorder: null,
        activeBorder: null,
      };
    }
    const color = type === "link" ? (danger ? t.error : t.link) : danger ? t.error : t.text;
    return {
      background: transparent,
      hoverBackground: type === "text" ? t.bgTextHover : transparent,
      activeBackground: type === "text" ? t.bgTextActive : transparent,
      color,
      border: null,
      hoverBorder: null,
      activeBorder: null,
    };
  }

  if (disabled) {
    return {
      background: t.bgContainerDisabled,
      hoverBackground: t.bgContainerDisabled,
      activeBackground: t.bgContainerDisabled,
      color: t.textDisabled,
      border: t.border,
      hoverBorder: t.border,
      activeBorder: t.border,
    };
  }
  return {
    background: t.bgContainer,
    hoverBackground: t.bgContainer,
    activeBackground: t.bgContainer,
    color: danger ? t.error : t.text,
    border: danger ? t.error : t.border,
    hoverBorder: danger ? t.errorHover : t.primaryHover,
    activeBorder: danger ? t.errorActive : t.primaryActive,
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
      hoverBackground={palette().hoverBackground}
      activeBackground={palette().activeBackground}
      color={palette().color}
      fontSize={metrics().fontSize}
      padding={props.padding ?? { top: 0, right: metrics().paddingX, bottom: 0, left: metrics().paddingX }}
      margin={props.margin}
      width={props.block ? "100%" : props.width}
      height={props.height ?? metrics().height}
      grow={props.grow ?? (props.block ? 1 : 0)}
      justify="center"
      radius={props.radius ?? metrics().radius}
      border={palette().border ? { width: 1, color: palette().border! } : undefined}
      hoverBorder={palette().hoverBorder ?? undefined}
      activeBorder={palette().activeBorder ?? undefined}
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
