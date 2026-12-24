// Ant Design style Input and Input.TextArea built on the dui4 input primitive.

import type { Color, DimInput, InsetsInput } from "@dui4/core/spec";
import type { Element as SolidElement } from "solid-js";
import { withAlpha } from "../internal";
import { type AntdTheme, antdTheme } from "../theme";

export type InputSize = "small" | "middle" | "large";
export type InputStatus = "error" | "warning";

export interface InputProps {
  value: string;
  onChange?: (text: string) => void;
  onPressEnter?: (text: string) => void;
  onSubmit?: (text: string) => void;
  placeholder?: string;
  size?: InputSize;
  status?: InputStatus;
  width?: DimInput;
  height?: DimInput;
  grow?: number;
  radius?: number;
  margin?: InsetsInput | number;
  padding?: InsetsInput | number;
  background?: Color;
  fontFamily?: string;
}

export interface TextAreaProps {
  value: string;
  onChange?: (text: string) => void;
  onSubmit?: (text: string) => void;
  placeholder?: string;
  size?: InputSize;
  status?: InputStatus;
  width?: DimInput;
  height?: DimInput;
  grow?: number;
  radius?: number;
  margin?: InsetsInput | number;
  padding?: InsetsInput | number;
  background?: Color;
  fontFamily?: string;
}

interface InputMetrics {
  height: number;
  padding: InsetsInput;
  fontSize: number;
  radius: number;
}

function metricsFor(size: InputSize | undefined): InputMetrics {
  switch (size) {
    case "small":
      return { height: 24, padding: { top: 0, bottom: 0, left: 7, right: 7 }, fontSize: 14, radius: 4 };
    case "large":
      return { height: 40, padding: { top: 7, bottom: 7, left: 11, right: 11 }, fontSize: 16, radius: 8 };
    default:
      return { height: 32, padding: { top: 4, bottom: 4, left: 11, right: 11 }, fontSize: 14, radius: 6 };
  }
}

function borderColor(t: AntdTheme, status: InputStatus | undefined): Color {
  if (status === "error") return t.error;
  if (status === "warning") return t.warning;
  return t.border;
}

function focusBorderColor(t: AntdTheme, status: InputStatus | undefined): Color {
  if (status === "error") return t.errorHover;
  if (status === "warning") return t.warningHover;
  return t.primary;
}

function InputField(props: InputProps): SolidElement {
  const metrics = () => metricsFor(props.size);
  const t = () => antdTheme();

  const handleChange = (text: string) => {
    props.onChange?.(text);
  };
  const handleSubmit = (text: string) => {
    (props.onSubmit ?? props.onPressEnter)?.(text);
  };

  return (
    <input
      value={props.value}
      placeholder={props.placeholder ?? ""}
      fontSize={metrics().fontSize}
      fontFamily={props.fontFamily}
      color={t().text}
      placeholderColor={t().textPlaceholder}
      background={props.background ?? t().bgContainer}
      caretColor={t().primary}
      selectionColor={withAlpha(t().primary, 0.25)}
      padding={props.padding ?? metrics().padding}
      margin={props.margin}
      width={props.width}
      height={props.height ?? metrics().height}
      grow={props.grow ?? 0}
      wrap={false}
      radius={props.radius ?? metrics().radius}
      border={{
        normal: { width: 1, color: borderColor(t(), props.status) },
        focus: focusBorderColor(t(), props.status),
      }}
      onChange={handleChange}
      onSubmit={handleSubmit}
    />
  );
}

function TextArea(props: TextAreaProps): SolidElement {
  const metrics = () => metricsFor(props.size);
  const t = () => antdTheme();

  return (
    <input
      value={props.value}
      placeholder={props.placeholder ?? ""}
      fontSize={metrics().fontSize}
      fontFamily={props.fontFamily}
      color={t().text}
      placeholderColor={t().textPlaceholder}
      background={props.background ?? t().bgContainer}
      caretColor={t().primary}
      selectionColor={withAlpha(t().primary, 0.25)}
      padding={props.padding ?? metrics().padding}
      margin={props.margin}
      width={props.width}
      height={props.height ?? 96}
      grow={props.grow ?? 0}
      wrap={true}
      radius={props.radius ?? metrics().radius}
      border={{
        normal: { width: 1, color: borderColor(t(), props.status) },
        focus: focusBorderColor(t(), props.status),
      }}
      onChange={(text) => props.onChange?.(text)}
      onSubmit={(text) => props.onSubmit?.(text)}
    />
  );
}

export const Input = Object.assign(InputField, { TextArea });
