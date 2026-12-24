// Ant Design style Select with an anchored dropdown overlay.

import type { Color, DimInput, InsetsInput } from "@dui4/core/spec";
import type { SolidNode } from "@dui4/solid";
import type { Element as SolidElement } from "solid-js";
import { createSignal, For, Show } from "solid-js";
import { transparent } from "../internal";
import { type AntdTheme, antdTheme } from "../theme";
import type { InputSize, InputStatus } from "./Input";

const MAX_VISIBLE_OPTIONS = 8;

export type SelectValue = string | number;

export interface SelectOption {
  label: string;
  value: SelectValue;
  disabled?: boolean;
  fontFamily?: string;
}

export interface SelectProps {
  value?: SelectValue | null;
  onChange?: (value: SelectValue) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  size?: InputSize;
  status?: InputStatus;
  width?: DimInput;
  margin?: InsetsInput | number;
  grow?: number;
  onOpenChange?: (open: boolean) => void;
}

interface SelectMetrics {
  height: number;
  paddingX: number;
  fontSize: number;
  lineHeight: number;
  radius: number;
}

function metricsFor(size: InputSize | undefined): SelectMetrics {
  switch (size) {
    case "small":
      return { height: 24, paddingX: 7, fontSize: 14, lineHeight: 20, radius: 4 };
    case "large":
      return { height: 40, paddingX: 11, fontSize: 16, lineHeight: 24, radius: 8 };
    default:
      return { height: 32, paddingX: 11, fontSize: 14, lineHeight: 22, radius: 6 };
  }
}

function statusBorder(t: AntdTheme, status: InputStatus | undefined): Color {
  if (status === "error") return t.error;
  if (status === "warning") return t.warning;
  return t.border;
}

function statusHover(t: AntdTheme, status: InputStatus | undefined): Color {
  if (status === "error") return t.errorHover;
  if (status === "warning") return t.warningHover;
  return t.primaryHover;
}

function statusActive(t: AntdTheme, status: InputStatus | undefined): Color {
  if (status === "error") return t.errorActive;
  if (status === "warning") return t.warningActive;
  return t.primaryActive;
}

export function Select(props: SelectProps): SolidElement {
  const [open, setOpen] = createSignal(false);
  let anchorNode: SolidNode | undefined;
  const t = () => antdTheme();
  const metrics = () => metricsFor(props.size);
  const selected = () => props.options.find((option) => option.value === props.value);
  const displayText = () => selected()?.label ?? props.placeholder ?? "";
  const textColor = () => {
    const theme = t();
    if (props.disabled) return theme.textDisabled;
    return selected() ? theme.text : theme.textPlaceholder;
  };
  const controlWidth = () => props.width ?? 180;
  const listHeight = () => {
    const rows = Math.min(Math.max(props.options.length, 1), MAX_VISIBLE_OPTIONS);
    return rows * metrics().height + (rows - 1) * 4;
  };

  const baseBorder = () => {
    const theme = t();
    if (props.disabled) return theme.border;
    if (open()) return statusHover(theme, props.status);
    return statusBorder(theme, props.status);
  };

  const setOpenState = (next: boolean) => {
    setOpen(next);
    props.onOpenChange?.(next);
  };

  const toggle = () => {
    if (props.disabled) return;
    setOpenState(!open());
  };

  const choose = (option: SelectOption) => {
    if (props.disabled || option.disabled) return;
    props.onChange?.(option.value);
    setOpenState(false);
  };

  return (
    <view direction="column" width={controlWidth()} grow={props.grow ?? 0} margin={props.margin}>
      <button
        ref={(node) => {
          anchorNode = node;
        }}
        background={props.disabled ? t().bgContainerDisabled : t().bgContainer}
        hoverBackground={props.disabled ? t().bgContainerDisabled : t().bgContainer}
        activeBackground={props.disabled ? t().bgContainerDisabled : t().bgContainer}
        color={textColor()}
        fontSize={metrics().fontSize}
        padding={{ top: 0, right: metrics().paddingX, bottom: 0, left: metrics().paddingX }}
        margin={0}
        width="100%"
        height={metrics().height}
        justify="space-between"
        radius={metrics().radius}
        border={{ width: 1, color: baseBorder() }}
        hoverBorder={props.disabled ? t().border : statusHover(t(), props.status)}
        activeBorder={props.disabled ? t().border : statusActive(t(), props.status)}
        onPress={props.disabled ? undefined : toggle}
      >
        <view direction="row" width="100%" align="center" justify="space-between" gap={8}>
          <text
            fontSize={metrics().fontSize}
            fontFamily={selected()?.fontFamily}
            color={textColor()}
            fontWeight={400}
            lineHeight={metrics().lineHeight}
            wrap={false}
          >
            {displayText()}
          </text>
          <text
            fontSize={12}
            color={props.disabled ? t().textDisabled : t().textQuaternary}
            fontWeight={400}
            lineHeight={metrics().lineHeight}
            wrap={false}
          >
            ▾
          </text>
        </view>
      </button>
      <overlay
        open={open()}
        anchor={() => anchorNode}
        placement="below"
        offset={4}
        onDismiss={() => setOpenState(false)}
        background={t().bgElevated}
        padding={4}
        gap={4}
        width={controlWidth()}
        radius={t().borderRadiusLG}
        border={{ width: 1, color: t().borderSecondary }}
      >
        <scroll width="100%" height={listHeight()} gap={4}>
          <For each={props.options}>
            {(option) => {
              const isSelected = () => option.value === props.value;
              const isDisabled = () => Boolean(props.disabled) || Boolean(option.disabled);
              const optionText = () => {
                const theme = t();
                if (isDisabled()) return theme.textDisabled;
                return isSelected() ? theme.primary : theme.text;
              };
              return (
                <button
                  background={isSelected() ? t().primaryBg : transparent}
                  hoverBackground={
                    isDisabled()
                      ? isSelected()
                        ? t().primaryBg
                        : transparent
                      : isSelected()
                        ? t().primaryBgHover
                        : t().fillTertiary
                  }
                  activeBackground={
                    isDisabled()
                      ? isSelected()
                        ? t().primaryBg
                        : transparent
                      : isSelected()
                        ? t().primaryBgHover
                        : t().fillSecondary
                  }
                  color={optionText()}
                  fontSize={metrics().fontSize}
                  padding={{ top: 0, right: 12, bottom: 0, left: 12 }}
                  margin={0}
                  width="100%"
                  height={metrics().height}
                  radius={t().borderRadiusSM}
                  justify="start"
                  onPress={isDisabled() ? undefined : () => choose(option)}
                >
                  <view direction="row" width="100%" align="center" justify="space-between" gap={8}>
                    <text
                      fontSize={metrics().fontSize}
                      fontFamily={option.fontFamily}
                      color={optionText()}
                      fontWeight={400}
                      lineHeight={metrics().lineHeight}
                      wrap={false}
                    >
                      {option.label}
                    </text>
                    <Show when={isSelected()}>
                      <text
                        fontSize={12}
                        color={isDisabled() ? t().textDisabled : t().primary}
                        fontWeight={400}
                        lineHeight={metrics().lineHeight}
                        wrap={false}
                      >
                        ✓
                      </text>
                    </Show>
                  </view>
                </button>
              );
            }}
          </For>
        </scroll>
      </overlay>
    </view>
  );
}
