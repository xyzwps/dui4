// Ant Design style Select with an anchored dropdown overlay.

import type { Color, DimInput, InsetsInput } from "@dui4/core/spec";
import type { SolidNode } from "@dui4/solid";
import type { Element as SolidElement } from "solid-js";
import { createMemo, createSignal, For, Show } from "solid-js";
import { transparent } from "../internal";
import { type AntdTheme, antdTheme } from "../theme";
import type { InputSize, InputStatus } from "./Input";

const MAX_VISIBLE_OPTIONS = 8;
const OPTION_GAP = 4;
const OVERSCAN = 2;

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
  /** Render only the visible option slice; intended for very long lists. Defaults to false. */
  virtual?: boolean;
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
  const [scrollTop, setScrollTop] = createSignal(0);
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
  const virtual = () => Boolean(props.virtual);
  const rowHeight = () => metrics().height;
  const rowStride = () => rowHeight() + OPTION_GAP;
  const listHeight = () => {
    const rows = Math.min(Math.max(props.options.length, 1), MAX_VISIBLE_OPTIONS);
    return rows * rowHeight() + (rows - 1) * OPTION_GAP;
  };
  const range = createMemo(() => {
    const total = props.options.length;
    if (!virtual() || total === 0) return { start: 0, end: total };
    const stride = rowStride();
    const viewport = listHeight();
    const maxTop = Math.max(0, total * stride - OPTION_GAP - viewport);
    const top = Math.min(Math.max(0, scrollTop()), maxTop);
    const start = Math.max(0, Math.floor(top / stride) - OVERSCAN);
    const end = Math.min(total, Math.ceil((top + viewport) / stride) + OVERSCAN);
    return { start, end: Math.max(start, end) };
  });
  const visibleOptions = createMemo(() => props.options.slice(range().start, range().end));
  const topSpacerHeight = () => range().start * rowStride();
  const bottomSpacerHeight = () => {
    const remaining = props.options.length - range().end;
    return remaining > 0 ? remaining * rowStride() - OPTION_GAP : 0;
  };

  const baseBorder = () => {
    const theme = t();
    if (props.disabled) return theme.border;
    if (open()) return statusHover(theme, props.status);
    return statusBorder(theme, props.status);
  };

  const setOpenState = (next: boolean) => {
    if (next && !open()) setScrollTop(0);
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
        <scroll
          width="100%"
          height={listHeight()}
          onScroll={virtual() ? (_x, y) => setScrollTop(y) : undefined}
        >
          <Show when={range().start > 0}>
            <view width="100%" height={topSpacerHeight()} />
          </Show>
          <For each={visibleOptions()}>
            {(option, index) => {
              const absoluteIndex = () => range().start + index();
              const isSelected = () => option.value === props.value;
              const isDisabled = () => Boolean(props.disabled) || Boolean(option.disabled);
              const optionText = () => {
                const theme = t();
                if (isDisabled()) return theme.textDisabled;
                return isSelected() ? theme.primary : theme.text;
              };
              return (
                <view
                  direction="column"
                  width="100%"
                  height={absoluteIndex() === props.options.length - 1 ? rowHeight() : rowStride()}
                >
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
                    height={rowHeight()}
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
                </view>
              );
            }}
          </For>
          <Show when={range().end < props.options.length}>
            <view width="100%" height={bottomSpacerHeight()} />
          </Show>
        </scroll>
      </overlay>
    </view>
  );
}
