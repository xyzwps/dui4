// Ant Design style Typography components: Typography.Text / Title / Paragraph / Link.

import type { Color } from "@dui4/core/spec";
import type { Element as SolidElement } from "solid-js";
import { transparent } from "../internal";
import { type AntdTheme, antdTheme } from "../theme";

export type TypographyType = "secondary" | "success" | "warning" | "danger" | "error" | "info";
export type TypographySize = "small" | "middle" | "large";

export interface TypographyProps {
  children?: SolidElement;
}

export interface TypographyTextProps {
  type?: TypographyType;
  strong?: boolean;
  disabled?: boolean;
  size?: TypographySize;
  sizePx?: number;
  color?: Color;
  weight?: number;
  lineHeight?: number;
  wrap?: boolean;
  children?: SolidElement;
}

export interface TypographyParagraphProps extends TypographyTextProps {}

export interface TypographyTitleProps {
  level?: 1 | 2 | 3 | 4 | 5;
  type?: TypographyType;
  sizePx?: number;
  color?: Color;
  weight?: number;
  lineHeight?: number;
  wrap?: boolean;
  children?: SolidElement;
}

export interface TypographyLinkProps {
  type?: "default" | "success" | "warning" | "danger";
  disabled?: boolean;
  size?: TypographySize;
  sizePx?: number;
  onClick?: () => void;
  children?: SolidElement;
}

function semanticColor(t: AntdTheme, type: TypographyType | undefined): Color {
  switch (type) {
    case "secondary":
      return t.textSecondary;
    case "success":
      return t.successText;
    case "warning":
      return t.warningText;
    case "danger":
    case "error":
      return t.errorText;
    case "info":
      return t.infoText;
    default:
      return t.text;
  }
}

function fontSizeFor(t: AntdTheme, size: TypographySize | undefined): number {
  if (size === "small") return t.fontSizeSM;
  if (size === "large") return t.fontSizeLG;
  return t.fontSize;
}

function lineHeightFor(t: AntdTheme, size: TypographySize | undefined): number {
  if (size === "small") return t.lineHeightSM;
  if (size === "large") return t.lineHeightLG;
  return t.lineHeight;
}

function headingMetrics(t: AntdTheme, level: 1 | 2 | 3 | 4 | 5): { size: number; lineHeight: number } {
  switch (level) {
    case 1:
      return { size: t.fontSizeHeading1, lineHeight: t.lineHeightHeading1 };
    case 2:
      return { size: t.fontSizeHeading2, lineHeight: t.lineHeightHeading2 };
    case 3:
      return { size: t.fontSizeHeading3, lineHeight: t.lineHeightHeading3 };
    case 4:
      return { size: t.fontSizeHeading4, lineHeight: t.lineHeightHeading4 };
    default:
      return { size: t.fontSizeHeading5, lineHeight: t.lineHeightHeading5 };
  }
}

function Text(props: TypographyTextProps): SolidElement {
  return (
    <text
      sizePx={props.sizePx ?? fontSizeFor(antdTheme(), props.size)}
      color={props.color ?? (props.disabled ? antdTheme().textDisabled : semanticColor(antdTheme(), props.type))}
      weight={props.weight ?? (props.strong ? antdTheme().fontWeightStrong : 400)}
      lineHeight={props.lineHeight ?? lineHeightFor(antdTheme(), props.size)}
      wrap={props.wrap ?? true}
    >
      {props.children}
    </text>
  );
}

function Paragraph(props: TypographyParagraphProps): SolidElement {
  return (
    <text
      sizePx={props.sizePx ?? fontSizeFor(antdTheme(), props.size)}
      color={props.color ?? (props.disabled ? antdTheme().textDisabled : semanticColor(antdTheme(), props.type))}
      weight={props.weight ?? (props.strong ? antdTheme().fontWeightStrong : 400)}
      lineHeight={props.lineHeight ?? lineHeightFor(antdTheme(), props.size)}
      wrap={props.wrap ?? true}
    >
      {props.children}
    </text>
  );
}

function Title(props: TypographyTitleProps): SolidElement {
  const level = () => props.level ?? 1;
  const metrics = () => headingMetrics(antdTheme(), level());
  return (
    <text
      sizePx={props.sizePx ?? metrics().size}
      color={props.color ?? semanticColor(antdTheme(), props.type)}
      weight={props.weight ?? antdTheme().fontWeightStrong}
      lineHeight={props.lineHeight ?? metrics().lineHeight}
      wrap={props.wrap ?? true}
    >
      {props.children}
    </text>
  );
}

function Link(props: TypographyLinkProps): SolidElement {
  const handlePress = () => {
    if (props.disabled) return;
    props.onClick?.();
  };
  const color = () => {
    const t = antdTheme();
    if (props.disabled) return t.textDisabled;
    switch (props.type) {
      case "danger":
        return t.error;
      case "success":
        return t.successText;
      case "warning":
        return t.warningText;
      default:
        return t.link;
    }
  };
  return (
    <button
      background={transparent}
      hoverBackground={transparent}
      activeBackground={transparent}
      color={color()}
      sizePx={props.sizePx ?? fontSizeFor(antdTheme(), props.size)}
      padding={0}
      margin={0}
      width="auto"
      height="auto"
      justify="start"
      radius={0}
      onPress={props.disabled ? undefined : handlePress}
    >
      <text
        sizePx={props.sizePx ?? fontSizeFor(antdTheme(), props.size)}
        color={color()}
        weight={400}
        lineHeight={lineHeightFor(antdTheme(), props.size)}
        wrap={false}
      >
        {props.children}
      </text>
    </button>
  );
}

function TypographyRoot(props: TypographyProps): SolidElement {
  return <view direction="column">{props.children}</view>;
}

export const Typography = Object.assign(TypographyRoot, {
  Text,
  Title,
  Paragraph,
  Link,
});
